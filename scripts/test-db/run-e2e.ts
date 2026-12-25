import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import {
  describeTestDatabaseTarget,
  prepareIsolatedTestDatabaseEnvironment,
} from "./config";

/**
 * Safe E2E entry point.
 *
 * Starts a private local Next.js dev server with DATABASE_URL forced to the
 * guarded TEST_DATABASE_URL, then runs the guest E2E script on a random
 * loopback port. This prevents the browser flow from writing to whatever
 * database happens to be running on a developer's usual port.
 */

function getFreeLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate a loopback port for the E2E server."));
        return;
      }
      const { port } = address;
      server.close((error) => {
        if (error) reject(error);
        else resolve(port);
      });
    });
  });
}

function runTsxScript(
  scriptRelativePath: string,
  env: NodeJS.ProcessEnv,
  stdio: "inherit",
): Promise<number | null> {
  return new Promise((resolve, reject) => {
    const tsxCli = path.resolve(process.cwd(), "node_modules/tsx/dist/cli.mjs");
    const scriptPath = path.resolve(process.cwd(), scriptRelativePath);
    const child = spawn(process.execPath, [tsxCli, scriptPath], {
      cwd: process.cwd(),
      env,
      stdio,
    });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code));
  });
}

async function waitForServer(baseUrl: string, server: ChildProcess): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < 120_000) {
    if (server.exitCode !== null) {
      throw new Error(`E2E test server exited early with code ${server.exitCode}.`);
    }
    try {
      const response = await fetch(baseUrl, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // Server still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("Timed out waiting for the isolated E2E test server.");
}

function stopChild(child: ChildProcess): Promise<void> {
  if (!child.pid || child.exitCode !== null) return Promise.resolve();

  return new Promise((resolve) => {
    const done = () => resolve();
    child.once("exit", done);

    if (process.platform === "win32") {
      const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
      });
      killer.once("error", () => {
        child.kill();
        resolve();
      });
      killer.once("exit", () => resolve());
      return;
    }

    child.kill("SIGTERM");
    setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
      resolve();
    }, 5000).unref();
  });
}

async function main(): Promise<number> {
  const target = prepareIsolatedTestDatabaseEnvironment();
  console.log(`E2E test database: ${describeTestDatabaseTarget(target)}`);

  const port = await getFreeLoopbackPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const nextBin = path.resolve(process.cwd(), "node_modules/next/dist/bin/next");

  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "development",
    DATABASE_URL: target.url,
    NEXT_PUBLIC_APP_URL: baseUrl,
    NEXT_PUBLIC_STAFF_URL: `http://staff.localhost:${port}`,
    BETTER_AUTH_URL: baseUrl,
  };

  const server = spawn(process.execPath, [nextBin, "dev", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: process.cwd(),
    env: serverEnv,
    stdio: "inherit",
  });

  try {
    await waitForServer(baseUrl, server);
    console.log(`E2E server ready at ${baseUrl}`);

    const e2eEnv: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: "test",
      DATABASE_URL: target.url,
      TEST_DATABASE_URL: target.url,
      E2E_BASE_URL: baseUrl,
      E2E_ISOLATED_TEST_SERVER: "1",
    };

    const exitCode = await runTsxScript("scripts/e2e-guest-flow.ts", e2eEnv, "inherit");
    return exitCode ?? 1;
  } finally {
    await stopChild(server);
  }
}

main()
  .then((code) => {
    if (code !== 0) process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Isolated E2E run failed.");
    process.exitCode = 1;
  });
