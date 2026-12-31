import type { FormDetail } from '@/api/compatible';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions } from '@/api/contracts/contracts';
import { apiOrigin } from '@/test/api-origin';
import { workflowId, workflowOptions, workflowRow } from '@/test/automation';
import { marketingRoutes } from '@/app/routes';

const orgId = '5ff15230-7d12-4e30-a244-65d89a40ade9';
const websiteId = '0b0e5a8c-4f43-4c55-9d3e-6a1f2d3c4b5a';
const formId = '6c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const emailFieldId = 'fld_A1b2C3d4E5f6G7h8';
const owner = {
  id: orgId,
  name: 'Riverbend Studio',
  role: 'owner',
  permissions: [...rolePermissions.owner],
};
const member = { ...owner, role: 'member', permissions: [...rolePermissions.member] };
const requestId = '3e5ac11c-cceb-4c0d-8f26-ec8905f2f17d';
const session = {
  user: { id: '7332d68e-ff50-4182-99c9-cfe7111a07ae', email: 'owner@example.com' },
  expiresAt: '2099-01-01T00:00:00.000Z',
  invitationPending: false,
};
const profile = {
  id: session.user.id,
  email: session.user.email,
  firstName: 'Ada',
  lastName: 'Obi',
  emailVerifiedAt: session.expiresAt,
  canChangePassword: true,
};

const detail = (overrides: Partial<FormDetail> = {}): FormDetail => ({
  id: formId,
  name: 'Contact us',
  status: 'draft',
  publicId: 'frm_example',
  links: {
    page: 'https://forms.example.test/f/frm_example',
    embedScript: 'https://forms.example.test/assets/forms/embed.js',
  },
  revision: 1,
  draftRevision: 1,
  website: { id: websiteId, name: 'Lagos Shop', status: 'active', productionEligible: true },
  collection: { ready: true, blockers: [] },
  draft: {
    title: 'Contact us',
    successMessage: 'Thanks, we’ll be in touch.',
    fields: [{ id: emailFieldId, type: 'email', label: 'Email', required: true }],
    emailFieldId,
    privacy: {
      policyUrl: null,
      retentionDays: null,
      marketingConsent: null,
    },
  },
  contactMapping: null,
  draftChanged: true,
  currentVersion: null,
  problems: [],
  versions: [],
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
  archivedAt: null,
  ...overrides,
});

const partnerId = '29c7a1f4-8b3e-4d5a-9c6f-1e2d3a4b5c6d';
const memberId = '4b8e2c1d-7f6a-4e5b-8d9c-0a1b2c3d4e5f';
const notificationsView = () => ({
  revision: 1,
  emailEnabled: true,
  recipients: [session.user.id],
  people: [
    { id: session.user.id, name: 'Ada Obi', email: session.user.email, canReceive: true },
    { id: partnerId, name: 'Bola Ade', email: 'bola@example.com', canReceive: true },
    { id: memberId, name: null, email: 'member@example.com', canReceive: false },
  ],
  recent: [
    {
      id: 'd1',
      recipient: { id: session.user.id, name: 'Ada Obi', email: session.user.email },
      status: 'sent',
      test: false,
      attempts: 1,
      reason: null,
      at: '2026-12-02T09:00:00.000Z',
    },
    {
      id: 'd2',
      recipient: null,
      status: 'skipped',
      test: true,
      attempts: 0,
      reason: 'no_access',
      at: '2026-12-02T10:00:00.000Z',
    },
  ],
});

type Handler = (path: string, init: RequestInit | undefined) => Response | undefined;

/** The signed-in shell plus one workspace; `handle` answers the form requests. */
const api = (workspace: typeof owner, handle: Handler) =>
  vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const path = String(input);
    const answer = handle(path, init);
    if (answer) return answer;
    switch (path.split('?')[0]) {
      case `${apiOrigin}/api/v1/account/profile`:
        return Response.json(profile);
      case `${apiOrigin}/api/v1/account/workspace-preference`:
        return Response.json({ organizationId: orgId });
      case `${apiOrigin}/api/v1/organizations`:
        return Response.json([workspace]);
      case `${apiOrigin}/api/v1/organizations/${orgId}`:
        return Response.json(workspace);
      case `${apiOrigin}/api/v1/organizations/${orgId}/forms/${formId}/notifications`:
        return Response.json(notificationsView());
      default:
        throw new Error(`Unexpected request ${init?.method ?? 'GET'} ${path}`);
    }
  });

const downloadPath = `${apiOrigin}/api/v1/exports/download`;
const downloadCode = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ';
const fileResponse = (name: string) =>
  new Response('synthetic file', {
    headers: { 'Content-Disposition': `attachment; filename="${name}"` },
  });
/** jsdom has no object URLs or real downloads: these record what the page asked for. */
const catchDownloads = () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  URL.createObjectURL = vi.fn(() => 'blob:synthetic');
  URL.revokeObjectURL = vi.fn();
  return click;
};

const open = (path: string, fetch: typeof globalThis.fetch) => {
  vi.stubGlobal('fetch', fetch);
  const router = createMemoryRouter(marketingRoutes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return { user: userEvent.setup(), router };
};

const sent = (fetch: ReturnType<typeof api>, path: string, method = 'POST') =>
  fetch.mock.calls
    .filter(([input, init]) => String(input) === path && init?.method === method)
    .map(([, init]) => JSON.parse(String(init?.body)) as Record<string, unknown>);

const formsPath = `/organizations/${orgId}/forms`;
const apiForms = `${apiOrigin}/api/v1${formsPath}`;
const editorPath = `${formsPath}/${formId}`;
const apiForm = `${apiOrigin}/api/v1${editorPath}`;
const isFormsPage = (path: string) => path.startsWith(`${apiForms}?`);
const isWebsitesPage = (path: string) =>
  path.startsWith(`${apiOrigin}/api/v1/organizations/${orgId}/websites?`);

const websitesPage = () =>
  Response.json({
    items: [
      {
        id: websiteId,
        name: 'Lagos Shop',
        status: 'active',
        hostname: 'lagosshop.ng',
        domainStatus: 'verified',
        productionEligible: true,
        createdAt: '2026-12-01T09:00:00.000Z',
      },
    ],
    total: 1,
    page: 1,
    pageSize: 100,
    usage: { limit: 10, active: 1, available: 9 },
  });
const formsPage = (items: unknown[]) =>
  Response.json({ items, total: items.length, page: 1, pageSize: 20 });
const row = {
  id: formId,
  name: 'Contact us',
  status: 'live',
  website: { id: websiteId, name: 'Lagos Shop' },
  currentVersion: 2,
  updatedAt: '2026-12-02T09:00:00.000Z',
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The server's answer while its safety record of a deletion can't be saved. */
const pendingDeletion = () =>
  Response.json(
    {
      code: 'deletion_pending',
      message:
        'The deletion is recorded but isn’t finished yet, because its safety record couldn’t be saved. Nithly keeps trying and will finish it. Try again to check.',
      requestId,
    },
    { status: 503 },
  );

describe('forms directory', () => {
  it('lists forms with their status, from the side menu', async () => {
    const fetch = api(owner, (path) => {
      if (isFormsPage(path)) return formsPage([row]);
      if (isWebsitesPage(path)) return websitesPage();
      return undefined;
    });
    open(formsPath, fetch);
    await screen.findByRole('heading', { name: 'Forms' });
    expect(
      screen.getByRole('navigation', { name: /Riverbend Studio navigation/ }),
    ).toContainElement(screen.getByRole('link', { name: 'Forms' }));
    expect(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByText('Forms'),
    ).toBeVisible();
    const tableRow = screen.getByRole('row', { name: /Contact us/ });
    expect(within(tableRow).getByText('Live')).toBeVisible();
    expect(within(tableRow).getByText('Lagos Shop')).toBeVisible();
  });

  it('creates a form on a website and opens it', async () => {
    const fetch = api(owner, (path, init) => {
      if (path === apiForms && init?.method === 'POST') {
        return Response.json(detail(), { status: 201 });
      }
      if (isFormsPage(path)) return formsPage([]);
      if (isWebsitesPage(path)) return websitesPage();
      if (path === apiForm) return Response.json(detail());
      return undefined;
    });
    const { user, router } = open(formsPath, fetch);
    await screen.findByRole('heading', { name: 'Forms' });
    await user.click(screen.getAllByRole('button', { name: 'New form' })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'New form' });
    await user.type(within(dialog).getByLabelText('Form name'), 'Contact us');
    await user.click(within(dialog).getByRole('combobox', { name: 'Website' }));
    await user.click(await screen.findByRole('option', { name: 'Lagos Shop' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create form' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(editorPath));
    const [body] = sent(fetch, apiForms);
    expect(body).toMatchObject({ name: 'Contact us', websiteId });
    expect(body?.operationId).toEqual(expect.any(String));
  });

  it('offers no new form to people who can only read forms', async () => {
    open(
      formsPath,
      api(member, (path) => (isFormsPage(path) ? formsPage([row]) : undefined)),
    );
    await screen.findByRole('heading', { name: 'Forms' });
    expect(screen.queryByRole('button', { name: 'New form' })).not.toBeInTheDocument();
  });
});

describe('form editor', () => {
  it('saves the draft with its revision, then publishes it after confirming', async () => {
    let current = detail();
    const fetch = api(owner, (path, init) => {
      if (path === `${apiForm}/draft` && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body)) as { draft: FormDetail['draft'] };
        current = { ...current, draft: body.draft, draftRevision: 2, revision: 2 };
        return Response.json(current);
      }
      if (path === `${apiForm}/publish` && init?.method === 'POST') {
        current = { ...current, status: 'live', currentVersion: 1, draftChanged: false };
        return Response.json(current);
      }
      if (path === apiForm) return Response.json(current);
      return undefined;
    });
    const { user } = open(editorPath, fetch);
    await screen.findByRole('heading', { name: 'Contact us', level: 1 });
    expect(screen.getByRole('link', { name: 'Editor', current: 'page' })).toBeVisible();

    const title = screen.getByLabelText('Title');
    await user.clear(title);
    await user.type(title, 'Talk to us');
    expect(screen.getByText('Unsaved changes')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved.')).toBeVisible();
    const [saved] = sent(fetch, `${apiForm}/draft`, 'PUT');
    expect(saved).toMatchObject({ draftRevision: 1, draft: { title: 'Talk to us' } });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Publish Contact us?' });
    expect(sent(fetch, `${apiForm}/publish`)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Version 1 published.')).toBeVisible();
    expect(sent(fetch, `${apiForm}/publish`)).toEqual([{ draftRevision: 2 }]);
  });

  it('keeps the edits and explains when someone else saved first', async () => {
    // After the refusal the page reloads the form, which now holds the other person's draft.
    let refused = false;
    const theirs = detail({
      draftRevision: 2,
      draft: { ...detail().draft, title: 'Contact us (their edit)' },
    });
    const fetch = api(owner, (path, init) => {
      if (path === `${apiForm}/draft` && init?.method === 'PUT') {
        refused = true;
        return Response.json(
          {
            code: 'stale_form',
            message: 'Someone else changed this form. Reload to see their changes.',
            requestId,
          },
          { status: 409 },
        );
      }
      if (path === apiForm) return Response.json(refused ? theirs : detail());
      return undefined;
    });
    const { user } = open(editorPath, fetch);
    const title = await screen.findByLabelText('Title');
    await user.type(title, ' today');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(
      await screen.findByText('Someone else changed this form. Reload to see their changes.'),
    ).toBeVisible();
    expect(screen.getByLabelText('Title')).toHaveValue('Contact us today');
    expect(screen.getByText('Unsaved changes')).toBeVisible();
  });

  it('checks answers in the live preview by the server’s rules, sending and keeping nothing', async () => {
    const fetch = api(owner, (path) => (path === apiForm ? Response.json(detail()) : undefined));
    // The address of the earlier Preview tab opens the editor, which has the preview beside it.
    const { user } = open(`${editorPath}?tab=preview`, fetch);
    const preview = within(await screen.findByRole('region', { name: 'Live preview' }));
    expect(preview.getByText(/nothing is sent or saved/)).toBeVisible();
    await user.click(preview.getByRole('button', { name: 'Submit' }));
    expect(preview.getByText('Answer this question.')).toBeVisible();
    const email = preview.getByLabelText(/^Email/);
    await user.type(email, 'not-an-email');
    await user.click(preview.getByRole('button', { name: 'Submit' }));
    expect(preview.getByText('Enter an email address, such as name@example.com.')).toBeVisible();

    await user.clear(email);
    await user.type(email, 'preview@example.test');
    await user.click(preview.getByRole('button', { name: 'Submit' }));
    expect(preview.getByRole('status')).toHaveTextContent('Thanks, we’ll be in touch.');
    expect(preview.getByText('Nothing was sent or saved.')).toBeVisible();
    // Only the workspace the shell opened was written; no answer left the page.
    const writes = fetch.mock.calls.filter(([, init]) => (init?.method ?? 'GET') !== 'GET');
    expect(writes.every(([input]) => String(input).endsWith('/workspace-preference'))).toBe(true);
    await user.click(preview.getByRole('button', { name: 'Fill it in again' }));
    expect(preview.getByLabelText(/^Email/)).toHaveValue('');
  });

  it('saves which questions fill the contact, and shows it beside each question', async () => {
    let current = detail();
    const fetch = api(owner, (path, init) => {
      if (path === `${apiForm}/draft` && init?.method === 'PUT') {
        // The server gives new questions their real identifiers, in the mapping too.
        const given = String(init.body).replaceAll(/new_(\w{12})/g, 'fld_$10000');
        const body = JSON.parse(given) as Pick<FormDetail, 'draft' | 'contactMapping'>;
        current = {
          ...current,
          draft: body.draft,
          contactMapping: body.contactMapping ?? null,
          draftRevision: 2,
        };
        return Response.json(current);
      }
      return path === apiForm ? Response.json(current) : undefined;
    });
    const { user } = open(editorPath, fetch);
    expect(await screen.findByText(/Identifies the person/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Company' }));
    expect(screen.getByText(/Saves to Company/)).toBeVisible();
    expect(screen.getByRole('combobox', { name: 'Save to contact' })).toHaveTextContent('Company');

    // One question fills each detail: Company is no longer offered.
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    expect(await screen.findByRole('menuitem', { name: 'Company' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('combobox', { name: 'Save to contact' }));
    await user.click(await screen.findByRole('option', { name: 'Job title' }));
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved.')).toBeVisible();
    const [saved] = sent(fetch, `${apiForm}/draft`, 'PUT');
    expect(Object.values(saved?.contactMapping as Record<string, string>)).toEqual(['jobTitle']);
  });

  it('works with a server that doesn’t keep contacts yet, sending nothing about them', async () => {
    const older: Partial<FormDetail> = detail();
    delete older.contactMapping;
    const fetch = api(owner, (path, init) => {
      if (path === `${apiForm}/draft` && init?.method === 'PUT') return Response.json(older);
      return path === apiForm ? Response.json(older) : undefined;
    });
    const { user } = open(editorPath, fetch);
    await user.type(await screen.findByLabelText('Title'), '!');
    await user.click(screen.getByRole('button', { name: 'Add question' }));
    expect(screen.queryByRole('menuitem', { name: 'Company' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Short answer' }));
    expect(screen.queryByRole('combobox', { name: 'Save to contact' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText('Draft saved.')).toBeVisible();
    expect(sent(fetch, `${apiForm}/draft`, 'PUT')[0]).not.toHaveProperty('contactMapping');
  });

  it('shows members the form without editing', async () => {
    const fetch = api(member, (path) =>
      path === apiForm
        ? Response.json(detail({ status: 'live', currentVersion: 1, draftChanged: false }))
        : undefined,
    );
    open(editorPath, fetch);
    await screen.findByRole('heading', { name: 'Contact us', level: 1 });
    expect(screen.queryByRole('button', { name: 'Save draft' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Publish/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toBeDisabled();

    // They can still try the form.
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled();
  });

  it('asks before leaving with unsaved changes', async () => {
    const fetch = api(owner, (path) => {
      if (path === apiForm) return Response.json(detail());
      if (isFormsPage(path)) return formsPage([row]);
      if (isWebsitesPage(path)) return websitesPage();
      return undefined;
    });
    const { user, router } = open(editorPath, fetch);
    await user.type(await screen.findByLabelText('Title'), '!');
    await user.click(
      within(screen.getByRole('navigation', { name: /Riverbend Studio navigation/ })).getByRole(
        'link',
        { name: 'Forms' },
      ),
    );
    const dialog = await screen.findByRole('alertdialog', { name: 'Leave without saving?' });
    await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe(editorPath);
    expect(screen.getByLabelText('Title')).toHaveValue('Contact us!');
  });
});

describe('sharing a form', () => {
  it('shows published label keys, option keys and ID fallbacks for duplicate labels', async () => {
    const topicId = 'fld_aaaaaaaaaaaaaaaa';
    const duplicateId = 'fld_bbbbbbbbbbbbbbbb';
    const otherId = 'fld_cccccccccccccccc';
    const published = detail({
      status: 'live',
      currentVersion: 1,
      apiGuide: {
        endpoint: 'https://forms.example.test/api/v1/public/integrations/forms/example/submissions',
        version: 1,
        consentWording: null,
        fields: [
          { id: emailFieldId, label: 'Work email?', type: 'email', required: true },
          {
            id: topicId,
            label: 'Topic',
            type: 'single_choice',
            required: false,
            options: [
              { id: 'opt_aaaaaaaaaaaaaaaa', label: 'Product enquiry' },
              { id: 'opt_bbbbbbbbbbbbbbbb', label: 'Support' },
            ],
          },
          { id: duplicateId, label: 'Full name', type: 'short_text', required: false },
          { id: otherId, label: 'FULL  NAME', type: 'short_text', required: false },
        ],
      },
    });
    open(
      `${editorPath}?tab=share`,
      api(owner, (path) => (path === apiForm ? Response.json(published) : undefined)),
    );
    const table = await screen.findByRole('table', { name: 'Published form fields' });
    expect(within(table).getByText('work_email?')).toBeVisible();
    expect(within(table).getByText('product_enquiry')).toBeVisible();
    expect(within(table).getByText(emailFieldId)).toBeVisible();
    expect(within(table).queryByText('full_name')).not.toBeInTheDocument();
    for (const id of [duplicateId, otherId]) {
      const row = within(table).getByRole('row', { name: new RegExp(id) });
      expect(within(row).getAllByRole('cell')[0]).toHaveTextContent(id);
    }
  });

  it('adds the form to a campaign it isn’t in yet, from the Share tab', async () => {
    const used = 'c12c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
    const other = 'c22c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
    const row = (id: string, name: string) => ({
      id,
      name,
      state: 'active',
      objective: null,
      owner: null,
      startsOn: null,
      endsOn: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      results: { visits: 0, conversions: 0, newContacts: 0 },
      money: null,
    });
    const bodies: unknown[] = [];
    const fetch = api(owner, (address, init) => {
      const [path = ''] = address.split('?');
      if (path === apiForm) return Response.json(detail());
      if (path.endsWith('/campaigns/for-asset')) {
        return Response.json({
          items: [
            { assetId: other, campaign: { id: used, name: 'December sale' }, state: 'active' },
          ],
        });
      }
      if (path.endsWith('/campaigns')) {
        const items = [row(used, 'December sale'), row(other, 'New year')];
        return Response.json({ items, total: 2, page: 1, pageSize: 100 });
      }
      if (path.endsWith(`/campaigns/${other}/assets`) && init?.method === 'POST') {
        bodies.push(JSON.parse(String(init.body)));
        return Response.json({ id: used }, { status: 201 });
      }
      return undefined;
    });
    const { user } = open(`${editorPath}?tab=share`, fetch);
    const section = within(await screen.findByRole('region', { name: 'Campaigns' }));
    expect(section.getByRole('link', { name: 'December sale' })).toBeVisible();
    await user.click(section.getByRole('button', { name: 'Add to a campaign' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add to a campaign' }));
    // Only one is left, so it is chosen already.
    expect(dialog.getByRole('combobox', { name: 'Campaign' })).toHaveTextContent('New year');
    await user.click(dialog.getByRole('button', { name: 'Add to campaign' }));
    await waitFor(() => expect(bodies).toEqual([{ type: 'form', formId }]));
  });

  it('gives the link and embed code, and says why the form takes no responses yet', async () => {
    const fetch = api(owner, (path) =>
      path === apiForm
        ? Response.json(
            detail({
              website: {
                id: websiteId,
                name: 'Lagos Shop',
                status: 'active',
                productionEligible: false,
              },
            }),
          )
        : undefined,
    );
    open(`${editorPath}?tab=share`, fetch);
    expect(await screen.findByRole('link', { name: 'Share', current: 'page' })).toBeVisible();
    const warning = screen.getByText('Not taking responses yet').closest('[role="alert"], div');
    expect(warning).toHaveTextContent('Publish this form so people can answer it.');
    expect(warning).toHaveTextContent('Verify Lagos Shop’s domain to take responses.');
    expect(screen.getByRole('link', { name: 'Go to Lagos Shop' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/websites/${websiteId}`,
    );
    expect(screen.getByText('https://forms.example.test/f/frm_example')).toBeVisible();
    const code = screen.getByLabelText('Embed code');
    expect(code).toHaveTextContent(
      '<iframe src="https://forms.example.test/f/frm_example?embed=1" title="Contact us" data-nithly-form',
    );
    expect(code).toHaveTextContent(
      '<script src="https://forms.example.test/assets/forms/embed.js" async></script>',
    );
    expect(screen.getByRole('link', { name: /Open the form/ })).toHaveAttribute('target', '_blank');
  });

  it('lists the privacy setup left to do before real responses, with a way there', async () => {
    const fetch = api(owner, (path) =>
      path === apiForm
        ? Response.json(
            detail({
              status: 'live',
              currentVersion: 1,
              collection: {
                ready: false,
                blockers: ['retention_unconfirmed'],
              },
            }),
          )
        : undefined,
    );
    open(`${editorPath}?tab=share`, fetch);
    const warning = (await screen.findByText('Not taking responses yet')).closest('div');
    expect(warning).toHaveTextContent('Confirm how long responses are kept in Settings → Privacy.');
    expect(warning).not.toHaveTextContent(/agreement/i);
    expect(screen.getByRole('link', { name: 'Go to Privacy settings' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/settings/privacy`,
    );
  });

  it('shows a review as a status, with nothing for the owner to fix in Privacy', async () => {
    const fetch = api(owner, (path) =>
      path === apiForm
        ? Response.json(
            detail({
              status: 'live',
              currentVersion: 1,
              collection: { ready: false, blockers: ['under_review'] },
            }),
          )
        : undefined,
    );
    open(`${editorPath}?tab=share`, fetch);
    const warning = (await screen.findByText('Not taking responses yet')).closest('div');
    expect(warning).toHaveTextContent('Nithly is reviewing this workspace');
    expect(screen.queryByRole('link', { name: 'Go to Privacy settings' })).not.toBeInTheDocument();
  });

  it('sends only people who can see privacy settings there', async () => {
    const fetch = api(member, (path) =>
      path === apiForm
        ? Response.json(
            detail({ collection: { ready: false, blockers: ['retention_unconfirmed'] } }),
          )
        : undefined,
    );
    open(`${editorPath}?tab=share`, fetch);
    expect(
      await screen.findByText('Confirm how long responses are kept in Settings → Privacy.'),
    ).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Go to Privacy settings' })).not.toBeInTheDocument();
  });

  it('explains when this server has no public address for forms', async () => {
    const fetch = api(owner, (path) =>
      path === apiForm ? Response.json(detail({ links: null })) : undefined,
    );
    open(`${editorPath}?tab=share`, fetch);
    expect(await screen.findByText('Sharing isn’t set up yet')).toBeVisible();
    expect(screen.queryByLabelText('Embed code')).not.toBeInTheDocument();
  });
});

describe('form notifications', () => {
  it('chooses who hears about responses, among people who can read them', async () => {
    const notificationsPath = `${apiForm}/notifications`;
    const fetch = api(owner, (path, init) => {
      if (path === notificationsPath && init?.method === 'PUT') {
        return Response.json({ ...notificationsView(), revision: 2, recipients: [partnerId] });
      }
      if (path === apiForm) return Response.json(detail());
      return undefined;
    });
    const { user } = open(`${editorPath}?tab=settings`, fetch);
    const section = within(await screen.findByRole('region', { name: 'Notifications' }));
    // Privacy asks only for an optional policy link: no purpose, lawful basis or notice.
    const privacy = within(screen.getByRole('region', { name: 'Privacy' }));
    expect(privacy.getByRole('textbox', { name: 'Privacy policy link' })).toBeVisible();
    expect(privacy.queryByText(/Purpose|Lawful basis|Privacy notice/)).not.toBeInTheDocument();
    expect(section.getByRole('checkbox', { name: 'Ada Obi' })).toBeChecked();
    expect(section.getByRole('checkbox', { name: 'member@example.com' })).toBeDisabled();
    expect(section.getByText('Their role can’t read responses.')).toBeVisible();
    expect(section.getByText('A former member')).toBeVisible();
    expect(section.getByText('They can no longer read responses.')).toBeVisible();
    const save = section.getByRole('button', { name: 'Save notifications' });
    expect(save).toBeDisabled();

    await user.click(section.getByRole('checkbox', { name: 'Ada Obi' }));
    await user.click(section.getByRole('checkbox', { name: 'Bola Ade' }));
    await user.click(save);
    expect(await screen.findByText('Notifications saved.')).toBeVisible();
    expect(
      fetch.mock.calls
        .filter(([input, init]) => String(input) === notificationsPath && init?.method === 'PUT')
        .map(([, init]) => JSON.parse(String(init?.body)) as unknown),
    ).toEqual([{ revision: 1, userIds: [partnerId] }]);
  });

  it('shows members who is notified, without changing it', async () => {
    const fetch = api(member, (path) => (path === apiForm ? Response.json(detail()) : undefined));
    open(`${editorPath}?tab=settings`, fetch);
    const section = within(await screen.findByRole('region', { name: 'Notifications' }));
    expect(section.getByRole('definition')).toHaveTextContent('Ada Obi');
    expect(section.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(section.queryByRole('button', { name: 'Save notifications' })).not.toBeInTheDocument();
  });
});

describe('form responses', () => {
  const responseId = '8f2c4d6e-1a3b-4c5d-9e7f-0a1b2c3d4e5f';
  const messageFieldId = 'fld_Z9y8X7w6V5u4T3s2';
  const apiResponses = `${apiForm}/submissions`;
  const row = {
    id: responseId,
    receivedAt: '2026-12-03T14:30:00.000Z',
    source: 'hosted',
    version: 2,
    email: 'tolu@example.test',
    preview: [{ label: 'Message', value: 'I’d like a quote.' }],
    status: 'accepted',
    conversion: 'counted',
    notified: 'sent',
    restricted: false,
  };
  const page = (items: unknown[] = [row]) => ({
    items,
    total: items.length,
    page: 1,
    pageSize: 20,
    range: { from: '2026-11-03T14:30:00.000Z', to: '2026-12-03T14:30:00.000Z' },
  });
  const responseDetail = (overrides = {}) => ({
    id: responseId,
    formId,
    receivedAt: row.receivedAt,
    environment: 'production',
    source: 'hosted',
    version: 2,
    draftRevision: null,
    status: 'accepted',
    signals: [],
    reviewed: null,
    email: 'tolu@example.test',
    answers: [
      {
        fieldId: emailFieldId,
        label: 'Email',
        type: 'email',
        values: ['tolu@example.test'],
        raw: ['tolu@example.test'],
        required: true,
        options: null,
      },
      {
        fieldId: messageFieldId,
        label: 'Message',
        type: 'long_text',
        values: [],
        raw: [],
        required: false,
        options: null,
      },
    ],
    conversion: { status: 'counted', occurredAt: row.receivedAt, history: [] },
    marketingConsent: null,
    consent: null,
    notifications: [
      {
        id: 'd1',
        recipient: { id: session.user.id, name: 'Ada Obi', email: session.user.email },
        status: 'sent',
        test: false,
        attempts: 1,
        reason: null,
        at: row.receivedAt,
      },
    ],
    events: [{ type: 'received', at: row.receivedAt, actor: null }],
    retainUntil: '2027-12-03T14:30:00.000Z',
    restricted: null,
    corrections: [],
    ...overrides,
  });
  const listCalls = (fetch: ReturnType<typeof api>) =>
    fetch.mock.calls
      .map(([input]) => String(input))
      .filter((path) => path.startsWith(`${apiResponses}?`))
      .map((path) => new URL(path, 'http://localhost').searchParams);

  const responsesApi = (workspace: typeof owner, extra: Handler = () => undefined) =>
    api(workspace, (path, init) => {
      const answer = extra(path, init);
      if (answer) return answer;
      if (path === apiForm) return Response.json(detail({ status: 'live', currentVersion: 2 }));
      if (path.startsWith(`${apiResponses}?`)) return Response.json(page());
      if (path === `${apiResponses}/${responseId}`) return Response.json(responseDetail());
      return undefined;
    });

  it('lists responses for the last 30 days, with the filters in the address', async () => {
    const fetch = responsesApi(owner);
    open(`${editorPath}?tab=responses`, fetch);
    const table = await screen.findByRole('table', { name: 'Responses' });
    expect(within(table).getByText('tolu@example.test')).toBeVisible();
    expect(within(table).getByText('I’d like a quote.')).toBeVisible();
    expect(within(table).getByText('Accepted')).toBeVisible();
    expect(within(table).getByText('Counted')).toBeVisible();
    const [params] = listCalls(fetch);
    expect(params?.get('environment')).toBe('production');
    expect(params?.get('status')).toBe('accepted');
    const days =
      (Date.parse(params?.get('to') ?? '') - Date.parse(params?.get('from') ?? '')) / 86_400_000;
    expect(days).toBe(30);
  });

  it('reads spam and the period from the address, and ignores a retired test filter', async () => {
    const fetch = responsesApi(owner, (path) =>
      path.startsWith(`${apiResponses}?`) ? Response.json(page([])) : undefined,
    );
    open(`${editorPath}?tab=responses&environment=test&status=spam&period=7`, fetch);
    expect(await screen.findByText('No spam in this period.')).toBeVisible();
    const [params] = listCalls(fetch);
    expect(params?.get('environment')).toBe('production');
    expect(params?.get('status')).toBe('spam');
    const days =
      (Date.parse(params?.get('to') ?? '') - Date.parse(params?.get('from') ?? '')) / 86_400_000;
    expect(days).toBe(7);
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  });

  it('searches an exact email in a request body, never in the address', async () => {
    const searchPath = `${apiResponses}/search`;
    const fetch = responsesApi(owner, (path, init) =>
      path === searchPath && init?.method === 'POST'
        ? Response.json({ items: [{ ...row, email: 'ngozi@example.test' }], total: 1 })
        : undefined,
    );
    const { user, router } = open(`${editorPath}?tab=responses`, fetch);
    const search = await screen.findByRole('searchbox', { name: 'Find an exact email' });
    await user.type(search, 'ngozi@');
    expect(
      await screen.findByText(
        'Enter the whole address, such as name@example.com. Search finds exact matches only.',
      ),
    ).toBeVisible();
    await user.type(search, 'Example.test{Enter}');
    expect(await screen.findByText('ngozi@example.test')).toBeVisible();
    expect(sent(fetch, searchPath)).toEqual([{ email: 'ngozi@example.test', status: 'accepted' }]);
    expect(router.state.location.search).not.toContain('ngozi');
    expect(fetch.mock.calls.some(([input]) => String(input).includes('ngozi'))).toBe(false);
  });

  it('opens a response beside the list and marks it as spam', async () => {
    const spamPath = `${apiResponses}/${responseId}/spam`;
    const fetch = responsesApi(owner, (path, init) =>
      path === spamPath && init?.method === 'POST'
        ? Response.json({ submissionId: responseId, status: 'spam', changed: true })
        : undefined,
    );
    const { user } = open(`${editorPath}?tab=responses`, fetch);
    const table = await screen.findByRole('table', { name: 'Responses' });
    await user.click(within(table).getByRole('link', { name: /2026/ }));
    const panel = within(await screen.findByRole('dialog', { name: 'tolu@example.test' }));
    expect(panel.getByText('No answer')).toBeVisible();
    expect(panel.getByText('Counted')).toBeVisible();
    expect(panel.getByText('Ada Obi')).toBeVisible();
    expect(panel.getByText('Received')).toBeVisible();
    await user.click(panel.getByRole('button', { name: 'Mark as spam' }));
    expect(await screen.findByText('Marked as spam.')).toBeVisible();
    expect(sent(fetch, spamPath)).toEqual([{}]);
    await user.click(panel.getByRole('button', { name: 'Close response' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('exports through a single-use download, and explains when the period is too large', async () => {
    const exportPath = `${apiResponses}/exports`;
    let refuse = true;
    const fetch = responsesApi(owner, (path, init) => {
      if (path === downloadPath && init?.method === 'POST') {
        return fileResponse('contact-us-responses-2026-12-22.csv');
      }
      if (path !== exportPath || init?.method !== 'POST') return undefined;
      if (refuse) {
        return Response.json(
          { code: 'export_too_large', message: 'Choose a shorter period.', requestId },
          { status: 422 },
        );
      }
      return Response.json({
        ticket: downloadCode,
        rows: 1,
        expiresAt: '2099-01-01T00:00:00.000Z',
      });
    });
    const click = catchDownloads();
    const { user } = open(`${editorPath}?tab=responses`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Export CSV' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Export responses' }));
    expect(dialog.getByText(/A CSV file of 1 response: Accepted · Last 30 days/)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Download CSV' }));
    expect(await dialog.findByText('Choose a shorter period.')).toBeVisible();
    expect(click).not.toHaveBeenCalled();

    refuse = false;
    await user.click(dialog.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('Your download has started.')).toBeVisible();
    expect(click).toHaveBeenCalledTimes(1);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('blob:synthetic');
    expect(link.download).toBe('contact-us-responses-2026-12-22.csv');
    // The code is posted, and no address ever carries it.
    expect(sent(fetch, downloadPath)).toEqual([{ ticket: downloadCode }]);
    expect(fetch.mock.calls.some(([input]) => String(input).includes(downloadCode))).toBe(false);
    const [body] = sent(fetch, exportPath);
    expect(body).toMatchObject({ environment: 'production', status: 'accepted' });
    click.mockRestore();
  });

  it('corrects an answer, with the server’s reason beside the question', async () => {
    const answersPath = `${apiResponses}/${responseId}/answers`;
    let refuse = true;
    const fetch = responsesApi(owner, (path, init) => {
      if (path !== answersPath || init?.method !== 'PATCH') return undefined;
      if (refuse) {
        refuse = false;
        return Response.json(
          {
            code: 'validation_failed',
            message: 'Check the answer.',
            requestId,
            fields: { value: 'Enter a message of up to 2,000 characters.' },
          },
          { status: 422 },
        );
      }
      return Response.json(responseDetail());
    });
    const { user } = open(`${editorPath}?tab=responses&response=${responseId}`, fetch);
    const panel = within(await screen.findByRole('dialog', { name: 'tolu@example.test' }));
    await user.click(panel.getByRole('button', { name: 'Correct Message' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Correct an answer' }));
    await user.type(dialog.getByRole('textbox', { name: 'Message' }), 'Please call me.');
    await user.click(dialog.getByRole('button', { name: 'Save correction' }));
    expect(await dialog.findByText('Enter a message of up to 2,000 characters.')).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Save correction' }));
    expect(await screen.findByText('Answer corrected.')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Correct an answer' })).not.toBeInTheDocument(),
    );
    const body = { fieldId: messageFieldId, value: 'Please call me.' };
    expect(sent(fetch, answersPath, 'PATCH')).toEqual([body, body]);
  });

  it('restricts processing, which stops corrections until it is lifted', async () => {
    const restrictPath = `${apiResponses}/${responseId}/restrict`;
    let restricted = false;
    const fetch = responsesApi(owner, (path, init) => {
      if (path === restrictPath && init?.method === 'POST') {
        restricted = true;
        return Response.json({ restricted: true, changed: true });
      }
      if (path === `${apiResponses}/${responseId}` && restricted) {
        return Response.json(
          responseDetail({
            restricted: {
              at: '2026-12-04T09:00:00.000Z',
              by: { id: session.user.id, name: 'Ada Obi', email: session.user.email },
            },
            // Past its date: the retention sweep holds it while it stays restricted.
            retainUntil: '2020-01-01T00:00:00.000Z',
          }),
        );
      }
      return undefined;
    });
    const { user } = open(`${editorPath}?tab=responses&response=${responseId}`, fetch);
    const panel = within(await screen.findByRole('dialog', { name: 'tolu@example.test' }));
    expect(panel.getByRole('button', { name: 'Correct Message' })).toBeVisible();
    await user.click(panel.getByRole('button', { name: 'More actions for this response' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Restrict processing' }));
    expect(await screen.findByText('Processing restricted.')).toBeVisible();
    expect(await panel.findByText('Processing is restricted')).toBeVisible();
    expect(panel.queryByRole('button', { name: 'Correct Message' })).not.toBeInTheDocument();
    expect(panel.getByText(/Held while restricted/)).toBeVisible();
    expect(sent(fetch, restrictPath)).toEqual([{}]);
  });

  it('deletes a response only after confirming, then closes it', async () => {
    const responsePath = `${apiResponses}/${responseId}`;
    // As on the server: once deleted, the response is gone, so the reloaded panel finds nothing.
    let deleted = false;
    const fetch = responsesApi(owner, (path, init) => {
      if (path === responsePath && init?.method === 'DELETE') {
        deleted = true;
        return Response.json({ ok: true });
      }
      if (path === responsePath && deleted) {
        return Response.json(
          { code: 'not_found', message: 'Response not found.', requestId },
          { status: 404 },
        );
      }
      return undefined;
    });
    const { user, router } = open(`${editorPath}?tab=responses&response=${responseId}`, fetch);
    const panel = within(await screen.findByRole('dialog', { name: 'tolu@example.test' }));
    await user.click(panel.getByRole('button', { name: 'More actions for this response' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete response' }));
    const confirm = within(
      await screen.findByRole('alertdialog', { name: 'Delete this response?' }),
    );
    expect(confirm.getByText(/Its conversion stays counted/)).toBeVisible();
    await user.click(confirm.getByRole('button', { name: 'Delete response' }));
    expect(await screen.findByText('Response deleted.')).toBeVisible();
    await waitFor(() => expect(router.state.location.search).not.toContain('response='));
    const deletes = fetch.mock.calls.filter(
      ([input, init]) => String(input) === responsePath && init?.method === 'DELETE',
    );
    expect(deletes).toHaveLength(1);
  });

  it('says when a deletion is recorded but not finished, and claims nothing more', async () => {
    const responsePath = `${apiResponses}/${responseId}`;
    const fetch = responsesApi(owner, (path, init) =>
      path === responsePath && init?.method === 'DELETE' ? pendingDeletion() : undefined,
    );
    const { user, router } = open(`${editorPath}?tab=responses&response=${responseId}`, fetch);
    const panel = within(await screen.findByRole('dialog', { name: 'tolu@example.test' }));
    await user.click(panel.getByRole('button', { name: 'More actions for this response' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete response' }));
    const confirm = within(
      await screen.findByRole('alertdialog', { name: 'Delete this response?' }),
    );
    await user.click(confirm.getByRole('button', { name: 'Delete response' }));
    expect(await confirm.findByText(/recorded but isn’t finished yet/)).toBeVisible();
    expect(screen.queryByText('Response deleted.')).not.toBeInTheDocument();
    expect(router.state.location.search).toContain('response=');
  });

  it('says why a download didn’t start, and saves nothing', async () => {
    const exportPath = `${apiResponses}/exports`;
    const fetch = responsesApi(owner, (path, init) => {
      if (path === exportPath && init?.method === 'POST') {
        return Response.json({
          ticket: downloadCode,
          rows: 1,
          expiresAt: '2099-01-01T00:00:00.000Z',
        });
      }
      if (path === downloadPath && init?.method === 'POST') {
        return Response.json(
          { code: 'not_found', message: 'This download has expired. Export again.', requestId },
          { status: 404 },
        );
      }
      return undefined;
    });
    const click = catchDownloads();
    const { user } = open(`${editorPath}?tab=responses`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Export CSV' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Export responses' }));
    await user.click(dialog.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByText('This download has expired. Export again.')).toBeVisible();
    expect(click).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it('gives members no Responses tab; the server’s refusal falls back to the editor', async () => {
    const fetch = api(member, (path) => {
      if (path === apiForm) return Response.json(detail());
      if (path.startsWith(`${apiResponses}?`)) {
        return Response.json(
          {
            code: 'forbidden',
            message: 'You don’t have permission to see form responses.',
            requestId,
          },
          { status: 403 },
        );
      }
      return undefined;
    });
    open(`${editorPath}?tab=responses`, fetch);
    const tabs = within(await screen.findByRole('navigation', { name: 'Form sections' }));
    expect(tabs.queryByRole('link', { name: 'Responses' })).not.toBeInTheDocument();
    expect(tabs.getByRole('link', { name: 'Editor' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('a form’s automation and analytics', () => {
  const base = `${apiOrigin}/api/v1/organizations/${orgId}`;
  const conversions = (total: number) => ({
    timeZone: 'Africa/Lagos',
    from: '2026-12-01',
    to: '2026-12-02',
    interval: 'day',
    total,
    series: [
      { start: '2026-12-01', count: total },
      { start: '2026-12-02', count: 0 },
    ],
    byWebsite: [],
    otherWebsites: 0,
    byForm: [],
    otherForms: 0,
    bySource: total ? [{ source: 'api', count: total }] : [],
    websites: [],
  });
  const attribution = {
    timeZone: 'Africa/Lagos',
    from: '2026-12-01',
    to: '2026-12-02',
    model: 'converting',
    total: 6,
    unattributed: { noSource: 2, notRecorded: 0 },
    channels: [{ channel: 'campaign', count: 4 }],
    sources: [{ source: 'whatsapp', count: 4 }],
    campaigns: [],
    landingPages: [],
    trackedConversions: 4,
    websites: [],
  };
  const formOnly = (path: string) =>
    path === apiForm ? Response.json(detail({ status: 'live', currentVersion: 1 })) : undefined;

  it('has six tabs in order, and lists the workflows its responses start', async () => {
    const fetch = api(owner, (path) => {
      if (path.startsWith(`${base}/workflows?`)) {
        return Response.json({ items: [workflowRow()], total: 1, page: 1, pageSize: 100 });
      }
      return path === `${base}/workflows/options`
        ? Response.json(workflowOptions())
        : formOnly(path);
    });
    open(`${editorPath}?tab=automation`, fetch);
    const tabs = within(await screen.findByRole('navigation', { name: 'Form sections' }));
    expect(tabs.getAllByRole('link').map(({ textContent }) => textContent)).toEqual([
      'Editor',
      'Share',
      'Responses',
      'Automation',
      'Analytics',
      'Settings',
    ]);
    const workflows = within(screen.getByRole('region', { name: 'Workflows' }));
    expect(workflows.getByRole('link', { name: 'Order confirmation' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/automation/${workflowId}`,
    );
    expect(fetch.mock.calls.map(([input]) => String(input)).join()).toContain(`formId=${formId}`);
  });

  it('counts this form’s conversions and their sources, and claims no rate', async () => {
    const fetch = api(owner, (path) => {
      if (path.startsWith(`${base}/reports/conversions?`)) return Response.json(conversions(6));
      return path.startsWith(`${base}/reports/attribution?`)
        ? Response.json(attribution)
        : formOnly(path);
    });
    open(`${editorPath}?tab=analytics&period=7`, fetch);
    expect(await screen.findByText('6 conversions')).toBeVisible();
    expect(screen.getByRole('table', { name: 'Conversions by source' })).toHaveTextContent(
      'whatsapp',
    );
    expect(document.body).not.toHaveTextContent(/%|visits converted|completion/i);
    const reports = fetch.mock.calls
      .map(([input]) => String(input))
      .filter((path) => path.includes('/reports/'));
    expect(reports).toHaveLength(2);
    expect(reports.every((path) => path.includes(`days=7&formId=${formId}`))).toBe(true);
  });

  it('says so when a server can’t count one form, and shows neither tab without access', async () => {
    const older = api(owner, (path) =>
      path.startsWith(`${base}/reports/`)
        ? Response.json(
            { code: 'validation_failed', message: 'Check your details.', requestId },
            { status: 422 },
          )
        : formOnly(path),
    );
    open(`${editorPath}?tab=analytics`, older);
    expect(await screen.findByText('Analytics for one form aren’t available yet.')).toBeVisible();
    cleanup();
    const without = {
      ...member,
      permissions: member.permissions.filter((name) => name !== 'reports.read'),
    };
    open(`${editorPath}?tab=automation`, api(without, formOnly));
    const tabs = within(await screen.findByRole('navigation', { name: 'Form sections' }));
    expect(tabs.queryByRole('link', { name: 'Automation' })).not.toBeInTheDocument();
    expect(tabs.queryByRole('link', { name: 'Analytics' })).not.toBeInTheDocument();
    expect(tabs.getByRole('link', { name: 'Editor' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('personal data requests', () => {
  const settingsPath = `/organizations/${orgId}/settings/personal-data`;
  const apiPersonal = `${apiOrigin}/api/v1/organizations/${orgId}/personal-data`;
  const person = 'ngozi@example.test';
  const record = (overrides = {}) => ({
    id: '1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
    form: { id: formId, name: 'Contact us' },
    website: { id: websiteId, name: 'Lagos Shop' },
    receivedAt: '2026-12-03T14:30:00.000Z',
    environment: 'production',
    status: 'accepted',
    restricted: false,
    consent: 'given',
    ...overrides,
  });
  const found = (records: unknown[], total = records.length) =>
    Response.json({ email: person, total, records });

  it('finds someone’s records by an address sent in the body, never in the URL', async () => {
    const fetch = api(owner, (path, init) => {
      if (path === `${apiPersonal}/search` && init?.method === 'POST') {
        return found([
          record(),
          record({
            id: '2e3d4c5b-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
            environment: 'development',
            restricted: true,
            consent: null,
          }),
        ]);
      }
      if (path === `${apiPersonal}/exports` && init?.method === 'POST') {
        return Response.json({
          ticket: downloadCode,
          rows: 2,
          expiresAt: '2099-01-01T00:00:00.000Z',
        });
      }
      if (path === downloadPath && init?.method === 'POST') {
        return fileResponse('personal-data-2026-12-22.json');
      }
      return undefined;
    });
    const click = catchDownloads();
    const { user, router } = open(settingsPath, fetch);
    await user.type(
      await screen.findByRole('textbox', { name: 'Email address' }),
      'Ngozi@Example.test',
    );
    await user.click(screen.getByRole('button', { name: 'Find records' }));
    expect(await screen.findByRole('heading', { name: `Records for ${person}` })).toBeVisible();
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Restricted')).toBeVisible();
    expect(table.getByText('Not asked')).toBeVisible();
    const [first] = table.getAllByRole('link', { name: 'Contact us' });
    expect(first).toHaveAttribute(
      'href',
      `${editorPath}?tab=responses&response=1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d`,
    );

    await user.click(screen.getByRole('button', { name: 'Download a copy' }));
    expect(await screen.findByText('Your download has started.')).toBeVisible();
    expect(click).toHaveBeenCalledTimes(1);
    expect((click.mock.contexts[0] as HTMLAnchorElement).download).toBe(
      'personal-data-2026-12-22.json',
    );
    expect(sent(fetch, downloadPath)).toEqual([{ ticket: downloadCode }]);
    expect(sent(fetch, `${apiPersonal}/search`)).toEqual([{ email: person }]);
    expect(sent(fetch, `${apiPersonal}/exports`)).toEqual([{ email: person }]);
    expect(router.state.location.search).toBe('');
    expect(fetch.mock.calls.some(([input]) => String(input).toLowerCase().includes('ngozi'))).toBe(
      false,
    );
    click.mockRestore();
  });

  it('deletes every record only after the address is typed again', async () => {
    let deleted = false;
    const fetch = api(owner, (path, init) => {
      if (path === `${apiPersonal}/search` && init?.method === 'POST') {
        return deleted
          ? found([])
          : found([record(), record({ id: '2e3d4c5b-6f7a-4b8c-9d0e-1f2a3b4c5d6e' })]);
      }
      if (path === `${apiPersonal}/delete` && init?.method === 'POST') {
        deleted = true;
        return Response.json({ deleted: 2 });
      }
      return undefined;
    });
    const { user } = open(settingsPath, fetch);
    await user.type(await screen.findByRole('textbox', { name: 'Email address' }), person);
    await user.click(screen.getByRole('button', { name: 'Find records' }));
    await user.click(await screen.findByRole('button', { name: 'Delete all records' }));
    const confirm = within(
      await screen.findByRole('alertdialog', { name: 'Delete every record for this address?' }),
    );
    const erase = confirm.getByRole('button', { name: 'Delete all records' });
    const typed = confirm.getByRole('textbox', { name: 'Type the address to confirm' });
    expect(erase).toBeDisabled();
    await user.type(typed, 'someone@example.test');
    expect(erase).toBeDisabled();
    await user.clear(typed);
    await user.type(typed, person);
    expect(erase).toBeEnabled();
    await user.click(erase);
    expect(await screen.findByText('Erased 2 responses.')).toBeVisible();
    expect(
      await screen.findByText('Nothing in this workspace matches this address.'),
    ).toBeVisible();
    expect(sent(fetch, `${apiPersonal}/delete`)).toEqual([{ email: person, confirm: person }]);
  });

  it('says when erasing a person is recorded but not finished', async () => {
    const fetch = api(owner, (path, init) => {
      if (path === `${apiPersonal}/search` && init?.method === 'POST') return found([record()]);
      if (path === `${apiPersonal}/delete` && init?.method === 'POST') return pendingDeletion();
      return undefined;
    });
    const { user } = open(settingsPath, fetch);
    await user.type(await screen.findByRole('textbox', { name: 'Email address' }), person);
    await user.click(screen.getByRole('button', { name: 'Find records' }));
    await user.click(await screen.findByRole('button', { name: 'Delete all records' }));
    const confirm = within(
      await screen.findByRole('alertdialog', { name: 'Delete every record for this address?' }),
    );
    await user.type(confirm.getByRole('textbox', { name: 'Type the address to confirm' }), person);
    await user.click(confirm.getByRole('button', { name: 'Delete all records' }));
    expect(await confirm.findByText(/recorded but isn’t finished yet/)).toBeVisible();
    expect(screen.queryByText(/^Erased/)).not.toBeInTheDocument();
  });

  it('withdraws marketing consent, and warns when there are too many records', async () => {
    const fetch = api(owner, (path, init) => {
      if (path === `${apiPersonal}/search` && init?.method === 'POST')
        return found([record()], 501);
      if (path === `${apiPersonal}/withdraw-consent` && init?.method === 'POST') {
        return Response.json({ withdrawn: 1 });
      }
      return undefined;
    });
    const { user } = open(settingsPath, fetch);
    await user.type(await screen.findByRole('textbox', { name: 'Email address' }), person);
    await user.click(screen.getByRole('button', { name: 'Find records' }));
    expect(await screen.findByText('Too many records to handle here')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Download a copy' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete all records' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Withdraw marketing consent' }));
    const confirm = within(
      await screen.findByRole('alertdialog', { name: 'Withdraw marketing consent?' }),
    );
    await user.click(confirm.getByRole('button', { name: 'Withdraw consent' }));
    expect(await screen.findByText('Marketing consent withdrawn.')).toBeVisible();
    expect(sent(fetch, `${apiPersonal}/withdraw-consent`)).toEqual([{ email: person }]);
  });

  it('tells members that owners handle these requests', async () => {
    const fetch = api(member, () => undefined);
    open(settingsPath, fetch);
    expect(await screen.findByText('Owners handle personal data requests')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Email address' })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'Workspace settings' })).getByRole('link', {
        name: 'Personal data',
      }),
    ).toHaveAttribute('aria-current', 'page');
  });
});

describe('privacy settings', () => {
  const settingsPath = `/organizations/${orgId}/settings/privacy`;
  const apiPrivacy = `${apiOrigin}/api/v1/organizations/${orgId}/privacy`;
  const defaults = { acceptedDays: 365, spamDays: 30, testDays: 30 };
  const completeDetails = { privacyPolicyUrl: 'https://riverbend.example.test/privacy' };
  const empty = {
    revision: 0,
    details: { privacyPolicyUrl: null },
    retention: null,
    defaults,
    hold: null,
    analytics: {
      retention: { pageViewDays: 90, sessionDays: 396 },
      defaults: { pageViewDays: 90, sessionDays: 396 },
    },
    contactRetentionDays: null,
    readiness: { ready: false, blockers: ['retention_unconfirmed'] },
    updatedAt: null,
    updatedBy: null,
  };

  it('shows what is missing and confirms the default retention', async () => {
    let confirmed = false;
    const fetch = api(owner, (path, init) => {
      if (path === apiPrivacy) {
        return Response.json(
          confirmed
            ? {
                ...empty,
                revision: 1,
                retention: defaults,
                readiness: { ready: true, blockers: [] },
              }
            : empty,
        );
      }
      if (path === `${apiPrivacy}/retention` && init?.method === 'PUT') {
        confirmed = true;
        return Response.json({ ...empty, revision: 1, retention: defaults });
      }
      return undefined;
    });
    const { user } = open(settingsPath, fetch);
    const warning = (await screen.findByText('Not taking responses yet')).closest('div');
    expect(warning).toHaveTextContent('Confirm how long responses are kept.');
    // A privacy policy is optional, so it's never listed as missing.
    expect(warning).not.toHaveTextContent(/privacy policy/i);
    expect(screen.getAllByText('(default)')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Confirm retention' }));
    expect(dialog.getByRole('spinbutton', { name: 'Accepted responses (days)' })).toHaveValue(365);
    await user.click(dialog.getByRole('button', { name: 'Confirm retention' }));
    expect(await screen.findByText('Retention saved.')).toBeVisible();
    expect(sent(fetch, `${apiPrivacy}/retention`, 'PUT')).toEqual([{ ...defaults, revision: 0 }]);
    // Nothing else is needed: no agreements, no support step.
    expect(await screen.findByText('Taking responses')).toBeVisible();
    expect(screen.queryByText(/agreement/i)).not.toBeInTheDocument();
  });

  it('asks only for an optional policy link, and saves an empty one as none', async () => {
    const fetch = api(owner, (path, init) => {
      if (path === apiPrivacy) return Response.json({ ...empty, details: completeDetails });
      if (path === `${apiPrivacy}/details` && init?.method === 'PUT') {
        return Response.json({ ...empty, revision: 1 });
      }
      return undefined;
    });
    const { user } = open(settingsPath, fetch);
    const policy = within(await screen.findByRole('region', { name: 'Privacy policy' }));
    await user.click(policy.getByRole('button', { name: 'Edit' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit privacy policy link' }));
    // Nothing about the business is asked for.
    expect(dialog.getAllByRole('textbox')).toHaveLength(1);
    const link = dialog.getByRole('textbox', { name: 'Privacy policy link (optional)' });
    expect(link).toHaveValue(completeDetails.privacyPolicyUrl);
    await user.clear(link);
    await user.click(dialog.getByRole('button', { name: 'Save link' }));
    expect(await screen.findByText('Privacy policy link saved.')).toBeVisible();
    expect(sent(fetch, `${apiPrivacy}/details`, 'PUT')).toEqual([
      { privacyPolicyUrl: null, revision: 0 },
    ]);
  });

  it('lets owners change analytics retention, within its ranges', async () => {
    const fetch = api(owner, (path, init) => {
      if (path === apiPrivacy) return Response.json({ ...empty, revision: 2, retention: defaults });
      if (path === `${apiPrivacy}/analytics-retention` && init?.method === 'PUT') {
        return Response.json({ ...empty, revision: 3, retention: defaults });
      }
      return undefined;
    });
    const { user } = open(settingsPath, fetch);
    const section = within(await screen.findByRole('region', { name: 'Analytics retention' }));
    expect(section.getByText('90 days')).toBeVisible();
    expect(section.getByText('396 days')).toBeVisible();
    await user.click(section.getByRole('button', { name: 'Edit' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit analytics retention' }));
    const pages = dialog.getByRole('spinbutton', { name: 'Page views (days)' });
    await user.clear(pages);
    await user.type(pages, '30');
    await user.click(dialog.getByRole('button', { name: 'Save retention' }));
    expect(await screen.findByText('Analytics retention saved.')).toBeVisible();
    expect(sent(fetch, `${apiPrivacy}/analytics-retention`, 'PUT')).toEqual([
      { pageViewDays: 30, sessionDays: 396, revision: 2 },
    ]);
  });

  it('keeps contacts until deleted unless the business chooses a period', async () => {
    const fetch = api(owner, (path, init) => {
      if (path === apiPrivacy) return Response.json({ ...empty, revision: 2, retention: defaults });
      if (path === `${apiPrivacy}/contact-retention` && init?.method === 'PUT') {
        return Response.json({ ...empty, revision: 3, contactRetentionDays: 400 });
      }
      return undefined;
    });
    const { user } = open(settingsPath, fetch);
    const section = within(await screen.findByRole('region', { name: 'Contact retention' }));
    expect(section.getByText('Kept until your team deletes them')).toBeVisible();
    await user.click(section.getByRole('button', { name: 'Edit' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit contact retention' }));
    await user.click(dialog.getByRole('checkbox'));
    const days = dialog.getByRole('spinbutton', { name: 'Days without activity' });
    await user.clear(days);
    await user.type(days, '400');
    await user.click(dialog.getByRole('button', { name: 'Save retention' }));
    expect(await screen.findByText('Contact retention saved.')).toBeVisible();
    expect(sent(fetch, `${apiPrivacy}/contact-retention`, 'PUT')).toEqual([
      { days: 400, revision: 2 },
    ]);
  });

  it('shows a suspension as a status, never with its reason', async () => {
    const fetch = api(owner, (path) =>
      path === apiPrivacy
        ? Response.json({
            ...empty,
            hold: 'suspended',
            readiness: { ready: false, blockers: ['suspended', 'retention_unconfirmed'] },
          })
        : undefined,
    );
    open(settingsPath, fetch);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Responses are suspended');
    expect(alert).toHaveTextContent('Contact Nithly support to find out more.');
    expect(alert).not.toHaveTextContent('Confirm how long');
  });

  it('tells members that owners manage privacy, without asking for the settings', async () => {
    const fetch = api(member, () => undefined);
    open(settingsPath, fetch);
    expect(await screen.findByText('Owners manage privacy settings')).toBeVisible();
    expect(fetch.mock.calls.some(([input]) => String(input) === apiPrivacy)).toBe(false);
  });
});
