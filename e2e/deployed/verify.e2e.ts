import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { connectSources } from '../../src/api/api-origin.ts';
import { expectAccessible } from '../a11y';
import { expectNoCspViolations, watchCsp } from '../headers';
import { memberState, ownerState } from '../stack';
import {
  deployedTarget,
  expectedHeaders,
  readDeployedState,
  runPrefix,
  runRespondent,
} from './target';

/**
 * A deployed dashboard and forms host, checked as people use them: transport security and
 * headers, host separation, sign-in and sign-out, a member's limits, and the pilot journey from
 * publishing a form to exporting its response. Only the synthetic workspace is touched; every
 * record carries this run's ID, and global teardown removes them. Email flows (sign-up, password
 * reset, team notification emails) are checked by hand: see docs/deployed-testing.md.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });
test.beforeEach(({ page }) => watchCsp(page));

const target = deployedTarget();
const state = readDeployedState();
const prefix = runPrefix(state.runId);
const formName = `${prefix} Verification form`;
const respondent = runRespondent(state.runId);
const formsPath = `/organizations/${state.orgId}/forms`;
let formPath = '';
let formLink = '';

const check = async (page: Page, where: string) => {
  await page.waitForLoadState('networkidle');
  await expectAccessible(page, where);
  await expectNoCspViolations(page, where);
};

const openTab = (page: Page, tab: string) =>
  page.getByRole('navigation', { name: 'Form sections' }).getByRole('link', { name: tab }).click();

test('both hosts use HTTPS with HSTS, and the dashboard sends its header policy', async ({
  request,
}) => {
  const dashboard = await request.get(`${target.baseUrl}/organizations`);
  for (const [name, value] of expectedHeaders(target)) {
    expect(dashboard.headers()[name.toLowerCase()], name).toBe(value);
  }
  // The build's connect policy, first in <head>: this deployment's API and nothing else.
  const first = /<head>\s*(<[^>]+>)/.exec(await dashboard.text())?.[1] ?? '';
  expect(first.replaceAll('&#39;', "'")).toBe(
    `<meta http-equiv="Content-Security-Policy" content="connect-src ${connectSources(target.apiOrigin)}">`,
  );
  // Browsers keep HSTS only from HTTPS responses; a deployed run is always HTTPS.
  if (target.formsOrigin.startsWith('https:')) {
    const forms = await request.get(`${target.formsOrigin}/`);
    expect(forms.headers()['strict-transport-security']).toBeTruthy();
  }
});

test('each host serves only its own surface, and the forms host sets no cookies', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  // Dashboard routes don't exist on the forms host, as the browser sees it.
  const dashboardApi = await page.goto(`${target.formsOrigin}/api/v1/session`);
  expect(dashboardApi?.status()).toBe(404);
  expect(await dashboardApi?.headerValue('set-cookie')).toBeNull();
  const ready = await page.goto(`${target.apiOrigin}/api/v1/health/ready`);
  expect(ready?.ok()).toBe(true);
  // The dashboard's host forwards nothing: the API is reached on its own origin only.
  const forwarded = await page.goto(`${target.baseUrl}/api/v1/session`);
  if (target.baseUrl.startsWith('https:')) {
    expect(forwarded?.status()).toBe(404);
  } else {
    // `vite preview` answers any address with the app itself: still nothing from the API.
    expect(await forwarded?.headerValue('content-type')).toContain('text/html');
  }
  expect(await context.cookies(target.formsOrigin)).toEqual([]);
  await context.close();
});

test('the API lets only the dashboard’s own origin read its responses', async ({ request }) => {
  const session = `${target.apiOrigin}/api/v1/session`;
  const allowed = await request.get(session, { headers: { Origin: target.baseUrl } });
  // Signed in, so there is something to read.
  expect(allowed.status()).toBe(200);
  expect(allowed.headers()['access-control-allow-origin']).toBe(target.baseUrl);
  expect(allowed.headers()['access-control-allow-credentials']).toBe('true');
  for (const origin of ['https://evil.example', target.formsOrigin, 'null']) {
    const refused = await request.get(session, { headers: { Origin: origin } });
    expect(refused.headers()['access-control-allow-origin'], origin).toBeUndefined();
  }
  const write = await request.post(`${target.apiOrigin}/api/v1/session/logout`, {
    headers: { Origin: 'https://evil.example' },
    data: {},
  });
  expect(write.status()).toBe(403);
});

test('an owner builds and publishes a form', async ({ page }) => {
  await page.goto(formsPath);
  await page.getByRole('button', { name: 'New form' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New form' });
  await dialog.getByLabel('Form name').fill(formName);
  await dialog.getByRole('combobox', { name: 'Website' }).click();
  await page.getByRole('option', { name: state.websiteName }).click();
  await dialog.getByRole('button', { name: 'Create form' }).click();
  await expect(page.getByRole('heading', { name: formName, level: 1 })).toBeVisible();
  formPath = new URL(page.url()).pathname;

  for (const [type, label, required] of [
    ['Short answer', 'Full name', true],
    ['Paragraph', 'Message', false],
  ] as const) {
    await page.getByRole('button', { name: 'Add question' }).click();
    await page.getByRole('menuitem', { name: type }).click();
    await page.getByRole('textbox', { name: 'Question', exact: true }).last().fill(label);
    if (required) {
      await page.getByRole('checkbox', { name: 'Required', exact: true }).last().check();
    }
  }
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.').first()).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Version 1 published.').first()).toBeVisible();

  await openTab(page, 'Share');
  // Collecting needs the workspace's confirmed retention (support:provision-synthetic).
  await expect(page.getByText('Not taking responses yet')).toHaveCount(0);
  formLink = (
    (await page
      .locator('code', { hasText: `${target.formsOrigin}/f/` })
      .first()
      .textContent()) ?? ''
  ).trim();
  expect(formLink.startsWith(`${target.formsOrigin}/f/`)).toBe(true);
  await check(page, 'form share');
});

test('the hosted form takes a response without JavaScript, framed only by the website', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  // Only the verified website may frame the form.
  const framed = await page.goto(`${formLink}?embed=1`);
  expect(await framed?.headerValue('content-security-policy')).toContain(state.hostname);

  await page.goto(formLink);
  await expect(page.getByRole('heading', { name: formName, level: 1 })).toBeVisible();
  await page.getByLabel('Email address').fill(respondent);
  await page.getByLabel('Full name').fill('Verification Person');
  await page.getByLabel(/Message/).fill(`=1+1 ${prefix}`);
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('status')).toContainText('received your response');
  expect(await context.cookies(target.formsOrigin)).toEqual([]);
  await context.close();
});

test('the response is counted, and its CSV export neutralises formulas', async ({ page }) => {
  await page.goto(`${formPath}?tab=responses`);
  const table = page.getByRole('table', { name: 'Responses' });
  const row = table.getByRole('row', { name: new RegExp(respondent) });
  await expect(row).toBeVisible();
  await expect(row.getByText('Counted')).toBeVisible();
  await check(page, 'responses');

  await page.getByRole('button', { name: 'Export CSV' }).click();
  const downloaded = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Export responses' })
    .getByRole('button', { name: 'Download CSV' })
    .click();
  const csv = readFileSync(await (await downloaded).path(), 'utf8');
  expect(csv).toContain(`"'=1+1 ${prefix}"`);
  expect(page.url()).not.toContain(respondent);
});

test('core pages are accessible and within their Content Security Policy', async ({ page }) => {
  for (const [path, where] of [
    [`/organizations/${state.orgId}`, 'workspace home'],
    [`/organizations/${state.orgId}/websites`, 'websites'],
    [formsPath, 'forms'],
    [`/organizations/${state.orgId}/contacts`, 'contacts'],
    [`/organizations/${state.orgId}/settings/privacy`, 'privacy settings'],
  ] as const) {
    await page.goto(path);
    await check(page, where);
  }
});

test.describe('as the synthetic member', () => {
  test.use({ storageState: memberState });

  test('a member sees forms but nothing personal', async ({ page }) => {
    await page.goto(formPath);
    const sections = page.getByRole('navigation', { name: 'Form sections' });
    await expect(sections.getByRole('link', { name: 'Editor' })).toBeVisible();
    await expect(sections.getByRole('link', { name: 'Responses' })).toHaveCount(0);
    const privacy = await page.request.get(
      `${target.apiOrigin}/api/v1/organizations/${state.orgId}/privacy`,
    );
    expect(privacy.status()).toBe(403);
  });
});

test.describe('signing in and out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the session cookie is the API host’s alone, and signing out ends it', async ({ page }) => {
    // Browsers accept a __Host- cookie over HTTPS only, which every deployment uses.
    const secure = target.apiOrigin.startsWith('https:');
    await page.goto('/sign-in');
    await page.getByLabel('Email address').fill(target.owner);
    await page.getByLabel('Password', { exact: true }).fill(target.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    const menu = page.getByRole('button', { name: /Account menu/ });
    await expect(menu).toBeVisible();
    // Host-only on the API's host, never on the dashboard's or the forms host.
    const session = (await page.context().cookies(target.apiOrigin)).find(
      ({ name }) => name === (secure ? '__Host-nithly_session' : 'nithly_session'),
    );
    expect(session).toMatchObject({
      domain: new URL(target.apiOrigin).hostname,
      path: '/',
      httpOnly: true,
      secure,
      sameSite: 'Lax',
    });
    const elsewhere = await page.context().cookies([target.baseUrl, target.formsOrigin]);
    expect(elsewhere.filter(({ domain }) => domain !== session?.domain)).toEqual([]);
    await menu.click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/sign-in/);
    expect((await page.request.get(`${target.apiOrigin}/api/v1/session`)).status()).toBe(401);
  });
});
