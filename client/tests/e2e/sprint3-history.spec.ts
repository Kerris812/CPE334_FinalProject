import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { PrismaClient } from '../../../server/node_modules/@prisma/client/index.js';
import { hashPassword } from '../../../server/src/auth/password.js';
import { testDatabaseUrl } from '../../../server/src/infrastructure/test-database.js';
import { fixture } from '../../../server/tests/support/queue-fixture';

const db = new PrismaClient({ datasourceUrl: testDatabaseUrl(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL) });
test.afterAll(() => db.$disconnect());

test('TEST-16/21/22 authenticated visits, privacy, filters, paging, fresh login and responsive history', async ({ page, browser, baseURL }, info) => {
  const f = await fixture(db);
  const operatorContext = await browser.newContext({ baseURL });
  try {
    const operator = await f.actor('OPERATOR');
    const foreign = await f.actor();
    const foreignEntry = await f.entry('COMPLETED', foreign, f.queue, f.queue.lastSequence + 80n);
    await db.operatorQueueAssignment.create({ data: { operatorId: operator.id, queueId: f.queue.id } });
    const password = randomUUID();
    const customer = await db.user.update({ where: { id: f.customer.id }, data: { passwordHash: await hashPassword(password) } });
    async function login() {
      await page.goto('/login');
      await page.getByLabel('Email').fill(customer.email);
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(page).toHaveURL(/\/queues$/);
    }
    await login();
    await operatorContext.addCookies([{ name: 'qs_session', value: operator.cookie.slice('qs_session='.length), url: baseURL! }]);
    const host = await operatorContext.newPage();
    const queue = `/operator/queues/${f.queue.id}`;
    async function post(actor: Page, path: string, data: object = {}, status = 200) {
      const reply = await actor.request.post(`/api/v1${path}`, { headers: { Origin: baseURL! }, data });
      expect(reply.status(), path).toBe(status);
      return (await reply.json()).data;
    }
    async function join() {
      await page.goto('/queues');
      const response = page.waitForResponse(reply => reply.request().method() === 'POST' && reply.url().endsWith(`/queues/${f.queue.id}/entries`));
      await page.getByRole('button', { name: 'Join queue', exact: true }).click();
      const reply = await response;
      expect(reply.status()).toBe(201);
      return (await reply.json()).data;
    }
    const completed = await join();
    await post(host, `${queue}/call-next`);
    await post(host, `/operator/entries/${completed.id}/start-service`);
    await post(host, `/operator/entries/${completed.id}/complete`);
    const cancelled = await join();
    await post(page, `/customer/entries/${cancelled.id}/cancel`);
    const noShow = await join();
    await post(host, `${queue}/call-next`);
    await db.queueEntry.update({ where: { id: noShow.id }, data: { calledAt: new Date(Date.now() - 301_000) } });
    await post(host, `/operator/entries/${noShow.id}/no-show`);
    await db.queueEvent.updateMany({ where: { entryId: noShow.id, eventType: 'NO_SHOW' }, data: { reason: 'Staff-only fixture reason' } });

    const active = await join();
    await host.goto('/customer/history');
    await expect(host.getByRole('heading', { name: 'Access denied' })).toBeVisible();
    const trigger = page.getByRole('button', { name: /^Account:/ });
    await page.bringToFront();
    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('link', { name: 'My Profile' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('link', { name: 'My History' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'My Queue History' })).toBeVisible();
    const visits = page.getByRole('list', { name: 'History entries' });
    await expect(visits.getByRole('listitem')).toHaveCount(3);
    for (const [entry, status] of [[completed, 'Completed'], [cancelled, 'Cancelled'], [noShow, 'No-show']]) {
      await expect(visits.getByRole('listitem').filter({ hasText: entry.displayNumber }).getByText(status, { exact: true })).toBeVisible();
    }
    await expect(visits).not.toContainText(foreignEntry.displayNumber);
    await expect(visits).not.toContainText(active.displayNumber);
    await expect(visits).not.toContainText('Staff-only fixture reason');
    const original = await visits.getByRole('listitem').allTextContents();
    await page.reload();
    await expect(visits.getByRole('listitem')).toHaveText(original);
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', dateStyle: 'short' }).format((await db.queueEntry.findUniqueOrThrow({ where: { id: cancelled.id } })).cancelledAt!);
    await page.getByLabel('Status').selectOption('CANCELLED');
    await page.getByLabel('From date').fill(today);
    await page.getByLabel('To date').fill(today);
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await expect(visits.getByRole('listitem')).toHaveCount(1);
    await expect(visits).toContainText(cancelled.displayNumber);
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(visits.getByRole('listitem')).toHaveCount(3);
    for (const width of [320, 360, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      for (const control of await page.locator('main input, main select, main button, .history-actions a').all()) {
        const box = (await control.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
      const from = page.getByLabel('From date');
      await from.fill(today);
      await page.getByRole('button', { name: 'Apply filters' }).click();
      await expect(page.getByLabel('To date')).toBeFocused();
      await expect(page.getByLabel('To date')).toHaveAccessibleDescription(/Enter an end date/);
      // Date inputs expose segmented native focus. Move from the preceding
      // link to the status selector to check the page's keyboard outline.
      await page.bringToFront();
      await page.getByRole('link', { name: 'Queues', exact: true }).focus();
      await page.keyboard.press('Tab');
      const statusControl = page.getByLabel('Status');
      await expect(statusControl).toBeFocused();
      await expect(statusControl).toHaveCSS('outline-style', 'solid');
      await expect(statusControl).toHaveCSS('outline-width', '2px');
      const contrast = await page.locator('.history-page label, .history-outcome, .history-page input, .history-page select, .history-page button, .history-actions a').evaluateAll(elements => {
        function luminance(color: string) {
          return color.match(/\d+/g)!.slice(0, 3).map(channel => {
            const value = Number(channel) / 255;
            return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
          }).reduce((total, value, index) => total + value * [.2126, .7152, .0722][index], 0);
        }
        function ratio(a: string, b: string) {
          const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
          return (values[0] + .05) / (values[1] + .05);
        }
        function background(element: Element | null): string {
          if (!element) return 'rgb(255, 255, 255)';
          const color = getComputedStyle(element).backgroundColor;
          return color === 'rgba(0, 0, 0, 0)' ? background(element.parentElement) : color;
        }
        return elements.map(element => {
          const style = getComputedStyle(element);
          return {
            text: ratio(style.color, background(element)),
            border: element.matches('input, select') ? ratio(style.borderTopColor, background(element.parentElement)) : null,
            focus: element === document.activeElement ? ratio(style.outlineColor, background(element.parentElement)) : null,
          };
        });
      });
      for (const result of contrast) {
        expect(result.text).toBeGreaterThanOrEqual(4.5);
        if (result.border !== null) expect(result.border).toBeGreaterThanOrEqual(3);
        if (result.focus !== null) expect(result.focus).toBeGreaterThanOrEqual(3);
      }
      await page.getByRole('button', { name: 'Clear filters' }).click();
      await expect(visits.getByRole('listitem')).toHaveCount(3);
      await page.screenshot({ path: info.outputPath(`history-${width}.png`), fullPage: true, animations: 'disabled' });
    }
    await page.getByRole('link', { name: 'Back to My Queue' }).click();
    await expect(page.getByText(active.displayNumber, { exact: true })).toBeVisible();
    await trigger.click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await login();
    await page.goto('/customer/history');
    await expect(visits.getByRole('listitem')).toHaveText(original);

    const tiedDate = new Date('2025-01-01T00:00Z');
    for (let offset = 100; offset < 125; offset++) {
      const entry = await f.entry('COMPLETED', f.customer, f.queue, f.queue.lastSequence + BigInt(offset));
      await db.queueEntry.update({ where: { id: entry.id }, data: { joinedAt: tiedDate } });
    }
    await page.getByRole('button', { name: 'Refresh latest' }).click();
    await expect(page.getByRole('button', { name: 'Next page' })).toBeVisible();
    const first = await visits.getByRole('heading').allTextContents();
    expect(first).toHaveLength(25);
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(visits.getByRole('listitem')).toHaveCount(3);
    const next = await visits.getByRole('heading').allTextContents();
    expect(new Set([...first, ...next]).size).toBe(28);
    await page.getByRole('button', { name: 'Back to first page' }).click();
    await expect(visits.getByRole('listitem')).toHaveCount(25);
    expect(await visits.getByRole('heading').allTextContents()).toEqual(first);
  } finally {
    await operatorContext.close();
    await f.clean();
  }
});

test('an open History tab discards delayed data across account switches, logout and password revocation', async ({ page, context }, info) => {
  const f = await fixture(db);
  const otherTab = await context.newPage();
  try {
    const second = await f.actor();
    const firstVisit = await f.entry('COMPLETED', f.customer, f.queue, f.queue.lastSequence + 120n);
    const secondVisit = await f.entry('CANCELLED', second, f.queue, f.queue.lastSequence + 121n);
    const password = randomUUID();
    const hash = await hashPassword(password);
    const first = await db.user.update({ where: { id: f.customer.id }, data: { displayName: 'History Customer A', passwordHash: hash } });
    const replacement = await db.user.update({ where: { id: second.id }, data: { displayName: 'History Customer B', passwordHash: hash } });
    async function signIn(tab: Page, email: string, credential = password) {
      await tab.goto('/login');
      await tab.getByLabel('Email').fill(email);
      await tab.getByLabel('Password', { exact: true }).fill(credential);
      await tab.getByRole('button', { name: 'Sign in', exact: true }).click();
      await expect(tab).toHaveURL(/\/queues$/);
    }
    async function signOut(tab: Page) {
      await tab.getByRole('button', { name: /^Account:/ }).click();
      await tab.getByRole('button', { name: 'Log out' }).click();
      await expect(tab).toHaveURL(/\/login$/);
    }

    await signIn(page, first.email);
    await page.goto('/customer/history');
    await expect(page.getByRole('heading', { name: firstVisit.displayNumber })).toBeVisible();
    let release!: () => void;
    let intercepted!: () => void;
    let settled!: () => void;
    const completedDelivery = new Promise<void>(resolve => { settled = resolve; });
    const delayed = new Promise<void>(resolve => { release = resolve; });
    const ready = new Promise<void>(resolve => { intercepted = resolve; });
    const historyRequest = '**/api/v1/customer/history';
    await page.route(historyRequest, async route => {
      try {
        const response = await route.fetch();
        intercepted();
        await delayed;
        await route.fulfill({ response });
      } catch (error) {
        if (!String(error).match(/cancelled|aborted|closed|interception/i)) throw error;
      } finally {
        settled();
      }
    }, { times: 1 });
    try {
      await page.getByRole('button', { name: 'Refresh latest' }).click();
      await ready;
      // Obtain a second real session independently, then replace the shared cookie
      // without changing the mounted page or completing its delayed request.
      await otherTab.goto('/login');
      const origin = new URL(otherTab.url()).origin;
      const signedIn = await otherTab.request.post('/api/v1/auth/login', {
        headers: { Origin: origin }, data: { email: replacement.email, password },
      });
      expect(signedIn.status()).toBe(200);
      await otherTab.goto('/queues');
      await expect(otherTab.getByRole('button', { name: /History Customer B/ })).toBeVisible();
      // An already mounted tab must not use its old binding against the new cookie.
      const mismatched = await page.request.get('/api/v1/customer/history', { headers: { 'X-Expected-Account': first.id } });
      expect(mismatched.status()).toBe(401);
      // Headless Chromium keeps background pages visible. Exercise the persisted
      // page-restore event explicitly while the previous history reply is held.
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await expect(page.getByRole('button', { name: /History Customer B/ })).toBeVisible();
      await expect(page.getByRole('heading', { name: secondVisit.displayNumber })).toBeVisible();
      release();
      await completedDelivery;
      await expect(page.getByRole('heading', { name: firstVisit.displayNumber })).toHaveCount(0);
    } finally {
      release();
    }
    await signOut(otherTab);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('heading', { name: secondVisit.displayNumber })).toHaveCount(0);

    await signIn(otherTab, replacement.email);
    await expect(page.getByRole('button', { name: /History Customer B/ })).toBeVisible();
    await page.goto('/customer/history');
    await expect(page.getByRole('heading', { name: secondVisit.displayNumber })).toBeVisible();
    await otherTab.goto('/account/profile');
    await otherTab.getByRole('button', { name: /^Change password/ }).click();
    const nextPassword = randomUUID();
    await otherTab.getByLabel('Current password', { exact: true }).fill(password);
    await otherTab.getByLabel('New password', { exact: true }).fill(nextPassword);
    await otherTab.getByLabel('Confirm new password', { exact: true }).fill(nextPassword);
    await otherTab.getByRole('button', { name: 'Update password', exact: true }).click();
    await expect(otherTab).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('heading', { name: secondVisit.displayNumber })).toHaveCount(0);
    await signIn(page, replacement.email, nextPassword);
    await page.goto('/customer/history');
    await expect(page.getByRole('heading', { name: secondVisit.displayNumber })).toBeVisible();
    await expect(page.getByRole('heading', { name: firstVisit.displayNumber })).toHaveCount(0);
    await info.attach('two-tab-result', { body: 'Account switch, delayed response, logout, password revocation and fresh sign-in checked.', contentType: 'text/plain' });
  } finally {
    await otherTab.close();
    await f.clean();
  }
});
