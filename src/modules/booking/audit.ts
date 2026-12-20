import type { DbExecutor } from "@/db/executor";
import { auditLogs } from "@/db/schema";

export type AuditActor =
  | { type: "guest" }
  | { type: "system" }
  | { type: "staff"; userId: string };

export type AuditLogInput = {
  actor: AuditActor;
  action: string;
  entityType: string;
  entityId?: string | null;
  reservationId?: string | null;
  summary?: string | null;
  metadata?: Record<string, unknown> | null;
  at: Date;
};

/**
 * Append-only activity row. Must be called inside the same transaction as the
 * mutation it describes.
 */
export async function writeAuditLog(executor: DbExecutor, input: AuditLogInput): Promise<void> {
  if (input.actor.type === "staff" && !input.actor.userId) {
    throw new Error("Staff audit rows require an actor user id.");
  }

  await executor.insert(auditLogs).values({
    id: crypto.randomUUID(),
    actorType: input.actor.type,
    actorUserId: input.actor.type === "staff" ? input.actor.userId : null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    reservationId: input.reservationId ?? null,
    summary: input.summary ?? null,
    metadata: input.metadata ?? null,
    createdAt: input.at,
  });
}
