import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { formDetail, websiteAnalytics } from '../../src/api/contracts/contracts';
import { startPublisher } from '../publisher';
import { accept, apiOrigin, formsOrigin, memberState, ownerState, readSeed } from '../stack';

/**
 * Campaigns in a real browser: a campaign, a tracking link to a published form, someone who
 * answers in a visit with its tags, and what the campaign then shows about them, its goal and its
 * costs. Tests run in order.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });

const { orgId, websiteId, hostname } = readSeed();
const run = randomUUID().slice(0, 8);
const campaignsPath = `/organizations/${orgId}/campaigns`;
// Every run starts from an empty database, so a plain name is unique. (A random one would look
// like a tracking code, which Nithly keeps out of links.)
const name = 'December sale';
const formName = `Campaign form ${run}`;
const person = `ngozi.${run}@e2e.example.test`;

const choose = async (page: Page, label: string, option: string) => {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};
const openCampaign = async (page: Page, tab = '') => {
  await page.goto(campaignsPath);
  await page.getByRole('table', { name: 'Campaigns' }).getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  if (tab) {
    await page
      .getByRole('navigation', { name: 'Campaign sections' })
      .getByRole('link', { name: tab })
      .click();
  }
};
let link = '';
let embed = '';

test('a campaign, its goal and a tracking link with a QR code', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  const headers = { ...accept, Origin: new URL(baseURL).origin };
  const forms = `${apiOrigin}/api/v1/organizations/${orgId}/forms`;
  const created = await page.request.post(forms, {
    headers,
    data: { name: formName, websiteId, operationId: randomUUID() },
  });
  const form = formDetail.parse(await created.json());
  const published = await page.request.post(`${forms}/${form.id}/publish`, {
    headers,
    data: { draftRevision: form.draftRevision },
  });
  expect(published.ok()).toBe(true);
  const { links } = formDetail.parse(await published.json());
  if (!links) throw new Error('Expected a published form.');
  embed = `<iframe data-nithly-form src="${links.page}?embed=1" title="${formName}" style="width:100%;height:640px;border:0"></iframe><script src="${links.embedScript}" async></script>`;

  await page.goto(campaignsPath);
  await page.getByRole('button', { name: 'Create campaign' }).first().click();
  const creating = page.getByRole('dialog', { name: 'Create a campaign' });
  await creating.getByLabel('Name', { exact: true }).fill(name);
  await creating.getByRole('button', { name: 'Create campaign' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await page.getByRole('button', { name: 'Start campaign' }).click();
  await expect(page.getByText('Campaign started.').first()).toBeVisible();

  await openCampaign(page, 'Settings');
  await page.getByRole('button', { name: 'Add goals' }).click();
  await page.getByLabel('Target').fill('1');
  await page.getByRole('button', { name: 'Save goals' }).click();
  await expect(page.getByText('Campaign saved.').first()).toBeVisible();

  await openCampaign(page, 'Tracking links');
  await page.getByRole('button', { name: 'Create link' }).first().click();
  const linking = page.getByRole('dialog', { name: 'Create a tracking link' });
  await linking.getByLabel('Name', { exact: true }).fill('Status post');
  await choose(page, 'Form', formName);
  await linking.getByRole('button', { name: 'Create link' }).click();
  const ready = page.getByRole('dialog', { name: 'Your link is ready' });
  link = ((await ready.locator('code').first().textContent()) ?? '').trim();
  expect(link.startsWith(`${formsOrigin}/f/`)).toBe(true);
  expect(new URL(link).searchParams.get('utm_source')).toBe('whatsapp');
  expect(new URL(link).searchParams.get('utm_campaign')).toBe('december-sale');
  await expect(ready.getByRole('img', { name: 'QR code for Status post' })).toBeVisible();
  // Both files are made in the page, under its Content Security Policy.
  for (const [button, start] of [
    ['Download PNG', '\u0089PNG'],
    ['Download SVG', '<svg'],
  ] as const) {
    const downloaded = page.waitForEvent('download');
    await ready.getByRole('button', { name: button }).click();
    const file = readFileSync(await (await downloaded).path(), 'latin1');
    expect(file.startsWith(start), button).toBe(true);
  }
});

test('a response sent in the campaign’s visit is credited, and its person listed', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(60_000);
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  const answer = await page.request.get(
    `${apiOrigin}/api/v1/organizations/${orgId}/websites/${websiteId}/analytics`,
    { headers: { ...accept, Origin: new URL(baseURL).origin } },
  );
  const { environments } = websiteAnalytics.parse(await answer.json());
  const { trackingId } = environments.find(({ environment }) => environment === 'production') ?? {};
  if (!trackingId) throw new Error('Expected the production environment.');
  // Someone who comes to the website with the link's tags, accepts analytics and answers the form
  // there. (On its own page, a form can't tell whether they still agree, and has no source.)
  const publisher = await startPublisher(hostname, { trackingId, embed, formLink: '/' });
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    proxy: publisher.proxy,
    userAgent: 'Mozilla/5.0 (Synthetic Test Browser) Chrome/143.0.0.0',
  });
  await context.addInitScript(() =>
    Object.defineProperty(navigator, 'webdriver', { get: () => false }),
  );
  const visitor = await context.newPage();
  // The script sends with a beacon, whose answer browsers don't report: only the request shows.
  const sent = visitor.waitForRequest((sending) => sending.url().endsWith('/events'));
  await visitor.goto(`http://${hostname}/${new URL(link).search}`);
  await visitor.waitForFunction(() => '__nithlyAnalytics' in window);
  await visitor.click('#accept');
  await sent;
  await visitor.waitForTimeout(500);
  await visitor.getByRole('link', { name: 'Contact' }).click();
  const form = visitor.frameLocator('iframe[data-nithly-form]');
  await form.getByLabel('Email address').fill(person);
  await form.getByRole('button', { name: 'Submit' }).click();
  await expect(form.getByRole('status')).toContainText('received your response');
  await context.close();
  publisher.stop();

  await openCampaign(page);
  // Contacts follow a response in the background.
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('region', { name: 'Goals' })).toContainText('1 of 1 · Reached', {
      timeout: 1_500,
    });
    await expect(
      page
        .getByRole('table', { name: 'Results by link' })
        .getByRole('row', { name: /Status post/ }),
    ).toContainText('1', { timeout: 1_500 });
    await expect(
      page.getByRole('region', { name: 'Results' }).getByRole('link', { name: 'See them' }).first(),
    ).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 30_000 });
  await page
    .getByRole('region', { name: 'Results' })
    .getByRole('link', { name: 'See them' })
    .first()
    .click();
  await expect(
    page.getByRole('table', { name: 'Campaign contacts' }).getByRole('link', { name: person }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Open in Contacts' }).click();
  await expect(page.getByText(/New contacts who responded through/)).toBeVisible();
  await page.getByRole('table', { name: 'Contacts' }).getByRole('link', { name: person }).click();
  await expect(page.getByRole('link', { name })).toBeVisible();
});

test('spending asks for a currency once, then gives each result a cost', async ({ page }) => {
  await openCampaign(page, 'Budget');
  await page.getByRole('button', { name: 'Record spending' }).first().click();
  const spending = page.getByRole('dialog', { name: 'Record spending' });
  await spending.getByLabel('Amount').fill('5000');
  await choose(page, 'Currency', 'NGN · Nigerian Naira');
  await spending.getByRole('button', { name: 'Record spending' }).click();
  await expect(page.getByText('Spending recorded.').first()).toBeVisible();
  await openCampaign(page);
  await expect(page.getByRole('region', { name: 'Costs' })).toContainText('5,000.00');
  await page.goto(`/organizations/${orgId}/settings/general`);
  await expect(page.getByText('NGN', { exact: true })).toBeVisible();
});

test('reports name the campaign for people who may see it, and for nobody else', async ({
  page,
  browser,
}) => {
  const tag = 'december-sale';
  const table = (at: Page) => at.getByRole('table', { name: 'Conversions by campaign' });
  await page.goto(`/organizations/${orgId}/reports`);
  await expect(table(page).getByRole('link', { name })).toBeVisible();

  const context = await browser.newContext({ storageState: memberState });
  const member = await context.newPage();
  const answers: string[] = [];
  member.on('response', (response) => {
    if (response.url().startsWith(apiOrigin)) {
      void response.text().then(
        (text) => answers.push(text),
        () => undefined,
      );
    }
  });
  await member.goto(`/organizations/${orgId}/reports`);
  await expect(table(member).getByRole('row', { name: new RegExp(tag) })).toBeVisible();
  await expect(table(member).getByRole('link')).toHaveCount(0);
  await expect(member.getByRole('link', { name: 'Campaigns' })).toHaveCount(0);
  await member.goto(campaignsPath);
  await expect(member.getByText('You can’t see campaigns in this workspace')).toBeVisible();
  expect(answers.join('\n')).toContain(tag);
  expect(answers.join('\n')).not.toContain(name);
  await context.close();
});
