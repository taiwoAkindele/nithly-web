import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contactLimits } from '@/api/contracts/contracts';
import { pageMemory } from '@/lib/page-memory';
import {
  orgId,
  funke,
  tunde,
  formId,
  submissionId,
  wholesale,
  importId,
  noteId,
  at,
  withContacts,
  ada,
  instagram,
  fromForm,
  detail,
  entry,
  options,
  importItem,
  api,
  open,
  sent,
  pick,
} from '@/test/contacts';

beforeEach(() => pageMemory.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('contact page', () => {
  const page = `/contacts/${funke}`;

  it('shows where each value came from and what happened', async () => {
    const fetch = api((path) =>
      path === `~/contacts/${funke}/activity`
        ? Response.json({
            items: [
              entry({
                id: 'a',
                form: { id: formId, name: 'Contact us' },
                submissionId,
                source: instagram,
              }),
              entry({ id: 'b', type: 'status_changed', actor: ada, changes: ['contacted'] }),
            ],
            next: null,
          })
        : undefined,
    );
    open(page, fetch);
    await screen.findByRole('heading', { level: 1, name: 'Funke Adeyemi' });
    expect(screen.getAllByText(/^From Contact us,/)).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'View response' })).toHaveAttribute(
      'href',
      `/organizations/${orgId}/forms/${formId}?tab=responses&response=${submissionId}`,
    );
    expect(screen.getByText('Instagram · december-sale')).toBeInTheDocument();
    expect(screen.getByText('Ada Obi changed status to Contacted')).toBeInTheDocument();
    expect(screen.getByText('“Send me offers by email.”')).toBeInTheDocument();
  });

  it('sends only what was edited, with the revision it was read at', async () => {
    const fetch = api((path, init) =>
      path === `~/contacts/${funke}` && init?.method === 'PATCH'
        ? Response.json(detail({ revision: 4 }))
        : undefined,
    );
    const { user } = open(page, fetch);
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Company'), 'Adeyemi Foods');
    await user.click(within(dialog).getByRole('button', { name: 'Save contact' }));
    await screen.findByText('Contact saved.');
    expect(sent(fetch, page, 'PATCH')).toEqual([
      { revision: 3, values: { company: 'Adeyemi Foods' } },
    ]);
  });

  it('offers a newer answer without replacing what the team entered', async () => {
    const fetch = api((path) => {
      if (path === `~/contacts/${funke}`) {
        return Response.json(
          detail({ suggestions: { phone: { value: '+234 809 999 0000', provenance: fromForm } } }),
        );
      }
      return path === `~/contacts/${funke}/suggestions/phone` ? Response.json(detail()) : undefined;
    });
    const { user } = open(page, fetch);
    expect(await screen.findByText('+234 809 999 0000')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss the new phone number' }));
    await screen.findByText('Suggestion dismissed.');
    expect(sent(fetch, `${page}/suggestions/phone`)).toEqual([{ use: false }]);
  });

  it('adds a tag made on the spot', async () => {
    const made = 'ee2c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
    const tags = [{ id: wholesale, name: 'Wholesale' }];
    const fetch = api((path, init) => {
      if (path === '~/contacts/options') return Response.json(options({ tags }));
      if (path === '~/contact-tags') {
        tags.push({ id: made, name: 'Lagos' });
        return Response.json({ id: made, name: 'Lagos' }, { status: 201 });
      }
      return path === `~/contacts/${funke}` && init?.method === 'PATCH'
        ? Response.json(detail())
        : undefined;
    });
    const { user } = open(page, fetch);
    await user.click(await screen.findByRole('button', { name: 'Change tags' }));
    await user.type(await screen.findByLabelText('Find or add a tag'), 'Lagos');
    await user.click(screen.getByRole('button', { name: 'Add “Lagos”' }));
    await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Lagos' })).toBeChecked());
    await user.click(screen.getByRole('button', { name: 'Save tags' }));
    await screen.findByText('Tags saved.');
    expect(sent(fetch, page, 'PATCH')).toEqual([{ tagIds: [wholesale, made] }]);
  });

  it('records marketing only with how the business knows', async () => {
    const unsubscribed = detail({
      marketing: {
        ...detail().marketing,
        status: 'unsubscribed',
        by: 'member',
        reviewNeeded: true,
      },
    });
    const fetch = api((path) =>
      path === `~/contacts/${funke}` || path === `~/contacts/${funke}/marketing`
        ? Response.json(unsubscribed)
        : undefined,
    );
    const { user } = open(page, fetch);
    expect(await screen.findByText(/They unsubscribed before/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Mark as subscribed' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Mark as subscribed' }));
    expect(within(dialog).getByText('Say how they agreed.')).toBeInTheDocument();
    expect(sent(fetch, `${page}/marketing`)).toEqual([]);
    await user.type(within(dialog).getByLabelText('How did they agree?'), 'By phone');
    await user.click(within(dialog).getByRole('button', { name: 'Mark as subscribed' }));
    await screen.findByText('Subscribed.');
    expect(sent(fetch, `${page}/marketing`)).toEqual([{ status: 'subscribed', note: 'By phone' }]);
  });

  it('writes notes, and lets people change only their own', async () => {
    const note = (id: string, mine: boolean, text: string) =>
      entry({
        id,
        type: 'note',
        actor: mine ? ada : { ...ada, id: tunde, name: 'Tunde Bello' },
        note: { id: mine ? noteId : tunde, text, editedAt: null, mine },
      });
    const fetch = api(
      (path, init) => {
        if (path === `~/contacts/${funke}/activity`) {
          return Response.json({
            items: [note('a', true, 'Call on Monday'), note('b', false, 'Prefers email')],
            next: null,
          });
        }
        return path === `~/contacts/${funke}/notes` && init?.method === 'POST'
          ? Response.json({ id: noteId }, { status: 201 })
          : undefined;
      },
      withContacts('contacts.read', 'contacts.edit'),
    );
    const { user } = open(page, fetch);
    await user.type(await screen.findByLabelText('Write a note'), 'Sent the price list');
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    await screen.findByText('Note added.');
    expect(sent(fetch, `${page}/notes`)).toEqual([{ text: 'Sent the price list' }]);
    expect(screen.getByRole('button', { name: 'Actions for the note by Ada Obi' })).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: 'Actions for the note by Tunde Bello' }),
    ).not.toBeInTheDocument();
  });

  it('loads older activity without reading the contact again', async () => {
    const fetch = api((path, _init, url) => {
      if (path !== `~/contacts/${funke}/activity`) return undefined;
      return url.searchParams.get('cursor')
        ? Response.json({ items: [entry({ id: 'old', type: 'created' })], next: null })
        : Response.json({
            items: [entry({ id: 'new', type: 'edited', actor: ada, changes: ['company'] })],
            next: 'next-page',
          });
    });
    const { user } = open(page, fetch);
    await user.click(await screen.findByRole('button', { name: 'Load more' }));
    expect(await screen.findByText('Contact added')).toBeInTheDocument();
    expect(screen.getByText('Ada Obi changed company')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(sent(fetch, page, 'GET')).toHaveLength(1);
  });

  it('deletes softly, but erases only after the address is typed', async () => {
    const fetch = api((path, init) => {
      if (path === `~/contacts/${funke}` && init?.method === 'DELETE') {
        return Response.json({ ok: true });
      }
      return path === `~/contacts/${funke}/erase` ? Response.json({ responses: 2 }) : undefined;
    });
    const { user, router } = open(page, fetch);
    const menu = async (item: string) => {
      await user.click(
        await screen.findByRole('button', { name: 'More actions for Funke Adeyemi' }),
      );
      await user.click(await screen.findByRole('menuitem', { name: item }));
    };
    await menu('Delete contact');
    expect(
      await screen.findByText(
        `Moves to Recently deleted for ${contactLimits.recoveryDays} days. Form responses are kept.`,
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete contact' }));
    await screen.findByText('Contact moved to Recently deleted.');

    await menu('Erase personal data');
    const erase = await screen.findByRole('button', { name: 'Erase personal data' });
    expect(erase).toBeDisabled();
    await user.type(
      screen.getByLabelText('Type the email address to confirm'),
      'Funke@example.com',
    );
    await user.click(erase);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/organizations/${orgId}/contacts`),
    );
    expect(sent(fetch, `${page}/erase`)).toEqual([{ confirm: 'funke@example.com' }]);
  });

  it('is read-only while restricted, except for lifting it', async () => {
    open(
      page,
      api((path) =>
        path === `~/contacts/${funke}` ? Response.json(detail({ restricted: true })) : undefined,
      ),
    );
    await screen.findByText('Processing is restricted');
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Status' })).toBeDisabled();
    expect(screen.queryByLabelText('Write a note')).not.toBeInTheDocument();
  });
});

describe('importing contacts', () => {
  // Sending the file itself is covered in the browser tests: jsdom's files don't reach requests.
  it('matches, checks and starts an import', async () => {
    let item = importItem();
    const fetch = api((path) => {
      if (path === `~/contact-imports/${importId}/options`) {
        item = importItem({
          state: 'checked',
          counts: { created: 2, updated: 0, unchanged: 0, skipped: 1 },
          problems: [{ problem: 'invalid_email', rows: 1 }],
        });
        return Response.json(item);
      }
      if (path === `~/contact-imports/${importId}/start`) {
        item = { ...item, state: 'finished', finishedAt: at };
        return Response.json(item);
      }
      return path === `~/contact-imports/${importId}` ? Response.json(item) : undefined;
    });
    const { user } = open(`/contacts/import?import=${importId}`, fetch);
    await screen.findByRole('heading', { name: 'Match the columns' });
    await pick(user, 'Marketing', 'Everyone in the file agreed to marketing');
    await user.click(screen.getByRole('button', { name: 'Check the file' }));
    expect(screen.getByText('Say how you know.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('How do you know?'), 'Signed up at our fair');
    await user.click(screen.getByRole('button', { name: 'Check the file' }));
    expect(await screen.findByText('The email isn’t valid: 1 row')).toBeInTheDocument();
    expect(sent(fetch, `/contact-imports/${importId}/options`, 'PUT')).toEqual([
      {
        mapping: { email: 0 },
        existing: 'fill',
        tagIds: [],
        marketing: { status: 'subscribed', note: 'Signed up at our fair' },
      },
    ]);
    await user.click(screen.getByRole('button', { name: 'Import 2 contacts' }));
    await screen.findByRole('heading', { name: 'Import finished' });
    expect(screen.getByRole('button', { name: 'Download skipped rows' })).toBeEnabled();
  });

  it('shows how far a running import is, and says what a stopped one means', async () => {
    let item = importItem({ state: 'running', processed: 1 });
    open(
      `/contacts/import?import=${importId}`,
      api((path) => (path === `~/contact-imports/${importId}` ? Response.json(item) : undefined)),
    );
    expect(await screen.findByRole('progressbar', { name: 'Rows done' })).toHaveValue(33);
    item = importItem({
      state: 'failed',
      processed: 1,
      counts: { created: 1, updated: 0, unchanged: 0, skipped: 0 },
    });
    expect(
      await screen.findByText('Not every row was imported', undefined, { timeout: 5_000 }),
    ).toBeInTheDocument();
  }, 10_000);
});
