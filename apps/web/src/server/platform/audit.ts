import { schema, type Executor } from '@masi/db';
import { currentRequest } from './request-scope';

export interface AuditEntry {
  actorId: string | null;
  /** Dotted verb, e.g. `staff.invited`, `phone.revealed`, `settings.updated`. */
  action: string;
  entityType: string;
  entityId?: string | null;
  /** One human sentence shown in the a-staff audit log. */
  summary: string;
  metadata?: Record<string, unknown>;
  /** Defaults to the current request's caller IP. */
  ip?: string | null;
}

/** Records a staff mutation or sensitive read, in the caller's transaction. */
export async function audit(executor: Executor, entry: AuditEntry): Promise<void> {
  await executor.insert(schema.auditLogs).values({
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    summary: entry.summary,
    metadata: entry.metadata ?? {},
    ip: entry.ip ?? currentRequest()?.ip ?? null,
  });
}
