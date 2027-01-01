import { randomUUID } from 'node:crypto';
import { expect, test, type Page, type Request } from '@playwright/test';
import { createdApiKey, formDetail, websiteAnalytics } from '../../src/api/contracts/contracts';
import { accept, apiOrigin, formsOrigin, ownerState, readSeed } from '../stack';

/**
 * Headless Chromium says so in its user agent, and the server refuses such requests as automated.
 * The visitor pages present an ordinary, synthetic one; the test also checks that an unmodified
 * automated browser is still refused by both the script and the server.
 */
const visitorAgent =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0 Safari/537.36';

test.use({ storageState: ownerState, trace: 'off', screenshot: 'off', userAgent: visitorAgent });

/**
 * A synthetic business page on the seed's verified domain, served by the test itself: the
 * dashboard's one-tag snippet, then buttons standing in for the business's own consent tool and
 * its "delete my analytics data" choice.
 */
const publisherPage = (trackingId: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Synthetic shop</title>
<script async src="${formsOrigin}/assets/analytics/v1.js" data-tracking-id="${trackingId}"></script>
</head><body><h1>Synthetic shop</h1>
<button id="accept" onclick="nithly('consent','granted')">Accept analytics</button>
<button id="refuse" onclick="nithly('consent','denied')">Refuse analytics</button>
<button id="forget" onclick="nithly('forget')">Delete my analytics data</button>
</body></html>`;

const analyticsRequests = (page: Page) => {
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(`${formsOrigin}/api/v1/public/analytics/`)) sent.push(request);
  });
  return sent;
};
const storedVisitor = (page: Page) =>
  page.evaluate(
    () => Object.keys(window.localStorage).find((name) => name.startsWith('nithly:v2:')) ?? null,
  );
const storedDeletionKeys = (page: Page) =>
  page.evaluate(() => window.localStorage.getItem('nithly:v1:d'));

test('the tracking script waits for consent, honours withdrawal, and attributes a conversion', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(150_000);
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  const seed = readSeed();
  const site = `http://${seed.hostname}`;
  const headers = { ...accept, Origin: new URL(baseURL).origin };
  const websiteApi = `${apiOrigin}/api/v1/organizations/${seed.orgId}/websites/${seed.websiteId}`;
  const panel = websiteAnalytics.parse(
    await (await page.request.get(`${websiteApi}/analytics`, { headers })).json(),
  );
  const production = panel.environments.find(({ environment }) => environment === 'production');
  if (!production || !panel.scriptUrl) throw new Error('Analytics must be on in the e2e stack.');
  const readProduction = async () => {
    const read = websiteAnalytics.parse(
      await (await page.request.get(`${websiteApi}/analytics`, { headers })).json(),
    );
    const found = read.environments.find(({ environment }) => environment === 'production');
    if (!found) throw new Error('Expected the production environment.');
    return found;
  };
  // Automated browsers are never tracked, so each page presents an ordinary one.
  const serve = async (target: Page) => {
    await target.addInitScript(() =>
      Object.defineProperty(navigator, 'webdriver', { get: () => false }),
    );
    await target.route(`${site}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: publisherPage(production.trackingId) }),
    );
  };

  // Before consent: no request, nothing stored.
  await serve(page);
  const sent = analyticsRequests(page);
  await page.goto(`${site}/?utm_source=whatsapp&utm_campaign=e2e_promo`);
  await page.waitForFunction(() => typeof (window as { nithly?: unknown }).nithly === 'function');
  await page.waitForTimeout(1_500);
  expect(sent).toHaveLength(0);
  expect(await storedVisitor(page)).toBeNull();

  // Global Privacy Control counts as no consent, whatever the banner says.
  const private_ = await browser.newPage();
  await private_.addInitScript(() =>
    Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }),
  );
  await serve(private_);
  const privateSent = analyticsRequests(private_);
  await private_.goto(`${site}/`);
  await private_.click('#accept');
  await private_.waitForTimeout(6_000);
  expect(privateSent).toHaveLength(0);
  expect(await storedVisitor(private_)).toBeNull();
  await private_.close();

  // Bot filtering is unchanged: an unmodified automated browser is never tracked by the script,
  // and one that hides navigator.webdriver is still refused by the server for its user agent.
  // The test's ordinary user agent applies to every context, so these present headless
  // Chromium's own.
  const headlessAgent = visitorAgent.replace(
    /Chrome\/[\d.]+/u,
    `HeadlessChrome/${browser.version()}`,
  );
  for (const hidesWebdriver of [false, true]) {
    const automated = await browser.newContext({ userAgent: headlessAgent });
    const robot = await automated.newPage();
    if (hidesWebdriver) {
      await robot.addInitScript(() =>
        Object.defineProperty(navigator, 'webdriver', { get: () => false }),
      );
    }
    await robot.route(`${site}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: publisherPage(production.trackingId) }),
    );
    expect(await robot.evaluate(() => navigator.userAgent)).toContain('Headless');
    const robotSent = analyticsRequests(robot);
    const refusedBefore = (await readProduction()).usage.rejected.bot;
    await robot.goto(`${site}/`);
    await robot.waitForFunction(
      () => typeof (window as { nithly?: unknown }).nithly === 'function',
    );
    await robot.click('#accept');
    await robot.evaluate(() => window.history.pushState({}, '', '/robot'));
    if (hidesWebdriver) {
      await robot.waitForRequest((sending) => sending.url().endsWith('/events'), {
        timeout: 10_000,
      });
      await expect
        .poll(async () => (await readProduction()).usage.rejected.bot)
        .toBeGreaterThan(refusedBefore);
    } else {
      await robot.waitForTimeout(6_000);
      expect(robotSent).toHaveLength(0);
    }
    await automated.close();
  }
  expect((await readProduction()).recent).toHaveLength(0);

  // Consent: a page view, then a single-page navigation, sent in batches.
  await page.click('#accept');
  await page.evaluate(() => window.history.pushState({}, '', '/pricing'));
  await page.waitForRequest((sending) => sending.url().endsWith('/events'), { timeout: 10_000 });
  expect(await storedVisitor(page)).not.toBeNull();
  await expect
    .poll(async () => {
      const read = websiteAnalytics.parse(
        await (await page.request.get(`${websiteApi}/analytics`, { headers })).json(),
      );
      return read.environments.find(({ environment }) => environment === 'production')?.installed;
    })
    .toBe(true);

  // The business's own form, through the API, linked to the consented visit.
  const forms = `/organizations/${seed.orgId}/forms`;
  const name = `Attributed form ${randomUUID().slice(0, 8)}`;
  const created = formDetail.parse(
    await (
      await page.request.post(`${apiOrigin}/api/v1${forms}`, {
        headers,
        data: { name, websiteId: seed.websiteId, operationId: randomUUID() },
      })
    ).json(),
  );
  const published = formDetail.parse(
    await (
      await page.request.post(`${apiOrigin}/api/v1${forms}/${created.id}/publish`, {
        headers,
        data: { draftRevision: created.draftRevision },
      })
    ).json(),
  );
  const guide = published.apiGuide;
  const field = guide?.fields[0];
  if (!guide || !field) throw new Error('Expected a published integration guide.');
  const key = createdApiKey.parse(
    await (
      await page.request.post(`${websiteApi}/api-keys`, {
        headers,
        data: { name, environment: 'production' },
      })
    ).json(),
  );
  const session = await page.evaluate(() =>
    (window as unknown as { nithly: (command: string) => string | null }).nithly('session'),
  );
  expect(session).toMatch(/^[A-Za-z0-9_-]{22}$/u);
  const endpoint = new URL(guide.endpoint);
  const accepted = await request.post(new URL(endpoint.pathname, apiOrigin).href, {
    headers: {
      Host: endpoint.host,
      Authorization: `Bearer ${key.secret}`,
      'Idempotency-Key': randomUUID(),
    },
    data: { answers: { [field.id]: `${randomUUID()}@e2e.example.test` }, attribution: { session } },
  });
  expect(accepted.status()).toBe(201);

  // Reports shows where it came from.
  const dashboard = await browser.newPage({ storageState: ownerState });
  await dashboard.goto(`${baseURL}/organizations/${seed.orgId}/reports`);
  const origins = dashboard.getByRole('region', { name: 'Where conversions came from' });
  await expect(origins.getByRole('table', { name: 'Conversions by campaign' })).toContainText(
    'e2e_promo',
  );
  await expect(dashboard.getByRole('region', { name: 'Traffic' })).toContainText('visit');
  await dashboard.goto(`${baseURL}/organizations/${seed.orgId}/websites/${seed.websiteId}`);
  const analyticsPanel = dashboard.getByRole('region', { name: 'Analytics' });
  await expect(analyticsPanel).toContainText('Receiving events');
  // The owner can switch this website's visit counting off, and back on.
  // (Chromium puts a space before the visually hidden part of the button's name.)
  await analyticsPanel
    .getByRole('button', { name: /^Turn off\s?: Count visits on this website$/u })
    .click();
  await expect(analyticsPanel).toContainText('Visits aren’t counted on this website');
  await analyticsPanel
    .getByRole('button', { name: /^Turn on\s?: Count visits on this website$/u })
    .click();
  await expect(analyticsPanel).not.toContainText('Visits aren’t counted on this website');
  // Use of the day's limit, in events, and when the count starts again.
  await expect(analyticsPanel).toContainText(
    /of [\d,]+ events today\. The count starts again at /u,
  );

  // Names in addresses: hidden once the owner has previewed and added the beginning.
  await page.evaluate(() => window.history.pushState({}, '', '/staff/ada-obi'));
  const recorded = async () => (await readProduction()).recent.map(({ path }) => path);
  await expect.poll(recorded, { timeout: 15_000 }).toContain('/staff/ada-obi');
  await expect(analyticsPanel.getByLabel('Hide what comes after')).toBeHidden();
  await analyticsPanel.getByText('Hide parts of page addresses').click();
  await analyticsPanel.getByLabel('Hide what comes after').fill('/staff/*');
  await analyticsPanel.getByRole('button', { name: 'Preview' }).click();
  await expect(analyticsPanel.getByRole('status')).toContainText('/staff/ada-obi');
  await analyticsPanel.getByRole('button', { name: 'Hide from now on' }).click();
  const hidden = analyticsPanel.getByRole('list', { name: 'Hidden after' });
  await expect(hidden).toContainText('/staff');
  await expect(analyticsPanel.getByLabel('Hide what comes after')).toHaveValue('');
  await page.evaluate(() => window.history.pushState({}, '', '/staff/bola-ade?from=mail#top'));
  await expect.poll(recorded, { timeout: 15_000 }).toContain('/staff/:id');
  expect(JSON.stringify(await recorded())).not.toContain('bola');
  // So does a name the website gives a page itself.
  await page.evaluate("nithly('page', '/booked?code=synthetic#step')");
  await expect.poll(recorded, { timeout: 15_000 }).toContain('/booked');
  // The script leaves out what follows a question mark or hash before anything is sent.
  const bodies = sent.map((sending) => sending.postData() ?? '').join('\n');
  expect(bodies).toContain('/staff/bola-ade');
  expect(bodies).not.toContain('from=mail');
  expect(bodies).toContain('/booked');
  expect(bodies).not.toMatch(/synthetic|#step/u);
  await hidden.getByRole('button', { name: /^Remove/u }).click();
  await expect(hidden).toBeHidden();
  await dashboard.close();

  // Withdrawal: tracking identifiers cleared, the server told which visit ended, nothing more
  // sent, and nothing deleted. Only the restricted deletion key stays.
  const forgets = () => sent.filter((sending) => sending.url().endsWith('/forget')).length;
  const told = page.waitForResponse((answer) => answer.url().endsWith('/withdraw'));
  await page.click('#refuse');
  expect((await told).status()).toBe(204);
  await expect.poll(() => storedVisitor(page)).toBeNull();
  expect(await storedDeletionKeys(page)).not.toBeNull();
  const after = sent.length;
  await page.evaluate(() => window.history.pushState({}, '', '/after'));
  await page.waitForTimeout(6_000);
  expect(sent).toHaveLength(after);
  expect(forgets()).toBe(0);
  expect((await readProduction()).recent.length).toBeGreaterThan(0);

  // Deleting past visits after withdrawal: one request, the visits go, the key is used up, and the
  // conversion and its attribution stay.
  const deleted = page.waitForResponse((answer) => answer.url().endsWith('/forget'));
  await page.click('#forget');
  expect((await deleted).status()).toBe(204);
  await expect.poll(() => storedDeletionKeys(page)).toBeNull();
  await expect.poll(async () => (await readProduction()).recent).toHaveLength(0);
  const attribution = await page.request.get(
    `${apiOrigin}/api/v1/organizations/${seed.orgId}/reports/attribution?days=7`,
    { headers },
  );
  expect(JSON.stringify(await attribution.json())).toContain('e2e_promo');
});
