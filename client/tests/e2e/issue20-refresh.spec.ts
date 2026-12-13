import { expect, test } from './fixtures';
import { mkdirSync, writeFileSync } from 'node:fs';
import { PrismaClient } from '../../../server/node_modules/@prisma/client/index.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database';
import { fixture } from '../../../server/tests/support/queue-fixture';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL) });
const evidence = process.env.ISSUE20_REFRESH_EVIDENCE;
test.afterAll(() => db.$disconnect());

test('S2-TEST-10/11: dashboard fits six widths and supports keyboard dialogs and focus recovery', async ({ page, browser, baseURL, quiesce }) => {
  const f = await fixture(db);
  const customer = await browser.newContext({ reducedMotion: 'reduce' });
  try {
    const operator = await f.actor('OPERATOR');
    const s = await f.useS();
    await db.operatorQueueAssignment.createMany({ data: [f.queue, s].map(queue => ({ operatorId: operator.id, queueId: queue.id })) });
    const head = await f.entry();
    await f.entry('WAITING', await f.actor(), f.queue, 2n);
    const active = await f.entry('SERVING', await f.actor(), s);
    await db.queueEntry.update({ where: { id: active.id }, data: { calledAt: new Date(Date.now() - 4 * 60_000), servingAt: new Date(Date.now() - 2 * 60_000) } });
    await page.context().addCookies([{ name: 'qs_session', value: operator.cookie.slice('qs_session='.length), url: baseURL! }]);
    await customer.addCookies([{ name: 'qs_session', value: f.customer.cookie.slice('qs_session='.length), url: baseURL! }]);
    const customerPage = await customer.newPage();
    await customerPage.goto('/my-queue');
    await expect(customerPage.getByRole('region', { name: 'Waiting position and estimate' })).toContainText('Position 1');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/operator/desk');
    const rPanel = page.getByRole('region', { name: /^R —/ });
    const sPanel = page.getByRole('region', { name: /^S —/ });
    const waiting = rPanel.getByRole('list', { name: 'Waiting parties in FIFO order' });
    await expect(waiting.getByRole('listitem')).toHaveCount(2);
    await expect(sPanel.getByText('SERVING', { exact: true })).toBeVisible();
    await expect(sPanel.locator('.queue-ticket-content')).toHaveCSS('animation-name', 'none');
    if (evidence) mkdirSync(evidence, { recursive: true });
    const layout = [];
    for (const width of [320, 360, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const viewport = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
      expect(viewport.scrollWidth).toBeLessThanOrEqual(width);
      const rBox = (await rPanel.boundingBox())!;
      const sBox = (await sPanel.boundingBox())!;
      if (width >= 1024) {
        expect(sBox.x).toBeGreaterThanOrEqual(rBox.x + rBox.width);
        expect(sBox.y).toBe(rBox.y);
      } else expect(sBox.y).toBeGreaterThanOrEqual(rBox.y + rBox.height);
      for (const control of await page.getByRole('button').all()) {
        if (!await control.isVisible()) continue;
        const bounds = (await control.boundingBox())!;
        expect(bounds.width).toBeGreaterThanOrEqual(44);
        expect(bounds.height).toBeGreaterThanOrEqual(44);
      }
      await customerPage.setViewportSize({ width, height: 900 });
      const customerScrollWidth = await customerPage.evaluate(() => document.documentElement.scrollWidth);
      expect(customerScrollWidth).toBeLessThanOrEqual(width);
      await expect(customerPage.locator('.queue-ticket-content')).toHaveCSS('animation-name', 'none');
      if (evidence) await customerPage.screenshot({ path: `${evidence}/refresh-customer-${width}.png`, fullPage: true });
      layout.push({ ...viewport, customerScrollWidth, panels: width >= 1024 ? 'adjacent' : 'stacked' });
      if (evidence) await page.screenshot({ path: `${evidence}/refresh-layout-${width}.png`, fullPage: true });
    }
    const cancel = waiting.getByRole('listitem').first().getByRole('button', { name: 'Cancel waiting entry' });
    for (let index = 0; index < 16 && !await cancel.evaluate(element => element === document.activeElement); index++) {
      await page.keyboard.press('Tab');
    }
    await expect(cancel).toBeFocused();
    await expect(cancel).toHaveCSS('outline-style', 'solid');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: `Cancel ${head.displayNumber}?` });
    const reason = dialog.getByRole('textbox', { name: 'Cancellation reason' });
    await expect(reason).toBeFocused();
    for (let index = 0; index < 5; index++) {
      await page.keyboard.press('Tab');
      await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true);
    }
    if (evidence) await page.screenshot({ path: `${evidence}/refresh-keyboard-dialog.png`, fullPage: true });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(cancel).toBeFocused();

    await page.keyboard.press('Enter');
    await reason.fill('Guest request');
    const confirm = dialog.getByRole('button', { name: 'Confirm cancellation' });
    await page.route('**/api/v1/operator/entries/*/cancel', route => route.fulfill({
      status: 409, json: { error: { code: 'CONCURRENT_UPDATE' } },
    }), { times: 1 });
    await confirm.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('Review the refreshed entry before confirming again.');
    await expect(waiting.getByRole('listitem')).toHaveCount(2);
    await expect(cancel).toBeEnabled();
    await cancel.press('Enter');
    await expect(reason).toHaveValue('Guest request');
    await confirm.focus();
    await page.keyboard.press('Enter');
    await expect(waiting.getByRole('listitem')).toHaveCount(1);
    await expect(rPanel.getByRole('heading', { name: /^R —/ })).toBeFocused();
    if (evidence) writeFileSync(`${evidence}/layout-accessibility.json`, JSON.stringify({
      layout, reducedMotion: true, visibleKeyboardFocus: true, dialogKeepsFocus: true,
      escapeRestoresTrigger: true, reasonPreservedAfterConflict: true, removedControlFocusesHeading: true,
    }, null, 2));
  } finally { await customer.close(); await quiesce(); await f.clean(); }
});

test('S2-TEST-10/11: stale head conflict refreshes the dashboard and requires a new click', async ({ page, baseURL, quiesce }) => {
  const f = await fixture(db);
  const evidenceRecords: { reads: string[]; calls: number[] } = { reads: [], calls: [] };
  try {
    const operator = await f.actor('OPERATOR');
    await db.operatorQueueAssignment.create({ data: { queueId: f.queue.id, operatorId: operator.id } });
    const oldHead = await f.entry();
    const newHead = await f.entry('WAITING', await f.actor(), f.queue, 2n);
    await page.context().addCookies([{ name: 'qs_session', value: operator.cookie.slice('qs_session='.length), url: baseURL! }]);
    page.on('response', response => {
      if (response.url().endsWith('/call-next')) evidenceRecords.calls.push(response.status());
    });
    await page.goto('/operator/desk');
    await expect(page.getByText(`Next: ${oldHead.displayNumber} at Counter R`)).toBeVisible();
    const cancelled = await page.request.post(`/api/v1/operator/entries/${oldHead.id}/cancel`, {
      headers: { Origin: baseURL! }, data: { reason: 'Guest request' },
    });
    expect(cancelled.status()).toBe(200);
    await page.getByRole('button', { name: 'Call Next' }).click();
    await expect(page.getByRole('alert')).toContainText('The next waiting entry changed');
    await expect(page.getByText(`Next: ${newHead.displayNumber} at Counter R`)).toBeVisible();
    evidenceRecords.reads.push(oldHead.displayNumber, newHead.displayNumber);
    expect(evidenceRecords.calls).toEqual([409]);
    expect((await db.queueEntry.findUniqueOrThrow({ where: { id: newHead.id } })).status).toBe('WAITING');
    if (evidence) {
      mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/refresh-conflict.png`, fullPage: true });
    }
    await page.getByRole('button', { name: 'Call Next' }).click();
    await expect(page.getByText('CALLED', { exact: true })).toBeVisible();
    expect(evidenceRecords.calls).toEqual([409, 200]);
    if (evidence) writeFileSync(`${evidence}/conflict-recovery.json`, JSON.stringify(evidenceRecords, null, 2));
  } finally { await quiesce(); await f.clean(); }
});
