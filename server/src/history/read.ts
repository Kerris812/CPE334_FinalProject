import { Prisma, type PrismaClient } from '@prisma/client';
import { encodeCursor, historyFilters, type Outcome } from './filters.js';

interface Row {
  id: string;
  displayNumber: string;
  queueCode: string;
  queueName: string;
  partySize: number;
  status: Outcome;
  joinedAt: Date;
  terminalAt: Date | null;
  joinedAtExact: string;
}

const terminalAt = Prisma.sql`CASE entry.status
  WHEN 'COMPLETED' THEN entry.completed_at
  WHEN 'CANCELLED' THEN entry.cancelled_at
  WHEN 'NO_SHOW' THEN entry.no_show_at
END`;

export async function readHistory(db: PrismaClient, customerId: string, query: Record<string, unknown>, now: Date) {
  const { filters, limit, cursor, filtersHash } = historyFilters(query, customerId, now);
  return db.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const rows = await tx.$queryRaw<Row[]>`
      SELECT entry.id, entry.display_number AS "displayNumber", queue.code AS "queueCode",
        queue.name AS "queueName", entry.party_size AS "partySize", entry.status,
        entry.joined_at AS "joinedAt", ${terminalAt} AS "terminalAt",
        to_char(entry.joined_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "joinedAtExact"
      FROM queue_entries AS entry
      JOIN queues AS queue ON queue.id = entry.queue_id
      WHERE entry.customer_id = ${customerId}::uuid
        AND entry.status IN ('COMPLETED', 'CANCELLED', 'NO_SHOW')
        ${filters.status ? Prisma.sql`AND entry.status = ${filters.status}::"EntryStatus"` : Prisma.empty}
        ${filters.startInclusive ? Prisma.sql`AND ${terminalAt} >= ${filters.startInclusive}::timestamptz
          AND ${terminalAt} < ${filters.endExclusive}::timestamptz` : Prisma.empty}
        ${cursor ? Prisma.sql`AND (entry.joined_at, entry.id) < (${cursor.lastAt}::timestamptz, ${cursor.lastId}::uuid)` : Prisma.empty}
      ORDER BY entry.joined_at DESC, entry.id DESC
      LIMIT ${limit + 1}`;
    const hasMore = rows.length > limit;
    const last = rows[limit - 1];
    return {
      asOf: now.toISOString(), filters,
      items: rows.slice(0, limit).map(({ id, displayNumber, queueCode, queueName, partySize, status, joinedAt, terminalAt }) =>
        ({ id, displayNumber, queueCode, queueName, partySize, status, joinedAt, terminalAt })),
      page: { limit, hasMore, nextCursor: hasMore ? encodeCursor(filtersHash, last.joinedAtExact, last.id) : null },
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
