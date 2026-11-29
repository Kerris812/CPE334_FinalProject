import type { DashboardQueue, OperatorDashboard, QueueInfo } from '../src/queue-api';

export function dashboardQueue(queue: QueueInfo, waitingEntries: DashboardQueue['waitingEntries'] = [], activeEntries: DashboardQueue['activeEntries'] = []): DashboardQueue {
  return { ...queue, waitingEntries, activeEntries, waitingCount: waitingEntries.length, nextWaitingEstimatedWaitMinutes: waitingEntries.length ? 0 : null };
}

export function dashboardSnapshot(queues: DashboardQueue[], asOf = new Date().toISOString()): OperatorDashboard {
  return {
    asOf,
    queues,
    counters: queues.map(queue => {
      const active = queue.activeEntries[0];
      return {
        id: `counter-${queue.code.toLowerCase()}`, code: queue.code, name: `Counter ${queue.code}`, eligibleQueueIds: [queue.id],
        busy: !!active, occupant: active ? { queueId: queue.id, entryId: active.id } : null,
      };
    }),
  };
}
