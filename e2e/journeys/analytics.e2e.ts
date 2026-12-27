import { randomUUID } from 'node:crypto';
import { expect, test, type Page, type Request } from '@playwright/test';
import { createdApiKey, formDetail, websiteAnalytics } from '../../src/api/contracts/contracts';
import { apiOrigin, formsOrigin, ownerState, readSeed } from '../stack';

test.use({ storageState: ownerState, trace: 'off', screenshot: 'off' });

/**
 * A synthetic business page on the seed's verified domain, served by the test itself: the
 * tracking code, then two buttons standing in for the business's own consent tool.
 */
const publisherPage = (trackingId: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Synthetic shop</title>
<script>window.nithly=window.nithly||function(){(nithly.q=nithly.q||[]).push(arguments)};nithly('init','${trackingId}');</script>
<script async src="${formsOrigin}/assets/analytics/v1.js"></script>
</head><body><h1>Synthetic shop</h1>
<button id="accept" onclick="nithly('consent','granted')">Accept analytics</button>
<button id="refuse" onclick="nithly('consent','denied')">Refuse analytics</button>
</body></html>`;

const analyticsRequests = (page: Page) => {
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith(`${formsOrigin}/api/v1/public/analytics/`)) sent.push(request);
  });
  return sent;
};
const storedVisitor = (page: Page) => page.evaluate(() => window.localStorage.getItem('nithly:v1'));

test('the tracking script waits for consent, honours withdrawal, and attributes a conversion', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(90_000);
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  const seed = readSeed();
  const site = `http://${seed.hostname}`;
  const headers = { Origin: new URL(baseURL).origin };
  const websiteApi = `${apiOrigin}/api/v1/organizations/${seed.orgId}/websites/${seed.websiteId}`;
  const panel = websiteAnalytics.parse(
    await (await page.request.get(`${websiteApi}/analytics`, { headers })).json(),
  );
  const production = panel.environments.find(({ environment }) => environment === 'production');
  if (!production || !panel.scriptUrl) throw new Error('Analytics must be on in the e2e stack.');
  const serve = async (target: Page) =>
    target.route(`${site}/**`, (route) =>
      route.fulfill({ contentType: 'text/html', body: publisherPage(production.trackingId) }),
    );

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

  // Consent: a page view, then a single-page navigation, sent in batches.
  await page.click('#accept');
  await page.evaluate(() => window.history.pushState({}, '', '/pricing'));
  await page.waitForRequest((sending) => sending.url().endsWith('/events'), { timeout: 10_000 });
  expect(await storedVisitor(page)).not.toBeNull();
  const session = await page.evaluate(() =>
    (window as unknown as { nithly: (command: string) => string | null }).nithly('session'),
  );
  expect(session).toMatch(/^[A-Za-z0-9_-]{22}$/u);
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
  await analyticsPanel
    .getByRole('button', { name: 'Turn off: Count visits on this website' })
    .click();
  await expect(analyticsPanel).toContainText('Visits aren’t counted on this website');
  await analyticsPanel
    .getByRole('button', { name: 'Turn on: Count visits on this website' })
    .click();
  await expect(analyticsPanel).not.toContainText('Visits aren’t counted on this website');
  await dashboard.close();

  // Withdrawal: storage cleared, the server asked to forget, nothing more sent.
  const forget = page.waitForRequest((sending) => sending.url().endsWith('/forget'));
  await page.click('#refuse');
  await forget;
  expect(await storedVisitor(page)).toBeNull();
  const after = sent.length;
  await page.evaluate(() => window.history.pushState({}, '', '/after'));
  await page.waitForTimeout(6_000);
  expect(sent.filter((sending) => sending.url().endsWith('/events'))).toHaveLength(
    sent.slice(0, after).filter((sending) => sending.url().endsWith('/events')).length,
  );
});
