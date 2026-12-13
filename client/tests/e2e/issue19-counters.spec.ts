import { expect, test } from './fixtures';
import { mkdirSync } from 'node:fs';
import { fixture } from '../../../server/tests/support/queue-fixture';
import { PrismaClient } from '../../../server/node_modules/@prisma/client/index.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database';
import { assertPublicBoard } from './public-board-assertions';
const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL) });
test.afterAll(() => db.$disconnect());

for (const width of [320, 1280]) test(`S2-TEST-11/12/20: dedicated counters, handoff and historical release at ${width}px`, async ({ browser, baseURL, quiesce }) => {
  const f = await fixture(db);
  const contexts = await Promise.all([browser.newContext({ viewport: { width, height: 1000 } }), browser.newContext({ viewport: { width, height: 1000 } })]);
  const evidence = process.env.ISSUE19_EVIDENCE_DIR;
  if (evidence) mkdirSync(evidence, { recursive: true });
  try {
    const s = await f.useS();
    const a = await f.actor('OPERATOR'); const b = await f.actor('OPERATOR');
    await db.operatorQueueAssignment.createMany({ data: [a, b].flatMap(actor => [f.queue, s].map(q => ({ operatorId: actor.id, queueId: q.id }))) });
    const rEntry = await f.entry();
    const middle = await f.entry('WAITING', await f.actor(), f.queue, 2n);
    const tail = await f.entry('WAITING', await f.actor(), f.queue, 3n);
    const sEntry = await f.entry('WAITING', await f.actor(), s);
    await db.queueEntry.update({ where: { id: sEntry.id }, data: { partySize: 5 } });
    for (const [index, actor] of [a, b].entries()) await contexts[index].addCookies([{ name: 'qs_session', value: actor.cookie.slice('qs_session='.length), url: baseURL! }]);
    const [hostA, hostB] = await Promise.all(contexts.map(context => context.newPage()));
    await hostA.goto('/operator/desk'); await hostB.goto('/operator/desk');
    const rA = hostA.getByRole('region', { name: /^R —/ });
    const sA = hostA.getByRole('region', { name: /^S —/ });
    const rB = hostB.getByRole('region', { name: /^R —/ });
    const sB = hostB.getByRole('region', { name: /^S —/ });
    await expect(rA.getByText('Counter R', { exact: true })).toBeVisible();
    await expect(sB.getByText('Counter S', { exact: true })).toBeVisible();
    await expect(rA.getByText('AVAILABLE', { exact: true })).toBeVisible();
    await expect(sA.getByText('AVAILABLE', { exact: true })).toBeVisible();
    const rows = rA.getByRole('list', { name: 'Waiting parties in FIFO order' }).getByRole('listitem');
    await expect(rows).toHaveCount(3);
    for (const [index, entry] of [rEntry, middle, tail].entries()) await expect(rows.nth(index)).toContainText(entry.displayNumber);
    const [rBox, sBox] = [await rA.boundingBox(), await sA.boundingBox()];
    if (width === 320) expect(sBox!.y).toBeGreaterThanOrEqual(rBox!.y + rBox!.height);
    else { expect(sBox!.x).toBeGreaterThanOrEqual(rBox!.x + rBox!.width); expect(sBox!.y).toBe(rBox!.y); }
    if (evidence) await hostA.screenshot({ path: `${evidence}/dashboard-fifo-${width}.png`, fullPage: true });

    await rows.nth(1).getByRole('button', { name: 'Cancel waiting entry' }).click();
    const cancel = hostA.getByRole('dialog');
    await expect(cancel).toContainText(middle.displayNumber);
    await cancel.getByRole('button', { name: 'Confirm cancellation' }).click();
    await expect(cancel.getByText(/enter a single-line reason/i)).toBeVisible();
    await cancel.getByLabel('Cancellation reason').fill('Guest requested cancellation');
    if (evidence) await hostA.screenshot({ path: `${evidence}/dashboard-cancel-${width}.png`, fullPage: true });
    await cancel.getByRole('button', { name: 'Confirm cancellation' }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText(rEntry.displayNumber);
    await expect(rows.nth(1)).toContainText(tail.displayNumber);
    expect((await db.queueEntry.findUniqueOrThrow({ where: { id: middle.id } })).status).toBe('CANCELLED');

    await rA.getByRole('button', { name: 'Call Next', exact: true }).click();
    await sB.getByRole('button', { name: 'Call Next', exact: true }).click();
    for (const [host, panel] of [[hostA, rA], [hostB, sB]] as const) {
      await expect(panel.getByText('OCCUPIED', { exact: true })).toBeVisible();
      await expect(panel.getByRole('button', { name: 'Call Next', exact: true })).toBeDisabled();
      expect(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await hostB.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(rB.getByText('CALLED', { exact: true })).toBeVisible();
    if (evidence) await hostB.screenshot({ path: `${evidence}/dashboard-called-${width}.png`, fullPage: true });
    const publicContext = await browser.newContext({ viewport: { width, height: 1000 } }); contexts.push(publicContext);
    const publicPage = await publicContext.newPage(); await publicPage.goto('/board/R');
    await expect(publicPage.getByText('Counter R', { exact: true })).toBeVisible();
    await expect(publicPage.getByText(rEntry.displayNumber, { exact: true })).toBeVisible();
    await expect(publicPage.getByText(sEntry.displayNumber, { exact: true })).toHaveCount(0);
    assertPublicBoard(await (await publicPage.request.get('/api/v1/public/queues/R/board')).json());
    expect(await publicPage.locator('body').textContent()).not.toContain(rEntry.id);
    if (evidence) await publicPage.screenshot({ path: `${evidence}/public-counter-r-${width}.png`, fullPage: true });
    const cr = await db.serviceCounter.findUniqueOrThrow({ where: { code: 'R' } });
    const denied = await hostB.request.post(`/api/v1/operator/queues/${f.queue.id}/call-next`, { headers: { Origin: baseURL! }, data: { counterId: cr.id, expectedEntryId: rEntry.id } });
    expect(denied.status()).toBe(409); expect((await denied.json()).error.code).toBe('SERVICE_SLOT_BUSY');
    await rB.getByRole('button', { name: 'Start Service', exact: true }).click();
    await expect(rB.getByText('SERVING', { exact: true })).toBeVisible();
    if (evidence) await hostB.screenshot({ path: `${evidence}/dashboard-serving-${width}.png`, fullPage: true });
    await hostA.getByRole('button', { name: 'Refresh', exact: true }).click();
    await rA.getByRole('button', { name: 'Complete Service', exact: true }).click();
    await expect(rA.getByText('AVAILABLE', { exact: true })).toBeVisible();
    expect((await db.queueEntry.findUniqueOrThrow({ where: { id: rEntry.id } })).counterId).toBe(cr.id);
    await db.queueEntry.update({ where: { id: sEntry.id }, data: { calledAt: new Date(Date.now() - 301_000) } });
    await hostA.getByRole('button', { name: 'Refresh', exact: true }).click();
    await sA.getByRole('button', { name: 'Mark no-show', exact: true }).click();
    await expect(hostA.getByRole('dialog')).toContainText('Counter S');
    if (evidence) await hostA.screenshot({ path: `${evidence}/dashboard-no-show-${width}.png`, fullPage: true });
    await hostA.getByRole('button', { name: 'Confirm no-show', exact: true }).click();
    await expect(rA.getByText('AVAILABLE', { exact: true })).toBeVisible();
    await expect(sA.getByText('AVAILABLE', { exact: true })).toBeVisible();
    const rEvents = await db.queueEvent.findMany({ where: { entryId: rEntry.id }, orderBy: { occurredAt: 'asc' } });
    expect(rEvents.map(event => [event.eventType, event.actorId])).toEqual([['CALLED', a.id], ['STARTED', b.id], ['COMPLETED', a.id]]);
    expect((await db.queueEntry.findUniqueOrThrow({ where: { id: sEntry.id } })).counterId).not.toBeNull();
    if (evidence) await hostA.screenshot({ path: `${evidence}/released-s-${width}.png`, fullPage: true });
  } finally { await Promise.all(contexts.map(context => context.close())); await quiesce(); await f.clean(); }
});
