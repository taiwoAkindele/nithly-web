import * as React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { useSession } from '@/auth/session';
import {
  calendarDate,
  packetsPath,
  recordPath,
  toRecordRef,
  type RecordDraft,
} from '@/records/model';
import { recordService, resetRecordsPlaceholder } from '@/records/record-service';
import { routes } from '@/routes';
import { sampleVaults } from '@/sample/workspace';
import { itemService, resetItemsPlaceholder } from '@/vault/item-service';
import { resetVaultsPlaceholder } from '@/vault/vault-service';

const [personal, family] = sampleVaults;
if (!personal || !family) throw new Error('Preparation tests require two sample vaults');

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
const preview = () => within(screen.getByRole('region', { name: 'Packet preview' }));

const renderAt = (path: string) => {
  const user = userEvent.setup();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  let lock: () => void = () => undefined;
  const SessionControls = () => {
    const session = useSession();
    React.useEffect(() => {
      lock = session.lock;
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
  return { router, user, lock: () => lock() };
};

const save = async (draft: RecordDraft) => {
  const result = await recordService.saveRecord(draft);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const tomorrow = () => {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  return calendarDate(day);
};

beforeEach(() => {
  resetVaultsPlaceholder();
  resetItemsPlaceholder();
  resetRecordsPlaceholder();
});

describe('Preparation', () => {
  it(
    'saves a title-only draft, links a document in context, and combines the review and reminder on Home',
    { timeout: 15_000 },
    async () => {
      const { router, user, lock } = renderAt('/overview');
      await user.click(await screen.findByRole('button', { name: 'Prepare' }));
      await user.click(await screen.findByRole('menuitem', { name: 'New personal instruction' }));
      await heading('New personal instruction');
      expect(screen.queryByLabelText('Category (optional)')).not.toBeInTheDocument();
      await user.type(screen.getByLabelText('Title'), 'Household handover');
      await user.click(screen.getByRole('button', { name: 'Save instruction' }));
      await heading('Household handover');
      expect(screen.getByText('Draft')).toBeVisible();

      const instructionPath = router.state.location.pathname;
      await user.click(screen.getByRole('button', { name: 'Search all vaults' }));
      let palette = within(await screen.findByRole('dialog', { name: 'Search all vaults' }));
      await user.type(palette.getByRole('combobox'), 'Household handover');
      await user.click(await palette.findByRole('option', { name: /Household handover/ }));
      expect(router.state.location.pathname).toBe(instructionPath);

      const links = within(screen.getByRole('region', { name: 'Linked records' }));
      await user.click(links.getByRole('button', { name: 'Link records' }));
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'New document' }),
      );
      const documentForm = within(
        await screen.findByRole('dialog', { name: 'Create and link a document' }),
      );
      await user.type(documentForm.getByLabelText('Name'), 'Boiler manual');
      await user.click(documentForm.getByRole('button', { name: 'Create and link' }));
      await user.click(await links.findByRole('link', { name: 'Boiler manual' }));
      await heading('Boiler manual');
      await user.click(screen.getByRole('link', { name: 'Household handover' }));
      await heading('Household handover');

      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await user.type(
        screen.getByLabelText('Instructions (optional)'),
        'Open the utility cupboard.\nCheck the blue hydra valve.',
      );
      await user.type(screen.getByLabelText('Category (optional)'), 'Household');
      await user.type(screen.getByLabelText('Tags (optional)'), 'utilities, maintenance');
      const review = tomorrow();
      fireEvent.change(screen.getByLabelText('Review date (optional)'), {
        target: { value: review },
      });
      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      await heading('Household handover');
      expect(screen.queryByText('Draft')).not.toBeInTheDocument();
      expect(screen.getByText(/blue hydra valve/).textContent).toContain('\n');
      await user.click(screen.getByRole('button', { name: 'Pin record' }));
      await user.click(screen.getByRole('button', { name: 'Add reminder' }));
      const reminder = within(await screen.findByRole('dialog', { name: 'Add reminder' }));
      fireEvent.change(reminder.getByLabelText('Reminder date'), { target: { value: review } });
      await user.click(reminder.getByRole('button', { name: 'Save reminder' }));

      await act(async () => {
        await router.navigate('/overview');
      });
      const upcoming = within(await screen.findByRole('region', { name: 'Upcoming' }));
      expect(upcoming.getAllByRole('link', { name: /Household handover/ })).toHaveLength(1);
      expect(upcoming.getByText('Review due')).toBeVisible();
      expect(upcoming.getByText('Reminder set')).toBeVisible();
      expect(
        within(screen.getByRole('region', { name: 'Pinned' })).getByRole('link', {
          name: /Household handover/,
        }),
      ).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Search all vaults' }));
      palette = within(await screen.findByRole('dialog', { name: 'Search all vaults' }));
      await user.type(palette.getByRole('combobox'), 'blue hydra valve');
      expect(palette.queryByRole('option')).not.toBeInTheDocument();
      act(lock);
      expect(router.state.location.pathname).toBe('/unlock');
      expect(screen.queryByRole('dialog', { name: 'Search all vaults' })).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue('blue hydra valve')).not.toBeInTheDocument();
    },
  );

  it(
    'previews explicit selections, repairs a moved reference, and deletes only the packet',
    { timeout: 15_000 },
    async () => {
      const draft = await save({
        kind: 'instruction',
        name: 'Family checklist',
        content: '',
        vaultId: personal.id,
      });
      await itemService.saveItem({
        vaultId: personal.id,
        name: 'Spare codes',
        kind: 'group',
        template: 'secure-note',
        fields: [],
        tags: [],
        notes: '',
        noteBody: 'unindexed bakers code',
      });
      const { router, user } = renderAt(`${packetsPath}/new`);
      await heading('New emergency packet');
      await user.type(screen.getByLabelText('Packet name'), 'Household packet');
      await user.type(screen.getByLabelText('Purpose (optional)'), 'unindexed packet purpose');
      await user.click(preview().getByRole('button', { name: 'Add records' }));
      const available = within(screen.getByRole('list', { name: 'Available records' }));
      expect(available.queryByRole('button', { name: /Stripe test key/ })).not.toBeInTheDocument();
      await user.click(available.getByRole('button', { name: /Vehicle registration/ }));
      expect(preview().queryByText('Silver hatchback')).not.toBeInTheDocument();
      await user.click(available.getByRole('button', { name: /Family checklist.*Draft/ }));
      await user.click(available.getByRole('button', { name: /Email account/ }));
      await user.click(available.getByRole('button', { name: /Spare codes.*Secure note/ }));
      await user.click(available.getByRole('button', { name: /Oak Street property/ }));
      expect(preview().getByText('Draft')).toBeVisible();
      expect(preview().queryByText('unindexed bakers code')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Save packet' }));
      await heading('Household packet');
      expect(preview().getAllByRole('link')).toHaveLength(5);

      await user.click(screen.getByRole('button', { name: 'Search all vaults' }));
      const palette = within(await screen.findByRole('dialog', { name: 'Search all vaults' }));
      const search = palette.getByRole('combobox');
      await user.type(search, 'Household packet');
      expect(
        palette.getByRole('option', { name: /Household packet.*Emergency packet/ }),
      ).toBeVisible();
      await user.clear(search);
      await user.type(search, 'unindexed packet purpose');
      expect(palette.queryByRole('option')).not.toBeInTheDocument();
      await user.keyboard('{Escape}');

      await user.click(screen.getByRole('button', { name: 'Add reminder' }));
      const reminder = within(await screen.findByRole('dialog', { name: 'Add reminder' }));
      fireEvent.change(reminder.getByLabelText('Reminder date'), { target: { value: tomorrow() } });
      await user.click(reminder.getByRole('button', { name: 'Save reminder' }));
      const packetPath = router.state.location.pathname;
      await user.click(preview().getByRole('link', { name: 'Family checklist' }));
      await heading('Family checklist');
      await user.click(screen.getByRole('button', { name: 'Move' }));
      const move = within(await screen.findByRole('dialog', { name: 'Move “Family checklist”' }));
      await user.click(move.getByRole('radio', { name: 'Family' }));
      expect(move.getByText('Household packet')).toBeVisible();
      await user.click(move.getByRole('button', { name: 'Move item' }));
      await act(async () => {
        await router.navigate(packetPath);
      });
      await heading('Household packet');
      expect(preview().getByText('Unavailable record')).toBeVisible();
      expect(preview().queryByText('Family checklist')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Edit' }));
      await user.click(preview().getByRole('button', { name: 'Replace unavailable record 2' }));
      await user.click(screen.getByRole('button', { name: /Travel passport/ }));
      await user.click(preview().getByRole('button', { name: 'Remove Email account' }));
      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      await heading('Household packet');
      expect(preview().getAllByRole('link')).toHaveLength(4);
      expect(preview().getByRole('link', { name: 'Travel passport' })).toBeVisible();
      expect(preview().queryByText('Unavailable record')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Delete' }));
      await user.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Delete record',
        }),
      );
      await heading('Emergency packets');
      expect(recordService.snapshot().reminders).toHaveLength(0);
      expect(recordService.hasRecord({ ...draft, vaultId: family.id })).toBe(true);
      expect(
        recordService.snapshot().records.some(({ name }) => name === 'Vehicle registration'),
      ).toBe(true);
    },
  );

  it('validates membership and preserves unavailable slots through stale saves', async () => {
    const draft = await save({
      kind: 'instruction',
      name: 'Keys',
      content: 'Check the lockbox',
      vaultId: personal.id,
    });
    const member = { id: 'original', ref: toRecordRef(draft) };
    const packet = {
      kind: 'emergency-packet',
      vaultId: personal.id,
      name: 'Home kit',
      purpose: '',
      members: [member],
    } as const;
    const saved = await save(packet);
    const another = await save({ ...packet, name: 'Second kit', members: [] });
    await expect(
      recordService.saveRecord(
        { ...packet, members: [member, { ...member, id: 'duplicate' }] },
        saved.id,
      ),
    ).resolves.toMatchObject({ ok: false });
    await expect(
      recordService.saveRecord({ ...packet, members: [{ id: 'nested', ref: another }] }, saved.id),
    ).resolves.toMatchObject({ ok: false });
    await expect(recordService.moveRecord(saved, family.id)).resolves.toMatchObject({ ok: false });
    await recordService.moveRecord(draft, family.id);
    await expect(
      recordService.saveRecord(
        { ...packet, members: [{ id: 'outside', ref: { ...member.ref, vaultId: family.id } }] },
        saved.id,
      ),
    ).resolves.toMatchObject({ ok: false });
    await recordService.moveRecord({ ...draft, vaultId: family.id }, personal.id);
    await expect(recordService.saveRecord(packet, saved.id)).resolves.toMatchObject({
      ok: true,
      value: { members: [{ unavailable: true }] },
    });
    await expect(
      recordService.saveRecord({ ...packet, members: [{ ...member, id: 'reselected' }] }, saved.id),
    ).resolves.toMatchObject({ ok: true });
    await recordService.deleteRecord(draft);
    await expect(
      recordService.saveRecord({ ...packet, members: [{ ...member, id: 'reselected' }] }, saved.id),
    ).resolves.toMatchObject({ ok: true, value: { members: [{ unavailable: true }] } });
    expect(recordPath(saved)).toBe(`${packetsPath}/${saved.id}`);
  });
});
