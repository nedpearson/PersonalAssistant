import { db } from "@workspace/db";
import { auditLogsTable } from "@workspace/db/schema";

interface AuditParams {
  userId?: string | null;
  action: string;
  objectType?: string;
  objectId?: string;
  ip?: string;
  userAgent?: string;
  diff?: Record<string, unknown>;
  source?: "web" | "mobile" | "siri" | "ai" | "google" | "doordash" | "system";
}

export const auditLogService = {
  async log(params: AuditParams): Promise<void> {
    try {
      await db.insert(auditLogsTable).values({
        userId: params.userId ?? null,
        action: params.action,
        objectType: params.objectType,
        objectId: params.objectId as `${string}-${string}-${string}-${string}-${string}` | undefined,
        ip: params.ip,
        userAgent: params.userAgent,
        diff: params.diff,
        source: params.source ?? "system",
        actorType: params.userId ? "user" : "system",
      });
    } catch {
      // Never throw — audit failures must not crash the caller
    }
  },
};
