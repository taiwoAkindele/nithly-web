import { expect, test, type Page } from '@playwright/test';
import {
  expectAccessible,
  expectHeadingFocused,
  expectNoSidewaysScroll,
  focusedElement,
} from './a11y';
import { expectNoCspViolations, headerPolicy, watchCsp } from './headers';
import { connectSources, previewHeaderCsp } from '../src/api/api-origin.ts';
import { apiOrigin, formsOrigin, mailpit, ownerState, readSeed } from './stack';

/**
 * Every core page at this project's size and colour scheme: WCAG 2.2 AA checks by axe, no
 * sideways scrolling, and nothing refused by the page's Content Security Policy. The dashboard is
 * the production build, served with deploy/security-headers.json. Uses the form the journeys
 * created.
 */
test.use({ storageState: ownerState });
test.beforeEach(async ({ page, colorScheme }) => {
  // The dashboard's theme is each person's saved choice, light until they choose, whatever the
  // browser prefers: without this, the dark runs would check the light theme again.
  await page.addInitScript(
    (theme) => window.localStorage.setItem('nithly.theme', theme),
    colorScheme === 'light' ? 'light' : 'dark',
  );
  await watchCsp(page);
});
const seed = readSeed();

const check = async (page: Page, where: string) => {
  await page.waitForLoadState('networkidle');
  // A dialog that is still fading in has colours nobody reads it in.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
            .length,
      ),
    )
    .toBe(0);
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

/** One pending invitation, made the first time it is needed and shared by every size and theme. */
const invitee = 'layout.invitee@e2e.example.test';
const invitationsPath = `/organizations/${seed.orgId}/team?tab=invitations`;
const openInvitations = async (page: Page) => {
  await page.goto(invitationsPath);
  const table = page.getByRole('table', { name: 'Invitations' });
  const row = table.getByRole('row').filter({ hasText: invitee });
  await page.waitForLoadState('networkidle');
  if ((await row.count()) === 0) {
    await page.getByRole('button', { name: 'Invite member' }).click();
    const inviting = page.getByRole('dialog', { name: 'Invite member' });
    await inviting.getByLabel('Email address').fill(invitee);
    await inviting.getByRole('button', { name: 'Send invitation' }).click();
    await expect(inviting).toBeHidden();
  }
  await expect(row).toBeVisible();
};
/** The link in the newest invitation email, as the invited person opens it. */
const invitationLink = async (page: Page) => {
  const query = encodeURIComponent(`to:"${invitee}"`);
  let link = '';
  await expect
    .poll(async () => {
      const found = (await (
        await page.request.get(`${mailpit}/api/v1/search?query=${query}`)
      ).json()) as { messages: { ID: string }[] };
      const newest = found.messages[0];
      if (!newest) return '';
      const { Text } = (await (
        await page.request.get(`${mailpit}/api/v1/message/${newest.ID}`)
      ).json()) as { Text: string };
      link = /https?:\/\/\S+\/respond#token=[\w-]+/.exec(Text)?.[0] ?? '';
      return link;
    })
    .not.toBe('');
  const { pathname, hash } = new URL(link);
  return { path: `${pathname}${hash}`, pathname: pathname.replace(/\/respond$/, '') };
};
/** Shows a state the shared workspace's accounts can't be in: the real answer, changed. */
const changeAnswer = (page: Page, path: string, change: (body: unknown) => unknown) =>
  page.route(`${apiOrigin}/api/v1${path}`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    const response = await route.fetch();
    const body: unknown = await response.json();
    return route.fulfill({ response, status: 200, json: change(body) });
  });

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the pages before signing in', async ({ page }) => {
    for (const [path, where] of [
      ['/sign-in', 'sign in'],
      ['/sign-up', 'sign up'],
      ['/forgot-password', 'forgot password'],
    ] as const) {
      await page.goto(path);
      await check(page, where);
    }
    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await check(page, 'sign in with problems');
  });

  test('the pages that links in account emails open', async ({ page }) => {
    const token = 'a'.repeat(43);
    for (const [path, where, button] of [
      ['/sign-up/complete', 'finish signing up', 'Create account'],
      ['/forgot-password/complete', 'choose a new password', /password/i],
      ['/verify-email', 'verify your email', 'Confirm email'],
    ] as const) {
      await page.goto(path);
      await check(page, `${where}, with an unusable link`);
      // A fragment alone would not load the page again.
      await page.goto('about:blank');
      await page.goto(`${path}#token=${token}`);
      await expect(page.locator('button[type="submit"]')).toHaveText(button);
      await check(page, where);
    }
  });
});

test('the saved theme is there before the app runs, and light without one', async ({
  browser,
  baseURL,
}) => {
  for (const saved of ['dark', 'light', null]) {
    // The system prefers the other theme, which changes nothing.
    const context = await browser.newContext({
      baseURL: baseURL ?? '',
      colorScheme: saved === 'dark' ? 'light' : 'dark',
      storageState: {
        cookies: [],
        origins: [
          {
            origin: baseURL ?? '',
            localStorage: saved ? [{ name: 'nithly.theme', value: saved }] : [],
          },
        ],
      },
    });
    const page = await context.newPage();
    await watchCsp(page);
    // The app's own script never arrives: what shows is what the page paints first.
    await page.route(/\/assets\/index-[^/]+\.js$/, (route) => route.abort());
    await page.goto('/sign-in');
    const first = await page.evaluate(() => {
      const probe = document.createElement('i');
      const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content;
      probe.style.color = bar ?? '';
      document.body.append(probe);
      return {
        theme: document.documentElement.dataset['theme'] ?? 'light',
        scheme: getComputedStyle(document.documentElement).colorScheme,
        barMatchesPage:
          getComputedStyle(probe).color === getComputedStyle(document.body).backgroundColor,
      };
    });
    const expected = saved ?? 'light';
    expect(first, `first paint with ${saved ?? 'nothing'} saved`).toEqual({
      theme: expected,
      scheme: expected,
      barMatchesPage: true,
    });
    await expectNoCspViolations(page, 'the first paint');
    await context.close();
  }
});

test('workspace pages', async ({ page }) => {
  for (const [path, where] of [
    [`/organizations/${seed.orgId}`, 'workspace home'],
    [`/organizations/${seed.orgId}/websites`, 'websites'],
    [`/organizations/${seed.orgId}/websites/${seed.websiteId}`, 'website'],
    [`/organizations/${seed.orgId}/forms`, 'forms'],
    [`/organizations/${seed.orgId}/contacts`, 'contacts'],
    [`/organizations/${seed.orgId}/contacts?deleted=1`, 'deleted contacts'],
    [`/organizations/${seed.orgId}/contacts/import`, 'contact import'],
    [`/organizations/${seed.orgId}/reports`, 'reports'],
    [`/organizations/${seed.orgId}/settings/general`, 'general settings'],
    [`/organizations/${seed.orgId}/settings/email`, 'email settings'],
    [`/organizations/${seed.orgId}/settings/privacy`, 'privacy settings'],
    [`/organizations/${seed.orgId}/settings/personal-data`, 'personal data'],
  ] as const) {
    await page.goto(path);
    await check(page, where);
    await expectHeadingFocused(page, where);
  }
});

test('the team and its dialogs', async ({ page }) => {
  await page.goto(`/organizations/${seed.orgId}/team`);
  await check(page, 'team members');
  await expectHeadingFocused(page, 'team members');
  await page.getByRole('button', { name: 'Invite member' }).click();
  const inviting = page.getByRole('dialog', { name: 'Invite member' });
  await expect(inviting).toBeVisible();
  await check(page, 'invite a member');
  await page.keyboard.press('Escape');
  const actions = page.getByRole('button', { name: `Actions for ${seed.member.email}` });
  await actions.click();
  await expect(page.getByRole('menuitem', { name: 'Remove member' })).toBeVisible();
  await check(page, 'member actions');
  await page.getByRole('menuitem', { name: 'Change access' }).click();
  await expect(page.getByRole('dialog', { name: 'Change access' })).toBeVisible();
  await check(page, 'change access');
  await page.keyboard.press('Escape');
  await actions.click();
  await page.getByRole('menuitem', { name: 'Remove member' }).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await check(page, 'remove a member');
});

test('invitations, in the workspace and as the invited person opens them', async ({
  page,
  browser,
  baseURL,
  colorScheme,
  viewport,
}) => {
  await openInvitations(page);
  await check(page, 'invitations');
  const { path, pathname } = await invitationLink(page);

  // Signed in as somebody else, then as the person invited.
  await page.goto(pathname);
  await expect(page.getByRole('heading', { name: 'Invitation unavailable' })).toBeVisible();
  await check(page, 'an invitation to somebody else');
  await changeAnswer(page, pathname, () => ({
    organizationName: 'Riverbend Studio',
    expiresAt: '2099-01-01T00:00:00.000Z',
  }));
  await page.goto(pathname);
  await expect(page.getByRole('heading', { name: 'Join Riverbend Studio' })).toBeVisible();
  await check(page, 'an invitation');

  // From the email, without an account and with one.
  const context = await browser.newContext({
    baseURL: baseURL ?? '',
    colorScheme: colorScheme ?? null,
    viewport,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: baseURL ?? '',
          localStorage: [
            { name: 'nithly.theme', value: colorScheme === 'dark' ? 'dark' : 'light' },
          ],
        },
      ],
    },
  });
  const invited = await context.newPage();
  await watchCsp(invited);
  await invited.goto(path);
  await expect(invited.getByRole('button', { name: 'Reject invitation' })).toBeVisible();
  await check(invited, 'an invitation from the email');
  await invited.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(invited.getByRole('heading', { name: 'Set up your account' })).toBeVisible();
  await check(invited, 'an invitation, without an account');
  await changeAnswer(invited, `${pathname}/preview`, (body) => ({
    ...(body as object),
    passwordMode: 'existing',
  }));
  await invited.reload();
  await invited.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(invited.getByRole('heading', { name: 'Enter your password' })).toBeVisible();
  await check(invited, 'an invitation, with an account');
  await context.close();
});

test('account pages', async ({ page }) => {
  for (const [path, where] of [
    ['/account/profile', 'profile'],
    ['/account/settings/security', 'security'],
    ['/account/settings/preferences', 'preferences'],
  ] as const) {
    await page.goto(path);
    await check(page, where);
    await expectHeadingFocused(page, where);
  }
  await page.goto('/account/profile');
  await page.getByRole('button', { name: /^(Edit|Add) name$/ }).click();
  await expect(page.getByLabel('First name')).toBeVisible();
  await check(page, 'change your name');
  await page.goto('/account/settings/security');
  await page.getByRole('button', { name: 'Change password' }).click();
  const changing = page.getByRole('dialog', { name: 'Change password' });
  await changing.getByRole('button', { name: 'Change password' }).click();
  await expect(changing.getByText('Enter your current password.')).toBeVisible();
  await check(page, 'change your password, with problems');
});

test('workspaces, roles and a new account’s first workspace', async ({ page }) => {
  await page.goto('/organizations');
  await check(page, 'workspaces');
  await expectHeadingFocused(page, 'workspaces');
  await page.getByRole('button', { name: 'New workspace' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'new workspace');
  await page.goto(`/organizations/${seed.orgId}/settings/roles`);
  await check(page, 'roles');
  await expectHeadingFocused(page, 'roles');

  await changeAnswer(page, '/organizations', () => []);
  await page.goto('/onboarding/workspace');
  await expect(page.getByLabel('Workspace name')).toBeVisible();
  await check(page, 'first workspace');
});

test('hiding parts of page addresses, with a preview', async ({ page }) => {
  await page.goto(`/organizations/${seed.orgId}/websites/${seed.websiteId}`);
  const analytics = page.getByRole('region', { name: 'Analytics' });
  await analytics.getByText('Hide parts of page addresses').click();
  await analytics.getByLabel('Hide what comes after').fill('/staff');
  await analytics.getByRole('button', { name: 'Preview' }).click();
  await expect(analytics.getByRole('status')).toContainText('/staff');
  await check(page, 'hiding parts of page addresses');
});

test('the skip link moves focus to the content without a ring; controls keep theirs', async ({
  page,
}) => {
  await page.goto(`/organizations/${seed.orgId}/forms`);
  // The heading takes focus once the page's data has loaded.
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-slot="page-heading"]')).toBeFocused();
  await expectHeadingFocused(page, 'forms');
  // The skip link is the page's first stop. (After blur(), Chrome resumes Tab from the heading,
  // so focus it directly; everything below is real key presses.)
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await expect(skip).toBeFocused();

  await page.keyboard.press('Enter');
  const main = await focusedElement(page);
  expect(main?.slot, 'focus on the content').toBe('main');
  expect(main?.focusVisible, 'keyboard focus on the content').toBe(true);
  expect(main?.outline, 'ring on the content').toBe('none');

  await page.keyboard.press('Tab');
  const control = await focusedElement(page);
  expect(control?.slot, 'the next control').not.toBe('main');
  expect(control?.outline, 'ring on the next control').toBe('solid');
});

test('form editor tabs and a response', async ({ page }) => {
  const formPath = await firstForm(page);
  for (const tab of ['build', 'share', 'responses', 'automation', 'analytics', 'settings']) {
    await page.goto(`${formPath}?tab=${tab}`);
    await check(page, `form ${tab}`);
  }
  await page.goto(`${formPath}?tab=responses`);
  await page.getByRole('table', { name: 'Responses' }).getByRole('link').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check(page, 'response detail');
});

test('a contact, its dialogs, and the list’s filters', async ({ page }) => {
  await page.goto(`/organizations/${seed.orgId}/contacts`);
  // Room to type at every size, whatever stands beside it.
  const search = await page.getByPlaceholder('Search name, email, phone…').boundingBox();
  expect(search?.width).toBeGreaterThan(180);
  await page.getByRole('button', { name: 'Filters' }).click();
  await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
  await check(page, 'contact filters');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Columns' }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Company' })).toBeVisible();
  await check(page, 'contact columns');
  await page.keyboard.press('Escape');
  await page.getByRole('table', { name: 'Contacts' }).getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
  await check(page, 'contact');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Edit contact' })).toBeVisible();
  await check(page, 'edit contact');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Change tags' }).click();
  await expect(page.getByRole('dialog', { name: /^Tags for/ })).toBeVisible();
  await check(page, 'contact tags');
});

test('campaigns, a campaign’s tabs, and its dialogs', async ({ page }) => {
  const campaigns = `/organizations/${seed.orgId}/campaigns`;
  await page.goto(`${campaigns}?tab=links`);
  await expect(page.getByRole('table', { name: 'Tracking links' })).toBeVisible();
  await check(page, 'tracking links');
  await page.goto(campaigns);
  await check(page, 'campaigns');
  await expectHeadingFocused(page, 'campaigns');
  await page.getByRole('button', { name: 'Create campaign' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Create a campaign' })).toBeVisible();
  await check(page, 'create campaign');
  await page.keyboard.press('Escape');

  const first = page.getByRole('table', { name: 'Campaigns' }).getByRole('link').first();
  const path = new URL((await first.getAttribute('href')) ?? '', 'http://localhost').pathname;
  for (const tab of ['overview', 'assets', 'links', 'contacts', 'budget', 'settings']) {
    await page.goto(`${path}?tab=${tab}`);
    await check(page, `campaign ${tab}`);
  }
  await page.goto(`${path}?tab=links`);
  await page.getByRole('button', { name: 'Create link' }).first().click();
  const creating = page.getByRole('dialog', { name: 'Create a tracking link' });
  await creating.getByText('Tags in the link').click();
  await check(page, 'create a tracking link');
  await creating.getByText('Tags in the link').click();
  await creating.getByRole('combobox', { name: 'Where it leads' }).click();
  await page.getByRole('option', { name: 'A page on your website' }).click();
  await expect(creating.getByLabel('Page address')).toHaveValue(`https://${seed.hostname}/`);
  await check(page, 'a tracking link to a page');
  await creating.getByRole('combobox', { name: 'Website' }).click();
  await page.getByRole('option', { name: 'Choose a website' }).click();
  await creating.getByRole('button', { name: 'Create link' }).click();
  await expect(creating.getByText('Choose a website.', { exact: true })).toBeVisible();
  await check(page, 'a tracking link without a website');
  await page.keyboard.press('Escape');
  await page
    .getByRole('button', { name: /^Actions for/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Copy link or QR code' }).click();
  await expect(page.getByRole('img', { name: /^QR code for/ })).toBeVisible();
  await check(page, 'link and QR code');
});

test('automation, a workflow’s tabs, and its dialogs', async ({ page }) => {
  const automation = `/organizations/${seed.orgId}/automation`;
  await page.goto(`${automation}?tab=history`);
  const history = page.getByRole('table', { name: 'Execution history' });
  await expect(history).toBeVisible();
  await check(page, 'execution history');
  await history.getByRole('link').first().click();
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'What it did' }),
  ).toBeVisible();
  await check(page, 'a run');
  await page.goto(automation);
  await check(page, 'workflows');
  await expectHeadingFocused(page, 'workflows');
  await page.getByRole('button', { name: 'Create workflow' }).first().click();
  const creating = page.getByRole('dialog', { name: 'Create a workflow' });
  await creating.getByRole('button', { name: 'Create workflow' }).click();
  await expect(creating.getByText('Enter a name.')).toBeVisible();
  await check(page, 'create a workflow');
  await page.keyboard.press('Escape');

  const first = page.getByRole('table', { name: 'Workflows' }).getByRole('link').first();
  const path = new URL((await first.getAttribute('href')) ?? '', 'http://localhost').pathname;
  for (const tab of ['setup', 'history', 'settings']) {
    await page.goto(`${path}?tab=${tab}`);
    await check(page, `workflow ${tab}`);
  }
  await page
    .getByRole('button', { name: /^View version/ })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: /^Version/ })).toBeVisible();
  await check(page, 'a published version');
  await page.keyboard.press('Escape');
  await page.goto(path);
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByRole('dialog', { name: 'Email preview' })).toContainText('Subject');
  await check(page, 'email preview');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add a reply address' }).click();
  await expect(page.getByRole('dialog', { name: 'Add a reply address' })).toBeVisible();
  await check(page, 'add a reply address');
  await page.goto('/reply-address#token=unknown');
  await expect(page.getByRole('heading', { name: 'Link unavailable' })).toBeVisible();
  await check(page, 'an unavailable link');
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

test('the dashboard is served with its header policy, and connects only to its API', async ({
  request,
}) => {
  const page = await request.get('/organizations');
  const html = await page.text();
  // The build's connect policy comes first in <head>, before anything that could fetch.
  const first = /<head>\s*(<[^>]+>)/.exec(html)?.[1] ?? '';
  expect(first.replaceAll('&#39;', "'")).toBe(
    `<meta http-equiv="Content-Security-Policy" content="connect-src ${connectSources(apiOrigin)}">`,
  );
  const script = /<script[^>]+src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
  expect(script, 'the built page loads a hashed script').toBeTruthy();
  const asset = await request.get(script ?? '');
  for (const [response, cache] of [
    [page, headerPolicy.cache.default],
    [asset, headerPolicy.cache.immutable],
  ] as const) {
    expect(response.ok()).toBe(true);
    // As deployed, except that the stack's plain-HTTP API on this machine is added to connect-src.
    const csp = headerPolicy.headers['Content-Security-Policy'] ?? '';
    const expected = {
      ...headerPolicy.headers,
      'Content-Security-Policy': previewHeaderCsp(csp, apiOrigin),
    };
    for (const [name, value] of Object.entries(expected)) {
      expect(response.headers()[name.toLowerCase()], name).toBe(value);
    }
    expect(response.headers()['cache-control']).toBe(cache);
  }
});
