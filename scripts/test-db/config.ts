import path from "node:path";
import { config as dotenvConfig } from "dotenv";
import {
  isLocalHostname,
  isRailwayPrivateHostname,
  normalizeCaCertificate,
  parseDatabaseUrl,
  resolveDatabaseTls,
} from "../../src/db/config";

/**
 * Safety boundary for tests that write to MySQL.
 *
 * Test processes must opt in with TEST_DATABASE_URL. They never fall back to
 * the application DATABASE_URL.
 *
 * Two explicitly supported targets exist:
 *  1. A disposable loopback database (default local Docker workflow).
 *  2. The one explicitly approved Railway TEST MySQL service over its TCP
 *     Proxy, only when TEST_REMOTE_DATABASE_OPT_IN=1 and a pinned test CA are
 *     configured in `.env.test`.
 *
 * Remote URLs are accepted only for the exact approved host/port/database/user
 * tuple. Production hosts, credentials and credential overlap are rejected.
 * This keeps integration tests, fixtures and destructive E2E cleanup away from
 * the primary Railway database.
 */

const TEST_DATABASE_ENV_FILE = ".env.test";
const TEST_DATABASE_NAME_PATTERN = /^[a-z0-9][a-z0-9_]*_(?:test|e2e)$/i;
const TEST_DATABASE_USER_PATTERN = /^(?:test|maison_test)(?:_[a-z0-9_]+)?$/i;
const RAILWAY_TCP_PROXY_HOST_PATTERN =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+proxy\.rlwy\.net$/;
const REMOTE_TEST_OPT_IN_VALUE = "1";

// Explicitly approved dedicated Railway TEST MySQL service (testing env only).
// The Railway-provided `railway` database and `root` user are permitted only
// for this exact TCP Proxy host and port.
const APPROVED_RAILWAY_TEST_HOST = "tokaido.proxy.rlwy.net";
const APPROVED_RAILWAY_TEST_PORT = 36596;
const APPROVED_RAILWAY_TEST_DATABASE = "railway";
const APPROVED_RAILWAY_TEST_USER = "root";

const TEST_APP_DEFAULTS = {
  BETTER_AUTH_SECRET: "maison-etoile-test-only-secret-not-for-production",
  BETTER_AUTH_URL: "http://localhost:3100",
  NEXT_PUBLIC_APP_URL: "http://localhost:3100",
  NEXT_PUBLIC_STAFF_URL: "http://staff.localhost:3100",
  STAFF_HOST: "staff.localhost",
} as const;

/** Mutable env map that both NodeJS.ProcessEnv and unit-test objects satisfy. */
export type TestDatabaseEnvironment = Record<string, string | undefined>;

export class TestDatabaseSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TestDatabaseSafetyError";
  }
}

export type TestDatabaseMode = "local" | "railway-remote";

export type TestDatabaseTarget = {
  /** Validated connection URL. Never log or print this value. */
  url: string;
  host: string;
  port: number;
  database: string;
  user: string;
  mode: TestDatabaseMode;
};

type ValidationOptions = {
  variableName?: string;
  env?: TestDatabaseEnvironment;
};

type ParsedConnectionIdentity = {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
};

function normalizeHostname(hostname: string): string {
  const lower = hostname.toLowerCase();
  return lower.startsWith("[") && lower.endsWith("]") ? lower.slice(1, -1) : lower;
}

function isRailwayTcpProxyHostname(host: string): boolean {
  return RAILWAY_TCP_PROXY_HOST_PATTERN.test(host);
}

function parseConnectionIdentity(rawUrl: string): ParsedConnectionIdentity | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "mysql:" || !url.hostname) return null;
    const port = url.port ? Number(url.port) : 3306;
    return {
      host: normalizeHostname(url.hostname),
      port,
      database: decodeURIComponent(url.pathname.replace(/^\//, "")),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
    };
  } catch {
    return null;
  }
}

/**
 * If the shell/app environment also carries a different application
 * DATABASE_URL, refuse the approved remote test target when it reuses the
 * production host or password. Railway's `railway` database name and `root`
 * user are service defaults shared by separate Railway MySQL services, so
 * they are not treated as unique production identifiers; host and password
 * overlap remain hard refusals.
 */
function assertNoProductionIdentityOverlap(
  candidate: ParsedConnectionIdentity,
  rawUrl: string,
  env: TestDatabaseEnvironment,
): void {
  const otherRaw = env.DATABASE_URL?.trim();
  if (!otherRaw || otherRaw === rawUrl.trim()) return;

  const other = parseConnectionIdentity(otherRaw);
  if (!other) return;

  if (other.host === candidate.host) {
    throw new TestDatabaseSafetyError(
      "Refusing remote test database: host matches the production/application DATABASE_URL host.",
    );
  }
  if (other.password && other.password === candidate.password) {
    throw new TestDatabaseSafetyError(
      "Refusing remote test database: password matches the production/application DATABASE_URL credentials.",
    );
  }
}

function assertSecureRailwayTls(rawUrl: string, env: TestDatabaseEnvironment): void {
  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new TestDatabaseSafetyError("TEST_DATABASE_URL must be a valid mysql:// connection URL.");
  }

  for (const [key, value] of url.searchParams) {
    const normalizedKey = key.toLowerCase();
    if (!["ssl", "tls", "ssl-mode", "sslmode"].includes(normalizedKey)) continue;
    const normalizedValue = value.trim().toLowerCase();
    if (
      ["false", "0", "disabled", "disable", "none", "prefer", "preferred", "required", "require"].includes(
        normalizedValue,
      )
    ) {
      throw new TestDatabaseSafetyError(
        "Refusing remote test database: TLS cannot be disabled or weakened in TEST_DATABASE_URL.",
      );
    }
  }

  let ca: string | undefined;
  try {
    ca = normalizeCaCertificate(env.TEST_DATABASE_SSL_CA);
  } catch {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_SSL_CA must contain a PEM-encoded CA certificate; TLS certificate verification is never disabled.",
    );
  }
  if (!ca) {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_SSL_CA is required for a remote Railway test database. TLS certificate verification is never disabled.",
    );
  }

  // Exercise the existing production TLS resolver without modifying it. A
  // Railway TCP Proxy test endpoint must resolve to verified TLS with a pinned
  // CA and chain verification enabled.
  const parsed = parseDatabaseUrl(rawUrl.trim());
  const tls = resolveDatabaseTls(parsed, { ca, nodeEnv: "test" });
  if (tls.tlsMode !== "verified-tls" || !tls.ssl || tls.ssl.rejectUnauthorized !== true) {
    throw new TestDatabaseSafetyError(
      "Refusing remote test database: Railway connections require verified TLS with a pinned CA.",
    );
  }
}

function validateLocalTestDatabaseUrl(
  rawUrl: string,
  url: URL,
  host: string,
  port: number,
  database: string,
  user: string,
  password: string,
  variableName: string,
): TestDatabaseTarget {
  if (
    isRailwayPrivateHostname(host) ||
    isRailwayTcpProxyHostname(host) ||
    host.includes("railway")
  ) {
    throw new TestDatabaseSafetyError(
      `Refusing Railway host in ${variableName} without explicit remote-test opt-in; tests require an isolated loopback database unless TEST_REMOTE_DATABASE_OPT_IN=1 is set for the approved Railway test database.`,
    );
  }

  if (!isLocalHostname(host)) {
    throw new TestDatabaseSafetyError(
      `${variableName} must point to loopback (localhost/127.0.0.1/::1); refusing non-isolated host "${host}".`,
    );
  }

  if (!url.port) {
    throw new TestDatabaseSafetyError(
      `${variableName} must include an explicit dedicated test port (for example 3307).`,
    );
  }

  if (port === 3306) {
    throw new TestDatabaseSafetyError(
      `${variableName} must not use port 3306; use a dedicated disposable test database port such as 3307.`,
    );
  }

  if (!TEST_DATABASE_NAME_PATTERN.test(database)) {
    throw new TestDatabaseSafetyError(
      `${variableName} database name "${database || "(missing)"}" must end with _test or _e2e.`,
    );
  }

  if (!TEST_DATABASE_USER_PATTERN.test(user)) {
    throw new TestDatabaseSafetyError(
      `${variableName} user "${user || "(missing)"}" must be a dedicated test user (test or maison_test, optionally suffixed).`,
    );
  }

  if (!password.trim()) {
    throw new TestDatabaseSafetyError(`${variableName} must include a non-empty test-only password.`);
  }

  return {
    url: rawUrl,
    host,
    port,
    database,
    user,
    mode: "local",
  };
}

function validateRailwayRemoteTestDatabaseUrl(
  rawUrl: string,
  url: URL,
  host: string,
  port: number,
  database: string,
  user: string,
  password: string,
  env: TestDatabaseEnvironment,
  variableName: string,
): TestDatabaseTarget {
  if (env.TEST_REMOTE_DATABASE_OPT_IN !== REMOTE_TEST_OPT_IN_VALUE) {
    throw new TestDatabaseSafetyError(
      `Refusing Railway host in ${variableName} without explicit remote-test opt-in. Set TEST_REMOTE_DATABASE_OPT_IN=1 only for the dedicated Railway test database.`,
    );
  }

  if (host !== APPROVED_RAILWAY_TEST_HOST) {
    throw new TestDatabaseSafetyError(
      `${variableName} host "${host}" is not the explicitly approved Railway test database TCP Proxy host.`,
    );
  }

  if (!url.port) {
    throw new TestDatabaseSafetyError(
      `${variableName} must include the explicit approved Railway TCP Proxy test port.`,
    );
  }
  if (port !== APPROVED_RAILWAY_TEST_PORT) {
    throw new TestDatabaseSafetyError(
      `${variableName} port is not the explicitly approved Railway test database TCP Proxy port.`,
    );
  }

  if (database !== APPROVED_RAILWAY_TEST_DATABASE) {
    throw new TestDatabaseSafetyError(
      `${variableName} database name is not the approved Railway test database name.`,
    );
  }

  if (user !== APPROVED_RAILWAY_TEST_USER) {
    throw new TestDatabaseSafetyError(
      `${variableName} user is not the approved Railway test database user.`,
    );
  }

  if (!password.trim()) {
    throw new TestDatabaseSafetyError(`${variableName} must include a non-empty test-only password.`);
  }

  assertSecureRailwayTls(rawUrl, env);
  assertNoProductionIdentityOverlap(
    { host, port, database, user, password },
    rawUrl,
    env,
  );

  return {
    url: rawUrl,
    host,
    port,
    database,
    user,
    mode: "railway-remote",
  };
}

export function validateTestDatabaseUrl(
  rawUrl: string | undefined,
  options: ValidationOptions = {},
): TestDatabaseTarget {
  const variableName = options.variableName ?? "TEST_DATABASE_URL";
  const env = options.env ?? process.env;

  if (!rawUrl?.trim()) {
    throw new TestDatabaseSafetyError(
      `${variableName} is required for integration/E2E tests. Refusing to fall back to DATABASE_URL.`,
    );
  }

  const trimmedUrl = rawUrl.trim();

  let url: URL;
  try {
    url = new URL(trimmedUrl);
  } catch {
    throw new TestDatabaseSafetyError(`${variableName} must be a valid mysql:// connection URL.`);
  }

  if (url.protocol !== "mysql:") {
    throw new TestDatabaseSafetyError(`${variableName} must use the mysql:// scheme.`);
  }

  if (!url.hostname) {
    throw new TestDatabaseSafetyError(`${variableName} must include a database host.`);
  }

  const host = normalizeHostname(url.hostname);
  const port = url.port ? Number(url.port) : 0;
  if (url.port && (!Number.isInteger(port) || port < 1 || port > 65_535)) {
    throw new TestDatabaseSafetyError(`${variableName} must include a valid TCP port.`);
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);

  const remoteOptIn = env.TEST_REMOTE_DATABASE_OPT_IN?.trim();
  if (remoteOptIn === REMOTE_TEST_OPT_IN_VALUE) {
    return validateRailwayRemoteTestDatabaseUrl(
      trimmedUrl,
      url,
      host,
      port,
      database,
      user,
      password,
      env,
      variableName,
    );
  }

  if (remoteOptIn) {
    throw new TestDatabaseSafetyError(
      "TEST_REMOTE_DATABASE_OPT_IN must be exactly 1 when enabling the remote Railway test database.",
    );
  }

  if (!url.port) {
    throw new TestDatabaseSafetyError(
      `${variableName} must include an explicit dedicated test port (for example 3307).`,
    );
  }

  return validateLocalTestDatabaseUrl(
    trimmedUrl,
    url,
    host,
    port,
    database,
    user,
    password,
    variableName,
  );
}

/** Safe for logs and status messages; never includes the password or raw URL. */
export function describeTestDatabaseTarget(target: TestDatabaseTarget): string {
  const kind =
    target.mode === "railway-remote"
      ? "isolated Railway test database, verified TLS"
      : "isolated test database";
  return `${target.user}@${target.host}:${target.port}/${target.database} (${kind})`;
}

export type PrepareTestDatabaseOptions = {
  env?: TestDatabaseEnvironment;
  loadEnvFile?: boolean;
  envFilePath?: string;
};

/**
 * Load `.env.test` (without overriding explicit process env), validate
 * TEST_DATABASE_URL, and point the test process's DATABASE_URL at that
 * approved test database. Never reads DATABASE_URL as a fallback.
 */
export function prepareIsolatedTestDatabaseEnvironment(
  options: PrepareTestDatabaseOptions = {},
): TestDatabaseTarget {
  const env = options.env ?? process.env;

  if (options.loadEnvFile !== false) {
    dotenvConfig({
      path: options.envFilePath ?? path.resolve(process.cwd(), TEST_DATABASE_ENV_FILE),
      override: false,
      quiet: true,
      processEnv: env,
    });
  }

  const target = validateTestDatabaseUrl(env.TEST_DATABASE_URL, { env });

  env.TEST_DATABASE_URL = target.url;
  // The test process only ever sees the validated isolated database.
  env.DATABASE_URL = target.url;
  env.NODE_ENV = "test";

  // Keep test runs self-contained and separate from production app secrets.
  // Force test-only auth/site values even if the shell exported production ones.
  for (const [key, value] of Object.entries(TEST_APP_DEFAULTS)) {
    env[key] = value;
  }
  env.BETTER_AUTH_TRUSTED_ORIGINS = "";

  if (target.mode === "railway-remote") {
    // Use only the dedicated test CA; never inherit production DATABASE_SSL_CA.
    env.DATABASE_SSL_CA = normalizeCaCertificate(env.TEST_DATABASE_SSL_CA) ?? "";
  } else {
    // Present but empty so `.env`/Next cannot fall back to a production CA.
    env.DATABASE_SSL_CA = "";
  }

  return target;
}

/**
 * Called before fixture writes/cleanup and destructive E2E cleanup. Ensures the
 * active DATABASE_URL is still exactly the approved TEST_DATABASE_URL.
 */
export function assertActiveIsolatedTestDatabase(
  source: TestDatabaseEnvironment = process.env,
): TestDatabaseTarget {
  const target = validateTestDatabaseUrl(source.TEST_DATABASE_URL, { env: source });

  if (!source.DATABASE_URL?.trim()) {
    throw new TestDatabaseSafetyError(
      "DATABASE_URL is not set to the approved isolated test database. Run the guarded test workflow.",
    );
  }

  const active = validateTestDatabaseUrl(source.DATABASE_URL, {
    variableName: "DATABASE_URL",
    env: source,
  });

  const approvedCanonical = new URL(target.url).toString();
  const activeCanonical = new URL(active.url).toString();
  if (approvedCanonical !== activeCanonical) {
    throw new TestDatabaseSafetyError(
      "Refusing test database operation: active DATABASE_URL is not the approved isolated TEST_DATABASE_URL.",
    );
  }

  return target;
}

export type ReadOnlyQueryable = {
  query(sql: string): Promise<[unknown, unknown?]>;
};

export type ActiveConnectionIdentity = {
  database: string | null;
  currentUser: string | null;
  sessionUser: string | null;
  sslCipher: string | null;
};

function firstRow(rows: unknown): Record<string, unknown> | undefined {
  if (!Array.isArray(rows) || rows.length === 0) return undefined;
  const row = rows[0];
  return row && typeof row === "object" ? (row as Record<string, unknown>) : undefined;
}

function readString(row: Record<string, unknown> | undefined, key: string): string | null {
  const value = row?.[key];
  return typeof value === "string" ? value : null;
}

/**
 * Verify the live MySQL connection identity with read-only SQL before any
 * destructive test/fixture/E2E operation: database name, authenticated MySQL
 * user, and (for remote Railway targets) an active TLS cipher.
 */
export async function verifyActiveTestDatabaseConnection(
  queryable: ReadOnlyQueryable,
  options: { env?: TestDatabaseEnvironment } = {},
): Promise<ActiveConnectionIdentity> {
  const env = options.env ?? process.env;
  const target = assertActiveIsolatedTestDatabase(env);

  const [identityRows] = await queryable.query(
    "SELECT DATABASE() AS databaseName, CURRENT_USER() AS currentUser, USER() AS sessionUser",
  );
  const identity = firstRow(identityRows);
  const database = readString(identity, "databaseName");
  const currentUser = readString(identity, "currentUser");
  const sessionUser = readString(identity, "sessionUser");

  const [sslRows] = await queryable.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  const sslRow = firstRow(sslRows);
  const sslCipher = readString(sslRow, "Value") ?? readString(sslRow, "value");

  if (database !== target.database) {
    throw new TestDatabaseSafetyError(
      `Refusing test operation: connected database "${database ?? "(unknown)"}" is not the approved isolated test database "${target.database}".`,
    );
  }

  const authenticatedUser = currentUser?.split("@")[0] ?? "";
  if (authenticatedUser.toLowerCase() !== target.user.toLowerCase()) {
    throw new TestDatabaseSafetyError(
      `Refusing test operation: connected MySQL user "${authenticatedUser || "(unknown)"}" is not the approved test user "${target.user}".`,
    );
  }

  if (target.mode === "railway-remote" && !sslCipher) {
    throw new TestDatabaseSafetyError(
      "Refusing test operation: remote Railway test database connection is not using verified TLS.",
    );
  }

  return { database, currentUser, sessionUser, sslCipher };
}

/** E2E browser traffic must stay on the local test server, never a deployment. */
export function validateLoopbackE2eBaseUrl(rawUrl: string | undefined): string {
  if (!rawUrl?.trim()) {
    throw new TestDatabaseSafetyError("E2E_BASE_URL is required when running the E2E script.");
  }

  let url: URL;
  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new TestDatabaseSafetyError("E2E_BASE_URL must be a valid URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TestDatabaseSafetyError("E2E_BASE_URL must use http:// or https://.");
  }

  const host = normalizeHostname(url.hostname);
  if (isRailwayPrivateHostname(host) || host.includes("railway") || !isLocalHostname(host)) {
    throw new TestDatabaseSafetyError(
      `E2E_BASE_URL must point to loopback (localhost/127.0.0.1/::1); refusing "${host}".`,
    );
  }

  return url.origin;
}
