import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { formDetail } from '../../src/api/contracts/contracts';
import {
  accept,
  apiOrigin,
  formsOrigin,
  mailpit,
  memberState,
  ownerState,
  readSeed,
} from '../stack';

/**
 * Automation in a real browser: a workflow that emails and tags whoever answers a form, the email
 * they get, how they stop it, and what the workspace sees of it all. Tests run in order.
 */
test.describe.configure({ mode: 'serial' });
test.use({ storageState: ownerState });

const { orgId, websiteId, hostname, owner } = readSeed();
const run = randomUUID().slice(0, 8);
const automationPath = `/organizations/${orgId}/automation`;
const name = `Order confirmation ${run}`;
const formName = `Order form ${run}`;
const subject = `We have your order ${run}`;
const person = `ngozi.auto.${run}@e2e.example.test`;
const other = `emeka.auto.${run}@e2e.example.test`;
const quiet = `bisi.auto.${run}@e2e.example.test`;
let formPath = '';
let formLink = '';
let workflowPath = '';
let stopLink = '';

const mailTo = async (page: Page, address: string) => {
  const query = encodeURIComponent(`to:"${address}" subject:"${subject}"`);
  const found = (await (
    await page.request.get(`${mailpit}/api/v1/search?query=${query}`)
  ).json()) as { messages: { ID: string }[] };
  return Promise.all(
    found.messages.map(
      async ({ ID }) =>
        (await (await page.request.get(`${mailpit}/api/v1/message/${ID}`)).json()) as {
          Text: string;
          From: { Name: string; Address: string };
        },
    ),
  );
};
const askForEmail = 'Receive an email confirming your submission';
/** `asks`: ticks the form's own choice. Null: the form must not offer it. */
const respond = async (page: Page, address: string, asks: boolean | null = true) => {
  const context = await page
    .context()
    .browser()
    ?.newContext({
      storageState: { cookies: [], origins: [] },
    });
  if (!context) throw new Error('A browser is required.');
  const visitor = await context.newPage();
  await visitor.goto(formLink);
  await visitor.getByLabel('Email address').fill(address);
  const choice = visitor.getByRole('checkbox', { name: askForEmail });
  if (asks === null) {
    await expect(choice).toHaveCount(0);
  } else {
    // Nobody is asked for: it starts unticked.
    await expect(choice).not.toBeChecked();
    if (asks) await choice.check();
  }
  await visitor.getByRole('button', { name: 'Submit' }).click();
  await expect(visitor.getByRole('status')).toContainText('received your response');
  await context.close();
};
/** Runs happen in the background, so the page is read again until it shows them. */
const eventually = (page: Page, check: () => Promise<void>) =>
  expect(async () => {
    await page.reload();
    await check();
  }).toPass({ timeout: 45_000 });

test('a workflow is written, tried out and turned on', async ({ page, baseURL }) => {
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
  formPath = `/organizations/${orgId}/forms/${form.id}`;
  formLink = `${formsOrigin}/f/${form.publicId}`;

  // From the form's own page, for that form.
  await page.goto(`${formPath}?tab=automation`);
  await page.getByRole('button', { name: 'Create workflow' }).click();
  const creating = page.getByRole('dialog', { name: 'Create a workflow' });
  await creating.getByLabel('Name', { exact: true }).fill(name);
  await creating.getByLabel('Adds tags to their contact').check();
  await creating.getByRole('button', { name: 'Create workflow' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  workflowPath = new URL(page.url()).pathname;
  await expect(page.getByText('Before you can turn it on')).toBeVisible();
  await expect(page.getByText('Add tags: Choose at least one tag.')).toBeVisible();

  await page.getByLabel('Sender name').fill('Ada from Riverbend');
  await page.getByLabel('Subject').fill(subject);
  await page.getByLabel('Message').fill('Thank you. We will call you today.');
  await page.getByLabel('Add a link to your website').check();
  await page.getByLabel('Link text').fill('See our opening hours');
  await page.getByLabel('Link address').fill('https://elsewhere.example.com/hours');
  await page.getByPlaceholder('Find or add a tag').fill(`Ordered ${run}`);
  await page.getByRole('button', { name: `Add “Ordered ${run}”` }).click();
  await expect(page.getByRole('checkbox', { name: `Ordered ${run}` })).toBeChecked();
  await page.getByRole('button', { name: 'Save draft' }).click();
  // A link may lead only to the business's own verified website.
  await expect(page.getByText(/must be a page of one of your verified websites/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn on' })).toBeDisabled();
  await page.getByLabel('Link address').fill(`https://${hostname}/hours`);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Ready to turn on')).toBeVisible();

  await page.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('dialog', { name: 'Email preview' });
  await expect(preview).toContainText(`https://${hostname}/hours`);
  await expect(preview).toContainText('Ada from Riverbend via Nithly');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Send me a test' }).click();
  await expect(page.getByText(`Test sent to ${owner.email}.`).first()).toBeVisible();
  expect(await mailTo(page, owner.email)).toHaveLength(1);

  await page.getByRole('button', { name: 'Turn on' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('On, as shown here')).toBeVisible();
});

test('someone who answers gets one email and a tag, and the workspace sees both', async ({
  page,
}) => {
  await respond(page, person);
  await page.goto(`${workflowPath}?tab=history`);
  const history = page.getByRole('table', { name: 'Execution history' });
  await eventually(page, async () => {
    await expect(history.getByText('Done', { exact: true }).first()).toBeVisible({
      timeout: 1_500,
    });
    await expect(history.getByText('Sent', { exact: true })).toBeVisible({ timeout: 1_500 });
  });
  const [mail, ...more] = await mailTo(page, person);
  expect(more).toHaveLength(0);
  expect(mail?.From.Name).toBe('Ada from Riverbend via Nithly');
  expect(mail?.Text).toContain('Riverbend Studio');
  expect(mail?.Text).toContain('Thank you. We will call you today.');
  stopLink = /http:\/\/forms\.localhost:3100\/\S+/.exec(mail?.Text ?? '')?.[0] ?? '';
  expect(stopLink).not.toBe('');

  // The run leads to its response, which shows the same run.
  await history.getByRole('link').first().click();
  await page.getByRole('link', { name: 'Open the response' }).click();
  const response = page.getByRole('dialog', { name: person });
  await expect(response.getByRole('region', { name: 'Automation' })).toContainText(name);
  // And so does the contact, with its tag.
  await response.getByRole('region', { name: 'Contact' }).getByRole('link').click();
  await expect(page.getByRole('region', { name: 'Automation' })).toContainText(name);
  await expect(page.getByRole('region', { name: 'Details' })).toContainText(`Ordered ${run}`);
  // Found by the whole address, which stays out of the page's own.
  await page.goto(`${automationPath}?tab=history`);
  await page.getByPlaceholder('Find an exact email').fill(person);
  await expect(history.getByRole('row', { name: new RegExp(name) })).toHaveCount(1);
  expect(page.url()).not.toContain('ngozi');

  // The workspace's history narrows to one workflow, and the list counts what it did.
  await page.goto(`${automationPath}?tab=history`);
  await page.getByRole('combobox', { name: 'Filter by workflow' }).click();
  await page.getByRole('option', { name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(workflowPath.split('/').at(-1) ?? ''));
  await expect(history.getByRole('row', { name: new RegExp(name) })).toHaveCount(1);
  await page.goto(automationPath);
  const row = page
    .getByRole('table', { name: 'Workflows' })
    .getByRole('row', { name: new RegExp(name) });
  await expect(row).toContainText(`Response to ${formName}`);
  await expect(row.getByRole('cell', { name: '1', exact: true })).toBeVisible();
});

test('they can stop this business’s emails, and are not emailed again', async ({ page }) => {
  await page.goto(stopLink);
  // Opening the link changes nothing: mail scanners open links too.
  await page.getByRole('button').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await respond(page, person);
  await page.goto(`${workflowPath}?tab=history`);
  await eventually(page, async () => {
    await expect(
      page.getByRole('table', { name: 'Execution history' }).getByText('Partly done'),
    ).toBeVisible({ timeout: 1_500 });
  });
  await page
    .getByRole('table', { name: 'Execution history' })
    .getByRole('row', { name: /Partly done/ })
    .getByRole('link')
    .click();
  await expect(page.getByText('This person asked not to get these emails from you.')).toBeVisible();
  expect(await mailTo(page, person)).toHaveLength(1);
});

test('someone who doesn’t ask for an email gets none, and their response is kept', async ({
  page,
}) => {
  await respond(page, quiet, false);
  await page.goto(`${workflowPath}?tab=history`);
  const history = page.getByRole('table', { name: 'Execution history' });
  await eventually(page, async () => {
    await expect(history.getByText('Partly done')).toHaveCount(2, { timeout: 1_500 });
  });
  await history
    .getByRole('row', { name: /Partly done/ })
    .first()
    .getByRole('link')
    .click();
  await expect(page.getByText('The person didn’t ask for a confirmation email.')).toBeVisible();
  expect(await mailTo(page, quiet)).toHaveLength(0);
});

test('changes are published as a new version, and the first can still be read', async ({
  page,
}) => {
  await page.goto(workflowPath);
  await page.getByLabel('Message').fill('Thank you. We will call you tomorrow.');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('button', { name: 'Publish changes' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Publish changes' }).click();
  await expect(page.getByText('Version 2 published')).toBeVisible();
  await page.getByRole('link', { name: 'Settings', exact: true }).last().click();
  const versions = page.getByRole('region', { name: 'Published versions' });
  await expect(versions.getByRole('listitem')).toHaveCount(2);
  await versions.getByRole('button', { name: 'View version 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Version 1' })).toContainText(
    'We will call you today.',
  );
});

test('a paused workflow does nothing with new responses', async ({ page }) => {
  await page.goto(workflowPath);
  await page.getByRole('button', { name: /^More actions/ }).click();
  await page.getByRole('menuitem', { name: 'Pause' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Pause workflow' }).click();
  await expect(page.getByText('Workflow paused.').first()).toBeVisible();
  await respond(page, other, null);
  // Its contact is made by the same events a workflow follows, so by then a run would show.
  await page.goto(`/organizations/${orgId}/contacts`);
  await eventually(page, async () => {
    await expect(
      page.getByRole('table', { name: 'Contacts' }).getByRole('link', { name: other }),
    ).toBeVisible({ timeout: 1_500 });
  });
  await page.goto(`${workflowPath}?tab=history`);
  await expect(page.getByRole('table', { name: 'Execution history' }).getByRole('row')).toHaveCount(
    4,
  );
  expect(await mailTo(page, other)).toHaveLength(0);
});

test('the form’s Analytics tab counts its own conversions', async ({ page }) => {
  await page.goto(`${formPath}?tab=analytics`);
  await expect(page.getByText('4 conversions')).toBeVisible();
});

test.describe('as a member', () => {
  test.use({ storageState: memberState });

  test('members see nothing of automation until they are given it', async ({ page }) => {
    await page.goto(workflowPath);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(name)).toHaveCount(0);
    await page.goto(automationPath);
    await expect(page.getByText('You can’t see automation in this workspace')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Automation', exact: true })).toHaveCount(0);
  });
});
