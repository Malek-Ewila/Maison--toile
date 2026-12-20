/** Detect MySQL duplicate-key errors through Drizzle's error wrapping. */
export function isDuplicateKeyError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    const candidate = current as {
      code?: string;
      errno?: number;
      message?: string;
      cause?: unknown;
    };
    if (
      candidate.code === "ER_DUP_ENTRY" ||
      candidate.errno === 1062 ||
      (typeof candidate.message === "string" && candidate.message.includes("Duplicate entry"))
    ) {
      return true;
    }
    current = candidate.cause;
  }
  return false;
}

/**
 * Extract the key name from a MySQL duplicate-entry message, e.g.
 * `Duplicate entry '...' for key 'room_occupancy.PRIMARY'`.
 */
export function duplicateKeyTarget(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    const candidate = current as { message?: string; cause?: unknown };
    if (typeof candidate.message === "string") {
      const match = /for key '([^']+)'/.exec(candidate.message);
      if (match) {
        return match[1];
      }
    }
    current = candidate.cause;
  }
  return null;
}
