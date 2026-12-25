import { describe, expect, it } from "vitest";
import {
  assertActiveIsolatedTestDatabase,
  describeTestDatabaseTarget,
  prepareIsolatedTestDatabaseEnvironment,
  TestDatabaseSafetyError,
  validateLoopbackE2eBaseUrl,
  validateTestDatabaseUrl,
  verifyActiveTestDatabaseConnection,
  type ReadOnlyQueryable,
} from "../scripts/test-db/config";

const APPROVED_TEST_URL =
  "mysql://maison_test:maison_test_local_only@127.0.0.1:3307/maison_etoile_test";

const REMOTE_CA = "-----BEGIN CERTIFICATE-----\nTEST-ONLY-CA\n-----END CERTIFICATE-----";
const APPROVED_REMOTE_URL =
  "mysql://root:RemoteTestOnly!Pass@tokaido.proxy.rlwy.net:36596/railway";

function remoteEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    TEST_DATABASE_URL: APPROVED_REMOTE_URL,
    TEST_REMOTE_DATABASE_OPT_IN: "1",
    TEST_DATABASE_SSL_CA: REMOTE_CA,
    ...overrides,
  };
}

function fakeQueryable(options: {
  identityRows?: unknown[];
  sslRows?: unknown[];
}): ReadOnlyQueryable & { queries: string[] } {
  const queries: string[] = [];
  return {
    queries,
    async query(sql: string) {
      queries.push(sql);
      if (sql.includes("Ssl_cipher")) {
        return [options.sslRows ?? []] as [unknown];
      }
      return [options.identityRows ?? []] as [unknown];
    },
  };
}

describe("isolated test database guard — local Docker mode", () => {
  it("accepts an approved loopback test database with test credentials", () => {
    const target = validateTestDatabaseUrl(APPROVED_TEST_URL, { env: {} });

    expect(target).toMatchObject({
      host: "127.0.0.1",
      port: 3307,
      database: "maison_etoile_test",
      user: "maison_test",
      mode: "local",
    });
    expect(describeTestDatabaseTarget(target)).toContain("127.0.0.1:3307/maison_etoile_test");
    expect(describeTestDatabaseTarget(target)).not.toContain("maison_test_local_only");
  });

  it("accepts plain test users and _e2e database names on loopback", () => {
    expect(() =>
      validateTestDatabaseUrl("mysql://test:test_password@localhost:3308/example_e2e", { env: {} }),
    ).not.toThrow();
  });

  it("requires TEST_DATABASE_URL and never falls back to DATABASE_URL", () => {
    expect(() => validateTestDatabaseUrl(undefined, { env: {} })).toThrow(TestDatabaseSafetyError);
    expect(() => validateTestDatabaseUrl(undefined, { env: {} })).toThrow(
      /Refusing to fall back to DATABASE_URL/,
    );
    expect(() => validateTestDatabaseUrl("   ", { env: {} })).toThrow(
      /TEST_DATABASE_URL is required/,
    );

    const env: Record<string, string | undefined> = { DATABASE_URL: APPROVED_TEST_URL };
    expect(() =>
      prepareIsolatedTestDatabaseEnvironment({ env, loadEnvFile: false }),
    ).toThrow(/TEST_DATABASE_URL is required/);
  });

  it.each([
    ["Railway private host", "mysql://maison_test:pw@mysql.railway.internal:3306/maison_etoile_test"],
    ["Railway public host", "mysql://maison_test:pw@containers-us-west-1.railway.app:3307/maison_etoile_test"],
    ["Railway TCP Proxy host", "mysql://maison_test:pw@test-db.proxy.rlwy.net:23456/maison_etoile_test"],
    ["remote production host", "mysql://maison_test:pw@prod-db.example.com:3307/maison_etoile_test"],
    ["LAN host", "mysql://maison_test:pw@192.168.1.20:3307/maison_etoile_test"],
    ["default MySQL port", "mysql://maison_test:pw@127.0.0.1:3306/maison_etoile_test"],
    ["missing explicit port", "mysql://maison_test:pw@127.0.0.1/maison_etoile_test"],
    ["production database name", "mysql://maison_test:pw@127.0.0.1:3307/railway"],
    ["root user", "mysql://root:pw@127.0.0.1:3307/maison_etoile_test"],
    ["application user", "mysql://app_user:pw@127.0.0.1:3307/maison_etoile_test"],
    ["missing password", "mysql://maison_test@127.0.0.1:3307/maison_etoile_test"],
    ["wrong scheme", "postgres://maison_test:pw@127.0.0.1:3307/maison_etoile_test"],
    ["malformed URL", "not-a-url"],
  ])("rejects %s without remote opt-in", (_label, url) => {
    expect(() => validateTestDatabaseUrl(url, { env: {} })).toThrow(TestDatabaseSafetyError);
  });

  it("never includes the password in validation errors", () => {
    try {
      validateTestDatabaseUrl(
        "mysql://maison_test:super-secret-password@prod.example.com:3307/maison_etoile_test",
        { env: {} },
      );
      throw new Error("expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(TestDatabaseSafetyError);
      expect((error as Error).message).not.toContain("super-secret-password");
    }
  });

  it("points the test env at the approved local database and supplies test-only app defaults", () => {
    const env: Record<string, string | undefined> = {
      TEST_DATABASE_URL: APPROVED_TEST_URL,
      DATABASE_URL: "mysql://railway_user:secret@mysql.railway.internal:3306/railway",
      NODE_ENV: "production",
      DATABASE_SSL_CA: REMOTE_CA,
      BETTER_AUTH_SECRET: "production-secret-must-not-be-used-in-tests",
      BETTER_AUTH_TRUSTED_ORIGINS: "https://staff.example.com",
    };

    const target = prepareIsolatedTestDatabaseEnvironment({ env, loadEnvFile: false });

    expect(target.database).toBe("maison_etoile_test");
    expect(env.DATABASE_URL).toBe(APPROVED_TEST_URL);
    expect(env.NODE_ENV).toBe("test");
    expect(env.DATABASE_SSL_CA).toBe("");
    expect(env.BETTER_AUTH_SECRET).toBe("maison-etoile-test-only-secret-not-for-production");
    expect(env.BETTER_AUTH_TRUSTED_ORIGINS).toBe("");
    expect(env.BETTER_AUTH_URL).toBe("http://localhost:3100");
    expect(assertActiveIsolatedTestDatabase(env)).toEqual(target);
  });

  it("blocks fixture/cleanup work if the active DATABASE_URL diverges", () => {
    expect(() =>
      assertActiveIsolatedTestDatabase({
        TEST_DATABASE_URL: APPROVED_TEST_URL,
        DATABASE_URL: "mysql://maison_test:pw@127.0.0.1:3307/other_test",
      }),
    ).toThrow(/not the approved isolated TEST_DATABASE_URL/);

    expect(() =>
      assertActiveIsolatedTestDatabase({
        TEST_DATABASE_URL: APPROVED_TEST_URL,
        DATABASE_URL: "mysql://app_user:pw@mysql.railway.internal:3306/railway",
      }),
    ).toThrow(TestDatabaseSafetyError);

    expect(() =>
      assertActiveIsolatedTestDatabase({ TEST_DATABASE_URL: APPROVED_TEST_URL }),
    ).toThrow(/DATABASE_URL is not set/);
  });

  it("allows only loopback E2E base URLs", () => {
    expect(validateLoopbackE2eBaseUrl("http://127.0.0.1:3100")).toBe("http://127.0.0.1:3100");
    expect(validateLoopbackE2eBaseUrl("http://localhost:4173/path")).toBe("http://localhost:4173");

    expect(() => validateLoopbackE2eBaseUrl(undefined)).toThrow(TestDatabaseSafetyError);
    expect(() => validateLoopbackE2eBaseUrl("https://maison.example.com")).toThrow(
      /must point to loopback/,
    );
    expect(() => validateLoopbackE2eBaseUrl("https://staff.railway.app")).toThrow(
      /must point to loopback/,
    );
  });
});

describe("isolated test database guard — approved Railway test service", () => {
  it("accepts the exact approved Railway TCP Proxy test target with verified TLS", () => {
    const target = validateTestDatabaseUrl(APPROVED_REMOTE_URL, { env: remoteEnv() });

    expect(target).toMatchObject({
      host: "tokaido.proxy.rlwy.net",
      port: 36596,
      database: "railway",
      user: "root",
      mode: "railway-remote",
    });
    expect(describeTestDatabaseTarget(target)).toContain("verified TLS");
    expect(describeTestDatabaseTarget(target)).not.toContain("RemoteTestOnly!Pass");
  });

  it("requires the explicit remote-test opt-in flag", () => {
    expect(() =>
      validateTestDatabaseUrl(APPROVED_REMOTE_URL, {
        env: remoteEnv({ TEST_REMOTE_DATABASE_OPT_IN: undefined }),
      }),
    ).toThrow(/explicit remote-test opt-in/);

    expect(() =>
      validateTestDatabaseUrl(APPROVED_REMOTE_URL, {
        env: remoteEnv({ TEST_REMOTE_DATABASE_OPT_IN: "true" }),
      }),
    ).toThrow(/must be exactly 1/);
  });

  it("never accepts a remote URL merely because its database name ends in _test or _e2e", () => {
    expect(() =>
      validateTestDatabaseUrl(
        "mysql://root:pw@random-db.proxy.rlwy.net:36596/anything_test",
        { env: {} },
      ),
    ).toThrow(TestDatabaseSafetyError);

    expect(() =>
      validateTestDatabaseUrl(APPROVED_REMOTE_URL, {
        env: remoteEnv({ TEST_REMOTE_DATABASE_OPT_IN: undefined }),
      }),
    ).toThrow(TestDatabaseSafetyError);
  });

  it("rejects unapproved, private, and legacy Railway hosts", () => {
    for (const url of [
      "mysql://root:pw@production-db.proxy.rlwy.net:36596/railway",
      "mysql://root:pw@mysql.railway.internal:36596/railway",
      "mysql://root:pw@containers-us-west-1.railway.app:36596/railway",
    ]) {
      expect(() => validateTestDatabaseUrl(url, { env: remoteEnv() })).toThrow(
        /not the explicitly approved Railway test database TCP Proxy host/,
      );
    }
  });

  it("rejects a wrong or missing port even on the approved host", () => {
    for (const url of [
      "mysql://root:pw@tokaido.proxy.rlwy.net:36597/railway",
      "mysql://root:pw@tokaido.proxy.rlwy.net:3306/railway",
      "mysql://root:pw@tokaido.proxy.rlwy.net/railway",
    ]) {
      expect(() => validateTestDatabaseUrl(url, { env: remoteEnv() })).toThrow(
        /port/,
      );
    }
  });

  it("allows the railway database and root user only for the exact approved target", () => {
    for (const url of [
      "mysql://root:pw@tokaido.proxy.rlwy.net:36596/railway_test",
      "mysql://root:pw@tokaido.proxy.rlwy.net:36596/maison_etoile_test",
      "mysql://root:pw@tokaido.proxy.rlwy.net:36596/production",
    ]) {
      expect(() => validateTestDatabaseUrl(url, { env: remoteEnv() })).toThrow(
        /database name is not the approved Railway test database name/,
      );
    }

    for (const url of [
      "mysql://maison_test:pw@tokaido.proxy.rlwy.net:36596/railway",
      "mysql://test:pw@tokaido.proxy.rlwy.net:36596/railway",
      "mysql://admin:pw@tokaido.proxy.rlwy.net:36596/railway",
    ]) {
      expect(() => validateTestDatabaseUrl(url, { env: remoteEnv() })).toThrow(
        /user is not the approved Railway test database user/,
      );
    }

    // A different Railway service (unapproved host/port) does not become
    // approved just because it also uses railway/root.
    expect(() =>
      validateTestDatabaseUrl(
        "mysql://root:pw@other-db.proxy.rlwy.net:36596/railway",
        { env: remoteEnv() },
      ),
    ).toThrow(/not the explicitly approved Railway test database TCP Proxy host/);
  });

  it("rejects an empty password", () => {
    expect(() =>
      validateTestDatabaseUrl(
        "mysql://root:@tokaido.proxy.rlwy.net:36596/railway",
        { env: remoteEnv() },
      ),
    ).toThrow(/non-empty test-only password/);
  });

  it("keeps production host and credential-overlap protections", () => {
    expect(() =>
      validateTestDatabaseUrl(APPROVED_REMOTE_URL, {
        env: remoteEnv({
          DATABASE_URL: "mysql://prod_user:ProdPass!@tokaido.proxy.rlwy.net:24811/railway",
        }),
      }),
    ).toThrow(/host matches the production\/application DATABASE_URL host/);

    expect(() =>
      validateTestDatabaseUrl(APPROVED_REMOTE_URL, {
        env: remoteEnv({
          DATABASE_URL: "mysql://root:RemoteTestOnly!Pass@prod-db.proxy.rlwy.net:24811/railway",
        }),
      }),
    ).toThrow(/password matches the production\/application DATABASE_URL credentials/);

    // Railway's service defaults (root/railway) on the separate production
    // service are not the same database identity when host and password differ.
    expect(
      validateTestDatabaseUrl(APPROVED_REMOTE_URL, {
        env: remoteEnv({
          DATABASE_URL: "mysql://root:ProdPass!@prod-db.proxy.rlwy.net:24811/railway",
        }),
      }),
    ).toMatchObject({ mode: "railway-remote", host: "tokaido.proxy.rlwy.net", port: 36596 });
  });

  it("requires secure TLS and refuses attempts to disable or weaken it", () => {
    expect(() =>
      validateTestDatabaseUrl(APPROVED_REMOTE_URL, {
        env: remoteEnv({ TEST_DATABASE_SSL_CA: undefined }),
      }),
    ).toThrow(/TEST_DATABASE_SSL_CA is required/);

    expect(() =>
      validateTestDatabaseUrl(APPROVED_REMOTE_URL, {
        env: remoteEnv({ TEST_DATABASE_SSL_CA: "not-a-pem-certificate" }),
      }),
    ).toThrow(/TEST_DATABASE_SSL_CA must contain a PEM-encoded CA certificate/);

    for (const query of [
      "ssl-mode=DISABLED",
      "sslMode=false",
      "ssl=0",
      "tls=false",
      "sslmode=prefer",
      "ssl-mode=REQUIRED",
    ]) {
      expect(() =>
        validateTestDatabaseUrl(`${APPROVED_REMOTE_URL}?${query}`, { env: remoteEnv() }),
      ).toThrow(/TLS cannot be disabled or weakened/);
    }
  });

  it("never includes the remote password in validation errors", () => {
    try {
      validateTestDatabaseUrl(
        "mysql://root:super-secret-remote-password@prod-db.proxy.rlwy.net:24811/railway",
        { env: remoteEnv() },
      );
      throw new Error("expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(TestDatabaseSafetyError);
      expect((error as Error).message).not.toContain("super-secret-remote-password");
    }
  });

  it("prepares the remote test env with the test CA and overrides production values", () => {
    const env = remoteEnv({
      DATABASE_URL: "mysql://root:ProdPass!@prod-db.proxy.rlwy.net:24811/railway",
      DATABASE_SSL_CA: "-----BEGIN CERTIFICATE-----\nPRODUCTION-CA\n-----END CERTIFICATE-----",
      NODE_ENV: "production",
      BETTER_AUTH_SECRET: "production-secret-must-not-be-used-in-tests",
    });

    const target = prepareIsolatedTestDatabaseEnvironment({ env, loadEnvFile: false });

    expect(target.mode).toBe("railway-remote");
    expect(env.DATABASE_URL).toBe(APPROVED_REMOTE_URL);
    expect(env.NODE_ENV).toBe("test");
    expect(env.DATABASE_SSL_CA).toContain("TEST-ONLY-CA");
    expect(env.DATABASE_SSL_CA).not.toContain("PRODUCTION-CA");
    expect(env.BETTER_AUTH_SECRET).toBe("maison-etoile-test-only-secret-not-for-production");
    expect(assertActiveIsolatedTestDatabase(env)).toEqual(target);
  });

  it("blocks remote fixture/cleanup work when the active DATABASE_URL diverges", () => {
    expect(() =>
      assertActiveIsolatedTestDatabase({
        ...remoteEnv(),
        DATABASE_URL: "mysql://root:pw@prod-db.proxy.rlwy.net:24811/railway",
      }),
    ).toThrow(TestDatabaseSafetyError);

    expect(() =>
      assertActiveIsolatedTestDatabase({
        ...remoteEnv(),
        DATABASE_URL: "mysql://root:pw@tokaido.proxy.rlwy.net:36596/other_db",
      }),
    ).toThrow(TestDatabaseSafetyError);

    expect(() =>
      assertActiveIsolatedTestDatabase(remoteEnv()),
    ).toThrow(/DATABASE_URL is not set/);
  });
});

describe("live read-only connection identity verification", () => {
  const identity = {
    databaseName: "railway",
    currentUser: "root@%",
    sessionUser: "root@203.0.113.10",
  };
  const tlsStatus = [{ Variable_name: "Ssl_cipher", Value: "TLS_AES_256_GCM_SHA384" }];
  const activeRemoteEnv = { ...remoteEnv(), DATABASE_URL: APPROVED_REMOTE_URL };

  it("accepts a matching database, user and TLS cipher using read-only SQL", async () => {
    const queryable = fakeQueryable({ identityRows: [identity], sslRows: tlsStatus });
    const result = await verifyActiveTestDatabaseConnection(queryable, {
      env: activeRemoteEnv,
    });

    expect(result.database).toBe("railway");
    expect(result.sslCipher).toBe("TLS_AES_256_GCM_SHA384");
    expect(queryable.queries).toHaveLength(2);
    expect(queryable.queries[0]).toMatch(/^SELECT DATABASE\(\)/);
    expect(queryable.queries[1]).toMatch(/^SHOW SESSION STATUS/);
  });

  it("rejects a connected database mismatch before any operation", async () => {
    const queryable = fakeQueryable({
      identityRows: [{ ...identity, databaseName: "maison_etoile_test" }],
      sslRows: tlsStatus,
    });
    await expect(
      verifyActiveTestDatabaseConnection(queryable, { env: activeRemoteEnv }),
    ).rejects.toThrow(/connected database "maison_etoile_test"/);
  });

  it("rejects a connected MySQL user mismatch", async () => {
    const queryable = fakeQueryable({
      identityRows: [{ ...identity, currentUser: "admin@%" }],
      sslRows: tlsStatus,
    });
    await expect(
      verifyActiveTestDatabaseConnection(queryable, { env: activeRemoteEnv }),
    ).rejects.toThrow(/connected MySQL user "admin"/);
  });

  it("rejects a remote Railway connection without an active TLS cipher", async () => {
    const queryable = fakeQueryable({
      identityRows: [identity],
      sslRows: [{ Variable_name: "Ssl_cipher", Value: "" }],
    });
    await expect(
      verifyActiveTestDatabaseConnection(queryable, { env: activeRemoteEnv }),
    ).rejects.toThrow(/not using verified TLS/);
  });

  it("allows local test connections without TLS but still checks database and user", async () => {
    const localEnv = {
      TEST_DATABASE_URL: APPROVED_TEST_URL,
      DATABASE_URL: APPROVED_TEST_URL,
    };
    const queryable = fakeQueryable({
      identityRows: [
        {
          databaseName: "maison_etoile_test",
          currentUser: "maison_test@localhost",
          sessionUser: "maison_test@localhost",
        },
      ],
      sslRows: [],
    });
    await expect(
      verifyActiveTestDatabaseConnection(queryable, { env: localEnv }),
    ).resolves.toMatchObject({ database: "maison_etoile_test", sslCipher: null });
  });

  it("refuses to run read-only identity SQL if the active DB guard already fails", async () => {
    const queryable = fakeQueryable({ identityRows: [identity], sslRows: tlsStatus });
    await expect(
      verifyActiveTestDatabaseConnection(queryable, {
        env: {
          ...remoteEnv(),
          DATABASE_URL: "mysql://root:pw@prod-db.proxy.rlwy.net:24811/railway",
        },
      }),
    ).rejects.toThrow(TestDatabaseSafetyError);
    expect(queryable.queries).toHaveLength(0);
  });
});
