import type { EntryStatus, Prisma } from '@prisma/client';
import { estimateWait, maximumServiceSamples, type ServiceHistoryEntry, type WaitEstimateInput } from './estimate.js';

type ActiveEntry = { status: EntryStatus; calledAt: Date | null; servingAt: Date | null };

export function counterForEstimate(queueId: string, occupant?: ActiveEntry): NonNullable<WaitEstimateInput['counter']> {
  if (occupant?.status === 'CALLED') return { queueId, status: 'CALLED', calledAt: occupant.calledAt };
  if (occupant?.status === 'SERVING') return { queueId, status: 'SERVING', servingAt: occupant.servingAt };
  return { queueId, status: 'AVAILABLE' };
}

export async function estimateFromSnapshot(tx: Prisma.TransactionClient, input: Omit<WaitEstimateInput, 'history'>) {
  const { entry, queueState, counter, asOf } = input;
  // Filter before limiting so invalid records never displace a usable sample.
  const history = entry.status === 'WAITING' && queueState === 'OPEN' && counter?.queueId === entry.queueId
    ? await tx.$queryRaw<ServiceHistoryEntry[]>`
        SELECT id, queue_id AS "queueId", status,
               serving_at AS "servingAt", completed_at AS "completedAt"
        FROM queue_entries
        WHERE queue_id = ${entry.queueId}::uuid
          AND status = 'COMPLETED'
          AND completed_at <= ${asOf}
          AND date_trunc('milliseconds', completed_at) > date_trunc('milliseconds', serving_at)
        ORDER BY completed_at DESC, id ASC
        LIMIT ${maximumServiceSamples}
      `
    : [];
  return estimateWait({ ...input, history });
}
