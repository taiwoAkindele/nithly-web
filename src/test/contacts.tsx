// What the contacts tests share: a signed-in shell, synthetic people and the API's answers.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import {
  rolePermissions,
  type ContactActivity,
  type ContactDetail,
  type ContactImport,
  type ContactOptions,
  type ContactRow,
} from '@/api/contracts/contracts';
import { apiOrigin } from '@/test/api-origin';
import { marketingRoutes } from '@/app/routes';

export const orgId = '5ff15230-7d12-4e30-a244-65d89a40ade9';
export const funke = '0b0e5a8c-4f43-4c55-9d3e-6a1f2d3c4b5a';
export const tunde = '1c1f6b9d-5a54-4d66-8e3f-7b2a3e4d5c6b';
export const formId = '9a2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const submissionId = '4d2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const adaId = '7332d68e-ff50-4182-99c9-cfe7111a07ae';
export const wholesale = 'aa2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const viewId = 'bb2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const importId = 'cc2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const noteId = 'dd2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const at = '2026-12-03T09:00:00.000Z';

export type Workspace = { id: string; name: string; role: string; permissions: string[] };
export const owner: Workspace = {
  id: orgId,
  name: 'Riverbend Studio',
  role: 'owner',
  permissions: [...rolePermissions.owner],
};
export const withContacts = (...permissions: string[]): Workspace => ({
  ...owner,
  role: 'member',
  permissions: [...rolePermissions.member, ...permissions],
});
export const ada = { id: adaId, name: 'Ada Obi', email: 'owner@example.com' };
export const profile = {
  id: adaId,
  email: 'owner@example.com',
  firstName: 'Ada',
  lastName: 'Obi',
  emailVerifiedAt: '2026-12-01T00:00:00.000Z',
  canChangePassword: true,
};
export const instagram = {
  at,
  channel: 'social' as const,
  source: 'Instagram',
  medium: 'social',
  campaign: 'december-sale',
  referrerHost: null,
};
export const row = (overrides: Partial<ContactRow> = {}): ContactRow => ({
  id: funke,
  name: 'Funke Adeyemi',
  email: 'funke@example.com',
  phone: '+234 801 234 5678',
  company: 'Adeyemi Foods',
  jobTitle: null,
  status: 'new',
  owner: null,
  tags: [{ id: wholesale, name: 'Wholesale' }],
  origin: 'form',
  originalSource: instagram,
  latestSource: null,
  marketing: 'subscribed',
  submissionCount: 1,
  createdAt: at,
  lastActivityAt: at,
  restricted: false,
  purgeAt: null,
  ...overrides,
});
export const fromForm = {
  by: 'response' as const,
  at,
  form: { id: formId, name: 'Contact us' },
  submissionId,
  responseDeleted: false,
  person: null,
};
export const detail = (overrides: Partial<ContactDetail> = {}): ContactDetail => {
  const { marketing: _marketing, ...base } = row();
  void _marketing;
  return {
    ...base,
    revision: 3,
    values: {
      fullName: { value: 'Funke Adeyemi', provenance: fromForm },
      phone: { value: '+234 801 234 5678', provenance: fromForm },
    },
    suggestions: {},
    createdBy: null,
    createdForm: { id: formId, name: 'Contact us' },
    marketing: {
      status: 'subscribed',
      at,
      by: 'form',
      evidence: 'Send me offers by email.',
      form: { id: formId, name: 'Contact us' },
      reviewNeeded: false,
    },
    deleted: false,
    ...overrides,
  };
};
export const entry = (overrides: Partial<ContactActivity>): ContactActivity => ({
  id: 'entry-1',
  type: 'response',
  at,
  actor: null,
  form: null,
  submissionId: null,
  responseDeleted: false,
  source: null,
  campaign: null,
  note: null,
  changes: [],
  assignee: null,
  ...overrides,
});
export const options = (overrides: Partial<ContactOptions> = {}): ContactOptions => ({
  people: [ada],
  tags: [{ id: wholesale, name: 'Wholesale' }],
  forms: [{ id: formId, name: 'Contact us' }],
  websites: [],
  views: [],
  ...overrides,
});
export const importItem = (overrides: Partial<ContactImport> = {}): ContactImport => ({
  id: importId,
  state: 'uploaded',
  rows: 3,
  columns: [
    { heading: 'Email address', samples: ['one@example.com'] },
    { heading: 'Notes', samples: [] },
  ],
  options: { mapping: { email: 0 }, existing: 'fill', tagIds: [], marketing: null },
  counts: null,
  problems: [],
  processed: 0,
  withoutEmail: 0,
  createdAt: at,
  createdBy: ada,
  finishedAt: null,
  ...overrides,
});

export type Handler = (
  path: string,
  init: RequestInit | undefined,
  url: URL,
) => Response | undefined;
/** The signed-in shell plus the contacts reads; `handle` answers first. */
export const api = (handle: Handler = () => undefined, workspace = owner) =>
  vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.origin !== apiOrigin) throw new Error(`Unexpected origin ${url.origin}`);
    const path = url.pathname.replace(`/api/v1/organizations/${orgId}`, '~');
    const answer = handle(path, init, url);
    if (answer) return answer;
    switch (path) {
      case '/api/v1/account/profile':
        return Response.json(profile);
      case '/api/v1/account/workspace-preference':
        return Response.json({ organizationId: orgId });
      case '/api/v1/organizations':
        return Response.json([workspace]);
      case '~':
        return Response.json(workspace);
      case '~/contacts/options':
        return Response.json(options());
      case '~/contact-imports':
        return Response.json([]);
      case '~/contacts/search':
        return Response.json({ items: [row()], total: 1, more: false, page: 1, pageSize: 20 });
      case `~/contacts/${funke}`:
        return Response.json(detail());
      case `~/contacts/${funke}/activity`:
        return Response.json({ items: [], next: null });
      default:
        throw new Error(`Unexpected request ${init?.method ?? 'GET'} ${path}`);
    }
  });

export const open = (path: string, fetch: ReturnType<typeof api>) => {
  vi.stubGlobal('fetch', fetch);
  const router = createMemoryRouter(marketingRoutes, {
    initialEntries: [`/organizations/${orgId}${path}`],
  });
  render(<RouterProvider router={router} />);
  return { user: userEvent.setup(), router };
};
/** The bodies sent to a path, in order. */
export const sent = (fetch: ReturnType<typeof api>, path: string, method = 'POST') =>
  fetch.mock.calls
    .filter(
      ([input, init]) =>
        new URL(String(input)).pathname === `/api/v1/organizations/${orgId}${path}` &&
        (init?.method ?? 'GET') === method,
    )
    .map(([, init]) =>
      typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body,
    );
export const addresses = (fetch: ReturnType<typeof api>) =>
  fetch.mock.calls.map(([input]) => String(input)).join('\n');
export const pick = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  choice: string,
) => {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: choice }));
};
