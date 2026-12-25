import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import {
  auditLogs,
  cancellationRequests,
  payments,
  reservationNights,
  reservations,
  roomOccupancy,
} from "../src/db/schema";
import {
  describeTestDatabaseTarget,
  prepareIsolatedTestDatabaseEnvironment,
  validateLoopbackE2eBaseUrl,
  verifyActiveTestDatabaseConnection,
} from "./test-db/config";

// Never accept a deployed/Railway URL as the E2E target. The safe entry point
// (`npm run e2e:guest-flow`) starts its own local server on a loopback port
// with DATABASE_URL forced to the guarded test database and sets this marker.
const BASE = validateLoopbackE2eBaseUrl(process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100");
if (process.env.E2E_ISOLATED_TEST_SERVER !== "1") {
  throw new Error(
    "Refusing to run the E2E script directly. Use `npm run e2e:guest-flow`, which starts an isolated local server and test database.",
  );
}
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const DEBUG_PORT = 9333;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Json = Record<string, unknown>;
type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

class CdpClient {
  private ws!: WebSocket;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  async connect(url: string) {
    this.ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      this.ws.addEventListener("open", () => resolve(), { once: true });
      this.ws.addEventListener("error", () => reject(new Error("CDP websocket error")), {
        once: true,
      });
    });
    this.ws.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        result?: unknown;
        error?: { message: string };
      };
      if (typeof message.id === "number") {
        const entry = this.pending.get(message.id);
        if (!entry) return;
        this.pending.delete(message.id);
        if (message.error) {
          entry.reject(new Error(message.error.message));
        } else {
          entry.resolve(message.result);
        }
      }
    });
  }

  send<T = unknown>(method: string, params: Json = {}): Promise<T> {
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

class Page {
  constructor(private cdp: CdpClient) {}

  async evaluate<T = unknown>(expression: string): Promise<T> {
    const result = await this.cdp.send<{
      result?: { value?: T; description?: string };
      exceptionDetails?: { text: string; exception?: { description?: string } };
    }>("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        `Page evaluate failed: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`,
      );
    }
    return result.result?.value as T;
  }

  async url(): Promise<string> {
    return this.evaluate<string>("location.href");
  }

  async text(): Promise<string> {
    return this.evaluate<string>("document.body ? document.body.innerText : ''");
  }

  async navigate(url: string) {
    await this.cdp.send("Page.navigate", { url });
    await this.waitFor(
      `navigation to ${url}`,
      async () => {
        const state = await this.evaluate<{ href: string; ready: string }>(
          "({ href: location.href, ready: document.readyState })",
        );
        return state.href.startsWith(url.split("?")[0]) && state.ready === "complete";
      },
      20_000,
    );
    await sleep(900);
  }

  async reload() {
    await this.cdp.send("Page.reload", { ignoreCache: true });
    await sleep(400);
    await this.waitFor(
      "reload complete",
      async () =>
        (await this.evaluate<string>("document.readyState")) === "complete",
      20_000,
    );
    await sleep(900);
  }

  async waitFor(description: string, predicate: () => Promise<boolean>, timeoutMs = 20_000) {
    const started = Date.now();
    let lastError: unknown;
    while (Date.now() - started < timeoutMs) {
      try {
        if (await predicate()) return;
      } catch (error) {
        lastError = error;
      }
      await sleep(150);
    }
    let body = "";
    try {
      body = (await this.text()).slice(0, 1200);
    } catch {
      // ignore
    }
    throw new Error(
      `Timed out waiting for ${description}.${lastError ? ` Last error: ${String(lastError)}` : ""} URL=${await this.url().catch(() => "?")} Text=${body}`,
    );
  }

  async waitForText(needle: string, timeoutMs = 20_000) {
    await this.waitFor(
      `text "${needle}"`,
      async () => has(await this.text(), needle),
      timeoutMs,
    );
  }

  async waitForUrlPart(part: string, timeoutMs = 20_000) {
    await this.waitFor(`URL containing "${part}"`, async () => (await this.url()).includes(part), timeoutMs);
  }

  async setInput(name: string, value: string) {
    const result = await this.evaluate<string>(`(() => {
      const el = document.querySelector('input[name=${JSON.stringify(name)}], textarea[name=${JSON.stringify(name)}]');
      if (!el) throw new Error('Missing input: ' + ${JSON.stringify(name)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
      setter.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return el.value;
    })()`);
    if (result !== value) {
      throw new Error(`Setting input ${name} failed: got ${result}`);
    }
  }

  async clickRadio(name: string, value: string) {
    const checked = await this.evaluate<boolean>(`(() => {
      const el = document.querySelector('input[name=${JSON.stringify(name)}][value=${JSON.stringify(value)}]');
      if (!el) throw new Error('Missing radio');
      el.click();
      return el.checked;
    })()`);
    if (!checked) throw new Error(`Radio ${name}=${value} not checked`);
  }

  async submitForm(formFinder: string) {
    await this.evaluate(`(() => {
      const form = ${formFinder};
      if (!form) throw new Error('Form not found');
      const button = form.querySelector('button[type="submit"]');
      if (!button) throw new Error('Submit button not found');
      button.click();
      return true;
    })()`);
  }

  async cookies() {
    const result = await this.cdp.send<{
      cookies: Array<{
        name: string;
        value: string;
        domain: string;
        path: string;
        httpOnly: boolean;
        secure: boolean;
        sameSite: string;
      }>;
    }>("Network.getAllCookies");
    return result.cookies;
  }

  async deleteCookie(name: string) {
    const matching = (await this.cookies()).filter((cookie) => cookie.name === name);
    for (const cookie of matching) {
      await this.cdp.send("Network.deleteCookies", {
        name: cookie.name,
        domain: cookie.domain,
        path: cookie.path,
      });
    }
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

function has(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

async function waitForJson<T>(url: string, timeoutMs = 15_000): Promise<T> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return (await response.json()) as T;
    } catch {
      // retry
    }
    await sleep(200);
  }
  throw new Error(`Timed out fetching ${url}`);
}

const GUEST_FORM = "document.querySelector('form')";
const DEMO_FORM =
  "Array.from(document.querySelectorAll('form')).find(f => f.querySelector('input[name=\"scenario\"]'))";
const CANCEL_FORM =
  "Array.from(document.querySelectorAll('form')).find(f => f.querySelector('textarea[name=\"reason\"]'))";

async function main() {
  // Validate TEST_DATABASE_URL before importing the app's shared DB module or
  // opening any connection. This overrides DATABASE_URL for this process.
  const target = prepareIsolatedTestDatabaseEnvironment();
  const { db, pool } = await import("../src/db");
  try {
    // Read-only SQL identity/TLS check before the browser flow writes anything.
    await verifyActiveTestDatabaseConnection(pool);
    console.log(`E2E direct DB connection: ${describeTestDatabaseTarget(target)}`);
  } catch (error) {
    await pool.end();
    throw error;
  }

  const suffix = randomUUID().slice(0, 8);
  const guestName = `E2E Guest ${suffix}`;
  const guestEmail = `e2e-${suffix}@example.test`;
  const guestPhone = "+20 100 123 4567";
  const specialRequests = "E2E browser verification";
  const roomSlug = "jasmine-classic";
  const stayQuery = "checkIn=2099-06-10&checkOut=2099-06-12&guests=1";
  const createdReservationIds: string[] = [];
  let edge: ReturnType<typeof spawn> | null = null;
  let profileDir = "";
  let browserCdp: CdpClient | null = null;
  let pageCdp: CdpClient | null = null;

  try {
    profileDir = mkdtempSync(path.join(tmpdir(), "me-e2e-edge-"));
    edge = spawn(
      EDGE,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        `--remote-debugging-port=${DEBUG_PORT}`,
        `--user-data-dir=${profileDir}`,
        "--window-size=1440,1100",
        "about:blank",
      ],
      { stdio: "ignore" },
    );

    const version = await waitForJson<{ webSocketDebuggerUrl: string }>(
      `http://127.0.0.1:${DEBUG_PORT}/json/version`,
    );
    browserCdp = new CdpClient();
    await browserCdp.connect(version.webSocketDebuggerUrl);
    try {
      await browserCdp.send("Browser.grantPermissions", {
        origin: BASE,
        permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
      });
    } catch (error) {
      console.log("clipboard permission grant warning:", String(error));
    }

    const targets = await waitForJson<Array<{ type: string; webSocketDebuggerUrl: string }>>(
      `http://127.0.0.1:${DEBUG_PORT}/json/list`,
    );
    const target = targets.find((entry) => entry.type === "page");
    assert(target, "Edge page target");
    pageCdp = new CdpClient();
    await pageCdp.connect(target.webSocketDebuggerUrl);
    const page = new Page(pageCdp);
    await pageCdp.send("Page.enable");
    await pageCdp.send("Runtime.enable");
    await pageCdp.send("Network.enable");
    await pageCdp.send("Page.bringToFront");

    console.log("1. Home + storefront booking CTA");
    await page.navigate(`${BASE}/`);
    await page.waitForText("A quiet corner");
    const homeText = await page.text();
    assert(has(homeText, "Find your booking"), "home links to booking lookup");
    assert(has(homeText, "check availability"), "home offers stay search");
    assert(!has(homeText, "Checkout and payment arrive in the next chapter"), "outdated copy removed");

    const roomUrl = `${BASE}/rooms/${roomSlug}?${stayQuery}`;
    await page.navigate(roomUrl);
    await page.waitForText("Reserve these dates");
    const bookingHref = await page.evaluate<string>(
      `document.querySelector('a[href*="/book?"]')?.getAttribute('href') ?? ''`,
    );
    assert(
      bookingHref === `/rooms/${roomSlug}/book?${stayQuery}`,
      `room CTA preserves stay query (got ${bookingHref})`,
    );
    await page.evaluate("document.querySelector('a[href*=\"/book?\"]').click()");
    await page.waitForUrlPart(`/rooms/${roomSlug}/book`);
    await page.waitForText("Who is staying?");

    console.log("2. Booking form validation + hold creation");
    const bookText = await page.text();
    assert(has(bookText, "15-minute hold"), "book page states hold duration");
    assert(has(bookText, "Demo payment"), "book page labels demo payment");
    assert(has(bookText, "Jasmine Classic"), "book page shows room type");

    // Bypass HTML constraints only to verify server-side validation.
    await page.evaluate("document.querySelector('form').noValidate = true");
    await page.setInput("guestName", "");
    await page.setInput("guestEmail", "bad-email");
    await page.setInput("guestPhone", "x");
    await page.submitForm(GUEST_FORM);
    await page.waitForText("Please check the highlighted fields.");
    const validationText = await page.text();
    assert(has(validationText, "Enter the lead guest's full name."), "server name error shown");
    assert(has(validationText, "Enter a valid email address."), "server email error shown");
    assert(has(validationText, "Enter a phone number"), "server phone error shown");
    assert((await page.url()).includes("/book?"), "validation error stays on booking form");

    await page.setInput("guestName", guestName);
    await page.setInput("guestEmail", guestEmail);
    await page.setInput("guestPhone", guestPhone);
    await page.setInput("specialRequests", specialRequests);
    await page.evaluate("document.querySelector('form').noValidate = false");
    await page.submitForm(GUEST_FORM);
    await page.waitForUrlPart("/booking/ME-", 25_000);
    await page.waitForText("Your room is held.", 25_000);

    const bookingUrl = await page.url();
    const reference = decodeURIComponent(new URL(bookingUrl).pathname.split("/").pop()!);
    assert(/^ME-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/.test(reference), "valid reference in booking URL");
    console.log("   created hold:", reference);

    const [createdRow] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.reference, reference));
    assert(createdRow, "reservation row created");
    createdReservationIds.push(createdRow.id);
    const originalHoldExpiresAt = createdRow.holdExpiresAt!.getTime();
    assert(
      originalHoldExpiresAt - createdRow.createdAt.getTime() === 15 * 60_000,
      "15-minute hold from kernel",
    );

    const bookingText = await page.text();
    for (const needle of [
      reference,
      "Awaiting payment",
      "Demo checkout",
      "No card details",
      "Deposit due now",
      "25%",
      "Jasmine Classic",
      guestName,
      guestEmail,
      specialRequests,
      "10–12 Jun 2099",
      "Your room is held",
      "Hold expires at",
      "Submit cancellation request",
    ]) {
      assert(has(bookingText, needle), `booking page shows "${needle}"`);
    }
    const timerText = await page.evaluate<string>(
      "document.querySelector('[role=\"timer\"]')?.textContent ?? ''",
    );
    assert(/^\d{2}:\d{2}$/.test(timerText), `countdown rendered (got ${timerText})`);
    const deadlineLabel = await page.evaluate<string>(
      "Array.from(document.querySelectorAll('p')).find(p => p.textContent?.startsWith('Hold expires at'))?.textContent ?? ''",
    );
    assert(deadlineLabel.length > 20, "hold deadline label rendered");

    const cookies = await page.cookies();
    const guestCookie = cookies.find((cookie) => cookie.name === "me_guest_access");
    assert(guestCookie, "guest access cookie set");
    assert(guestCookie.httpOnly, "guest cookie HttpOnly");
    assert(guestCookie.sameSite === "Lax", `guest cookie SameSite Lax (got ${guestCookie.sameSite})`);
    assert(guestCookie.path === "/", "guest cookie path /");
    assert(!(await page.evaluate<string>("document.cookie")).includes("me_guest_access"), "guest cookie hidden from JS");

    console.log("3. Reload does not extend hold");
    await page.reload();
    await page.waitForText("Your room is held.");
    const deadlineAfterReload = await page.evaluate<string>(
      "Array.from(document.querySelectorAll('p')).find(p => p.textContent?.startsWith('Hold expires at'))?.textContent ?? ''",
    );
    assert(deadlineAfterReload === deadlineLabel, "hold deadline label unchanged after reload");
    const [reloadedRow] = await db
      .select({ holdExpiresAt: reservations.holdExpiresAt })
      .from(reservations)
      .where(eq(reservations.id, createdRow.id));
    assert(reloadedRow?.holdExpiresAt?.getTime() === originalHoldExpiresAt, "hold expiry unchanged in DB after reload");

    console.log("4. Demo payment decline, pending, provider error, success");
    await page.clickRadio("scenario", "fail");
    await page.submitForm(DEMO_FORM);
    await page.waitForText("Demo payment was declined.");
    let paymentText = await page.text();
    assert(has(paymentText, "Last demo payment attempt: Declined"), "failed attempt recorded in view");
    assert((await page.url()).includes(`/booking/${reference}`), "decline stays on booking page");
    assert(has(paymentText, "Awaiting payment"), "decline does not confirm");

    await page.clickRadio("scenario", "pending");
    await page.submitForm(DEMO_FORM);
    await page.waitForText("Your demo payment is pending");
    paymentText = await page.text();
    assert(has(paymentText, "Awaiting payment"), "pending does not confirm");
    assert(has(paymentText, "Last demo payment attempt: Pending"), "pending attempt shown");

    await page.clickRadio("scenario", "error");
    await page.submitForm(DEMO_FORM);
    await page.waitForText("could not complete the payment");
    paymentText = await page.text();
    assert(has(paymentText, "Awaiting payment"), "provider error does not confirm");
    assert(has(paymentText, "Last demo payment attempt: Exception recorded"), "exception attempt shown");

    await page.clickRadio("scenario", "succeed");
    await page.submitForm(DEMO_FORM);
    await page.waitForUrlPart(`/booking/${reference}/confirmation`, 25_000);
    await page.waitForText("Your stay is confirmed.", 25_000);

    const confirmationText = await page.text();
    for (const needle of [
      reference,
      "Confirmed",
      "Jasmine Classic",
      "Room 101",
      guestName,
      guestEmail,
      "Demo deposit paid (25%)",
      "Total stay",
      "Copy reference",
      "Demo payment only",
    ]) {
      assert(has(confirmationText, needle), `confirmation page shows "${needle}"`);
    }

    await page.evaluate("Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes('Copy reference')).click()");
    await page.waitFor("copy button confirmation", async () => {
      const label = await page.evaluate<string>(
        "Array.from(document.querySelectorAll('button')).find(b => b.getAttribute('aria-label')?.startsWith('Copy reservation reference'))?.textContent ?? ''",
      );
      return label.includes("Copied");
    }, 5_000);
    try {
      const clipboard = await page.evaluate<string>("navigator.clipboard.readText()");
      assert(clipboard === reference, `clipboard contains reference (got ${clipboard})`);
      console.log("   clipboard copy verified");
    } catch (error) {
      console.log("   clipboard read not available in headless; copy button state verified:", String(error));
    }

    console.log("5. Cancellation request remains a request only");
    const requiredBlocked = await page.evaluate<boolean>(`(() => {
      const form = ${CANCEL_FORM};
      if (!form) throw new Error('cancellation form missing');
      return !form.checkValidity();
    })()`);
    assert(requiredBlocked, "empty cancellation reason fails browser required validation");
    await page.submitForm(CANCEL_FORM);
    await sleep(400);
    assert(!has(await page.text(), "Your request has been received."), "empty reason did not submit");

    await page.setInput("reason", "  E2E travel plans changed  ");
    await page.submitForm(CANCEL_FORM);
    await page.waitForText("Your request has been received.", 20_000);
    const afterCancelText = await page.text();
    assert(has(afterCancelText, "Confirmed"), "cancellation request leaves reservation confirmed");
    assert(has(afterCancelText, "Your room remains reserved while the request is reviewed."), "pending request copy shown");
    assert(has(afterCancelText, "E2E travel plans changed"), "submitted reason shown");
    assert(
      !(await page.evaluate<boolean>(`Boolean(${CANCEL_FORM})`)),
      "cancellation form removed while request awaits review",
    );

    const [afterCancelRow] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, createdRow.id));
    assert(afterCancelRow?.status === "confirmed", "reservation still confirmed in DB");
    assert(afterCancelRow.cancelledAt === null, "reservation cancelledAt still null");
    const occupancyRows = await db
      .select()
      .from(roomOccupancy)
      .where(eq(roomOccupancy.reservationId, createdRow.id));
    assert(occupancyRows.length === 2, `occupancy still held (got ${occupancyRows.length})`);
    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.reservationId, createdRow.id));
    assert(
      paymentRows.map((row) => row.status).sort().join(",") === "exception,failed,pending,succeeded",
      `payment rows recorded (got ${paymentRows.map((row) => row.status).join(",")})`,
    );
    const cancellationRows = await db
      .select()
      .from(cancellationRequests)
      .where(eq(cancellationRequests.reservationId, createdRow.id));
    assert(cancellationRows.length === 1 && cancellationRows[0].status === "submitted" && cancellationRows[0].guestReason === "E2E travel plans changed", "single submitted cancellation request");

    console.log("6. Private gate + lookup");
    await page.deleteCookie("me_guest_access");
    await page.navigate(`${BASE}/booking/${reference}`);
    await page.waitForText("Verify to view this booking.");
    const gateText = await page.text();
    assert(!has(gateText, guestEmail), "gate does not reveal guest email");
    assert(!has(gateText, guestName), "gate does not reveal guest name");
    assert(!has(gateText, "Jasmine Classic"), "gate does not reveal room details");
    assert(has(gateText, `/lookup?reference=${reference}`) || has(gateText, "Verify with reference"), "gate links to lookup");

    await page.navigate(`${BASE}/lookup?reference=${reference}`);
    await page.waitForText("Find your booking.");
    const prefilled = await page.evaluate<string>(
      "document.querySelector('input[name=\"reference\"]')?.value ?? ''",
    );
    assert(prefilled === reference, "lookup prefills reference");
    await page.setInput("email", "wrong-guest@example.test");
    await page.submitForm(GUEST_FORM);
    await page.waitForText("couldn't find a reservation matching");
    const lookupFailText = await page.text();
    assert((await page.url()).includes("/lookup"), "failed lookup stays on lookup page");
    assert(!has(lookupFailText, guestName), "failed lookup reveals no guest");
    assert(!has(lookupFailText, guestEmail), "failed lookup reveals no guest email");

    await page.setInput("email", guestEmail.toUpperCase());
    await page.submitForm(GUEST_FORM);
    await page.waitForUrlPart(`/booking/${reference}/confirmation`, 25_000);
    await page.waitForText("Your stay is confirmed.", 25_000);
    const restoredCookie = (await page.cookies()).find((cookie) => cookie.name === "me_guest_access");
    assert(restoredCookie, "lookup restored guest access cookie");

    console.log("7. Mobile viewport has no horizontal overflow");
    await pageCdp.send("Emulation.setDeviceMetricsOverride", {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    for (const mobileUrl of [
      `${BASE}/booking/${reference}/confirmation`,
      `${BASE}/lookup?reference=${reference}`,
      `${BASE}/`,
    ]) {
      await page.navigate(mobileUrl);
      const overflow = await page.evaluate<{ scrollWidth: number; innerWidth: number }>(
        "({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })",
      );
      assert(
        overflow.scrollWidth <= overflow.innerWidth + 1,
        `no horizontal overflow on ${mobileUrl} (scroll ${overflow.scrollWidth}, viewport ${overflow.innerWidth})`,
      );
    }
    await pageCdp.send("Emulation.clearDeviceMetricsOverride");

    console.log("8. Expired hold view");
    await page.navigate(`${BASE}/rooms/${roomSlug}/book?checkIn=2099-07-10&checkOut=2099-07-12&guests=1`);
    await page.waitForText("Who is staying?");
    await page.setInput("guestName", `E2E Expiry ${suffix}`);
    await page.setInput("guestEmail", `expiry-${suffix}@example.test`);
    await page.setInput("guestPhone", guestPhone);
    await page.submitForm(GUEST_FORM);
    await page.waitForUrlPart("/booking/ME-", 25_000);
    await page.waitForText("Your room is held.", 25_000);
    const expiryReference = decodeURIComponent(new URL(await page.url()).pathname.split("/").pop()!);
    const [expiryRow] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.reference, expiryReference));
    assert(expiryRow, "second hold created");
    createdReservationIds.push(expiryRow.id);
    await db
      .update(reservations)
      .set({ holdExpiresAt: new Date(Date.now() - 60_000), updatedAt: new Date() })
      .where(eq(reservations.id, expiryRow.id));
    await page.reload();
    await page.waitForText("This hold has ended.", 25_000);
    const expiredText = await page.text();
    assert(has(expiredText, "Expired"), "expired status shown");
    assert(has(expiredText, "no payment was taken"), "expired copy explains no payment");
    assert(
      !(await page.evaluate<boolean>(`Boolean(${DEMO_FORM})`)),
      "checkout form hidden on expired hold",
    );
    const [expiredAfter] = await db
      .select()
      .from(reservations)
      .where(eq(reservations.id, expiryRow.id));
    assert(expiredAfter?.status === "expired", "expired status persisted after lazy sweep");
    assert(
      (await db.select().from(roomOccupancy).where(eq(roomOccupancy.reservationId, expiryRow.id))).length === 0,
      "expired hold released occupancy",
    );

    console.log("\nE2E OK");
    console.log(
      JSON.stringify(
        {
          reference,
          expiredReference: expiryReference,
          paymentStatuses: paymentRows.map((row) => row.status),
          cancellationStatus: cancellationRows[0].status,
        },
        null,
        2,
      ),
    );
  } finally {
    // Clean up only the reservations created by this verification run, and
    // only after re-checking that the active connection is still the approved
    // isolated test database.
    if (createdReservationIds.length > 0) {
      try {
        // Re-verify live connection identity (database, user, TLS) with
        // read-only SQL before deleting any E2E rows.
        await verifyActiveTestDatabaseConnection(pool);
        for (const reservationId of createdReservationIds) {
          try {
            await db.delete(cancellationRequests).where(eq(cancellationRequests.reservationId, reservationId));
            await db.delete(payments).where(eq(payments.reservationId, reservationId));
            await db.delete(reservationNights).where(eq(reservationNights.reservationId, reservationId));
            await db.delete(roomOccupancy).where(eq(roomOccupancy.reservationId, reservationId));
            await db.delete(auditLogs).where(eq(auditLogs.reservationId, reservationId));
            await db.delete(reservations).where(eq(reservations.id, reservationId));
          } catch (error) {
            console.error("Cleanup warning for reservation", reservationId, error);
          }
        }
        const remaining = await db
          .select({ id: reservations.id })
          .from(reservations)
          .where(inArray(reservations.id, createdReservationIds));
        console.log("cleanup remaining reservations:", remaining.length);
      } catch (error) {
        console.error("Test database guard blocked E2E cleanup:", error);
      }
    }
    pageCdp?.close();
    browserCdp?.close();
    if (edge && edge.pid) {
      try {
        spawn("taskkill", ["/PID", String(edge.pid), "/T", "/F"], { stdio: "ignore" });
      } catch {
        // ignore
      }
    }
    await sleep(500);
    if (profileDir) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
    await pool.end();
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    setTimeout(() => process.exit(), 500);
  });
