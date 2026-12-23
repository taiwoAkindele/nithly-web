import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoSidewaysScroll } from './a11y';
import { expectNoCspViolations, headerPolicy, watchCsp } from './headers';
import { formsOrigin, ownerState, readSeed } from './stack';

/**
 * Every core page at this project's size and colour scheme: WCAG 2.2 AA checks by axe, no
 * sideways scrolling, and nothing refused by the page's Content Security Policy. The dashboard is
 * the production build, served with deploy/security-headers.json. Uses the form the journeys
 * created.
 */
test.use({ storageState: ownerState });
test.beforeEach(({ page }) => watchCsp(page));
const seed = readSeed();

const check = async (page: Page, where: string) => {
  await page.waitForLoadState('networkidle');
  await expectNoSidewaysScroll(page, where);
  await expectAccessible(page, where);
  await expectNoCspViolations(page, where);
};

const firstForm = async (page: Page) => {
  await page.goto(`/organizations/${seed.orgId}/forms`);
  const link = page.getByRole('link', { name: 'Shop enquiries' }).first();
  await expect(link).toBeVisible();
  return new URL((await link.getAttribute('href')) ?? '', 'http://localhost').pathname;
};

test('workspace pages', async ({ page }) => {
  for (const [path, where] of [
    [`/organizations/${seed.orgId}`, 'workspace home'],
    [`/organizations/${seed.orgId}/websites`, 'websites'],
    [`/organizations/${seed.orgId}/websites/${seed.websiteId}`, 'website'],
    [`/organizations/${seed.orgId}/forms`, 'forms'],
    [`/organizations/${seed.orgId}/settings/privacy`, 'privacy settings'],
    [`/organizations/${seed.orgId}/settings/personal-data`, 'personal data'],
  ] as const) {
    await page.goto(path);
    await check(page, where);
  }
});

test('form editor tabs and a response', async ({ page }) => {
  const formPath = await firstForm(page);
  for (const tab of ['build', 'preview', 'share', 'responses', 'settings']) {
    await page.goto(`${formPath}?tab=${tab}`);
    await check(page, `form ${tab}`);
  }
  await page.goto(`${formPath}?tab=responses`);
  await page.getByRole('table', { name: 'Responses' }).getByRole('link').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'response detail');
});

test('the hosted form', async ({ page }) => {
  const formPath = await firstForm(page);
  await page.goto(`${formPath}?tab=share`);
  const link = (
    (await page
      .locator('code', { hasText: `${formsOrigin}/f/` })
      .first()
      .textContent()) ?? ''
  ).trim();
  expect(link.startsWith(formsOrigin)).toBe(true);
  await page.goto(link);
  await check(page, 'hosted form');
  await page.getByRole('button', { name: 'Submit' }).click();
  await check(page, 'hosted form with problems');
});

test('the dashboard is served with its header policy', async ({ request }) => {
  const page = await request.get('/organizations');
  const script = /<script[^>]+src="(\/assets\/[^"]+\.js)"/.exec(await page.text())?.[1];
  expect(script, 'the built page loads a hashed script').toBeTruthy();
  const asset = await request.get(script ?? '');
  for (const [response, cache] of [
    [page, headerPolicy.cache.default],
    [asset, headerPolicy.cache.immutable],
  ] as const) {
    expect(response.ok()).toBe(true);
    for (const [name, value] of Object.entries(headerPolicy.headers)) {
      expect(response.headers()[name.toLowerCase()], name).toBe(value);
    }
    expect(response.headers()['cache-control']).toBe(cache);
  }
});
