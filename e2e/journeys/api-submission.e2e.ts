import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { formDetail } from '../../src/api/contracts/contracts';
import { apiOrigin, formsOrigin, ownerState, readSeed } from '../stack';

test.use({ storageState: ownerState, trace: 'off', screenshot: 'off' });

test('an owner creates a key, receives an API response, and revokes the key', async ({
  page,
  baseURL,
  request,
}) => {
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  const { orgId, websiteId } = readSeed();
  const forms = `/organizations/${orgId}/forms`;
  const name = `API integration ${randomUUID().slice(0, 8)}`;
  const headers = { Origin: new URL(baseURL).origin };
  const created = await page.request.post(`${apiOrigin}/api/v1${forms}`, {
    headers,
    data: { name, websiteId, operationId: randomUUID() },
  });
  expect(created.status()).toBe(201);
  const form = formDetail.parse(await created.json());
  const published = await page.request.post(`${apiOrigin}/api/v1${forms}/${form.id}/publish`, {
    headers,
    data: { draftRevision: form.draftRevision },
  });
  expect(published.ok()).toBe(true);
  const { apiGuide } = formDetail.parse(await published.json());
  const field = apiGuide?.fields[0];
  if (!apiGuide || !field) throw new Error('Expected a published integration guide.');

  const websitePath = `/organizations/${orgId}/websites/${websiteId}`;
  await page.goto(websitePath);
  await page.getByRole('button', { name: 'Create API key' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('radio', { name: 'Live' }).check();
  await dialog.getByRole('button', { name: 'Create API key' }).click();
  const code = dialog.locator('code').filter({ hasText: /^nk_live_/ });
  await code.waitFor({ state: 'visible' });
  const secret = await code.textContent();
  if (!secret) throw new Error('Expected the newly created API key.');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();

  const email = `${randomUUID()}@e2e.example.test`;
  const endpoint = new URL(apiGuide.endpoint);
  expect(endpoint.origin).toBe(formsOrigin);
  const submit = () =>
    request.post(new URL(endpoint.pathname, apiOrigin).href, {
      headers: {
        Host: endpoint.host,
        Authorization: `Bearer ${secret}`,
        'Idempotency-Key': randomUUID(),
      },
      data: { answers: { [field.id]: email } },
    });
  const accepted = await submit();
  expect(accepted.status()).toBe(201);
  await page.goto(`${forms}/${form.id}?tab=responses`);
  await page
    .getByRole('row', { name: new RegExp(email) })
    .getByRole('link')
    .first()
    .click();
  await expect(page.getByText(/· API$/u)).toBeVisible();

  await page.goto(websitePath);
  await page.getByRole('button', { name: `Revoke ${name}` }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke key' }).click();
  await expect(page.getByText('API key revoked.', { exact: true })).toBeVisible();
  expect((await submit()).status()).toBe(401);
});
