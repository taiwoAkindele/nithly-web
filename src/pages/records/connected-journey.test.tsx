import * as React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app-providers';
import { useSession } from '@/auth/session';
import { calendarDate, credentialRef } from '@/records/model';
import { recordService, resetRecordsPlaceholder } from '@/records/record-service';
import { routes } from '@/routes';
import { sampleVaults } from '@/sample/workspace';
import { itemService, resetItemsPlaceholder } from '@/vault/item-service';
import { resetVaultsPlaceholder } from '@/vault/vault-service';

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
const dialog = (name: string) => screen.findByRole('dialog', { name });
const links = () => within(screen.getByRole('region', { name: 'Linked records' }));
const reminders = () => within(screen.getByRole('region', { name: 'Reminders' }));

const dateFromToday = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return calendarDate(date);
};

const renderAt = (path = '/overview') => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  let lock: () => void = () => undefined;
  let unlock: () => void = () => undefined;
  const SessionControls = () => {
    const session = useSession();
    React.useEffect(() => {
      lock = session.lock;
      unlock = session.unlock;
    }, [session]);
    return null;
  };
  render(
    <AppProviders
      initialSession={{
        status: 'unlocked',
        profile: { name: 'Alex Morgan', email: 'alex@example.com' },
      }}
    >
      <SessionControls />
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user, lock: () => lock(), unlock: () => unlock() };
};

const openSearch = async (user: ReturnType<typeof userEvent.setup>, query: string) => {
  await user.click(screen.getByRole('button', { name: 'Search all vaults' }));
  const palette = within(await dialog('Search all vaults'));
  const field = palette.getByRole('combobox');
  if (query) await user.type(field, query);
  return { palette, field };
};

beforeEach(() => {
  resetVaultsPlaceholder();
  resetItemsPlaceholder();
  resetRecordsPlaceholder();
});

describe('connected frontend journey', () => {
  it(
    'captures a vehicle, creates its document in context, links a credential and retrieves it from Home',
    { timeout: 15_000 },
    async () => {
      const { user, router } = renderAt();
      await heading('Life Overview');
      await user.click(screen.getByRole('button', { name: 'Add asset' }));
      const assetForm = within(await dialog('Add asset'));
      expect(assetForm.getByLabelText('Category (optional)')).toBeVisible();
      expect(assetForm.getByLabelText('Notes (optional)')).toBeVisible();
      await user.click(assetForm.getByRole('button', { name: 'Add asset' }));
      expect(assetForm.getByText('Enter a name for this asset.')).toBeVisible();
      await user.type(assetForm.getByLabelText('Name'), 'Weekend van');
      await user.click(assetForm.getByRole('button', { name: 'Add asset' }));
      await heading('Weekend van');
      const assetPath = router.state.location.pathname;
      expect(assetPath).toMatch(/^\/assets\/[0-9a-f-]+$/);

      await user.click(links().getByRole('button', { name: 'Link records' }));
      await user.click(
        within(await dialog('Link records')).getByRole('button', { name: 'New document' }),
      );
      const docForm = within(await dialog('Create and link a document'));
      await user.type(docForm.getByLabelText('Name'), 'Weekend van registration');
      await user.type(
        docForm.getByLabelText('Physical location (optional)'),
        'Green binder in the study',
      );
      const dueOn = dateFromToday(7);
      const expiryField = docForm.getByLabelText('Expiry date (optional)');
      expect(expiryField).toBeVisible();
      fireEvent.change(expiryField, { target: { value: dueOn } });
      await user.click(docForm.getByRole('button', { name: 'Create and link' }));
      expect(router.state.location.pathname).toBe(assetPath);
      expect(await links().findByRole('link', { name: 'Weekend van registration' })).toBeVisible();

      await user.click(links().getByRole('button', { name: 'Link records' }));
      const picker = within(await dialog('Link records'));
      const findRecord = picker.getByLabelText('Find an existing record');
      await user.type(findRecord, 'Email account');
      await user.click(picker.getByRole('checkbox', { name: /email account.*password/i }));
      await user.clear(findRecord);
      await user.type(findRecord, 'Oak');
      const property = picker.getByRole('checkbox', { name: /oak street property/i });
      await user.click(property);
      expect(picker.getByRole('button', { name: 'Link 2 records' })).toBeEnabled();
      await user.click(property);
      expect(picker.getByRole('button', { name: 'Link 1 record' })).toBeEnabled();
      await user.click(property);
      await user.click(picker.getByRole('button', { name: 'Link 2 records' }));
      expect(await links().findByRole('link', { name: 'Oak Street property' })).toBeVisible();
      await user.click(await links().findByRole('link', { name: 'Email account' }));
      await heading('Email account');
      expect(links().getByRole('link', { name: 'Weekend van' })).toBeVisible();

      const { palette } = await openSearch(user, 'Weekend van registration');
      expect(palette.getAllByRole('option')).toHaveLength(1);
      await user.keyboard('{Enter}');
      await heading('Weekend van registration');
      expect(screen.getByText('Green binder in the study')).toBeVisible();
      expect(links().getByRole('link', { name: 'Weekend van' })).toBeVisible();
      expect(reminders().getByText('No active reminders.')).toBeVisible();

      await user.click(reminders().getByRole('button', { name: 'Add reminder' }));
      const reminderForm = within(await dialog('Add reminder'));
      fireEvent.change(reminderForm.getByLabelText('Reminder date'), { target: { value: dueOn } });
      await user.type(reminderForm.getByLabelText('Note (optional)'), 'Book renewal appointment');
      await user.click(reminderForm.getByRole('button', { name: 'Save reminder' }));
      await user.click(screen.getByRole('button', { name: 'Pin record' }));
      await user.click(screen.getByRole('link', { name: 'Home' }));
      await heading('Life Overview');
      const upcoming = within(screen.getByRole('region', { name: 'Upcoming' }));
      expect(upcoming.getAllByRole('link', { name: /weekend van registration/i })).toHaveLength(1);
      expect(
        upcoming.getByRole('link', { name: /expires.*reminder set.*book renewal/i }),
      ).toBeVisible();
      expect(
        within(screen.getByRole('region', { name: 'Pinned' })).getByRole('link', {
          name: /weekend van registration/i,
        }),
      ).toBeVisible();
      expect(
        within(screen.getByRole('region', { name: 'Recently accessed' })).getByRole('link', {
          name: /email account/i,
        }),
      ).toBeVisible();
      await user.click(upcoming.getByRole('link', { name: /weekend van registration/i }));
      await heading('Weekend van registration');
      await user.click(reminders().getByRole('button', { name: /complete reminder/i }));
      expect(reminders().getByText('No active reminders.')).toBeVisible();
    },
  );

  it('shares a document between property and vehicle records, and removes one edge without deleting the document', async () => {
    const { user } = renderAt('/documents');
    await user.click(await screen.findByRole('link', { name: /household insurance schedule/i }));
    await heading('Household insurance schedule');
    expect(links().getByRole('link', { name: 'Oak Street property' })).toBeVisible();
    expect(links().getByRole('link', { name: 'Silver hatchback' })).toBeVisible();
    await user.click(links().getByRole('button', { name: 'Unlink Silver hatchback' }));
    expect(links().queryByRole('link', { name: 'Silver hatchback' })).not.toBeInTheDocument();
    await user.click(links().getByRole('link', { name: 'Oak Street property' }));
    await heading('Oak Street property');
    expect(links().getByRole('link', { name: 'Household insurance schedule' })).toBeVisible();
    expect(links().getByRole('link', { name: 'Property purchase agreement' })).toBeVisible();
  });

  it('creates and links a credential in context and clears the old scope when it moves', async () => {
    const { user, router } = renderAt('/assets');
    await user.click(await screen.findByRole('link', { name: /riverbank savings account/i }));
    await heading('Riverbank savings account');
    const assetPath = router.state.location.pathname;
    expect(links().getByRole('link', { name: 'Savings account opening letter' })).toBeVisible();
    await user.click(links().getByRole('button', { name: 'Link records' }));
    await user.click(
      within(await dialog('Link records')).getByRole('button', { name: 'New credential' }),
    );
    const form = within(await dialog('Create and link a credential'));
    await user.type(form.getByLabelText('Name'), 'Savings portal');
    await user.type(form.getByLabelText('Key'), 'DEMO_LOGIN');
    await user.type(form.getByLabelText('Value'), 'synthetic-secret-unsearchable');
    await user.click(form.getByRole('button', { name: 'Create and link' }));
    expect(router.state.location.pathname).toBe(assetPath);
    await user.click(await links().findByRole('link', { name: 'Savings portal' }));
    await heading('Savings portal');
    expect(links().getByRole('link', { name: 'Riverbank savings account' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Move' }));
    const move = within(await screen.findByRole('dialog', { name: /move/i }));
    await user.click(move.getByRole('radio', { name: 'Family' }));
    await user.click(move.getByRole('button', { name: 'Move item' }));
    expect(await screen.findByText(/in family · updated/i)).toBeVisible();
    expect(
      links().queryByRole('link', { name: 'Riverbank savings account' }),
    ).not.toBeInTheDocument();

    const { palette, field } = await openSearch(user, 'Savings portal');
    expect(palette.getByRole('group', { name: 'Family' })).toBeVisible();
    expect(palette.queryByRole('group', { name: 'Personal' })).not.toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'synthetic-secret-unsearchable');
    expect(palette.queryByRole('option')).not.toBeInTheDocument();

    await user.keyboard('{Escape}');
    await act(async () => {
      await router.navigate(assetPath);
    });
    await heading('Riverbank savings account');
    expect(links().queryByRole('link', { name: 'Savings portal' })).not.toBeInTheDocument();
  });

  it('finds identification and education, keeps physical locations private and discards search on lock', async () => {
    const { user, lock, unlock } = renderAt();
    await heading('Life Overview');
    const { palette, field } = await openSearch(user, 'small safe');
    expect(palette.queryByRole('option')).not.toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'Identification');
    expect(palette.getByRole('option', { name: /travel passport/i })).toBeVisible();
    act(lock);
    expect(screen.queryByRole('dialog', { name: 'Search all vaults' })).not.toBeInTheDocument();
    expect(screen.queryByText('Travel passport')).not.toBeInTheDocument();
    act(unlock);
    await heading('Life Overview');
    const reopened = await openSearch(user, '');
    expect(reopened.field).toHaveValue('');
    await user.type(reopened.field, 'Education');
    expect(reopened.palette.getByRole('option', { name: /university transcript/i })).toBeVisible();
  });

  it('rejects cross-vault links and revalidates a search result before opening it', async () => {
    const { user, router } = renderAt();
    await heading('Life Overview');
    const record = recordService.snapshot().records.find(({ name }) => name === 'Silver hatchback');
    const items = await itemService.listItems();
    const otherVault = sampleVaults[1]?.id;
    if (!record || !otherVault || !items.ok) throw new Error('Missing synthetic records');
    const credential = items.value.find(({ name }) => name === 'Email account');
    const otherCredential = items.value.find(({ vaultId }) => vaultId === otherVault);
    if (!credential || !otherCredential) throw new Error('Missing synthetic credential');
    const originalLinks = recordService.snapshot().links;
    expect(await recordService.link(record, credentialRef(otherCredential))).toMatchObject({
      ok: false,
      error: 'different_vault',
    });
    expect(
      await recordService.linkMany(record, [
        credentialRef(credential),
        credentialRef(otherCredential),
      ]),
    ).toMatchObject({
      ok: false,
      error: 'different_vault',
    });
    expect(recordService.snapshot().links).toBe(originalLinks);

    const { palette } = await openSearch(user, 'Email account');
    const staleResult = palette.getByRole('option', { name: /email account/i });
    // Simulate a scope change while the open palette still holds its previous projection.
    await itemService.moveItem(credential.id, otherVault);
    await user.click(staleResult);
    expect(palette.getByRole('alert')).toHaveTextContent('This record is no longer available.');
    expect(router.state.location.pathname).toBe('/overview');
  });

  it('updates and deletes a standalone document without stale search or Home results', async () => {
    const { user } = renderAt('/documents');
    await user.click(await screen.findByRole('link', { name: /appliance warranty/i }));
    await heading('Appliance warranty');
    expect(links().getByText('No linked records yet.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const editor = within(await dialog('Edit document'));
    await user.clear(editor.getByLabelText('Name'));
    await user.type(editor.getByLabelText('Name'), 'Dishwasher coverage');
    const yesterday = dateFromToday(-1);
    fireEvent.change(editor.getByLabelText('Expiry date (optional)'), {
      target: { value: yesterday },
    });
    await user.click(editor.getByRole('button', { name: 'Save changes' }));
    await heading('Dishwasher coverage');
    const { palette, field } = await openSearch(user, 'Appliance warranty');
    expect(palette.queryByRole('option')).not.toBeInTheDocument();
    await user.clear(field);
    await user.type(field, 'Dishwasher coverage');
    expect(palette.getByRole('option')).toBeVisible();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('link', { name: 'Home' }));
    await heading('Life Overview');
    const attention = within(screen.getByRole('region', { name: 'Needs attention' }));
    await user.click(attention.getByRole('link', { name: /dishwasher coverage.*expired/i }));
    await heading('Dishwasher coverage');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete record' }),
    );
    await heading('Documents');
    const deleted = await openSearch(user, 'Dishwasher coverage');
    expect(deleted.palette.queryByRole('option')).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('link', { name: 'Home' }));
    await heading('Life Overview');
    expect(screen.queryByRole('link', { name: /dishwasher coverage/i })).not.toBeInTheDocument();
  });

  it('has no automatically detectable accessibility issues on a record and in its link picker', async () => {
    const { user } = renderAt('/assets');
    await user.click(await screen.findByRole('link', { name: /silver hatchback/i }));
    await heading('Silver hatchback');
    const options = { rules: { 'color-contrast': { enabled: false } } };
    expect((await axe.run(document.body, options)).violations.map(({ id }) => id)).toEqual([]);
    await user.click(links().getByRole('button', { name: 'Link records' }));
    const picker = await dialog('Link records');
    expect((await axe.run(picker, options)).violations.map(({ id }) => id)).toEqual([]);
  });

  it(
    'creates, masks, edits and searches for a secure note using its title and tags only',
    { timeout: 15_000 },
    async () => {
      const { user } = renderAt();
      await heading('Life Overview');
      await user.click(screen.getByRole('button', { name: 'Add secure note' }));
      const form = within(await dialog('Add secure note'));
      await user.type(form.getByLabelText('Name'), 'Travel checklist');
      await user.type(
        form.getByLabelText('Note content (optional)'),
        'Synthetic line one{Enter}Synthetic line two',
      );
      await user.type(form.getByLabelText('Category (optional)'), 'Travel');
      await user.type(form.getByLabelText('Tags'), 'packing, Packing');
      await user.click(form.getByRole('button', { name: 'Add secure note' }));
      await heading('Travel checklist');
      expect(screen.queryByText(/Synthetic line one/)).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Show note content' }));
      expect(screen.getByText(/Synthetic line one/)).toHaveTextContent('Synthetic line two');
      await user.click(screen.getByRole('button', { name: 'Copy note content' }));
      expect(await navigator.clipboard.readText()).toBe('Synthetic line one\nSynthetic line two');
      await user.click(screen.getByRole('button', { name: 'Hide note content' }));
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const editor = within(await dialog('Edit “Travel checklist”'));
      expect(editor.queryByLabelText('Note content (optional)')).not.toBeInTheDocument();
      await user.click(editor.getByRole('button', { name: 'Reveal note to edit' }));
      await user.type(
        editor.getByLabelText('Note content (optional)'),
        '{Enter}Synthetic line three',
      );
      await user.click(editor.getByRole('button', { name: 'Save changes' }));
      const { palette, field } = await openSearch(user, 'Synthetic line three');
      expect(palette.queryByRole('option')).not.toBeInTheDocument();
      await user.clear(field);
      await user.type(field, 'PaCkInG');
      expect(palette.getByRole('option', { name: /Travel checklist.*Secure note/ })).toBeVisible();
      expect(
        palette.getByRole('option').querySelector('[data-record-icon="secure-note"]'),
      ).not.toBeNull();
    },
  );

  it(
    'preserves a document’s tag, favourite and reminders when moving and names the links that will break',
    { timeout: 15_000 },
    async () => {
      const { user, router } = renderAt('/documents');
      await user.click(await screen.findByRole('link', { name: /vehicle registration/i }));
      await heading('Vehicle registration');
      const path = router.state.location.pathname;
      await user.click(screen.getByRole('button', { name: 'Edit' }));
      const editor = within(await dialog('Edit document'));
      await user.type(editor.getByLabelText('Tags (optional)'), 'renewal, Renewal');
      await user.click(editor.getByRole('button', { name: 'Save changes' }));
      await user.click(screen.getByRole('button', { name: 'Pin record' }));
      await user.click(reminders().getByRole('button', { name: 'Add reminder' }));
      const form = within(await dialog('Add reminder'));
      fireEvent.change(form.getByLabelText('Reminder date'), {
        target: { value: dateFromToday(10) },
      });
      await user.type(form.getByLabelText('Note (optional)'), 'Prepare renewal');
      await user.click(form.getByRole('button', { name: 'Save reminder' }));
      const before = recordService.snapshot();
      const document = before.records.find(({ name }) => name === 'Vehicle registration');
      if (!document) throw new Error('Missing registration fixture');
      expect(await recordService.moveRecord(document, 'unavailable-vault')).toMatchObject({
        ok: false,
      });
      expect(recordService.snapshot()).toBe(before);

      await user.click(screen.getByRole('button', { name: 'Move' }));
      const move = within(await dialog('Move “Vehicle registration”'));
      await user.click(move.getByRole('radio', { name: 'Family' }));
      expect(move.getByText('Silver hatchback')).toBeVisible();
      await user.click(move.getByRole('button', { name: 'Move item' }));
      expect(router.state.location.pathname).toBe(path);
      expect(await screen.findByText('Transport · Family')).toBeVisible();
      expect(screen.getByRole('button', { name: 'Pin record' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(screen.getByText('renewal', { exact: true })).toBeVisible();
      expect(reminders().getByText('Prepare renewal')).toBeVisible();
      expect(links().queryByRole('link')).not.toBeInTheDocument();
    },
  );

  it('retries a contextual link against the already-created record', async () => {
    const { user } = renderAt('/assets');
    await user.click(await screen.findByRole('link', { name: /silver hatchback/i }));
    await heading('Silver hatchback');
    const simulatedFailure = vi
      .spyOn(recordService, 'link')
      .mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    try {
      await user.click(links().getByRole('button', { name: 'Link records' }));
      const picker = within(await dialog('Link records'));
      await user.click(picker.getByRole('checkbox', { name: /email account/i }));
      await user.click(picker.getByRole('button', { name: 'New secure note' }));
      const form = within(await dialog('Create and link a secure note'));
      await user.type(form.getByLabelText('Name'), 'Vehicle notes');
      await user.click(form.getByRole('button', { name: 'Create and link' }));
      await user.click(await screen.findByRole('button', { name: 'Retry link' }));
      await user.click(picker.getByRole('button', { name: 'Link 1 record' }));
      expect(await links().findByRole('link', { name: 'Vehicle notes' })).toBeVisible();
      expect(links().getByRole('link', { name: 'Email account' })).toBeVisible();
      const items = await itemService.listItems();
      expect(items.ok && items.value.filter(({ name }) => name === 'Vehicle notes')).toHaveLength(
        1,
      );
    } finally {
      simulatedFailure.mockRestore();
    }
  });

  it('shows one Home review summary and clears review content on vault lock', async () => {
    const vaultId = sampleVaults[0]?.id;
    if (!vaultId) throw new Error('Missing synthetic vault');
    await itemService.saveItem({
      vaultId,
      name: 'Demo login',
      kind: 'single',
      notes: '',
      tags: [],
      fields: [
        { id: 'demo-field', label: 'Secret', value: 'short-demo', hidden: true, role: 'password' },
      ],
    });
    const { user, lock } = renderAt();
    await heading('Life Overview');
    const section = within(await screen.findByRole('region', { name: 'Password health' }));
    expect(section.getAllByRole('link')).toHaveLength(1);
    await user.click(section.getByRole('link', { name: 'Review passwords' }));
    await heading('Password review');
    expect(screen.getByText(/change it on the external service/i)).toBeVisible();
    expect(screen.getByRole('list', { name: 'Credentials to review' })).toBeVisible();
    act(lock);
    expect(screen.queryByRole('list', { name: 'Credentials to review' })).not.toBeInTheDocument();
  });

  it('captures an account template with optional slots and flags its explicit password field', async () => {
    const { user } = renderAt('/passwords');
    await heading('Passwords');
    await user.click(screen.getByRole('button', { name: 'Add credential' }));
    const form = within(await dialog('Add credential'));
    await user.selectOptions(form.getByLabelText('Template (optional)'), 'account');
    await user.type(form.getByLabelText('Name'), 'Demo utility login');
    await user.type(form.getByLabelText('Password (optional)'), 'test-short');
    expect(form.queryByRole('button', { name: 'Add field' })).not.toBeInTheDocument();
    await user.click(form.getByRole('button', { name: 'Customize fields' }));
    expect(form.getByRole('button', { name: 'Add field' })).toBeVisible();
    await user.click(form.getByRole('button', { name: 'Add item' }));
    await heading('Demo utility login');
    expect(screen.getByText('Short password')).toBeVisible();
    expect(screen.queryByText('test-short')).not.toBeInTheDocument();
    const items = await itemService.listItems();
    const saved = items.ok && items.value.find(({ name }) => name === 'Demo utility login');
    expect(saved).toMatchObject({
      template: 'account',
      fields: [{ role: 'password', hidden: true }],
    });
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const editor = within(await dialog('Edit “Demo utility login”'));
    expect(editor.getByLabelText('Username (optional)')).toHaveValue('');
    expect(editor.getByLabelText('Password (optional)')).toHaveValue('test-short');
    expect(editor.getByLabelText('Website (optional)')).toHaveValue('');
  });
});
