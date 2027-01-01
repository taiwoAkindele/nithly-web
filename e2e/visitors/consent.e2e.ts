import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { trafficReport } from '../../src/api/contracts/contracts';
import { ownerState } from '../stack';
import {
  answerEmbed,
  answerHosted,
  arrive,
  ask,
  campaign,
  closeShop,
  email,
  expectResults,
  openShop,
  pageLink,
  publisher,
  remembered,
  responsesFrom,
  results,
  sentTo,
  sessionOf,
  site,
  visitor,
} from './shop';

/**
 * Consent, in each browser: one visit in all tabs, withdrawal that reaches every tab and the
 * server, and no response with a source unless the visitor agreed at the moment of sending it,
 * however slow or broken the connection is. Every response is received in each case.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });
test.setTimeout(120_000);
test.beforeAll(({ baseURL }, { project }) => openShop(baseURL, project.name, 'Harvest week'));
test.afterAll(closeShop);

const open = async (context: BrowserContext, path: string) => {
  const page = await context.newPage();
  await page.goto(`${site}${path}`);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  return page;
};
const visitOf = async (page: Page) => (await sessionOf(page))?.slice(0, 12) ?? null;
const pageViews = async () =>
  trafficReport.parse(await ask('get', `/reports/traffic?days=1&campaignId=${campaign.id}`))
    .pageViews;
const network = () => {
  if (!publisher) throw new Error('Expected the business’s website.');
  return publisher;
};
/** The response is there, and the campaign's numbers are as before. */
const expectNoSource = async (who: string, before: Awaited<ReturnType<typeof results>>) => {
  expect(await responsesFrom(who), who).toHaveLength(1);
  const { conversions, visits } = before.results;
  await expectResults({ conversions, visits, converted: before.conversion.converted });
};

test('three tabs are one visit, and withdrawing in one ends it in all', async ({ browser }) => {
  const context = await visitor(browser);
  const first = await context.newPage();
  await arrive(first, 'accept');
  const second = await open(context, '/contact');
  const third = await open(context, '/contact');
  const visit = await visitOf(first);
  expect(visit).not.toBeNull();
  expect(await visitOf(second)).toBe(visit);
  expect(await visitOf(third)).toBe(visit);
  await expectResults({ visits: 1 });
  await expect.poll(pageViews, { timeout: 15_000 }).toBe(3);

  // Two tabs answer at the same time: two responses of one visit.
  await Promise.all([answerEmbed(second, 'tab-two'), answerEmbed(third, 'tab-three')]);
  await expectResults({ visits: 1, conversions: 2, measured: 1, converted: 1 });

  // Withdrawn in a tab without a form, while another has a form half filled in.
  await second.reload();
  await second.waitForFunction(() => '__nithlyAnalytics' in window);
  const field = second.frameLocator('iframe[data-nithly-form]').getByLabel('Email address');
  await field.fill(email('half-filled'));
  const before = await results();
  await first.click('#refuse');
  for (const page of [first, second, third]) {
    await expect.poll(() => sessionOf(page)).toBeNull();
  }
  await expect(field).toHaveValue(email('half-filled'));
  await answerEmbed(second, 'half-filled');
  await expectNoSource('half-filled', before);
  await expect.poll(() => remembered(first)).toEqual({ visit: false, unconfirmed: false });
  // Nothing more is counted, in any tab.
  const views = await pageViews();
  await third.evaluate(() => window.history.pushState({}, '', '/later'));
  await open(context, '/about');
  await third.waitForTimeout(6_000);
  expect(await pageViews()).toBe(views);
  await context.close();
});

test('withdrawing while a response is on its way: received, without a source', async ({
  browser,
}) => {
  const context = await visitor(browser);
  const page = await context.newPage();
  await arrive(page, 'accept');
  await page.goto(`${site}/contact`);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  const other = await open(context, '/about');
  const { visits } = (await results()).results;
  await expect.poll(async () => (await pageViews()) >= visits).toBe(true);
  const before = await results();
  const release = network().hold('/f/');
  const sending = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().includes('/f/'),
  );
  const answered = answerEmbed(page, 'on-its-way');
  await sending;
  await other.click('#refuse');
  await expect.poll(() => remembered(other)).toEqual({ visit: false, unconfirmed: false });
  release();
  await answered;
  await expectNoSource('on-its-way', before);
  await context.close();
});

test('offline, and a server that never hears of the withdrawal: no form relies on it', async ({
  browser,
}) => {
  const context = await visitor(browser);
  const page = await context.newPage();
  await arrive(page, 'accept');
  await expect.poll(() => visitOf(page)).not.toBeNull();
  const form = await open(context, '/contact');
  await form.waitForTimeout(6_000);
  const before = await results();
  const views = await pageViews();

  // Another page is seen without a connection, and then consent is withdrawn.
  const restore = network().cut('/public/analytics/');
  await context.setOffline(true);
  await page.evaluate(() => window.history.pushState({}, '', '/offline'));
  await page.click('#refuse');
  await expect.poll(() => remembered(page)).toEqual({ visit: false, unconfirmed: true });
  await context.setOffline(false);

  // Forms work again, while the server still takes the visit for a current one.
  await answerEmbed(form, 'unheard');
  await expectNoSource('unheard', before);
  await form.getByRole('link', { name: 'Our form' }).click();
  await form.waitForURL('**/f/**');
  await answerHosted(form, 'unheard-hosted');
  await expectNoSource('unheard-hosted', before);

  // Once it can be reached, a later page tells it, though nothing is collected there.
  restore();
  const later = await open(context, '/about');
  await expect.poll(() => remembered(later)).toEqual({ visit: false, unconfirmed: false });
  expect(await pageViews()).toBe(views);
  await context.close();
});

test('a form sent the moment another tab withdraws has no source, though the server never heard', async ({
  browser,
}) => {
  const context = await visitor(browser);
  const page = await context.newPage();
  await arrive(page, 'accept');
  const form = await open(context, '/contact');
  await expect.poll(() => visitOf(form)).not.toBeNull();
  const restore = network().cut('/withdraw');
  // Asked again and again, each time with no pause between the withdrawal and the question.
  for (let round = 0; round < 10; round += 1) {
    await page.click('#refuse');
    expect(await sessionOf(form), `round ${String(round)}`).toBeNull();
    for (const tab of [page, form]) await tab.click('#accept');
    expect(await sessionOf(form)).not.toBeNull();
  }
  // And with a real form.
  await page.waitForTimeout(6_000);
  const before = await results();
  const frame = form.frameLocator('iframe[data-nithly-form]');
  await frame.getByLabel('Email address').fill(email('same-moment'));
  await form.waitForTimeout(3_300);
  await page.click('#refuse');
  await frame.getByRole('button', { name: 'Submit' }).click();
  await expect(frame.getByRole('status')).toContainText('received your response');
  await expectNoSource('same-moment', before);
  restore();
  await context.close();
});

test('a visit that can’t be registered: forms work without a source, and it is counted once later', async ({
  browser,
}) => {
  const context = await visitor(browser);
  const before = await results();
  const views = await pageViews();
  const restore = network().cut('/events');
  const page = await context.newPage();
  await arrive(page, 'accept');
  const form = await open(context, '/contact');
  await answerEmbed(form, 'unregistered');
  await expectNoSource('unregistered', before);

  // The server answers again. No browser hears of that, and the script asks less and less often: the
  // form above may have put its next attempt 80 seconds away. Until then the next form asks, as
  // here, but not within two seconds of the last time. The same registration goes again, and then
  // what waited for it.
  restore();
  await form.waitForTimeout(2_100);
  expect(await sessionOf(form)).not.toBeNull();
  await expectResults({ visits: before.results.visits + 1 });
  await expect.poll(pageViews, { timeout: 15_000 }).toBe(views + 2);
  await form.reload();
  await form.waitForFunction(() => '__nithlyAnalytics' in window);
  await answerEmbed(form, 'registered-later');
  await expectResults({
    visits: before.results.visits + 1,
    conversions: before.results.conversions + 1,
  });
  await context.close();
});

test('a browser without a connection: what was seen is counted once, as soon as it is back', async ({
  browser,
}) => {
  const context = await visitor(browser);
  const before = await results();
  const views = await pageViews();
  const page = await context.newPage();
  await page.goto(pageLink);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  const form = await open(context, '/contact');
  const sent = sentTo('events').length;

  // Nothing is stood in for here: the browser itself is offline, and knows it.
  await context.setOffline(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await page.click('#accept');
  await page.evaluate(() => window.history.pushState({}, '', '/seen-offline'));
  // Two attempts fail, and a form asks for a source: the script's next own attempt is far away.
  await page.waitForTimeout(7_500);
  await sessionOf(page);
  await page.waitForTimeout(2_500);
  expect(sentTo('events')).toHaveLength(sent);
  expect((await results()).results.visits).toBe(before.results.visits);

  const back = Date.now();
  await context.setOffline(false);
  await expect.poll(() => sentTo('events').length, { timeout: 10_000 }).toBeGreaterThan(sent);
  // By the browser's own word that it is back, and long before that attempt.
  expect(Date.now() - back).toBeLessThan(10_000);
  await expectResults({ visits: before.results.visits + 1 });
  await expect.poll(pageViews, { timeout: 15_000 }).toBe(views + 2);

  // A form sent now has its source, and the visit is still one.
  await form.reload();
  await form.waitForFunction(() => '__nithlyAnalytics' in window);
  await answerEmbed(form, 'back-online');
  await expectResults({
    visits: before.results.visits + 1,
    conversions: before.results.conversions + 1,
  });
  const registered = sentTo('events')
    .slice(sent)
    .filter(({ deletionKey }) => deletionKey !== undefined);
  expect(registered).toHaveLength(1);
  await context.close();
});

test('withdrawing or deleting while a registration waits: it is never sent again', async ({
  browser,
}) => {
  const before = await results();
  const views = await pageViews();
  for (const how of ['refuse', 'forget']) {
    const context = await visitor(browser);
    const restore = network().cut('/events');
    const page = await context.newPage();
    await arrive(page, 'accept');
    const other = await open(context, '/about');
    await page.evaluate(() => window.history.pushState({}, '', '/waiting'));
    await page.waitForTimeout(6_000);
    if (how === 'refuse') {
      await page.click('#refuse');
    } else {
      await page.evaluate(() => {
        localStorage.setItem('choice', 'denied');
        (window as unknown as { nithly: (command: string) => void }).nithly('forget');
      });
    }
    await expect.poll(() => remembered(other)).toEqual({ visit: false, unconfirmed: false });
    const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(kept).not.toContain('landingPath');
    expect(kept).not.toContain('/waiting');
    const sent = sentTo('events').length;
    restore();
    await other.evaluate(() => window.history.pushState({}, '', '/after'));
    await open(context, '/contact');
    // Longer than the next attempt would have waited.
    await page.waitForTimeout(21_000);
    expect(sentTo('events').length, how).toBe(sent);
    await context.close();
  }
  expect(await pageViews()).toBe(views);
  expect((await results()).results.visits).toBe(before.results.visits);
});

test('an event that was held up arrives after the withdrawal, and isn’t kept', async ({
  browser,
}) => {
  const context = await visitor(browser);
  const page = await context.newPage();
  await arrive(page, 'accept');
  await page.waitForTimeout(1_000);
  await expect.poll(async () => (await results()).results.visits).toBeGreaterThan(0);
  const views = await pageViews();
  const release = network().hold('/events');
  const late = page.waitForRequest((request) => request.url().endsWith('/events'));
  await page.evaluate(() => window.history.pushState({}, '', '/late'));
  await late;
  await page.click('#refuse');
  await expect.poll(() => remembered(page)).toEqual({ visit: false, unconfirmed: false });
  release();
  await page.waitForTimeout(1_500);
  expect(await pageViews()).toBe(views);
  await context.close();
});

test('closing the browser and coming back is the same visit; withdrawing offline is kept too', async ({
  browser,
}) => {
  const first = await visitor(browser);
  const page = await first.newPage();
  await arrive(page, 'accept');
  const visit = await visitOf(page);
  const { visits } = (await results()).results;
  await expect.poll(async () => (await results()).results.visits).toBeGreaterThanOrEqual(visits);
  const kept = await first.storageState();
  await first.close();

  const second = await visitor(browser, { storageState: kept });
  const back = await open(second, '/about');
  expect(await visitOf(back)).toBe(visit);
  const restore = network().cut('/public/analytics/');
  await back.click('#refuse');
  await expect.poll(() => remembered(back)).toEqual({ visit: false, unconfirmed: true });
  const left = await second.storageState();
  await second.close();
  restore();

  const third = await visitor(browser, { storageState: left });
  const again = await open(third, '/about');
  await expect.poll(() => remembered(again)).toEqual({ visit: false, unconfirmed: false });
  expect(await sessionOf(again)).toBeNull();
  await third.close();
});

test('a browser that stores nothing: forms work, and have no source', async ({ browser }) => {
  const context = await visitor(browser);
  await context.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
  });
  const page = await open(context, '/contact');
  await page.evaluate(() =>
    (window as unknown as { nithly: (...command: string[]) => void }).nithly('consent', 'granted'),
  );
  expect(await sessionOf(page)).toBeNull();
  const before = await results();
  await answerEmbed(page, 'blocked');
  await expectNoSource('blocked', before);
  await context.close();
});
