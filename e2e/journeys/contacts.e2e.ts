import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { formDetail } from '../../src/api/contracts/contracts';
import {
  accept,
  apiOrigin,
  formsOrigin,
  memberState,
  ownerState,
  readSeed,
  type Seed,
} from '../stack';

/**
 * Contacts in a real browser, through the same routes customers use: someone answers a published
 * form and becomes a contact, the team works with them, imports others from a file, exports,
 * deletes, restores and erases. Tests run in order.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });

const seed: Seed = readSeed();
const contactsPath = `/organizations/${seed.orgId}/contacts`;
const run = randomUUID().slice(0, 8);
const person = { name: `Funke Synthetic ${run}`, email: `funke.${run}@e2e.example.test` };
const imported = [`one.${run}@e2e.example.test`, `two.${run}@e2e.example.test`];

const table = (page: Page) => page.getByRole('table', { name: 'Contacts' });
const search = async (page: Page, text: string) => {
  const box = page.getByRole('searchbox', { name: 'Search name, email, phone…' });
  await box.fill(text);
  await box.press('Enter');
};
const choose = async (page: Page, label: string, option: string) => {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
};

test('someone who answers a form becomes a contact, once', async ({ page, browser, baseURL }) => {
  if (!baseURL) throw new Error('The test dashboard origin is required.');
  const headers = { ...accept, Origin: new URL(baseURL).origin };
  const forms = `${apiOrigin}/api/v1/organizations/${seed.orgId}/forms`;
  const created = await page.request.post(forms, {
    headers,
    data: { name: `Contacts ${run}`, websiteId: seed.websiteId, operationId: randomUUID() },
  });
  const form = formDetail.parse(await created.json());

  // The question that fills the contact's name is chosen in the builder, not guessed from words.
  await page.goto(`/organizations/${seed.orgId}/forms/${form.id}`);
  await page.getByRole('button', { name: 'Add question' }).click();
  await page.getByRole('menuitem', { name: 'Full name' }).click();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.').first()).toBeVisible();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Version 1 published.').first()).toBeVisible();
  await page.goto(`/organizations/${seed.orgId}/forms/${form.id}?tab=share`);
  const link = (
    (await page
      .locator('code', { hasText: `${formsOrigin}/f/` })
      .first()
      .textContent()) ?? ''
  ).trim();

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const visitor = await context.newPage();
  for (let time = 0; time < 2; time += 1) {
    await visitor.goto(link);
    await visitor.getByLabel('Email address').fill(person.email);
    await visitor.getByLabel(/Full name/).fill(person.name);
    await visitor.getByRole('button', { name: 'Submit' }).click();
    await expect(visitor.getByRole('status')).toContainText('received your response');
  }
  await context.close();

  // Contacts follow a response in the background.
  await expect(async () => {
    await page.goto(contactsPath);
    await expect(table(page).getByRole('link', { name: person.name })).toHaveCount(1, {
      timeout: 1_000,
    });
  }).toPass({ timeout: 30_000 });
  await table(page).getByRole('link', { name: person.name }).click();
  await expect(page.getByText('Submitted').first()).toBeVisible();
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('link', { name: 'View response' })).toHaveCount(2, {
      timeout: 1_000,
    });
  }).toPass({ timeout: 30_000 });

  // From the contact to the response, and back.
  await page.getByRole('link', { name: 'View response' }).first().click();
  const panel = page.getByRole('dialog', { name: person.email });
  await panel.getByRole('link', { name: person.name }).click();
  await expect(page.getByRole('heading', { name: person.name, level: 1 })).toBeVisible();
});

test('the team edits, tags, assigns and writes notes', async ({ page }) => {
  await page.goto(contactsPath);
  await search(page, `funke.${run}`);
  await table(page).getByRole('link', { name: person.name }).click();

  await choose(page, 'Status', 'Contacted');
  await expect(page.getByText('Status changed to Contacted.').first()).toBeVisible();

  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const editing = page.getByRole('dialog', { name: 'Edit contact' });
  await editing.getByLabel('Company').fill('Adeyemi Foods');
  await editing.getByRole('button', { name: 'Save contact' }).click();
  await expect(page.getByText('Contact saved.').first()).toBeVisible();
  await expect(page.getByText('Adeyemi Foods')).toBeVisible();

  await page.getByRole('button', { name: 'Change tags' }).click();
  const tagging = page.getByRole('dialog', { name: /^Tags for/ });
  await tagging.getByLabel('Find or add a tag').fill(`Wholesale ${run}`);
  await tagging.getByRole('button', { name: `Add “Wholesale ${run}”` }).click();
  await expect(tagging.getByRole('checkbox', { name: `Wholesale ${run}` })).toBeChecked();
  await tagging.getByRole('button', { name: 'Save tags' }).click();
  await expect(page.getByText('Tags saved.').first()).toBeVisible();

  await page.getByRole('button', { name: `More actions for ${person.name}` }).click();
  await page.getByRole('menuitem', { name: 'Assign' }).click();
  await choose(page, 'Owner', 'Ada Synthetic');
  await page.getByRole('button', { name: 'Save owner' }).click();
  await expect(page.getByText('Owner: Ada Synthetic')).toBeVisible();

  await page.getByLabel('Write a note').fill('Asked for the wholesale price list.');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText('Note added.').first()).toBeVisible();
  await expect(
    page.getByRole('listitem').getByText('Asked for the wholesale price list.'),
  ).toBeVisible();
});

test('a file adds people, reports the rows it skipped, and never repeats anyone', async ({
  page,
}) => {
  const file = [
    'Email,Name,Phone,Comment',
    `${imported[0] ?? ''},Import One ${run},08012345678,first`,
    `${imported[1] ?? ''},Import Two ${run},,second`,
    `${imported[0] ?? ''},Import One again ${run},,repeat`,
    `not-an-email,Import Bad ${run},,bad`,
  ].join('\r\n');
  await page.goto(contactsPath);
  await page.getByRole('link', { name: 'Import' }).click();
  await page.getByLabel('CSV file').setInputFiles({
    name: 'people.csv',
    // Excel on Windows names CSV files this way.
    mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from(file),
  });
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Match the columns' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: '“Email” holds' })).toContainText('Email');
  await expect(page.getByRole('combobox', { name: '“Name” holds' })).toContainText('Full name');
  await expect(page.getByRole('combobox', { name: '“Comment” holds' })).toContainText('Leave out');
  await page.getByRole('button', { name: 'Check the file' }).click();
  await expect(page.getByText('The email is already in an earlier row: 1 row')).toBeVisible();
  await expect(page.getByText('The email isn’t valid: 1 row')).toBeVisible();
  await page.getByRole('button', { name: 'Import 2 contacts' }).click();
  await expect(page.getByRole('heading', { name: 'Import finished' })).toBeVisible({
    timeout: 30_000,
  });

  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download skipped rows' }).click();
  const skipped = readFileSync(await (await downloaded).path(), 'utf8');
  expect(skipped).toContain('not-an-email');
  expect(skipped).not.toContain(imported[1]);

  await page.getByRole('link', { name: 'See imported contacts' }).click();
  await expect(table(page).getByRole('link', { name: `Import One ${run}` })).toHaveCount(1);
  await expect(table(page).getByRole('link', { name: `Import Two ${run}` })).toHaveCount(1);
});

test('search stays out of the address; filters, views, export and bulk changes work', async ({
  page,
}) => {
  await page.goto(contactsPath);
  await search(page, `two.${run}`);
  await expect(table(page).getByRole('link', { name: `Import Two ${run}` })).toBeVisible();
  await expect(table(page).getByRole('link', { name: person.name })).toHaveCount(0);
  expect(page.url()).not.toContain(run);
  await search(page, '');

  await page.getByRole('button', { name: 'Filters' }).click();
  const panel = page.getByRole('dialog', { name: 'Filters' });
  await panel.getByRole('checkbox', { name: 'Contacted', exact: true }).check();
  await panel.getByRole('checkbox', { name: `Wholesale ${run}` }).check();
  await panel.getByRole('button', { name: 'Show contacts' }).click();
  await expect(table(page).getByRole('link', { name: person.name })).toBeVisible();
  await expect(table(page).getByRole('link', { name: `Import Two ${run}` })).toHaveCount(0);

  await page.getByRole('button', { name: 'Saved views' }).click();
  await page.getByRole('menuitem', { name: 'Save as a new view' }).click();
  await page.getByLabel('Name', { exact: true }).fill(`Warm ${run}`);
  await page.getByRole('button', { name: 'Save view' }).click();
  await expect(page.getByRole('button', { name: `Warm ${run}` })).toBeVisible();

  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download CSV' }).click();
  const csv = readFileSync(await (await downloaded).path(), 'utf8');
  expect(csv).toContain(person.email);
  expect(csv).not.toContain(imported[0]);
  expect(page.url()).not.toMatch(/[A-Za-z0-9_-]{43}/);

  await page.getByRole('link', { name: 'All contacts' }).click();
  await search(page, `import`);
  await expect(table(page).getByRole('link', { name: person.name })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Select all rows on this page' }).check();
  await page.getByRole('button', { name: 'Change selected' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete 2 contacts' }).click();
  await expect(page.getByText('2 contacts moved to Recently deleted.').first()).toBeVisible();

  await page.goto(`${contactsPath}?deleted=1`);
  await page.getByRole('button', { name: `Actions for Import One ${run}` }).click();
  await page.getByRole('menuitem', { name: 'Restore' }).click();
  await expect(page.getByText('1 contact restored.').first()).toBeVisible();
});

test('erasing someone needs their address typed, and removes them everywhere', async ({ page }) => {
  await page.goto(contactsPath);
  await search(page, `one.${run}`);
  await table(page)
    .getByRole('link', { name: `Import One ${run}` })
    .click();
  await page.getByRole('button', { name: `More actions for Import One ${run}` }).click();
  await page.getByRole('menuitem', { name: 'Erase personal data' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Erase personal data?' });
  await expect(dialog.getByRole('button', { name: 'Erase personal data' })).toBeDisabled();
  await dialog.getByLabel('Type the email address to confirm').fill(imported[0] ?? '');
  await dialog.getByRole('button', { name: 'Erase personal data' }).click();
  await expect(page.getByRole('heading', { name: 'Contacts', level: 1 })).toBeVisible();
  await search(page, `one.${run}`);
  await expect(page.getByText('No matching contacts')).toBeVisible();
  await page.goto(`/organizations/${seed.orgId}/settings/personal-data`);
  await page.getByLabel('Email address').fill(imported[0] ?? '');
  await page.getByRole('button', { name: 'Find records' }).click();
  await expect(page.getByText('Nothing in this workspace matches this address.')).toBeVisible();
});

test('a member sees contacts only once someone gives them access', async ({ page, browser }) => {
  const context = await browser.newContext({ storageState: memberState });
  const member = await context.newPage();
  await member.goto(contactsPath);
  await expect(member.getByText('You can’t see contacts in this workspace')).toBeVisible();
  await expect(member.getByRole('link', { name: 'Contacts' })).toHaveCount(0);

  await page.goto(`/organizations/${seed.orgId}/team`);
  const change = async (checked: boolean) => {
    await page.getByRole('button', { name: `Actions for ${seed.member.email}` }).click();
    await page.getByRole('menuitem', { name: 'Change access' }).click();
    const dialog = page.getByRole('dialog', { name: 'Change access' });
    await dialog.getByRole('checkbox', { name: 'View contacts' }).setChecked(checked);
    await dialog.getByRole('button', { name: 'Save access' }).click();
    await expect(dialog).toBeHidden();
  };
  await change(true);
  await member.goto(contactsPath);
  await expect(table(member).getByRole('link', { name: person.name })).toBeVisible();
  await expect(member.getByRole('button', { name: 'Add contact' })).toHaveCount(0);
  await table(member).getByRole('link', { name: person.name }).click();
  await expect(member.getByRole('heading', { name: person.name, level: 1 })).toBeVisible();
  // Seeing contacts doesn't open the responses behind them.
  await expect(member.getByRole('link', { name: 'View response' })).toHaveCount(0);

  await change(false);
  await member.reload();
  await expect(member.getByRole('heading', { name: person.name, level: 1 })).toHaveCount(0);
  await context.close();
});
