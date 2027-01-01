import { randomUUID } from 'node:crypto';
import {
  expect,
  request as requests,
  type APIRequestContext,
  type Browser,
  type BrowserContextOptions,
  type Page,
} from '@playwright/test';
import {
  campaignDetail,
  campaignPerformance,
  campaignRef,
  createdApiKey,
  formDetail,
  responseSearchResult,
  trackingLink,
  websiteAnalytics,
} from '../../src/api/contracts/contracts';
import { startPublisher } from '../publisher';
import { accept, apiOrigin, ownerState, readSeed } from '../stack';

/**
 * The business the visitors of these tests come to: its website, a campaign with links, a form and
 * an API key, and what its owner sees. Each test file opens one of its own in each browser.
 */
export const seed = readSeed();
const workspace = `${apiOrigin}/api/v1/organizations/${seed.orgId}`;
export const site = `http://${seed.hostname}`;
export let owner: APIRequestContext;
/** The business's own server: no browser origin, no session, only its key. */
let shopServer: APIRequestContext;
export let publisher: Awaited<ReturnType<typeof startPublisher>> | undefined;
export const campaign = { id: '', name: '' };
let form = { id: '', emailKey: '', endpoint: '' };
let secret = '';
export let pageLink = '';
export let formLink = '';
let run = '';
export const email = (who: string) => `${who}.${run}@e2e.example.test`;

type Method = 'get' | 'post' | 'patch';
export const ask = async (method: Method, path: string, data?: unknown): Promise<unknown> => {
  const answer = await owner[method](
    `${workspace}${path}`,
    data === undefined ? {} : { data: data as object },
  );
  expect(answer.ok(), `${method} ${path}: ${String(answer.status())}`).toBe(true);
  return answer.json();
};
export const results = async (query = '') =>
  campaignPerformance.parse(await ask('get', `/campaigns/${campaign.id}/performance${query}`));
/** Visits arrive in batches and contacts follow in the background, so wait for the numbers. */
export const expectResults = (expected: Record<string, number>, query = '') =>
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

/** A campaign, a form and links of their own for one test file in one browser. */
export const openShop = async (baseURL: string | undefined, projectName: string, label: string) => {
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  // Plain words: a random name would look like a tracking code, which Nithly keeps out of links.
  campaign.name = `${label} ${projectName.replaceAll('-', ' ')}`;
  run = `${projectName}.${randomUUID().slice(0, 6)}`;
  shopServer = await requests.newContext({ storageState: { cookies: [], origins: [] } });
  owner = await requests.newContext({
    storageState: ownerState,
    extraHTTPHeaders: { ...accept, Origin: new URL(baseURL).origin },
  });
  const created = formDetail.parse(
    await ask('post', '/forms', {
      name: `${label} offer ${projectName}`,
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
      name: `${label} key ${projectName}`,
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
};
type Sent = {
  session?: string;
  deletionKey?: string;
  keys?: string[];
  events?: { n: number; path: string }[];
};
/** What browsers sent about visits so far, whether or not it got through. */
export const sentTo = (kind: 'events' | 'withdraw' | 'forget') =>
  (publisher?.sent ?? [])
    .filter(({ url }) => url.endsWith(`/${kind}`))
    .map(({ body }) => JSON.parse(body) as Sent);
/**
 * The deletion key left the browser only to register a visit, with its first event and a few times
 * at most, or to ask for a deletion. It was in no address and in nothing else.
 */
const expectKeysKept = () => {
  const registrations = sentTo('events').filter(({ deletionKey }) => deletionKey !== undefined);
  const keys = new Set([
    ...registrations.map(({ deletionKey }) => deletionKey ?? ''),
    ...sentTo('forget').flatMap((message) => message.keys ?? []),
  ]);
  expect(keys.size).toBeGreaterThan(0);
  const times = new Map<string, number>();
  for (const { session = '', events } of registrations) {
    expect(events?.map(({ n }) => n)).toEqual([1]);
    times.set(session, (times.get(session) ?? 0) + 1);
  }
  expect(Math.max(...times.values())).toBeLessThanOrEqual(5);
  for (const { url, body } of publisher?.sent ?? []) {
    const rest = { ...(JSON.parse(body) as Sent), deletionKey: undefined, keys: undefined };
    for (const key of keys) {
      expect(url).not.toContain(key);
      expect(JSON.stringify(rest)).not.toContain(key);
    }
  }
};
export const closeShop = async () => {
  expectKeysKept();
  publisher?.stop();
  await owner.dispose();
  await shopServer.dispose();
};

/** Someone else's browser: this project's engine and screen, with nothing remembered. */
export const visitor = async (browser: Browser, options: BrowserContextOptions = {}) => {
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
export const arrive = async (page: Page, choice: 'accept' | 'refuse') => {
  await page.goto(pageLink);
  await page.waitForFunction(() => '__nithlyAnalytics' in window);
  await page.click(`#${choice}`);
};
/** As the business's own form asks for it: with a callback. */
export const sessionOf = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string | null>((done) => {
        (
          window as unknown as {
            nithly: (command: string, done: (session: string | null) => void) => void;
          }
        ).nithly('session', done);
      }),
  );
/**
 * As long as a person takes to answer. Every visitor here has one address: answers this many from
 * one address that also come within three seconds are kept as spam, as they should be.
 */
export const answering = (page: Page) => page.waitForTimeout(3_300);
export const answerEmbed = async (page: Page, who: string) => {
  const frame = page.frameLocator('iframe[data-nithly-form]');
  await frame.getByLabel('Email address').fill(email(who));
  await answering(page);
  // A double press is one response.
  await frame.getByRole('button', { name: 'Submit' }).dblclick();
  await expect(frame.getByRole('status')).toContainText('received your response');
};
export const answerHosted = async (page: Page, who: string) => {
  await page.getByLabel('Email address').fill(email(who));
  await answering(page);
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('status')).toContainText('received your response');
};
export const answerApi = async (
  who: string,
  session: string | null,
  key: string = randomUUID(),
) => {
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
export const responsesFrom = async (who: string) =>
  responseSearchResult
    .parse(await ask('post', `/forms/${form.id}/submissions/search`, { email: email(who) }))
    .items.map(({ id }) => id);
export const review = async (ids: string[], action: 'spam' | 'not-spam') => {
  for (const id of ids) await ask('post', `/forms/${form.id}/submissions/${id}/${action}`);
};
/** What the tracking script keeps in this browser, apart from deletion keys. */
export const remembered = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => /^nithly:v2:[0-9a-f-]{36}$/u.test(name));
    return {
      visit: key !== undefined,
      unconfirmed: Object.keys(localStorage).some((name) => name.endsWith(':w')),
    };
  });
/** As if the visitor had done nothing for so many minutes. */
export const restFor = (page: Page, minutes: number) =>
  page.evaluate((ms) => {
    for (const [name, value] of Object.entries(localStorage)) {
      if (!/^nithly:v2:[0-9a-f-]{36}$/u.test(name)) continue;
      const kept = JSON.parse(String(value)) as { visit: { l: number } };
      kept.visit.l -= ms;
      localStorage.setItem(name, JSON.stringify(kept));
    }
  }, minutes * 60_000);
