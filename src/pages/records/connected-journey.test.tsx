import * as React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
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

      await user.click(links().getByRole('button', { name: 'Link a record' }));
      await user.click(
        within(await dialog('Link a record')).getByRole('button', { name: 'New document' }),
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

      await user.click(links().getByRole('button', { name: 'Link a record' }));
      const picker = within(await dialog('Link a record'));
      await user.type(picker.getByLabelText('Find an existing record'), 'Email account');
      await user.click(picker.getByRole('button', { name: /email account.*credential/i }));
      await user.click(await links().findByRole('link', { name: 'Email account' }));
      await heading('Email account');
      expect(links().getByRole('link', { name: 'Weekend van' })).toBeVisible();

      const { palette } = await openSearch(user, 'Weekend van');
      await user.click(palette.getByRole('button', { name: 'Documents' }));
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
    await user.click(links().getByRole('button', { name: 'Link a record' }));
    await user.click(
      within(await dialog('Link a record')).getByRole('button', { name: 'New credential' }),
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
    await user.click(links().getByRole('button', { name: 'Link a record' }));
    const picker = await dialog('Link a record');
    expect((await axe.run(picker, options)).violations.map(({ id }) => id)).toEqual([]);
  });
});
