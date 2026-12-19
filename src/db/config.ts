import type { SslOptions } from "mysql2";

/**
 * Railway-aware MySQL connection configuration.
 *
 * Railway exposes two useful URLs for a MySQL service:
 *  - `MYSQL_URL` — the private `*.railway.internal` endpoint. It only resolves
 *    from inside the same Railway project and is carried over Railway's
 *    encrypted WireGuard network.
 *  - `MYSQL_PUBLIC_URL` — the TCP Proxy endpoint. It is reachable from a
 *    developer machine, but the connection crosses the public internet, so it
 *    must use TLS with certificate verification.
 *
 * The application intentionally has no "disable TLS verification" escape
 * hatch. A public Railway endpoint without `DATABASE_SSL_CA` fails closed.
 */

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export type DatabaseTarget = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  isLocal: boolean;
  isRailwayPrivate: boolean;
};

export type DatabaseTlsMode = "local" | "railway-private" | "verified-tls";

export type VerifiedMysqlSsl = SslOptions & {
  ca: string;
  rejectUnauthorized: true;
};

export type DatabaseConnectionConfig = DatabaseTarget & {
  ssl?: VerifiedMysqlSsl;
  allowPublicKeyRetrieval: boolean;
  tlsMode: DatabaseTlsMode;
};

export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return LOCAL_HOSTNAMES.has(host) || host.endsWith(".localhost");
}

export function isRailwayPrivateHostname(hostname: string): boolean {
  return hostname.toLowerCase().endsWith(".railway.internal");
}

export function normalizeCaCertificate(raw: string | undefined): string | undefined {
  if (!raw?.trim()) {
    return undefined;
  }

  // `.env` files usually carry PEM certificates as one line with escaped
  // newlines. Accept both escaped and literal newlines.
  const pem = raw.replace(/\\n/g, "\n").trim();

  if (!pem.includes("BEGIN CERTIFICATE")) {
    throw new Error("DATABASE_SSL_CA must contain a PEM-encoded certificate.");
  }

  return pem;
}

export function parseDatabaseUrl(rawUrl: string): DatabaseTarget {
  if (!rawUrl.trim()) {
    throw new Error(
      "DATABASE_URL is required. Use the Railway MySQL MYSQL_PUBLIC_URL for local commands, or MYSQL_URL inside Railway.",
    );
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid mysql:// connection URL.");
  }

  if (url.protocol !== "mysql:") {
    throw new Error("DATABASE_URL must use the mysql:// scheme.");
  }

  if (!url.hostname) {
    throw new Error("DATABASE_URL must include a database host.");
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!database) {
    throw new Error("DATABASE_URL must include a database name.");
  }

  const port = url.port ? Number(url.port) : 3306;
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("DATABASE_URL must include a valid port between 1 and 65535.");
  }

  return {
    host: url.hostname,
    port,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    isLocal: isLocalHostname(url.hostname),
    isRailwayPrivate: isRailwayPrivateHostname(url.hostname),
  };
}

/**
 * Resolve the transport for a database target.
 *
 * - `localhost` in development: loopback only, no TLS.
 * - `*.railway.internal`: Railway private networking, which Railway documents
 *   as encrypted WireGuard. No public TLS endpoint is involved.
 * - Any other host: TLS is mandatory and the server certificate chain is
 *   verified against the pinned `DATABASE_SSL_CA`.
 *
 * MySQL's auto-generated server certificates do not contain a DNS SAN, so
 * hostname identity verification cannot be used with them. Chain verification
 * remains enabled (`rejectUnauthorized: true`) and trust is pinned to the CA.
 */
export function resolveDatabaseTls(
  target: DatabaseTarget,
  options: { ca?: string; nodeEnv?: string } = {},
): Pick<DatabaseConnectionConfig, "ssl" | "allowPublicKeyRetrieval" | "tlsMode"> {
  const nodeEnv = options.nodeEnv ?? "development";

  if (target.isLocal) {
    if (nodeEnv === "production") {
      throw new Error(
        "Refusing to use a local database host when NODE_ENV=production. Set DATABASE_URL to the Railway MySQL URL.",
      );
    }

    // Loopback development connections still need to complete
    // caching_sha2_password authentication when TLS is not in use.
    return {
      allowPublicKeyRetrieval: true,
      tlsMode: "local",
    };
  }

  if (target.isRailwayPrivate) {
    // Railway's private network is encrypted end to end by WireGuard. There is
    // no public TLS endpoint to verify here, so MySQL TLS is not layered on
    // top. Public key retrieval is safe only because this transport is private.
    return {
      allowPublicKeyRetrieval: true,
      tlsMode: "railway-private",
    };
  }

  const ca = normalizeCaCertificate(options.ca);
  if (!ca) {
    throw new Error(
      "DATABASE_SSL_CA is required for a public Railway MySQL endpoint. Copy the MySQL service CA certificate into DATABASE_SSL_CA; certificate verification is never disabled.",
    );
  }

  return {
    ssl: {
      ca,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
      // MySQL auto-generated certs have no SAN matching the Railway host.
      // The certificate chain is still verified against the pinned CA.
      verifyIdentity: false,
    },
    allowPublicKeyRetrieval: false,
    tlsMode: "verified-tls",
  };
}

export function databaseConfigFromEnv(
  source: NodeJS.ProcessEnv = process.env,
): DatabaseConnectionConfig {
  const target = parseDatabaseUrl(source.DATABASE_URL ?? "");
  const tls = resolveDatabaseTls(target, {
    ca: source.DATABASE_SSL_CA,
    nodeEnv: source.NODE_ENV,
  });

  return { ...target, ...tls };
}

export function describeTlsMode(mode: DatabaseTlsMode): string {
  switch (mode) {
    case "local":
      return "local development (no TLS, loopback only)";
    case "railway-private":
      return "Railway private network (WireGuard, no public TLS endpoint)";
    case "verified-tls":
      return "public TLS with pinned CA (chain verification enabled)";
  }
}
