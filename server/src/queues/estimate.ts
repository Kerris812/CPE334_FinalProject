import type { EntryStatus, QueueState } from '@prisma/client';

export interface QueuePositionEntry {
  queueId: string;
  sequence: bigint;
  status: EntryStatus;
}

export interface ServiceHistoryEntry {
  id: string;
  queueId: string;
  status: EntryStatus;
  servingAt: Date | null;
  completedAt: Date | null;
}

type CounterOccupancy =
  | { status: 'AVAILABLE' }
  | { status: 'CALLED'; calledAt: Date | null }
  | { status: 'SERVING'; servingAt: Date | null };

export interface WaitEstimateInput {
  asOf: Date;
  entry: QueuePositionEntry;
  queueState: QueueState;
  positionEntries: readonly QueuePositionEntry[];
  history: readonly ServiceHistoryEntry[];
  counter: (CounterOccupancy & { queueId: string }) | null;
}

export interface WaitEstimate {
  position: number | null;
  estimatedWaitMinutes: number | null;
}

const minuteMs = 60_000;
const fallbackDurationMs = 600_000;
const noShowIntervalMs = 300_000;
const minimumSamples = 5;
export const maximumServiceSamples = 20;

function averageServiceDuration(history: readonly ServiceHistoryEntry[], queueId: string, asOfMs: number): number {
  const samples: { id: string; completedMs: number; durationMs: number }[] = [];
  for (const entry of history) {
    if (entry.queueId !== queueId || entry.status !== 'COMPLETED' || !entry.completedAt || !entry.servingAt) continue;
    const completedMs = entry.completedAt.getTime();
    const durationMs = completedMs - entry.servingAt.getTime();
    if (completedMs <= asOfMs && durationMs > 0) samples.push({ id: entry.id, completedMs, durationMs });
  }
  if (samples.length < minimumSamples) return fallbackDurationMs;
  // Use a locale-independent ID comparison for ties at the sample cutoff.
  samples.sort((a, b) => b.completedMs - a.completedMs || Number(a.id > b.id) - Number(a.id < b.id));
  const recent = samples.slice(0, maximumServiceSamples);
  return recent.reduce((total, sample) => total + sample.durationMs, 0) / recent.length;
}

function elapsedMs(asOfMs: number, timestamp: Date | null): number {
  return timestamp ? Math.max(0, asOfMs - timestamp.getTime()) : 0;
}

function counterAvailability(counter: CounterOccupancy, asOfMs: number, durationMs: number): number {
  switch (counter.status) {
    case 'AVAILABLE':
      return 0;
    case 'SERVING':
      return Math.max(0, durationMs - elapsedMs(asOfMs, counter.servingAt));
    case 'CALLED':
      // Reaching the threshold only ends the grace period for this estimate.
      return durationMs + Math.max(0, noShowIntervalMs - elapsedMs(asOfMs, counter.calledAt));
  }
}

export function estimateWait({ asOf, entry, queueState, positionEntries, history, counter }: WaitEstimateInput): WaitEstimate {
  if (entry.status !== 'WAITING') return { position: null, estimatedWaitMinutes: null };

  let position = 1;
  for (const candidate of positionEntries) {
    if (candidate.queueId === entry.queueId && candidate.status === 'WAITING' && candidate.sequence < entry.sequence) position++;
  }
  if (queueState !== 'OPEN' || counter?.queueId !== entry.queueId) return { position, estimatedWaitMinutes: null };

  const asOfMs = asOf.getTime();
  const durationMs = averageServiceDuration(history, entry.queueId, asOfMs);
  const availabilityMs = counterAvailability(counter, asOfMs, durationMs);
  return {
    position,
    estimatedWaitMinutes: Math.ceil((availabilityMs + (position - 1) * durationMs) / minuteMs),
  };
}
