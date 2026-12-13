import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import type { LifeRecord } from '@/records/model';
import { recordService } from '@/records/record-service';
import { routes } from '@/routes';
import { ownerId, type Actor, type Draft } from '@/sharing/model';
import { sharingService } from '@/sharing/sharing-service';

/** These journeys share the app's sharing store, so each uses its own synthetic recipient. */
const profile = { name: 'Demo owner', email: 'alex@example.com' };
const owner: Actor = { id: ownerId, profile, signal: new AbortController().signal };

const unwrap = <T,>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const recordNamed = (name: string): LifeRecord => {
  const record = recordService.snapshot().records.find((candidate) => candidate.name === name);
  if (!record) throw new Error('Missing ' + name);
  return record;
};

const acceptedContact = (name: string, email: string) => {
  const contact = unwrap(sharingService.saveContact(owner, { name, email, relationship: '' }));
  const invitation = unwrap(sharingService.invite(owner, contact.id, crypto.randomUUID()));
  const account = sharingService.demoAccount(email);
  if (!account) throw new Error('Missing synthetic account');
  const recipient = { ...account, signal: new AbortController().signal };
  unwrap(sharingService.respond(recipient, invitation.id, true));
  return { contact, recipient };
};

const share = (contactId: string, ...names: string[]) => {
  const draft: Draft = {
    contactId,
    selections: names.map((name) => ({ source: recordNamed(name), files: [] })),
  };
  const preview = unwrap(sharingService.preview(owner, draft));
  return unwrap(sharingService.issue(owner, draft, preview, crypto.randomUUID()));
};

const canOpen = (recipient: Actor, shareId: string, entryId: string) =>
  Boolean(sharingService.resolveRecord(recipient, shareId, entryId));

const renderAt = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <AppProviders initialSession={{ status: 'unlocked', profile }}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user: userEvent.setup() };
};

const openRemoval = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  const heading = await screen.findByRole('heading', { name, level: 3 });
  const item = heading.closest('li');
  if (!item) throw new Error('Missing contact row');
  await user.click(within(item).getByRole('button', { name: 'Remove contact' }));
  return within(await screen.findByRole('dialog', { name: 'Remove trusted person' }));
};

describe('sharing management journeys', () => {
  it('removes a contact and revokes their access by default, leaving other grants in place', async () => {
    const { contact, recipient } = acceptedContact('Sample Avery', 'avery@example.com');
    const other = acceptedContact('Sample Blair', 'blair@example.com');
    const revoked = share(contact.id, 'Travel passport');
    const unrelated = share(other.contact.id, 'Travel passport');
    const { user } = renderAt('/people');

    const dialog = await openRemoval(user, 'Sample Avery');
    expect(dialog.getByText('This share currently gives access:')).toBeVisible();
    expect(dialog.getByText('Travel passport', { exact: false })).toBeVisible();
    const revoke = dialog.getByRole('radio', { name: /remove contact and revoke access/i });
    expect(revoke).toBeChecked();
    expect(revoke).toHaveAccessibleDescription('The shares listed above stop working.');
    await user.click(dialog.getByRole('button', { name: 'Remove and revoke access' }));

    expect(await screen.findByText('Contact removed and access revoked')).toBeVisible();
    // The toast primitive repeats its text in a live region for screen readers.
    expect(screen.getAllByText('1 share no longer gives access.', { exact: false })).not.toEqual(
      [],
    );
    expect(screen.queryByRole('heading', { name: 'Sample Avery' })).not.toBeInTheDocument();
    expect(canOpen(recipient, revoked.id, revoked.entries[0]!.id)).toBe(false);
    expect(canOpen(other.recipient, unrelated.id, unrelated.entries[0]!.id)).toBe(true);
  }, 15_000);

  it('removes only the contact when chosen and keeps the access manageable in Shared by me', async () => {
    const { contact, recipient } = acceptedContact('Sample Casey', 'casey.keep@example.com');
    const kept = share(contact.id, 'Silver hatchback');
    const { router, user } = renderAt('/people');

    const dialog = await openRemoval(user, 'Sample Casey');
    await user.click(dialog.getByRole('radio', { name: /remove contact only/i }));
    await user.click(dialog.getByRole('button', { name: 'Remove contact only' }));

    expect(await screen.findByText('Contact removed. Existing access kept')).toBeVisible();
    expect(canOpen(recipient, kept.id, kept.entries[0]!.id)).toBe(true);

    await act(() => router.navigate('/people/shared-by-me?contact=' + contact.id));
    const item = (await screen.findByText(/removed from trusted people/i)).closest('li');
    if (!item) throw new Error('Missing share');
    expect(
      within(item).queryByRole('link', { name: 'Share updated information' }),
    ).not.toBeInTheDocument();
    await user.click(within(item).getByRole('button', { name: 'Revoke access' }));
    const confirm = await screen.findByRole('dialog', { name: 'Revoke access?' });
    await user.click(within(confirm).getByRole('button', { name: 'Revoke access' }));
    expect(await screen.findByText('Access revoked')).toBeVisible();
    expect(canOpen(recipient, kept.id, kept.entries[0]!.id)).toBe(false);
  }, 15_000);

  it('makes a removal confirmation stale when the affected access changes', async () => {
    const { contact, recipient } = acceptedContact('Sample Dana', 'dana@example.com');
    const first = share(contact.id, 'Travel passport');
    const { user } = renderAt('/people');

    const dialog = await openRemoval(user, 'Sample Dana');
    const later = share(contact.id, 'Silver hatchback');
    await user.click(dialog.getByRole('button', { name: 'Remove and revoke access' }));

    expect(
      dialog.getByText(
        'The access affected by this removal changed. Review it, then confirm again.',
      ),
    ).toBeVisible();
    expect(dialog.getByText('These 2 shares currently give access:')).toBeVisible();
    expect(canOpen(recipient, first.id, first.entries[0]!.id)).toBe(true);

    await user.click(dialog.getByRole('button', { name: 'Remove and revoke access' }));
    expect(await screen.findByText('Contact removed and access revoked')).toBeVisible();
    expect(canOpen(recipient, first.id, first.entries[0]!.id)).toBe(false);
    expect(canOpen(recipient, later.id, later.entries[0]!.id)).toBe(false);
  }, 15_000);

  it('keeps both versions when chosen and replaces the earlier one by default', async () => {
    const { contact, recipient } = acceptedContact('Sample Emery', 'emery@example.com');
    const original = share(contact.id, 'Silver hatchback', 'Travel passport');
    const [asset, passport] = original.entries;
    if (!asset || !passport) throw new Error('Missing entries');
    const source = recordNamed('Silver hatchback');
    await act(() =>
      recordService.saveRecord({ ...source, name: 'Silver hatchback 2027' }, source.id),
    );
    const updatePath = '/people/share?update=' + original.id + '&entry=' + asset.id;
    const { router, user } = renderAt(updatePath);

    const keep = await screen.findByRole('radio', { name: 'Keep both versions available' });
    expect(screen.getByRole('radio', { name: /replace the earlier version/i })).toBeChecked();
    await user.click(keep);
    await user.click(screen.getByRole('button', { name: 'Review sharing' }));
    expect(screen.getByText('Earlier version that stays available')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Confirm share' }));
    expect(await screen.findByText('Updated information shared')).toBeVisible();
    const both = sharingService.received(recipient).records.map(({ snapshot }) => snapshot.title);
    expect(both).toEqual(expect.arrayContaining(['Silver hatchback', 'Silver hatchback 2027']));

    await act(() => router.navigate(updatePath));
    await user.click(await screen.findByRole('button', { name: 'Review sharing' }));
    expect(screen.getByText('Earlier version to replace')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Confirm share' }));
    expect(
      await screen.findByText('The earlier version is no longer available to the recipient.'),
    ).toBeVisible();
    expect(canOpen(recipient, original.id, asset.id)).toBe(false);
    expect(canOpen(recipient, original.id, passport.id)).toBe(true);
  }, 15_000);

  it('returns a stale update to selection and leaves the earlier grant intact', async () => {
    const { contact, recipient } = acceptedContact('Sample Finley', 'finley@example.com');
    const original = share(contact.id, 'Travel passport');
    const entry = original.entries[0]!;
    const source = recordNamed('Travel passport');
    await act(() => recordService.saveRecord({ ...source, name: 'Passport renewed' }, source.id));
    const { user } = renderAt('/people/share?update=' + original.id + '&entry=' + entry.id);

    await user.click(await screen.findByRole('button', { name: 'Review sharing' }));
    await act(() =>
      recordService.saveRecord(
        { ...recordNamed('Passport renewed'), name: 'Passport renewed again' },
        source.id,
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Confirm share' }));

    expect(
      await screen.findByText(
        'Something changed while you were reviewing. Review the current information and try again.',
      ),
    ).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Confirm share' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recipient' })).toHaveFocus();
    expect(canOpen(recipient, original.id, entry.id)).toBe(true);
    expect(sharingService.received(recipient).records).toHaveLength(1);
  }, 15_000);
  it('lists the first five records of a long share until the owner shows them all', async () => {
    const { contact } = acceptedContact('Sample Gray', 'gray@example.com');
    const names = recordService
      .snapshot()
      .records.filter(({ kind }) => kind === 'document' || kind === 'asset')
      .slice(0, 6)
      .map(({ name }) => name);
    share(contact.id, ...names);
    const { user } = renderAt('/people/shared-by-me?contact=' + contact.id);

    const toggle = await screen.findByRole('button', { name: 'Show all 6 records' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(names[5]!)).not.toBeInTheDocument();
    await user.click(toggle);
    expect(screen.getByText(names[5]!)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Show fewer records' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  }, 15_000);
});
