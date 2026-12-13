import { expect, test } from './fixtures';
import { mkdirSync } from 'node:fs';
import { PrismaClient } from '../../../server/node_modules/@prisma/client/index.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database';
import { fixture } from '../../../server/tests/support/queue-fixture';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL) });
test.afterAll(() => db.$disconnect());

test('S2-TEST-23/24/26: owner sees authoritative ETA, cancellation, and no-show on desktop and mobile', async ({ page, browser, baseURL, quiesce }) => {
  const f = await fixture(db);
  const operatorContext = await browser.newContext();
  const evidence = process.env.ISSUE20_CUSTOMER_EVIDENCE;
  if (evidence) mkdirSync(evidence, { recursive: true });
  try {
    const operator = await f.actor('OPERATOR');
    await db.operatorQueueAssignment.create({ data: { operatorId: operator.id, queueId: f.queue.id } });
    for (const [context, actor] of [[page.context(), f.customer], [operatorContext, operator]] as const) {
      await context.addCookies([{ name: 'qs_session', value: actor.cookie.slice('qs_session='.length), url: baseURL! }]);
    }
    const predecessor = await f.entry('WAITING', await f.actor());
    await db.queue.update({ where: { id: f.queue.id }, data: { lastSequence: 1n } });
    const operatorPost = (path: string, data: object) => operatorContext.request.post(`/api/v1/operator/${path}`, { headers: { Origin: baseURL! }, data });
    const wait = page.getByRole('region', { name: 'Waiting position and estimate' });
    const refresh = () => page.getByRole('button', { name: 'Refresh status' }).click();
    async function capture(state: string) {
      for (const width of [1280, 320]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (evidence) await page.screenshot({ path: `${evidence}/customer-${state}-${width}.png`, fullPage: true });
      }
    }

    await page.goto('/queues');
    await page.getByRole('button', { name: 'Join queue' }).click();
    await expect(wait).toContainText('Position 2');
    await expect(wait).toContainText('Estimated wait: about 10 minutes');
    const joined = await db.queueEntry.findFirstOrThrow({ where: { customerId: f.customer.id } });
    await page.getByRole('link', { name: 'View my queue' }).click();
    await expect(wait).toContainText('Position 2');
    await expect(page.getByText(joined.displayNumber, { exact: true })).toBeVisible();
    await capture('waiting');

    await db.queue.update({ where: { id: f.queue.id }, data: { state: 'PAUSED' } });
    await refresh();
    await expect(wait).toContainText('Position 2');
    await expect(wait).toContainText('Estimated wait unavailable');
    await capture('unavailable');
    await db.queue.update({ where: { id: f.queue.id }, data: { state: 'OPEN' } });

    expect((await operatorPost(`entries/${predecessor.id}/cancel`, { reason: 'Guest request' })).status()).toBe(200);
    await refresh();
    await expect(wait).toContainText('Position 1');
    await expect(wait).toContainText('Less than 1 minute');
    await capture('zero');

    await page.getByRole('button', { name: 'Cancel Queue' }).click();
    await page.getByRole('button', { name: 'Confirm cancellation' }).click();
    await expect(page.getByText('CANCELLED', { exact: true })).toBeVisible();
    await expect(wait).toHaveCount(0);
    const cancelled = await db.queueEntry.findUniqueOrThrow({ where: { id: joined.id } });
    await expect(page.locator(`time[datetime="${cancelled.cancelledAt!.toISOString()}"]`)).toBeVisible();
    await capture('cancelled');

    await page.getByRole('link', { name: 'Join a queue' }).click();
    await page.getByRole('button', { name: 'Join queue' }).click();
    await page.getByRole('link', { name: 'View my queue' }).click();
    const rejoined = await db.queueEntry.findFirstOrThrow({ where: { customerId: f.customer.id, status: 'WAITING' } });
    expect(rejoined.sequence).toBe(joined.sequence + 1n);
    await expect(page.getByText(rejoined.displayNumber, { exact: true })).toBeVisible();
    expect((await operatorPost(`queues/${f.queue.id}/call-next`, { counterId: f.counterId, expectedEntryId: rejoined.id })).status()).toBe(200);
    await refresh();
    await expect(page.getByText('CALLED', { exact: true })).toBeVisible();
    await expect(wait).toHaveCount(0);
    await capture('called');

    await db.queueEntry.update({ where: { id: rejoined.id }, data: { calledAt: new Date(Date.now() - 301_000) } });
    expect((await operatorPost(`entries/${rejoined.id}/no-show`, {})).status()).toBe(200);
    await refresh();
    await expect(page.getByText('NO SHOW', { exact: true })).toBeVisible();
    await expect(wait).toHaveCount(0);
    const noShow = await db.queueEntry.findUniqueOrThrow({ where: { id: rejoined.id } });
    await expect(page.locator(`time[datetime="${noShow.noShowAt!.toISOString()}"]`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Join a queue' })).toBeVisible();
    await capture('no-show');

    const publicResponse = await page.request.get('/api/v1/public/queues/R/board');
    expect(publicResponse.status()).toBe(200);
    expect(Object.keys((await publicResponse.json()).data).sort()).toEqual(['activeEntries', 'calledNumber', 'queueCode', 'serviceState', 'waitingCount']);
  } finally {
    await operatorContext.close();
    await quiesce(); await f.clean();
  }
});
