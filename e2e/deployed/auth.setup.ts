import { expect, test as setup } from '@playwright/test';
import { memberState, ownerState } from '../stack';
import { deployedTarget, syntheticWorkspaceName } from './target';

/** Signs in once per synthetic person through the real sign-in page, and keeps the session. */
for (const [who, path] of [
  ['owner', ownerState],
  ['member', memberState],
] as const) {
  setup(`sign in as the synthetic ${who}`, async ({ page }) => {
    const target = deployedTarget();
    await page.goto('/sign-in');
    await page.getByLabel('Email address').fill(target[who]);
    await page.getByLabel('Password', { exact: true }).fill(target.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: syntheticWorkspaceName })).toBeVisible();
    await page.context().storageState({ path });
  });
}
