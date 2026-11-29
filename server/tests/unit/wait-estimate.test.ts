import { expect, test } from 'vitest';
import { estimateWait, type ServiceHistoryEntry, type WaitEstimateInput } from '../../src/queues/estimate.js';

const asOf = new Date('2026-11-29T10:00:00Z');
const minute = 60_000;
const before = (ms: number) => new Date(asOf.getTime() - ms);
const available = { queueId: 'R', status: 'AVAILABLE' } as const;
const base: WaitEstimateInput = {
  asOf,
  entry: { queueId: 'R', status: 'WAITING', sequence: 12n },
  queueState: 'OPEN',
  counter: available,
  positionEntries: [],
  history: [],
};
const earlier = { ...base.entry, sequence: 3n };

function sample(id: string, duration: number, completedAt = before(minute)): ServiceHistoryEntry {
  return { id, queueId: 'R', status: 'COMPLETED', completedAt, servingAt: new Date(completedAt.getTime() - duration) };
}

test('S2-TEST-21: free head waits zero and the third waiter takes two fallback cycles', () => {
  expect(estimateWait(base)).toEqual({ position: 1, estimatedWaitMinutes: 0 });
  expect(estimateWait({
    ...base,
    positionEntries: [base.entry, { ...earlier, sequence: 13n }, earlier, { ...earlier, sequence: 1n },
      { ...earlier, queueId: 'S' }, { ...earlier, status: 'CANCELLED' }, { ...earlier, status: 'CALLED' },
      { ...earlier, status: 'SERVING' }, { ...earlier, status: 'COMPLETED' }],
  })).toEqual({ position: 3, estimatedWaitMinutes: 20 });
});

test('S2-TEST-21: four valid completions fall back and five valid eight-minute samples give sixteen minutes', () => {
  const valid = Array.from({ length: 4 }, (_, i) => sample(String(i), 8 * minute));
  const invalid = [
    sample('zero', 0), sample('negative', -minute), sample('future', 8 * minute, before(-1)),
    { ...sample('foreign', 8 * minute), queueId: 'S' },
    { ...sample('no-show', 8 * minute), status: 'NO_SHOW' as const },
    { ...sample('no-start', 8 * minute), servingAt: null },
    { ...sample('no-end', 8 * minute), completedAt: null },
  ];
  const input = { ...base, positionEntries: [earlier, { ...earlier, sequence: 5n }] };
  expect(estimateWait({ ...input, history: [...invalid, ...valid] })).toEqual({ position: 3, estimatedWaitMinutes: 20 });
  expect(estimateWait({ ...input, history: [...invalid, ...valid, sample('as-of', 8 * minute, asOf)] }))
    .toEqual({ position: 3, estimatedWaitMinutes: 16 });
});

test('S2-TEST-21: history is validated before the latest-twenty cap and equal completion times sort by ascending ID', () => {
  const recent = Array.from({ length: 19 }, (_, i) => sample(String(i), 8 * minute, before((i + 1) * minute)));
  const cutoff = before(25 * minute);
  const history = Object.freeze([sample('zz', 100 * minute, cutoff), ...recent.reverse(), sample('aa', 9 * minute, cutoff), sample('invalid-latest', 0, asOf)]);
  expect(estimateWait({ ...base, history, positionEntries: [earlier] })).toEqual({ position: 2, estimatedWaitMinutes: 9 });
});

test('S2-TEST-21: averages durations and rounds only after adding availability and predecessor cycles', () => {
  const history = [8, 8, 8, 8, 10].map((duration, i) => sample(String(i), duration * minute));
  expect(estimateWait({
    ...base, history, positionEntries: [earlier], counter: { queueId: 'R', status: 'SERVING', servingAt: before(minute) },
  })).toEqual({ position: 2, estimatedWaitMinutes: 16 });
});

test.each([
  ['SERVING', 4 * minute, 6], ['SERVING', 11 * minute, 0], ['SERVING', -1, 10], ['SERVING', null, 10],
  ['CALLED', 2 * minute, 13], ['CALLED', 299_999, 11], ['CALLED', 300_000, 10], ['CALLED', 300_001, 10],
  ['CALLED', -1, 15], ['CALLED', null, 15],
] as const)('S2-TEST-22: %s with elapsed %s ms yields %i minutes', (status, elapsed, eta) => {
  const timestamp = elapsed === null ? null : before(elapsed);
  const counter = status === 'CALLED'
    ? { queueId: 'R', status, calledAt: timestamp }
    : { queueId: 'R', status, servingAt: timestamp };
  expect(estimateWait({ ...base, counter })).toEqual({ position: 1, estimatedWaitMinutes: eta });
});

test('S2-TEST-22: dedicated queues estimate independently when both counters are occupied', () => {
  const r = { ...base, counter: { queueId: 'R', status: 'SERVING', servingAt: before(4 * minute) } } as const;
  const s = {
    ...base, entry: { ...base.entry, queueId: 'S' },
    counter: { queueId: 'S', status: 'CALLED', calledAt: before(2 * minute) },
  } as const;
  expect(estimateWait(r)).toEqual({ position: 1, estimatedWaitMinutes: 6 });
  expect(estimateWait(s)).toEqual({ position: 1, estimatedWaitMinutes: 13 });
  expect(estimateWait({ ...r, counter: available, positionEntries: [s.entry] })).toEqual({ position: 1, estimatedWaitMinutes: 0 });
});

test('S2-TEST-22: the supplied as-of timestamp changes the estimate without clearing a CALLED counter', () => {
  const counter = Object.freeze({ queueId: 'R', status: 'CALLED', calledAt: asOf } as const);
  expect(estimateWait({ ...base, counter })).toEqual({ position: 1, estimatedWaitMinutes: 15 });
  const later = new Date(asOf.getTime() + 5 * minute);
  expect(estimateWait({ ...base, asOf: later, counter })).toEqual({ position: 1, estimatedWaitMinutes: 10 });
  expect(counter).toEqual({ queueId: 'R', status: 'CALLED', calledAt: asOf });
  expect(estimateWait({ ...base, asOf: later })).toEqual({ position: 1, estimatedWaitMinutes: 0 });
});

test.each([
  ['PAUSED', available], ['CLOSED', available], ['OPEN', null], ['OPEN', { queueId: 'S', status: 'AVAILABLE' }],
] as const)('S2-TEST-22: %s with counter %j retains position when ETA is unavailable', (queueState, counter) => {
  expect(estimateWait({ ...base, queueState, counter, positionEntries: [earlier] })).toEqual({ position: 2, estimatedWaitMinutes: null });
});

test.each(['CALLED', 'SERVING', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const)('S2-TEST-23: %s returns null position and ETA', status => {
  expect(estimateWait({ ...base, entry: { ...base.entry, status }, positionEntries: [earlier] }))
    .toEqual({ position: null, estimatedWaitMinutes: null });
});
