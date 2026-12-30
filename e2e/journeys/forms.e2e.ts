import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { formsOrigin, mailpit, memberState, ownerState, readSeed } from '../stack';

/**
 * The pilot journey in a real browser: build and publish a form, answer it on the hosted page
 * with and without JavaScript and inside an embed on the verified website, then manage the
 * responses, personal data and privacy settings. One form, built by the first test, runs through
 * the rest, so the tests run in order.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });

const seed = readSeed();
const formsPath = `/organizations/${seed.orgId}/forms`;
const run = Date.now().toString(36);
const person = { name: 'Tolu Synthetic', email: `tolu.${run}@e2e.example.test` };
const story = `I'd like a quote for the shop, ${run}.`;
let formPath = '';
let formLink = '';
let embedCode = '';

const openTab = async (page: Page, tab: string) => {
  await page
    .getByRole('navigation', { name: 'Form sections' })
    .getByRole('link', { name: tab })
    .click();
};

test('an owner builds a form, keeps it safe from conflicts and publishes it', async ({
  page,
  context,
}) => {
  await page.goto(formsPath);
  await page.getByRole('button', { name: 'New form' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New form' });
  await dialog.getByLabel('Form name').fill('Shop enquiries');
  await dialog.getByRole('combobox', { name: 'Website' }).click();
  await page.getByRole('option', { name: 'Lagos Shop' }).click();
  await dialog.getByRole('button', { name: 'Create form' }).click();
  await expect(page.getByRole('heading', { name: 'Shop enquiries', level: 1 })).toBeVisible();
  formPath = new URL(page.url()).pathname;

  // Questions: a required name and an optional paragraph, after the starter email question.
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

  // Privacy needs nothing written; this form adds an optional marketing consent box.
  await openTab(page, 'Settings');
  await page.getByLabel('Ask for marketing consent').check();
  await page.getByLabel('What it’s for').fill('Shop news');
  await page.getByLabel('Wording beside the box').fill('Send me occasional shop news.');

  // Leaving with unsaved changes asks first.
  await page.getByRole('link', { name: 'Forms', exact: true }).first().click();
  const leave = page.getByRole('alertdialog', { name: 'Leave without saving?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Stay' }).click();

  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.').first()).toBeVisible();

  // This page has unsaved edits when someone else saves the same form: its save is refused,
  // and its edits stay on the page.
  await openTab(page, 'Editor');
  await page.getByLabel('Title').fill('Shop enquiries (mine)');
  const other = await context.newPage();
  await other.goto(formPath);
  await other.getByLabel('Title').fill('Shop enquiries (elsewhere)');
  await other.getByRole('button', { name: 'Save draft' }).click();
  await expect(other.getByText('Draft saved.').first()).toBeVisible();
  await other.close();
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(
    page.getByText('This form changed since you opened it. Reload it and try again.').first(),
  ).toBeVisible();
  await expect(page.getByLabel('Title')).toHaveValue('Shop enquiries (mine)');
  // Reload to the latest, leaving this page's edits behind on purpose.
  page.once('dialog', (dialog) => void dialog.accept());
  await page.goto(formPath);
  await expect(page.getByLabel('Title')).toHaveValue('Shop enquiries (elsewhere)');
  await page.getByLabel('Title').fill('Shop enquiries');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.').first()).toBeVisible();

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Version 1 published.').first()).toBeVisible();
});

test('the live preview checks answers beside their questions, and sends nothing', async ({
  page,
}) => {
  // Links to the earlier Preview tab open the editor, which has the preview beside it.
  await page.goto(`${formPath}?tab=preview`);
  const preview = page.getByRole('form', { name: 'Preview of Shop enquiries' });
  await preview.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText('Answer this question.').first()).toBeVisible();
  await preview.getByLabel('Email address').fill(`preview.${run}@e2e.example.test`);
  await preview.getByLabel('Full name').fill('Preview Person');
  await preview.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText('Answer this question.')).toHaveCount(0);
  await page.goto(`${formPath}?tab=responses`);
  await expect(page.getByText('No responses in this period.')).toBeVisible();
});

test('Share gives the link and embed code, with nothing left to set up', async ({ page }) => {
  await page.goto(`${formPath}?tab=share`);
  await expect(page.getByText('Not taking responses yet')).toHaveCount(0);
  formLink = (
    (await page
      .locator('code', { hasText: `${formsOrigin}/f/` })
      .first()
      .textContent()) ?? ''
  ).trim();
  embedCode = (await page.locator('code', { hasText: 'data-nithly-form' }).textContent()) ?? '';
  expect(formLink.startsWith(`${formsOrigin}/f/`)).toBe(true);
  expect(embedCode).toContain('data-nithly-form');
});

test('the hosted form works without JavaScript, and sets no cookies', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(formLink);
  await expect(page.getByRole('heading', { name: 'Shop enquiries', level: 1 })).toBeVisible();
  // The workspace's policy link, named after the workspace: the address is Nithly's.
  await expect(page.getByRole('link', { name: /Riverbend Studio privacy policy/ })).toHaveAttribute(
    'href',
    'https://riverbend.e2e.test/privacy',
  );
  await expect(page.getByLabel(/Send me occasional shop news/)).not.toBeChecked();

  // A missing answer is listed at the top and kept with what was typed.
  await page.getByLabel('Email address').fill(person.email);
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('alert')).toContainText('Full name');
  await expect(page.getByLabel('Email address')).toHaveValue(person.email);

  await page.getByLabel('Full name').fill(person.name);
  await page.getByLabel(/Message/).fill(story);
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByRole('status')).toContainText('received your response');
  expect(await context.cookies(formsOrigin)).toEqual([]);
  await context.close();
});

test('the embed works on the verified website and nowhere else', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  // The business's own pages, served by the test: one on its verified domain, one elsewhere.
  const shopPage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Lagos Shop</title></head><body><h1>Contact the shop</h1>${embedCode}</body></html>`;
  await context.route(/^http:\/\/(shop|other)\.e2e\.test\//, (route) =>
    route.fulfill({ contentType: 'text/html', body: shopPage }),
  );

  await page.goto(`http://${seed.hostname}/contact`);
  const frame = page.frameLocator('iframe[data-nithly-form]');
  await expect(frame.getByRole('heading', { name: 'Shop enquiries' })).toBeVisible();
  // The embed script sizes the frame to fit its form.
  await expect
    .poll(async () =>
      page.locator('iframe[data-nithly-form]').evaluate((element) => element.style.height),
    )
    .not.toBe('640px');
  await frame.getByLabel('Email address').fill(`embed.${run}@e2e.example.test`);
  await frame.getByLabel('Full name').fill('Embed Person');
  await frame.getByRole('button', { name: 'Submit' }).dblclick();
  await expect(frame.getByRole('status')).toContainText('received your response');

  // Another site can't frame it.
  await page.goto('http://other.e2e.test/contact');
  await expect(page.getByRole('heading', { name: 'Contact the shop' })).toBeVisible();
  await expect(frame.getByRole('heading', { name: 'Shop enquiries' })).toHaveCount(0);
  expect(await context.cookies(formsOrigin)).toEqual([]);
  await context.close();
});

test('responses: email search stays out of the address, review, correct, restrict, export, delete', async ({
  page,
}) => {
  await page.goto(`${formPath}?tab=responses`);
  const table = page.getByRole('table', { name: 'Responses' });
  await expect(table.getByText(person.email)).toBeVisible();
  // The double-clicked embed response arrived once.
  await expect(table.getByText(`embed.${run}@e2e.example.test`)).toHaveCount(1);

  await page.getByRole('searchbox', { name: 'Find an exact email' }).fill(person.email);
  await page.keyboard.press('Enter');
  await expect(table.getByText(person.email)).toBeVisible();
  await expect(table.getByText(`embed.${run}@e2e.example.test`)).toHaveCount(0);
  expect(page.url()).not.toContain('tolu');
  await page.getByRole('searchbox', { name: 'Find an exact email' }).fill('');
  await page.keyboard.press('Enter');

  // Open the person's response.
  await table
    .getByRole('row', { name: new RegExp(person.email) })
    .getByRole('link')
    .first()
    .click();
  const panel = page.getByRole('dialog', { name: person.email });
  await expect(panel.getByText(story)).toBeVisible();
  await panel.getByRole('button', { name: 'Mark as spam' }).click();
  await expect(page.getByText('Marked as spam.').first()).toBeVisible();
  await panel.getByRole('button', { name: 'Mark as not spam' }).click();
  await expect(page.getByText('Marked as not spam.').first()).toBeVisible();

  await panel.getByRole('button', { name: 'Correct Message' }).click();
  const correcting = page.getByRole('dialog', { name: 'Correct an answer' });
  await correcting.getByRole('textbox', { name: 'Message' }).fill(`=1+1 corrected ${run}`);
  await correcting.getByRole('button', { name: 'Save correction' }).click();
  await expect(page.getByText('Answer corrected.').first()).toBeVisible();

  await panel.getByRole('button', { name: 'More actions for this response' }).click();
  await page.getByRole('menuitem', { name: 'Restrict processing' }).click();
  await expect(page.getByText('Processing restricted.').first()).toBeVisible();
  await expect(panel.getByText('Processing is restricted')).toBeVisible();
  await panel.getByRole('button', { name: 'More actions for this response' }).click();
  await page.getByRole('menuitem', { name: 'Lift restriction' }).click();
  await expect(page.getByText('Restriction lifted.').first()).toBeVisible();
  await panel.getByRole('button', { name: 'Close response' }).click();

  // CSV: one file, with a byte-order mark, and the corrected formula neutralised.
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const downloaded = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Export responses' })
    .getByRole('button', { name: 'Download CSV' })
    .click();
  const csv = readFileSync(await (await downloaded).path(), 'utf8');
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).toContain(`"'=1+1 corrected ${run}"`);
  expect(page.url()).not.toMatch(/[A-Za-z0-9_-]{43}/);

  // Delete the embed response after confirming.
  await table
    .getByRole('row', { name: new RegExp(`embed.${run}`) })
    .getByRole('link')
    .first()
    .click();
  const embedPanel = page.getByRole('dialog', { name: `embed.${run}@e2e.example.test` });
  await embedPanel.getByRole('button', { name: 'More actions for this response' }).click();
  await page.getByRole('menuitem', { name: 'Delete response' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete response' }).click();
  await expect(page.getByText('Response deleted.').first()).toBeVisible();
  await expect(table.getByText(`embed.${run}@e2e.example.test`)).toHaveCount(0);
});

test('the team email arrives in Mailpit, without the answers', async ({ request }) => {
  const search = `${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${seed.owner.email}" subject:"Shop enquiries"`)}`;
  await expect
    .poll(async () => ((await (await request.get(search)).json()) as { total: number }).total, {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  const { messages } = (await (await request.get(search)).json()) as { messages: { ID: string }[] };
  for (const { ID } of messages) {
    const message = (await (await request.get(`${mailpit}/api/v1/message/${ID}`)).json()) as {
      Text: string;
      HTML: string;
    };
    for (const secret of [person.email, person.name, story]) {
      expect(message.Text).not.toContain(secret);
      expect(message.HTML).not.toContain(secret);
    }
  }
});

test('personal data: found by address, copied, and the address never in the page address', async ({
  page,
}) => {
  await page.goto(`/organizations/${seed.orgId}/settings/personal-data`);
  await page.getByLabel('Email address').fill(person.email);
  await page.getByRole('button', { name: 'Find records' }).click();
  await expect(page.getByRole('heading', { name: `Records for ${person.email}` })).toBeVisible();
  // The person's contact, made from the response, is part of what the workspace holds.
  await expect(page.getByText('A contact and 1 response.')).toBeVisible();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download a copy' }).click();
  const copy = JSON.parse(readFileSync(await (await downloaded).path(), 'utf8')) as {
    responses: unknown[];
  };
  expect(copy.responses.length).toBeGreaterThan(0);
  expect(page.url()).not.toContain('tolu');
});

test('privacy settings show the workspace collecting, with retention set and no agreements', async ({
  page,
}) => {
  await page.goto(`/organizations/${seed.orgId}/settings/privacy`);
  await expect(page.getByText('Taking responses').first()).toBeVisible();
  await expect(page.getByText(/This isn’t a legal review/).first()).toBeVisible();
  await expect(page.getByText('https://riverbend.e2e.test/privacy').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Analytics retention' })).toContainText('90 days');
  // Legal agreements are completed at business onboarding, outside Nithly.
  await expect(page.getByText(/agreement/i)).toHaveCount(0);
});

test.describe('as a member', () => {
  test.use({ storageState: memberState });

  test('members see forms but nothing personal', async ({ page }) => {
    await page.goto(formsPath);
    await expect(page.getByRole('heading', { name: 'Forms' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'New form' })).toHaveCount(0);
    await page.goto(formPath);
    const sections = page.getByRole('navigation', { name: 'Form sections' });
    await expect(sections.getByRole('link', { name: 'Editor' })).toBeVisible();
    await expect(sections.getByRole('link', { name: 'Responses' })).toHaveCount(0);
    await page.goto(`/organizations/${seed.orgId}/settings/privacy`);
    await expect(page.getByText('Owners manage privacy settings').first()).toBeVisible();
    await page.goto(`/organizations/${seed.orgId}/settings/personal-data`);
    await expect(page.getByText('Owners handle personal data requests').first()).toBeVisible();
  });
});
