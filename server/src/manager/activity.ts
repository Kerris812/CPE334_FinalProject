import { Prisma, type AccountAction, type PrismaClient } from '@prisma/client';
import { ApiError } from '../http/errors.js';
import { validId } from './input.js';
import { activityCursor, activityFilters } from './activity-filters.js';

/** Defensive output allowlist: extra historical JSON properties never reach clients. */
function safeSnapshot(value: Prisma.JsonValue) {
  if (value === null) return null;
  const invalid = () => new ApiError(500, 'INTERNAL_ERROR', 'An activity record could not be read.');
  if (typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const { displayName, email, role, isActive, deletedAt, queueIds } = value;
  if (typeof displayName !== 'string' || typeof email !== 'string' || typeof role !== 'string' || !['CUSTOMER', 'OPERATOR'].includes(role) ||
      typeof isActive !== 'boolean' || (deletedAt !== null && (typeof deletedAt !== 'string' || !Number.isFinite(Date.parse(deletedAt)))) ||
      !Array.isArray(queueIds) || !queueIds.every(validId)) throw invalid();
  return { displayName, email, role: role as 'CUSTOMER' | 'OPERATOR', isActive, deletedAt: deletedAt as string | null, queueIds: queueIds as string[] };
}
interface Row {
  id: string; action: AccountAction; occurredAt: Date; occurredAtExact: string;
  actorId: string; actorDisplayName: string; actorEmail: string;
  targetUserId: string; targetDisplayName: string; targetEmail: string;
  before: Prisma.JsonValue; after: Prisma.JsonValue;
}
export async function readActivity(db: PrismaClient, managerId: string, query: Record<string, unknown>, now: Date) {
  const { filters, filtersHash, cursor, limit } = activityFilters(query, managerId, now);
  return db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const rows = await tx.$queryRaw<Row[]>`
      SELECT id, action, occurred_at AS "occurredAt",
        to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAtExact",
        actor_id AS "actorId", actor_display_name AS "actorDisplayName", actor_email AS "actorEmail",
        target_user_id AS "targetUserId", target_display_name AS "targetDisplayName", target_email AS "targetEmail", "before", "after"
      FROM account_activities WHERE true
      ${filters.actorId ? Prisma.sql`AND actor_id = ${filters.actorId}::uuid` : Prisma.empty}
      ${filters.targetUserId ? Prisma.sql`AND target_user_id = ${filters.targetUserId}::uuid` : Prisma.empty}
      ${filters.action ? Prisma.sql`AND action = ${filters.action}::"AccountAction"` : Prisma.empty}
      ${filters.startInclusive ? Prisma.sql`AND occurred_at >= ${filters.startInclusive}::timestamptz AND occurred_at < ${filters.endExclusive}::timestamptz` : Prisma.empty}
      ${cursor ? Prisma.sql`AND (occurred_at,id) < (${cursor.lastAt}::timestamptz,${cursor.lastId}::uuid)` : Prisma.empty}
      ORDER BY occurred_at DESC,id DESC LIMIT ${limit + 1}`;
    const selected = rows.slice(0, limit);
    const hasMore = rows.length > limit; const last = selected.at(-1);
    return { asOf: now.toISOString(), filters, items: selected.map(row => {
      const after = safeSnapshot(row.after);
      if (!after) throw new ApiError(500, 'INTERNAL_ERROR', 'An activity record could not be read.');
      return { id: row.id, action: row.action, occurredAt: row.occurredAt,
        actor: { id: row.actorId, displayName: row.actorDisplayName, email: row.actorEmail },
        target: { id: row.targetUserId, displayName: row.targetDisplayName, email: row.targetEmail },
        before: safeSnapshot(row.before), after };
    }), page: { limit, hasMore, nextCursor: hasMore && last ? activityCursor(filtersHash, last.occurredAtExact, last.id) : null } };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
