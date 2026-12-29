import { prisma } from './prisma';

export interface AuditParams {
  actorId: string;
  targetMemberId?: string | null;
  entity: string;
  entityId: string;
  action: 'create' | 'update' | 'archive' | 'override' | 'react' | 'cheer' | string;
  oldValue?: unknown;
  newValue?: unknown;
}

/**
 * Resolve a reliable actorId for audit trails and ProgressUpdate records.
 * Prevents unbound Admin sessions from impersonating target members or silently skipping audit logs.
 */
export async function resolveAuditActorId(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  client: any,
  sessionMemberId?: string | null,
  fallbackMemberId?: string | null
): Promise<string | null> {
  const db = client || prisma;
  if (sessionMemberId) {
    const existingSessionMember = await db.member.findUnique({
      where: { id: sessionMemberId },
      select: { id: true },
    });
    if (existingSessionMember?.id) return existingSessionMember.id;
    // Never attribute a stale explicit sessionMemberId to primaryAdmin
    return fallbackMemberId || null;
  }
  const primaryAdmin = await db.member.findFirst({
    where: { isAdmin: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  if (primaryAdmin?.id) return primaryAdmin.id;
  return fallbackMemberId || null;
}

/**
 * Write an immutable audit log entry.
 * Every progress update, profile edit, goal creation/update, or admin override
 * must call this function.
 */
export async function writeAuditLog(
  {
    actorId,
    targetMemberId = null,
    entity,
    entityId,
    action,
    oldValue = null,
    newValue = null,
  }: AuditParams,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tx?: any
) {
  const client = tx || prisma;
  try {
    return await client.auditLog.create({
      data: {
        actorId,
        targetMemberId,
        entity,
        entityId,
        action,
        oldValue: oldValue !== null && oldValue !== undefined ? JSON.stringify(oldValue) : null,
        newValue: newValue !== null && newValue !== undefined ? JSON.stringify(newValue) : null,
      },
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
    if (tx) throw error;
  }
}
