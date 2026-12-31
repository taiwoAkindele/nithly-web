import { randomUUID } from 'node:crypto';
import {
  expect,
  request as requests,
  test,
  type APIRequestContext,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from '@playwright/test';
import {
  campaignDetail,
  campaignPerformance,
  campaignRef,
  contactPage,
  createdApiKey,
  formDetail,
  responseSearchResult,
  trackingLink,
  websiteAnalytics,
} from '../../src/api/contracts/contracts';
import { startPublisher } from '../publisher';
import { accept, apiOrigin, ownerState, readSeed } from '../stack';

/**
 * What a campaign makes of its visitors, in each browser: a campaign link through a redirect,
 * consent kept from page to page, and the embedded, hosted and API ways to answer; then refusal,
 * withdrawal, a later direct visit, repeats, and spam reviews. Each browser has a campaign of its
 * own. Browsers here are engines and emulated screens, not phones: see docs/marketing.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });
test.setTimeout(120_000);

const seed = readSeed();
const workspace = `${apiOrigin}/api/v1/organizations/${seed.orgId}`;
const site = `http://${seed.hostname}`;
let owner: APIRequestContext;
/** The business's own server: no browser origin, no session, only its key. */
let shopServer: APIRequestContext;
let publisher: Awaited<ReturnType<typeof startPublisher>> | undefined;
const campaign = { id: '', name: '' };
let form = { id: '', emailKey: '', endpoint: '' };
let secret = '';
let pageLink = '';
let formLink = '';
let run = '';
const email = (who: string) => `${who}.${run}@e2e.example.test`;

type Method = 'get' | 'post' | 'patch';
const ask = async (method: Method, path: string, data?: unknown): Promise<unknown> => {
  const answer = await owner[method](
    `${workspace}${path}`,
    data === undefined ? {} : { data: data as object },
  );
  expect(answer.ok(), `${method} ${path}: ${String(answer.status())}`).toBe(true);
  return answer.json();
};
const results = async (query = '') =>
  campaignPerformance.parse(await ask('get', `/campaigns/${campaign.id}/performance${query}`));
/** Visits arrive in batches and contacts follow in the background, so wait for the numbers. */
const expectResults = (expected: Record<string, number>, query = '') =>
  expect
    .poll(
      async () => {
        const { results: counted, conversion } = await results(query);
        const all: Record<string, number> = { ...counted, ...conversion };
        return Object.fromEntries(Object.keys(expected).map((key) => [key, all[key]]));
      },
      { timeout: 30_000 },
    )
    .toEqual(expected);

test.beforeAll(async ({ baseURL }, { project }) => {
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  // Plain words: a random name would look like a tracking code, which Nithly keeps out of links.
  campaign.name = `Rainy season ${project.name.replaceAll('-', ' ')}`;
  run = `${project.name}.${randomUUID().slice(0, 6)}`;
  shopServer = await requests.newContext({ storageState: { cookies: [], origins: [] } });
  owner = await requests.newContext({
    storageState: ownerState,
    extraHTTPHeaders: { ...accept, Origin: new URL(baseURL).origin },
  });
  const created = formDetail.parse(
    await ask('post', '/forms', {
      name: `Offer ${project.name}`,
      websiteId: seed.websiteId,
      operationId: randomUUID(),
    }),
  );
  const { apiGuide, links } = formDetail.parse(
    await ask('post', `/forms/${created.id}/publish`, { draftRevision: created.draftRevision }),
  );
  const field = apiGuide?.fields[0];
  if (!apiGuide || !field || !links) throw new Error('Expected a published form.');
  form = { id: created.id, emailKey: field.id, endpoint: apiGuide.endpoint };
  ({ secret } = createdApiKey.parse(
    await ask('post', `/websites/${seed.websiteId}/api-keys`, {
      name: `Key ${project.name}`,
      environment: 'production',
    }),
  ));
  const { environments } = websiteAnalytics.parse(
    await ask('get', `/websites/${seed.websiteId}/analytics`),
  );
  const production = environments.find(({ environment }) => environment === 'production');
  if (!production) throw new Error('Expected the production environment.');

  ({ id: campaign.id } = campaignRef.parse(
    await ask('post', '/campaigns', {
      name: campaign.name,
      goals: [
        { metric: 'conversions', target: 3 },
        { metric: 'visits', target: 10 },
      ],
      operationId: randomUUID(),
    }),
  ));
  const planned = campaignDetail.parse(await ask('get', `/campaigns/${campaign.id}`));
  await ask('post', `/campaigns/${campaign.id}/start`, { revision: planned.revision });
  const makeLink = async (name: string, content: string, destination: object) => {
    const { url } = trackingLink.parse(
      await ask('post', '/campaign-links', {
        campaignId: campaign.id,
        name,
        destination,
        channel: 'whatsapp',
        paid: false,
        tags: { source: 'whatsapp', medium: 'social', content },
        operationId: randomUUID(),
      }),
    );
    if (!url) throw new Error('Expected a link.');
    return url;
  };
  // Its page already has something in its address, which the link must keep.
  // Links lead only to https pages; the test's website has no certificate, so it's opened as http.
  const shop = await makeLink('Shop page', 'page', {
    type: 'page',
    url: `https://${seed.hostname}/go?ref=flyer`,
  });
  pageLink = shop.replace(/^https:/u, 'http:');
  formLink = await makeLink('Form', 'form', { type: 'form', formId: form.id });
  publisher = await startPublisher(seed.hostname, {
    trackingId: production.trackingId,
    embed: `<iframe data-nithly-form src="${links.page}?embed=1" title="Offer form" style="width:100%;height:640px;border:0"></iframe><script src="${links.embedScript}" async></script>`,
    formLink: links.page,
  });
});
test.afterAll(async () => {
  publisher?.stop();
  await owner.dispose();
  await shopServer.dispose();
});

/** Someone else's browser: this project's engine and screen, with nothing remembered. */
const visitor = async (browser: Browser, options: BrowserContextOptions = {}) => {
  if (!publisher) throw new Error('Expected the business’s website.');
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    proxy: publisher.proxy,
    ...options,
  });
  // Automated browsers are never tracked, so these say they aren't (analytics.e2e.ts checks that).
  await context.addInitScript(() =>
    Object.defineProperty(navigator, 'webdriver', { get: () => false }),
  );
  return context;
};
const arrive = async (page: Page, choice: 'accept' | 'refuse') => {
  await page.goto(pageLink);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  await page.click(`#${choice}`);
};
const sessionOf = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { nithly: (command: string) => string | null }).nithly('session'),
  );
/**
 * As long as a person takes to answer. Every visitor here has one address: answers this many from
 * one address that also come within three seconds are kept as spam, as they should be.
 */
const answering = (page: Page) => page.waitForTimeout(3_300);
const answerEmbed = async (page: Page, who: string) => {
  const frame = page.frameLocator('iframe[data-nithly-form]');
  await frame.getByLabel('Email address').fill(email(who));
  await answering(page);
  // A double press is one response.
  await frame.getByRole('button', { name: 'Submit' }).dblclick();
  await expect(frame.getByRole('status')).toContainText('received your response');
};
const answerHosted = async (page: Page, who: string) => {
  await page.getByLabel('Email address').fill(email(who));
  await answering(page);
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('status')).toContainText('received your response');
};
const answerApi = async (who: string, session: string | null, key: string = randomUUID()) => {
  const endpoint = new URL(form.endpoint);
  const answer = await shopServer.post(new URL(endpoint.pathname, apiOrigin).href, {
    headers: { Host: endpoint.host, Authorization: `Bearer ${secret}`, 'Idempotency-Key': key },
    data: {
      answers: { [form.emailKey]: email(who) },
      ...(session && { attribution: { session } }),
    },
  });
  return answer.status();
};
const responsesFrom = async (who: string) =>
  responseSearchResult
    .parse(await ask('post', `/forms/${form.id}/submissions/search`, { email: email(who) }))
    .items.map(({ id }) => id);
const review = async (ids: string[], action: 'spam' | 'not-spam') => {
  for (const id of ids) await ask('post', `/forms/${form.id}/submissions/${id}/${action}`);
};

test('one visit, three responses: embedded, hosted and API, across pages and a redirect', async ({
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
  expect(await sessionOf(page), 'the same visit on every page').toBe(session);
  await expectResults({ visits: 1 });
  await answerEmbed(page, 'ngozi');
  await page.getByRole('link', { name: 'Our form' }).click();
  await answerHosted(page, 'ngozi');
  // The API twice with one key: a retry, not another response.
  const key = randomUUID();
  expect([201, 200]).toContain(await answerApi('ngozi', session, key));
  expect([201, 200]).toContain(await answerApi('ngozi', session, key));

  await expectResults({ visits: 1, conversions: 3, measured: 1, converted: 1, newContacts: 1 });
  // Later, straight to the website: another visit, without the campaign.
  await page.goto(`${site}/about`);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  await page.evaluate(() => sessionStorage.removeItem('nithly:v1:s'));
  await page.goto(`${site}/contact`);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  await expect.poll(() => sessionOf(page)).not.toBe(session);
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
  await expectResults({ visits: 1 });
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
  expect(ids).toHaveLength(4);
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
