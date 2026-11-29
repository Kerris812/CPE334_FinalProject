import { requestData } from './api-client';
export interface QueueInfo { id: string; code: string; name: string; state: string }
export interface QueueEntry { id: string; displayNumber: string; partySize: number; status: string; joinedAt: string; queueCode?: string; counterId?: string | null; calledAt?: string | null; servingAt?: string | null; completedAt?: string | null; cancelledAt?: string | null; noShowAt?: string | null }
export interface CustomerEntry extends QueueEntry {
  position: number | null;
  estimatedWaitMinutes: number | null;
}

export interface DashboardCounter {
  id: string;
  code: string;
  name: string;
  eligibleQueueIds: string[];
  busy: boolean;
  occupant: { queueId: string; entryId: string } | null;
}

export type WaitingParty = Pick<QueueEntry, 'id' | 'displayNumber' | 'partySize' | 'status'>;

export interface DashboardQueue extends QueueInfo {
  waitingCount: number;
  waitingEntries: WaitingParty[];
  activeEntries: Omit<QueueEntry, 'joinedAt' | 'queueCode'>[];
  nextWaitingEstimatedWaitMinutes: number | null;
}

export interface OperatorDashboard {
  asOf: string;
  queues: DashboardQueue[];
  counters: DashboardCounter[];
}

export interface PublicBoard { queueCode: string; calledNumber: string | null; serviceState: 'CALLED' | 'SERVING' | null; waitingCount: number; activeEntries?: { displayNumber: string; counterLabel: string; serviceState: 'CALLED' | 'SERVING' }[] }
export { HttpError as QueueError } from './api-client';
export async function queueRequest<T>(path: string, body?: { partySize: number }): Promise<T> {
  return await requestData<T>(path, body) as T;
}
