import { describe, expect, it } from "vitest";
import {
  databaseConfigFromEnv,
  describeTlsMode,
  normalizeCaCertificate,
  parseDatabaseUrl,
  resolveDatabaseTls,
} from "@/db/config";

const PUBLIC_CA = "-----BEGIN CERTIFICATE-----\\nMIIBFAKECERTIFICATE\\n-----END CERTIFICATE-----";
const UNESCAPED_CA = "-----BEGIN CERTIFICATE-----\nMIIBFAKECERTIFICATE\n-----END CERTIFICATE-----";

describe("Railway-aware DATABASE_URL parsing", () => {
  it("extracts URL-encoded credentials, host, port and database", () => {
    const target = parseDatabaseUrl(
      "mysql://hotel_user:p%40ss%3Aword@ballast.proxy.rlwy.net:24811/railway",
    );

    expect(target).toEqual({
      host: "ballast.proxy.rlwy.net",
      port: 24811,
      user: "hotel_user",
      password: "p@ss:word",
      database: "railway",
      isLocal: false,
      isRailwayPrivate: false,
    });
  });

  it("recognizes Railway private internal hosts", () => {
    const target = parseDatabaseUrl("mysql://u:p@mysql.railway.internal:3306/railway");

    expect(target.isRailwayPrivate).toBe(true);
    expect(target.isLocal).toBe(false);
  });

  it("recognizes loopback development hosts and defaults to port 3306", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      const target = parseDatabaseUrl(`mysql://u:p@${host}/maison_etoile`);
      expect(target.isLocal, host).toBe(true);
      expect(target.port, host).toBe(3306);
    }
  });

  it("rejects non-mysql schemes, missing names and invalid ports", () => {
    expect(() => parseDatabaseUrl("")).toThrow(/DATABASE_URL is required/);
    expect(() => parseDatabaseUrl("postgres://u:p@host:5432/db")).toThrow(/mysql:\/\//);
    expect(() => parseDatabaseUrl("mysql://u:p@host:3306/")).toThrow(/database name/);
    expect(() => parseDatabaseUrl("mysql://u:p@host:0/db")).toThrow(/valid port/);
    expect(() => parseDatabaseUrl("mysql://u:p@host:70000/db")).toThrow(/DATABASE_URL/);
    expect(() => parseDatabaseUrl("mysql://u:p@/db")).toThrow(/DATABASE_URL/);
  });
});

describe("database transport and TLS policy", () => {
  it("keeps local development separate and refuses localhost in production", () => {
    const local = parseDatabaseUrl("mysql://u:p@127.0.0.1:3306/maison_etoile");

    expect(resolveDatabaseTls(local, { nodeEnv: "development" })).toEqual({
      allowPublicKeyRetrieval: true,
      tlsMode: "local",
    });
    expect(() => resolveDatabaseTls(local, { nodeEnv: "production" })).toThrow(
      /Refusing to use a local database host/,
    );
  });

  it("uses Railway's encrypted private network without a public TLS endpoint", () => {
    const target = parseDatabaseUrl("mysql://u:p@mysql.railway.internal:3306/railway");
    const tls = resolveDatabaseTls(target, { nodeEnv: "production" });

    expect(tls.tlsMode).toBe("railway-private");
    expect(tls.ssl).toBeUndefined();
    expect(tls.allowPublicKeyRetrieval).toBe(true);
  });

  it("requires verified TLS with a pinned CA for public Railway endpoints", () => {
    const target = parseDatabaseUrl("mysql://u:p@ballast.proxy.rlwy.net:24811/railway");
    const tls = resolveDatabaseTls(target, { ca: PUBLIC_CA, nodeEnv: "production" });

    expect(tls.tlsMode).toBe("verified-tls");
    expect(tls.allowPublicKeyRetrieval).toBe(false);
    expect(tls.ssl).toMatchObject({
      ca: UNESCAPED_CA,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
      verifyIdentity: false,
    });
    expect(tls.ssl?.rejectUnauthorized).not.toBe(false);
  });

  it("fails closed on public endpoints without a valid CA", () => {
    const target = parseDatabaseUrl("mysql://u:p@ballast.proxy.rlwy.net:24811/railway");

    expect(() => resolveDatabaseTls(target, {})).toThrow(/DATABASE_SSL_CA is required/);
    expect(() => resolveDatabaseTls(target, { ca: "not a certificate" })).toThrow(/PEM-encoded/);
  });

  it("normalizes escaped PEM newlines and treats blank values as absent", () => {
    expect(normalizeCaCertificate(undefined)).toBeUndefined();
    expect(normalizeCaCertificate("  ")).toBeUndefined();
    expect(normalizeCaCertificate(PUBLIC_CA)).toBe(UNESCAPED_CA);
  });

  it("builds connection config from environment values", () => {
    const config = databaseConfigFromEnv({
      DATABASE_URL: "mysql://u:p@ballast.proxy.rlwy.net:24811/railway",
      DATABASE_SSL_CA: PUBLIC_CA,
      NODE_ENV: "production",
    });

    expect(config.tlsMode).toBe("verified-tls");
    expect(config.database).toBe("railway");
    expect(config.ssl?.rejectUnauthorized).toBe(true);
  });

  it("describes each transport mode without exposing credentials", () => {
    expect(describeTlsMode("local")).toMatch(/local development/);
    expect(describeTlsMode("railway-private")).toMatch(/WireGuard/);
    expect(describeTlsMode("verified-tls")).toMatch(/pinned CA/);
  });
});
