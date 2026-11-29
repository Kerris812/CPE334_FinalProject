import { Prisma, type PrismaClient } from '@prisma/client';
import { counterForEstimate, estimateFromSnapshot } from '../queues/wait-snapshot.js';
import { entryDto, operationalSelect } from './service.js';

export async function readDashboard(db: PrismaClient, operatorId: string, now: () => Date) {
  return db.$transaction(async tx => {
    const assigned = await tx.queue.findMany({
      where: { assignments: { some: { operatorId } } },
      orderBy: { code: 'asc' },
      select: {
        id: true, code: true, name: true, state: true,
        counters: { orderBy: { code: 'asc' }, select: { id: true, code: true, name: true } },
        entries: {
          where: { status: { in: ['WAITING', 'CALLED', 'SERVING'] } },
          orderBy: { sequence: 'asc' },
          select: { ...operationalSelect, sequence: true },
        },
      },
    });
    const asOf = now();
    const counters = [];
    const queues = [];
    for (const { entries, counters: dedicated, ...queue } of assigned) {
      const waiting = entries.filter(entry => entry.status === 'WAITING');
      const active = entries.filter(entry => entry.status === 'CALLED' || entry.status === 'SERVING');
      const occupants = dedicated.map(counter => active.find(entry => entry.counterId === counter.id));
      for (const [index, counter] of dedicated.entries()) {
        const occupant = occupants[index];
        counters.push({
          ...counter, eligibleQueueIds: [queue.id], busy: !!occupant,
          occupant: occupant ? { queueId: queue.id, entryId: occupant.id } : null,
        });
      }

      const head = waiting[0];
      const headEstimate = head ? await estimateFromSnapshot(tx, {
        asOf, entry: { ...head, queueId: queue.id }, queueState: queue.state,
        positionEntries: [], counter: dedicated.length ? counterForEstimate(queue.id, occupants[0]) : null,
      }) : null;
      queues.push({
        ...queue,
        waitingCount: waiting.length,
        waitingEntries: waiting.map(({ id, displayNumber, partySize, status }) => ({ id, displayNumber, partySize, status })),
        activeEntries: active.map(entryDto),
        nextWaitingEstimatedWaitMinutes: headEstimate?.estimatedWaitMinutes ?? null,
      });
    }
    counters.sort((a, b) => Number(a.code > b.code) - Number(a.code < b.code));
    return { asOf, queues, counters };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
