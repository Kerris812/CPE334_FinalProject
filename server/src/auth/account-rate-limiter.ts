import { createHmac } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

const MAX_ATTEMPTS = 5;
const CLEANUP_BATCH_SIZE = 100;

export function createAccountRateLimiter(db: PrismaClient, secret: Buffer) {
  // Each operation supplies a distinct scope and a stable, normalized subject.
  return async (scope: string, subject: string): Promise<number | null> => {
    const keyHash = createHmac('sha256', secret).update(JSON.stringify([scope, subject])).digest('hex');

    // One database timestamp controls expiry, admission and the retry header.
    const [decision] = await db.$queryRaw<{ retryAfter: number | null }[]>`
      WITH clock AS (
        SELECT pg_catalog.statement_timestamp() AS observed_at
      ), current_window AS (
        SELECT observed_at,
          date_bin(INTERVAL '15 minutes', observed_at, TIMESTAMPTZ '1970-01-01 00:00:00+00') AS window_start
        FROM clock
      ), expired AS (
        SELECT key_hash, window_start
        FROM account_rate_buckets
        WHERE window_start < (SELECT observed_at - INTERVAL '24 hours' FROM current_window)
        ORDER BY window_start
        LIMIT ${CLEANUP_BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      ), cleanup AS (
        DELETE FROM account_rate_buckets AS bucket
        USING expired
        WHERE bucket.key_hash = expired.key_hash AND bucket.window_start = expired.window_start
      ), admission AS (
        INSERT INTO account_rate_buckets (key_hash, window_start, count)
        SELECT ${keyHash}, window_start, 1 FROM current_window
        ON CONFLICT (key_hash, window_start) DO UPDATE
          SET count = account_rate_buckets.count + 1
          WHERE account_rate_buckets.count < ${MAX_ATTEMPTS}
        RETURNING count
      )
      SELECT CASE WHEN EXISTS (SELECT 1 FROM admission) THEN NULL
        ELSE ceil(extract(epoch FROM window_start + INTERVAL '15 minutes' - observed_at))::int
      END AS "retryAfter"
      FROM current_window
    `;

    return decision.retryAfter;
  };
}

export function configuredAccountRateLimiter(db: PrismaClient, env: NodeJS.ProcessEnv = process.env) {
  const secret = env.ACCOUNT_RATE_SECRET ?? '';
  if (!/^[0-9a-f]{64}$/i.test(secret)) return undefined;
  return createAccountRateLimiter(db, Buffer.from(secret, 'hex'));
}
