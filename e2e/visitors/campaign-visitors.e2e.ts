import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { contactPage } from '../../src/api/contracts/contracts';
import { apiOrigin, ownerState } from '../stack';
import {
  answerApi,
  answerEmbed,
  answerHosted,
  arrive,
  ask,
  campaign,
  closeShop,
  email,
  expectResults,
  formLink,
  openShop,
  owner,
  pageLink,
  responsesFrom,
  restFor,
  results,
  review,
  seed,
  sessionOf,
  site,
  visitor,
} from './shop';

/**
 * What a campaign makes of its visitors, in each browser: a campaign link through a redirect,
 * consent kept from page to page, and the embedded, hosted and API ways to answer; then refusal,
 * withdrawal, a later direct visit, repeats, and spam reviews. Each browser has a campaign of its
 * own. Browsers here are engines and emulated screens, not phones: see docs/marketing.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });
test.setTimeout(120_000);

test.beforeAll(({ baseURL }, { project }) => openShop(baseURL, project.name, 'Rainy season'));
test.afterAll(closeShop);

test('one visit, its responses embedded and by API, and one on the form’s own page', async ({
  browser,
}) => {
  const context = await visitor(browser);
  const page = await context.newPage();
  await arrive(page, 'accept');
  // The redirect kept the page's own parameter and every tag.
  const arrived = new URL(page.url());
  expect(arrived.pathname).toBe('/offer');
  expect(Object.fromEntries(arrived.searchParams)).toMatchObject({
    ref: 'flyer',
    utm_source: 'whatsapp',
    utm_medium: 'social',
  });
  const session = await sessionOf(page);
  expect(session).toMatch(/^[\w-]{22}$/u);
  await page.getByRole('link', { name: 'About' }).click();
  await page.waitForURL('**/about');
  await page.getByRole('link', { name: 'Contact' }).click();
  await page.waitForURL('**/contact');
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  // A reference is made each time it is asked for. Its first part says which visit.
  const again = await sessionOf(page);
  expect(again).not.toBe(session);
  expect(again?.slice(0, 12), 'the same visit on every page').toBe(session?.slice(0, 12));
  await expectResults({ visits: 1 });
  await answerEmbed(page, 'ngozi');
  // The API twice with one key: a retry, not another response.
  const [key, reference] = [randomUUID(), await sessionOf(page)];
  expect([201, 200]).toContain(await answerApi('ngozi', reference, key));
  expect([201, 200]).toContain(await answerApi('ngozi', reference, key));
  expect(await answerApi('ngozi', await sessionOf(page))).toBe(201);
  // A reference that was used already is no proof of a visit: received, with no source.
  expect(await answerApi('repeated', reference)).toBe(201);
  // The form's own page can't tell whether the visitor still agrees: received, with no source.
  await page.getByRole('link', { name: 'Our form' }).click();
  await page.waitForURL('**/f/**');
  expect(new URL(page.url()).hash, 'nothing about the visit is passed on').toBe('');
  await answerHosted(page, 'ngozi');

  await expectResults({ visits: 1, conversions: 3, measured: 1, converted: 1, newContacts: 1 });
  // Later, straight to the website: another visit, without the campaign.
  await page.goto(`${site}/about`);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  await restFor(page, 31);
  await page.goto(`${site}/contact`);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  await expect
    .poll(async () => (await sessionOf(page))?.slice(0, 12))
    .not.toBe(session?.slice(0, 12));
  await page.waitForTimeout(6_000);
  await answerEmbed(page, 'ngozi');
  await expectResults({ conversions: 3, visits: 1 });
  await expectResults({ conversions: 4 }, '?days=1&model=first');
  await context.close();
});

test('refusing, withdrawing and arriving at the form itself: every form works, nothing is made up', async ({
  browser,
}) => {
  // Refused: the form works; the response has no source and there is no visit.
  const refused = await visitor(browser);
  const page = await refused.newPage();
  await arrive(page, 'refuse');
  expect(await sessionOf(page)).toBeNull();
  await page.getByRole('link', { name: 'Contact' }).click();
  await answerEmbed(page, 'refused');
  await refused.close();

  // Accepted, then withdrawn before answering: a visit that never converts.
  const withdrawn = await visitor(browser);
  const other = await withdrawn.newPage();
  await arrive(other, 'accept');
  expect(await sessionOf(other)).not.toBeNull();
  await other.getByRole('link', { name: 'Contact' }).click();
  await other.waitForURL('**/contact');
  await expectResults({ visits: 2 });
  await other.click('#refuse');
  await other.reload();
  await answerEmbed(other, 'withdrawn');
  await withdrawn.close();

  // The campaign's link straight to the form's own page: nobody agreed to anything there, so the
  // response is received and has no source.
  const direct = await visitor(browser);
  const hosted = await direct.newPage();
  await hosted.goto(formLink);
  await answerHosted(hosted, 'direct');
  await direct.close();
  // And the API without a visit: accepted, with no source.
  expect(await answerApi('nosource', null)).toBe(201);

  await expectResults({ visits: 2, conversions: 3, measured: 2, converted: 1, newContacts: 1 });
  for (const who of ['refused', 'withdrawn', 'direct', 'nosource']) {
    expect(await responsesFrom(who), who).toHaveLength(1);
  }
});

test('spam reviews move the rate, the goal, reports and contacts together, and back', async () => {
  const ids = await responsesFrom('ngozi');
  expect(ids).toHaveLength(5);
  await review(ids, 'spam');
  await expectResults({ visits: 2, conversions: 0, measured: 2, converted: 0 });
  const goalValue = async () =>
    (await results()).goals.find(({ metric }) => metric === 'conversions')?.value;
  expect(await goalValue()).toBe(0);
  await review(ids, 'not-spam');
  await expectResults({ visits: 2, conversions: 3, measured: 2, converted: 1, newContacts: 1 });
  expect(await goalValue()).toBe(3);

  // Reports for this campaign, and its people, agree.
  expect(await ask('get', `/reports/traffic?days=1&campaignId=${campaign.id}`)).toMatchObject({
    sessions: 2,
    conversion: { measured: 2, converted: 1 },
  });
  const { items } = contactPage.parse(
    await ask('post', '/contacts/search', {
      campaign: { id: campaign.id, contact: 'new' },
    }),
  );
  expect(items.map((contact) => contact.email)).toEqual([email('ngozi')]);
});

/**
 * What the apps' own browsers call themselves. Only the name is tried here, in this engine: it
 * shows their visits aren't taken for robots, not how the apps themselves behave.
 */
const inApp = {
  'WhatsApp on Android':
    'Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 WhatsApp/2.25',
  'Instagram on iPhone':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 400.0.0.0 (iPhone17,1; iOS 26_1; en_US; scale=3.00; 1206x2622)',
  'Facebook on Android':
    'Mozilla/5.0 (Linux; Android 16; SM-S931B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/540.0.0.0;]',
};
test('visits from in-app browsers’ names are counted once each', async ({ browser }) => {
  const before = (await results()).results.visits;
  for (const [index, userAgent] of Object.values(inApp).entries()) {
    const context = await visitor(browser, { userAgent });
    const page = await context.newPage();
    // What these apps add to a link of their own is left out, and spoils nothing.
    await page.goto(`${pageLink}&fbclid=synthetic`);
    await page.waitForFunction(() => '__nithlyAnalytics' in window);
    await page.click('#accept');
    await expectResults({ visits: before + index + 1 });
    await context.close();
  }
});

test('the campaign’s page, its export and the person’s history say the same', async ({ page }) => {
  await page.goto(`/organizations/${seed.orgId}/campaigns/${campaign.id}`);
  const region = page.getByRole('region', { name: 'Results' });
  await expect(region).toContainText('20%');
  await expect(region).toContainText('1 of 5 tracked visits');
  await expect(page.getByRole('region', { name: 'Goals' })).toContainText('3 of 3 · Reached, 100%');

  const { ticket } = (await ask('post', '/campaign-exports', { state: 'all' })) as {
    ticket: string;
  };
  const file = await owner.post(`${apiOrigin}/api/v1/exports/download`, { data: { ticket } });
  const lines = (await file.text()).trim().split('\n');
  expect(lines[0]).toContain('Conversion rate (%)');
  expect(lines.find((line) => line.includes(campaign.name))).toContain('"5","1","20.0"');

  await region.getByRole('link', { name: 'See them' }).first().click();
  await page
    .getByRole('table', { name: 'Campaign contacts' })
    .getByRole('link', { name: email('ngozi') })
    .click();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
  await expect(page.getByRole('link', { name: campaign.name }).first()).toBeVisible();
});
