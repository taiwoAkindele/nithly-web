import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createdApiKey, formDetail } from '../../src/api/contracts/contracts';
import { accept, apiOrigin, ownerState, readSeed } from '../stack';

test.use({ storageState: ownerState, trace: 'off', screenshot: 'off' });

test('an accepted response appears in Reports under its form and entry point', async ({
  page,
  baseURL,
  request,
}) => {
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  const { orgId, websiteId } = readSeed();
  const forms = `/organizations/${orgId}/forms`;
  const name = `Reported form ${randomUUID().slice(0, 8)}`;
  const headers = { ...accept, Origin: new URL(baseURL).origin };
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
  const key = await page.request.post(
    `${apiOrigin}/api/v1/organizations/${orgId}/websites/${websiteId}/api-keys`,
    { headers, data: { name, environment: 'production' } },
  );
  expect(key.status()).toBe(201);
  const { secret } = createdApiKey.parse(await key.json());

  const endpoint = new URL(apiGuide.endpoint);
  const accepted = await request.post(new URL(endpoint.pathname, apiOrigin).href, {
    headers: {
      Host: endpoint.host,
      Authorization: `Bearer ${secret}`,
      'Idempotency-Key': randomUUID(),
    },
    data: { answers: { [field.id]: `${randomUUID()}@e2e.example.test` } },
  });
  expect(accepted.status()).toBe(201);

  await page.goto(`/organizations/${orgId}`);
  await expect(page.getByRole('region', { name: 'Conversions' })).toContainText(
    'in the last 30 days',
  );
  await page.getByRole('link', { name: 'View reports' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeFocused();
  const formRow = page
    .getByRole('table', { name: 'Form' })
    .getByRole('row', { name: new RegExp(name) });
  await expect(formRow).toContainText('1');
  await expect(
    page.getByRole('table', { name: 'Entry point' }).getByRole('row', { name: /API/u }),
  ).toBeVisible();
  await page.getByText('Show as a table').click();
  await expect(page.getByRole('table', { name: 'Day' })).toBeVisible();
});
