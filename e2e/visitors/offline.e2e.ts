import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { trafficReport } from '../../src/api/contracts/contracts';
import { ownerState } from '../stack';
import {
  answerEmbed,
  arrive,
  ask,
  campaign,
  closeShop,
  openShop,
  pageLink,
  publisher,
  remembered,
  results,
  sentTo,
  sessionOf,
  site,
  visitor,
} from './shop';

/**
 * Visitors whose connection fails, in each browser. The browser itself is taken offline, or what it
 * sends gets nowhere while it believes that it is online. Every visit counts once in the end, and
 * nothing that waited is sent after a withdrawal.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });
test.setTimeout(120_000);
test.beforeAll(({ baseURL }, { project }) => openShop(baseURL, project.name, 'Rainy week'));
test.afterAll(closeShop);

const loaded = (page: Page) => page.waitForFunction(() => '__nithlyAnalytics' in window);
const open = async (context: BrowserContext, path: string) => {
  const page = await context.newPage();
  await page.goto(`${site}${path}`);
  await loaded(page);
  return page;
};
const see = (page: Page, path: string) =>
  page.evaluate((to) => window.history.pushState({}, '', to), path);
const pageViews = async () =>
  // Two days: a visit that is told late may have been yesterday.
  trafficReport.parse(await ask('get', `/reports/traffic?days=2&campaignId=${campaign.id}`))
    .pageViews;
const numbers = async () => {
  const { visits, conversions } = (await results()).results;
  return { visits, conversions, views: await pageViews() };
};
/** These visits, conversions and page views more than before, and it stays that way. */
const expectMore = async (
  before: Awaited<ReturnType<typeof numbers>>,
  more: { visits: number; conversions?: number; views: number },
) => {
  const expected = {
    visits: before.visits + more.visits,
    conversions: before.conversions + (more.conversions ?? 0),
    views: before.views + more.views,
  };
  await expect.poll(numbers, { timeout: 30_000 }).toEqual(expected);
};
const registrationsAfter = (start: number) =>
  sentTo('events')
    .slice(start)
    .filter(({ deletionKey }) => deletionKey !== undefined);

test('hours without a connection: one visit, with all its pages', async ({ browser }) => {
  const context = await visitor(browser);
  const before = await numbers();
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(pageLink);
  await loaded(page);
  const sent = sentTo('events').length;
  await context.setOffline(true);
  await page.click('#accept');
  await see(page, '/second');
  for (let times = 0; times < 6; times += 1) {
    await page.clock.runFor('10:00');
  }
  await page.clock.fastForward('01:00:00');
  expect(sentTo('events')).toHaveLength(sent);
  await context.setOffline(false);
  await page.clock.runFor(10_000);
  await expectMore(before, { visits: 1, views: 2 });
  await page.clock.runFor('10:00');
  expect(registrationsAfter(sent)).toHaveLength(1);
  await expectMore(before, { visits: 1, views: 2 });
  await context.close();
});

test('a connection that comes and goes, and forms tried meanwhile: one visit, one conversion', async ({
  browser,
}) => {
  const context = await visitor(browser);
  const before = await numbers();
  const page = await context.newPage();
  await page.goto(pageLink);
  await loaded(page);
  const form = await open(context, '/contact');
  const sent = sentTo('events').length;
  // Online by its own word each second time, and still nothing gets through.
  const restore = publisher?.cut('/public/analytics/');
  await context.setOffline(true);
  await page.click('#accept');
  for (let round = 0; round < 6; round += 1) {
    await context.setOffline(round % 2 === 1);
    await see(page, `/page-${String(round)}`);
    expect(await sessionOf(page)).not.toBeNull();
    await page.waitForTimeout(1_200);
  }
  await context.setOffline(true);
  restore?.();
  await context.setOffline(false);
  await expectMore(before, { visits: 1, views: 7 });
  expect(registrationsAfter(sent).length).toBeLessThanOrEqual(5);
  await form.reload();
  await loaded(form);
  await answerEmbed(form, 'after-the-rain');
  await expectMore(before, { visits: 1, views: 8, conversions: 1 });
  await context.close();
});

test('with a good connection each message is sent once', async ({ browser }) => {
  const context = await visitor(browser);
  const before = await numbers();
  const sent = sentTo('events').length;
  const page = await context.newPage();
  await arrive(page, 'accept');
  for (const path of ['/a', '/b', '/c']) {
    // Each in a message of its own, and the next one doesn't wait longer than it has to.
    await see(page, path);
    await page.waitForTimeout(6_000);
  }
  await expectMore(before, { visits: 1, views: 4 });
  await page.waitForTimeout(6_000);
  const events = sentTo('events')
    .slice(sent)
    .map((message) => (message.events ?? []).map(({ path }) => path));
  expect(events).toHaveLength(4);
  expect(events.slice(1)).toEqual([['/a'], ['/b'], ['/c']]);
  await context.close();
});

test('later pages of a visit wait for the connection too', async ({ browser }) => {
  const context = await visitor(browser);
  const before = await numbers();
  const page = await context.newPage();
  await arrive(page, 'accept');
  await expectMore(before, { visits: 1, views: 1 });
  await context.setOffline(true);
  await see(page, '/seen-offline');
  await page.waitForTimeout(6_000);
  await see(page, '/seen-offline-too');
  await context.setOffline(false);
  await expectMore(before, { visits: 1, views: 3 });
  // And where the browser believes it is online: it asks again by itself.
  const restore = publisher?.cut('/public/analytics/');
  await see(page, '/unheard');
  await page.waitForTimeout(6_500);
  restore?.();
  await expectMore(before, { visits: 1, views: 4 });
  await context.close();
});

test('reloading, and closing the browser, before the connection is back', async ({ browser }) => {
  const context = await visitor(browser);
  const before = await numbers();
  const page = await context.newPage();
  await page.goto(pageLink);
  await loaded(page);
  await context.setOffline(true);
  await page.click('#accept');
  await see(page, '/gone-with-the-page');
  await expect.poll(() => remembered(page)).toEqual({ visit: true, unconfirmed: false });
  // A reload has nothing to show. What the page held is gone, and the visit's first page isn't.
  await page.reload().catch(() => null);
  // No page of the business is open any more, so the connection can come back to copy the storage.
  await page.close();
  await context.setOffline(false);
  const kept = await context.storageState();
  await context.close();
  expect(await numbers()).toEqual(before);

  const again = await visitor(browser, { storageState: kept });
  const sent = sentTo('events').length;
  const back = await open(again, '/about');
  await expectMore(before, { visits: 1, views: 2 });
  await back.reload();
  await loaded(back);
  await expectMore(before, { visits: 1, views: 3 });
  expect(registrationsAfter(sent)).toHaveLength(1);
  await again.close();
});

test('withdrawn or deleted without a connection: nothing that waited is ever sent', async ({
  browser,
}) => {
  const before = await numbers();
  for (const how of ['refuse', 'forget', 'other tab']) {
    const context = await visitor(browser);
    const page = await context.newPage();
    await page.goto(pageLink);
    await loaded(page);
    const other = await open(context, '/about');
    await context.setOffline(true);
    await page.click('#accept');
    await see(page, '/waiting');
    await page.waitForTimeout(500);
    if (how === 'forget') {
      await page.evaluate(() => {
        localStorage.setItem('choice', 'denied');
        (window as unknown as { nithly: (command: string) => void }).nithly('forget');
      });
    } else {
      await (how === 'refuse' ? page : other).click('#refuse');
    }
    const sent = sentTo('events').length;
    await context.setOffline(false);
    await expect.poll(() => remembered(page)).toEqual({ visit: false, unconfirmed: false });
    await see(page, '/after');
    await open(context, '/contact');
    await page.waitForTimeout(8_000);
    expect(sentTo('events').length, how).toBe(sent);
    await context.close();
  }
  expect(await numbers()).toEqual(before);
});
