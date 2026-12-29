import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rolePermissions, type VerificationResult, type Website } from '@/api/contracts/contracts';
import { apiOrigin } from '@/test/api-origin';
import { marketingRoutes } from '@/app/routes';

const orgId = '5ff15230-7d12-4e30-a244-65d89a40ade9';
const websiteId = '0b0e5a8c-4f43-4c55-9d3e-6a1f2d3c4b5a';
const domainId = '9a2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
const owner = {
  id: orgId,
  name: 'Riverbend Studio',
  role: 'owner',
  permissions: [...rolePermissions.owner],
};
const member = { ...owner, role: 'member', permissions: [...rolePermissions.member] };
const requestId = '3e5ac11c-cceb-4c0d-8f26-ec8905f2f17d';
const record = {
  name: '_nithly-verification.lagosshop.ng',
  value: 'nithly-verification=Q2xhdWRlIHNheXMgaGVsbG8gdG8gdGhlIHRlc3Qgc3VpdGU',
};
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

const pending = (): Website => ({
  id: websiteId,
  name: 'Lagos Shop',
  status: 'active',
  revision: 3,
  createdAt: '2026-12-01T09:00:00.000Z',
  createdBy: { id: session.user.id, name: 'Ada Obi', email: session.user.email },
  archivedAt: null,
  domains: [
    {
      id: domainId,
      hostname: 'lagosshop.ng',
      status: 'unverified',
      verifiedAt: null,
      verification: {
        expiresAt: '2099-12-08T09:00:00.000Z',
        expired: false,
        lastCheckedAt: null,
        lastResult: null,
        record,
      },
    },
  ],
  releasedDomains: [],
  readiness: { domainVerified: false, productionEligible: false, blockers: ['domain_unverified'] },
  environments: [
    { id: 'c5a2f6e1-1b2c-4d3e-8f9a-0b1c2d3e4f5a', environment: 'production' },
    { id: 'd6b3a7f2-2c3d-4e5f-9a0b-1c2d3e4f5a6b', environment: 'development' },
  ],
});

const verified = (): Website => ({
  ...pending(),
  domains: [
    {
      ...pending().domains[0]!,
      status: 'verified',
      verifiedAt: '2026-12-02T09:00:00.000Z',
      verification: null,
    },
  ],
  readiness: { domainVerified: true, productionEligible: true, blockers: [] },
});

type Handler = (path: string, init: RequestInit | undefined) => Response | undefined;

/** The signed-in shell plus one workspace; `handle` answers the website requests. */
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
      default:
        throw new Error(`Unexpected request ${init?.method ?? 'GET'} ${path}`);
    }
  });

const open = (path: string, fetch: typeof globalThis.fetch) => {
  vi.stubGlobal('fetch', fetch);
  const router = createMemoryRouter(marketingRoutes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return { user: userEvent.setup(), router };
};

const sent = (fetch: ReturnType<typeof api>, path: string) =>
  fetch.mock.calls
    .filter(([input, init]) => String(input) === path && init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)) as unknown);

const page = (items: unknown[], usage = { limit: 10, active: items.length, available: 9 }) =>
  Response.json({ items, total: items.length, page: 1, pageSize: 20, usage });

const isPage = (path: string) =>
  path.startsWith(`${apiOrigin}/api/v1/organizations/${orgId}/websites?`);
const detailPath = `/organizations/${orgId}/websites/${websiteId}`;
const apiDetail = `${apiOrigin}/api/v1${detailPath}`;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('websites directory', () => {
  const row = {
    id: websiteId,
    name: 'Lagos Shop',
    status: 'active',
    hostname: 'lagosshop.ng',
    domainStatus: 'verified',
    productionEligible: true,
    createdAt: '2026-12-01T09:00:00.000Z',
  };

  it('lists websites with their states and the workspace limit', async () => {
    const fetch = api(owner, (path) =>
      path.startsWith(`${apiOrigin}/api/v1/organizations/${orgId}/websites?`)
        ? page([row])
        : undefined,
    );
    const { user } = open(`/organizations/${orgId}/websites`, fetch);
    await screen.findByRole('heading', { name: 'Websites' });
    expect(screen.getByText(/1 of 10 active websites in use/)).toBeVisible();
    expect(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByText('Websites'),
    ).toBeVisible();
    const tableRow = screen.getByRole('row', { name: /Lagos Shop/ });
    expect(within(tableRow).getByText('lagosshop.ng')).toBeVisible();
    expect(within(tableRow).getByText('Verified')).toBeVisible();
    expect(within(tableRow).getByText('Ready')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Active' })).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByRole('navigation', { name: /Riverbend Studio navigation/ }),
    ).toContainElement(screen.getByRole('link', { name: 'Websites' }));

    await user.click(screen.getByRole('combobox', { name: 'Rows per page' }));
    await user.click(await screen.findByRole('option', { name: '50' }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(expect.stringContaining('pageSize=50'), expect.anything()),
    );
    screen.getByRole('combobox', { name: 'Rows per page' }).focus();
    await user.keyboard('{Enter}');
    await user.click(await screen.findByRole('option', { name: '20' }));

    await user.click(screen.getByRole('link', { name: 'Archived' }));
    await screen.findByRole('link', { name: 'Archived', current: 'page' });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('status=archived'),
      expect.anything(),
    );
  });

  it('asks before archiving from the row menu, like the detail page', async () => {
    const archivePath = `${apiDetail}/archive`;
    const fetch = api(owner, (path, init) => {
      if (isPage(path)) return page([row]);
      if (path === archivePath && init?.method === 'POST') {
        return Response.json({ ...verified(), status: 'archived' });
      }
      return undefined;
    });
    const { user } = open(`/organizations/${orgId}/websites`, fetch);
    await user.click(await screen.findByRole('button', { name: 'Actions for Lagos Shop' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));

    const dialog = await screen.findByRole('alertdialog', { name: 'Archive Lagos Shop?' });
    expect(dialog).toHaveTextContent('permanently revokes all API keys');
    expect(sent(fetch, archivePath)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(sent(fetch, archivePath)).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Actions for Lagos Shop' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Archive' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Archive website',
      }),
    );
    expect(await screen.findByText('Website archived.')).toBeVisible();
    expect(sent(fetch, archivePath)).toHaveLength(1);
  });

  it('shows adding only with the permission, not by role, and explains the limit', async () => {
    const ownerWithoutCreate = {
      ...owner,
      permissions: owner.permissions.filter((permission) => permission !== 'websites.create'),
    };
    open(
      `/organizations/${orgId}/websites`,
      api(ownerWithoutCreate, (path) => (isPage(path) ? page([]) : undefined)),
    );
    await screen.findByRole('heading', { name: 'Websites' });
    expect(screen.queryByRole('button', { name: 'Add website' })).not.toBeInTheDocument();
    cleanup();

    open(
      `/organizations/${orgId}/websites`,
      api(owner, (path) =>
        isPage(path) ? page([row], { limit: 1, active: 1, available: 0 }) : undefined,
      ),
    );
    await screen.findByRole('heading', { name: 'Websites' });
    expect(screen.getByRole('button', { name: 'Add website' })).toBeDisabled();
    expect(screen.getByText('Archive a website to add another.')).toBeVisible();
    cleanup();

    open(
      `/organizations/${orgId}/websites`,
      api(ownerWithoutCreate, (path) =>
        isPage(path) ? page([row], { limit: 1, active: 1, available: 0 }) : undefined,
      ),
    );
    expect(await screen.findByText('Archive a website before restoring another.')).toBeVisible();
  });

  it('previews the host, keeps server field errors beside the field, and opens the new website', async () => {
    let attempts = 0;
    const fetch = api(owner, (path, init) => {
      if (
        path === `${apiOrigin}/api/v1/organizations/${orgId}/websites` &&
        init?.method === 'POST'
      ) {
        attempts += 1;
        return attempts === 1
          ? Response.json(
              {
                code: 'validation_failed',
                message: 'Use a public domain, not a local name.',
                requestId,
                fields: { domain: 'Use a public domain, not a local name.' },
              },
              { status: 422 },
            )
          : Response.json(pending(), { status: 201 });
      }
      if (path.startsWith(`${apiOrigin}/api/v1/organizations/${orgId}/websites?`)) return page([]);
      if (path === apiDetail) return Response.json(pending());
      return undefined;
    });
    const { user, router } = open(`/organizations/${orgId}/websites`, fetch);
    await screen.findByText('Add the website you want to capture leads from.');
    await user.click(screen.getAllByRole('button', { name: 'Add website' })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Add website' });
    await user.type(within(dialog).getByLabelText('Website name'), 'Lagos Shop');
    const domain = within(dialog).getByLabelText('Domain');
    await user.type(domain, 'https://LagosShop.ng/pricing?ref=ad');
    expect(within(dialog).getByText(/We’ll use/)).toHaveTextContent(
      'We’ll use lagosshop.ng. The page path is ignored.',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Add website' }));
    expect(await within(dialog).findByText('Use a public domain, not a local name.')).toBeVisible();
    expect(domain).toHaveAttribute('aria-invalid', 'true');

    await user.click(within(dialog).getByRole('button', { name: 'Add website' }));
    await screen.findByRole('heading', { name: 'Lagos Shop', level: 1 });
    expect(router.state.location.pathname).toBe(detailPath);
    const [first, second] = sent(fetch, `${apiOrigin}/api/v1/organizations/${orgId}/websites`) as {
      operationId: string;
      domain: string;
    }[];
    expect(first!.domain).toBe('https://LagosShop.ng/pricing?ref=ad');
    expect(second!.operationId).toBe(first!.operationId);
  });
});

describe('website API keys', () => {
  const path = `${apiDetail}/api-keys`;
  const key = {
    id: domainId,
    name: 'CRM integration',
    environment: 'production',
    prefix: 'nk_Abcx12345',
    createdAt: '2026-12-01T09:00:00.000Z',
    lastUsedAt: null,
    revokedAt: null,
    createdBy: { id: session.user.id, name: 'Ada Obi' },
  };

  it('shows a new secret only until the dialog closes, then allows revocation', async () => {
    const secret = 'synthetic-test-only-secret';
    let created = false;
    let revoked = false;
    const fetch = api(owner, (url, init) => {
      if (url === apiDetail) return Response.json(verified());
      if (url === `${path}/${key.id}/revoke`) {
        revoked = true;
        return Response.json({ ...key, revokedAt: key.createdAt });
      }
      if (url !== path) return undefined;
      if (init?.method === 'POST') {
        created = true;
        return Response.json({ key, secret }, { status: 201 });
      }
      return Response.json({
        active: created && !revoked ? [key] : [],
        revoked: revoked ? [{ ...key, revokedAt: key.createdAt }] : [],
      });
    });
    const { user } = open(detailPath, fetch);
    expect(await screen.findByText(/No API keys yet/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Create API key' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), key.name);
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Create API key' }));
    expect(await within(dialog).findByText(secret)).toBeVisible();
    expect(sent(fetch, path)).toEqual([{ name: key.name }]);
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText(secret)).not.toBeInTheDocument());
    await user.click(await screen.findByRole('button', { name: `Revoke ${key.name}` }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Revoke key' }),
    );
    expect(await screen.findByText('API key revoked.')).toBeVisible();
    await user.click(await screen.findByText('Revoked keys'));
    expect(
      within(screen.getByRole('table', { name: 'Revoked API keys' })).getByText(key.name),
    ).toBeVisible();
  });

  it('hides management from members and shows the archive warning to owners', async () => {
    const fetch = api(member, (url) => (url === apiDetail ? Response.json(verified()) : undefined));
    open(detailPath, fetch);
    await screen.findByRole('heading', { name: 'Lagos Shop' });
    expect(screen.queryByRole('heading', { name: 'API keys' })).not.toBeInTheDocument();
    expect(fetch.mock.calls.some(([url]) => String(url) === path)).toBe(false);
    cleanup();

    const archived = { ...verified(), status: 'archived', archivedAt: key.createdAt };
    open(
      detailPath,
      api(owner, (url) => {
        if (url === apiDetail) return Response.json(archived);
        if (url === path)
          return Response.json({ active: [], revoked: [{ ...key, revokedAt: key.createdAt }] });
        return undefined;
      }),
    );
    expect(await screen.findByText(/keys were revoked when it was archived/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Create API key' })).not.toBeInTheDocument();
  });
});

describe('website detail', () => {
  it('shows the DNS record, copies it, and explains a check result inline', async () => {
    const fetch = api(owner, (path) => {
      if (path === apiDetail) return Response.json(pending());
      if (path === `${apiDetail}/verification/check`) {
        return Response.json({ result: 'not_found', website: pending() });
      }
      return undefined;
    });
    const { user } = open(detailPath, fetch);
    await screen.findByRole('heading', { name: 'Lagos Shop', level: 1 });
    const readiness = screen.getByRole('list', { name: 'Website readiness' });
    expect(within(readiness).getByText('Not yet')).toBeVisible();
    expect(within(readiness).getByText('The domain isn’t verified yet.')).toBeVisible();
    expect(screen.getByText(record.name)).toBeVisible();
    expect(screen.getByText(record.value)).toBeVisible();
    expect(screen.queryByText(/install/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/collect/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copy value' }));
    expect(await navigator.clipboard.readText()).toBe(record.value);
    expect(screen.getByText('Value copied.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Check now' }));
    expect(await screen.findByText('Record not found yet')).toBeVisible();
  });

  it.each<[Exclude<VerificationResult, 'verified' | 'expired'>, string]>([
    ['not_found', 'Record not found yet'],
    ['mismatch', 'A different code was found'],
    ['lookup_failed', 'Your domain’s DNS didn’t answer'],
    ['code_replaced', 'The code changed while checking'],
    ['claimed_elsewhere', 'Another workspace has verified this domain'],
  ])('words the remembered %s result', async (result, title) => {
    const remembered = pending();
    remembered.domains[0]!.verification!.lastResult = result;
    remembered.domains[0]!.verification!.lastCheckedAt = '2026-12-02T09:00:00.000Z';
    open(
      detailPath,
      api(owner, (path) => (path === apiDetail ? Response.json(remembered) : undefined)),
    );
    expect(await screen.findByText(title)).toBeVisible();
    expect(screen.getByText(/Last checked/)).toBeVisible();
  });

  it('confirms a successful check and shows the verified state', async () => {
    let current = pending();
    const fetch = api(owner, (path) => {
      if (path === apiDetail) return Response.json(current);
      if (path === `${apiDetail}/verification/check`) {
        current = verified();
        return Response.json({ result: 'verified', website: current });
      }
      return undefined;
    });
    const { user } = open(detailPath, fetch);
    await user.click(await screen.findByRole('button', { name: 'Check now' }));
    // The readiness list also says "Domain verified"; the check's result shows in the domain section.
    const domainSection = screen.getByRole('region', { name: 'Domain' });
    expect(await within(domainSection).findByText('Domain verified')).toBeVisible();
    expect(await screen.findByRole('button', { name: 'Release domain' })).toBeVisible();
    expect(screen.queryByText(record.value)).not.toBeInTheDocument();
  });

  it('keeps the record from people who can’t verify', async () => {
    const seen = pending();
    seen.domains[0]!.verification!.record = null;
    open(
      detailPath,
      api(member, (path) => (path === apiDetail ? Response.json(seen) : undefined)),
    );
    await screen.findByRole('heading', { name: 'Lagos Shop', level: 1 });
    expect(screen.getByText(/Waiting for someone who can verify domains/)).toBeVisible();
    expect(screen.queryByText('Add the DNS record below, then check it.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Check now' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Rename|Archive|Change domain|Remove domain/ }),
    ).not.toBeInTheDocument();
  });

  it('offers a new code once the code expires', async () => {
    const expired = pending();
    Object.assign(expired.domains[0]!.verification!, { expired: true, record: null });
    const fetch = api(owner, (path) => {
      if (path === apiDetail) return Response.json(expired);
      if (path === `${apiDetail}/verification`) return Response.json(pending(), { status: 201 });
      return undefined;
    });
    const { user } = open(detailPath, fetch);
    expect(await screen.findByText('This code has expired')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Get a new code' }));
    expect(
      await screen.findByText('New code ready. Update your DNS record with it.'),
    ).toBeVisible();
    expect(sent(fetch, `${apiDetail}/verification`)).toEqual([{}]);
  });

  it('releases a verified domain only after the host is typed, leaving a website with no domain', async () => {
    let current = verified();
    const fetch = api(owner, (path) => {
      if (path === apiDetail) return Response.json(current);
      if (path === `${apiDetail}/domains/${domainId}/release`) {
        current = {
          ...verified(),
          domains: [],
          releasedDomains: [
            {
              id: domainId,
              hostname: 'lagosshop.ng',
              releasedAt: '2026-12-03T09:00:00.000Z',
              reason: 'owner_released',
            },
          ],
          readiness: { domainVerified: false, productionEligible: false, blockers: ['no_domain'] },
        };
        return Response.json(current);
      }
      return undefined;
    });
    const { user } = open(detailPath, fetch);
    await screen.findByText(/Verified/, { selector: 'p' });
    expect(
      within(screen.getByRole('list', { name: 'Website readiness' })).getByText('Ready'),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Release domain' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Release lagosshop.ng?' });
    expect(within(dialog).getByText(/another workspace could then verify/)).toBeVisible();
    const confirm = within(dialog).getByRole('button', { name: 'Release domain' });
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox'), 'LagosShop.ng');
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    expect(
      await screen.findByText(/No domain is set\. Set the domain this website runs on/),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Set domain' })).toBeVisible();
    expect(screen.getByText('Domain released.')).toBeVisible();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByText(/lagosshop.ng · Released/)).toBeVisible();
    expect(sent(fetch, `${apiDetail}/domains/${domainId}/release`)).toEqual([
      { confirmHostname: 'LagosShop.ng' },
    ]);
  });

  it('pauses an archived website but still lets its domain be released', async () => {
    const archived: Website = {
      ...verified(),
      status: 'archived',
      archivedAt: '2026-12-04T09:00:00.000Z',
      readiness: { domainVerified: true, productionEligible: false, blockers: ['archived'] },
    };
    open(
      detailPath,
      api(owner, (path) => (path === apiDetail ? Response.json(archived) : undefined)),
    );
    expect(await screen.findByText('This website is archived')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Restore website' })).toBeVisible();
    expect(screen.getByText('The website is archived.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Release domain' })).toBeVisible();
    expect(
      within(screen.getByRole('list', { name: 'Website readiness' })).queryByText(/check it/),
    ).toBeNull();
  });

  it('tells people to restore an archived website before checking its domain', async () => {
    const archived: Website = {
      ...pending(),
      status: 'archived',
      archivedAt: '2026-12-04T09:00:00.000Z',
      readiness: {
        domainVerified: false,
        productionEligible: false,
        blockers: ['archived', 'domain_unverified'],
      },
    };
    open(
      detailPath,
      api(owner, (path) => (path === apiDetail ? Response.json(archived) : undefined)),
    );
    const readiness = await screen.findByRole('list', { name: 'Website readiness' });
    expect(within(readiness).getByText('Restore this website to check it.')).toBeVisible();
    expect(within(readiness).queryByText(/Add the DNS record/)).toBeNull();
    expect(
      within(screen.getByRole('region', { name: 'Details' })).getByText('Archived'),
    ).toBeVisible();
    cleanup();

    open(
      detailPath,
      api(owner, (path) =>
        path === apiDetail ? Response.json({ ...archived, domains: [] }) : undefined,
      ),
    );
    const withoutDomain = await screen.findByRole('list', { name: 'Website readiness' });
    expect(within(withoutDomain).getByText('Restore this website to set a domain.')).toBeVisible();
  });
});

describe('roles', () => {
  it('lists the website permissions for each role', async () => {
    open(
      `/organizations/${orgId}/settings/roles`,
      api(member, () => undefined),
    );
    await screen.findByRole('heading', { name: 'Roles and permissions' });
    const lifecycle = screen.getByRole('row', { name: /Archive and restore websites/ });
    expect(
      within(lifecycle)
        .getAllByText(/allowed/i)
        .map((cell) => cell.textContent),
    ).toEqual(['Allowed', 'Allowed', 'Not allowed']);
    const read = screen.getByRole('row', { name: /View websites/ });
    expect(
      within(read)
        .getAllByText(/allowed/i)
        .map((cell) => cell.textContent),
    ).toEqual(['Allowed', 'Allowed', 'Allowed']);
    // Permanent erasure stays with owners, and members start with no contact access.
    const erase = screen.getByRole('row', { name: /Delete form responses/ });
    expect(within(erase).getAllByText('Not allowed')).toHaveLength(2);
    const contacts = screen.getByRole('row', { name: /View contacts/ });
    expect(within(contacts).getAllByText('Not allowed')).toHaveLength(1);
  });
});
