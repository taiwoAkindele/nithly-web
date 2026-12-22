import { expect, test as setup } from '@playwright/test';
import { memberState, ownerState, readSeed } from './stack';

/** Signs in once per person through the real sign-in page, and keeps the session for the tests. */
for (const [who, path] of [
  ['owner', ownerState],
  ['member', memberState],
] as const) {
  setup(`sign in as the ${who}`, async ({ page }) => {
    const seed = readSeed();
    await page.goto('/sign-in');
    await page.getByLabel('Email address').fill(seed[who].email);
    await page.getByLabel('Password', { exact: true }).fill(seed.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Riverbend Studio' })).toBeVisible();
    await page.context().storageState({ path });
  });
}
