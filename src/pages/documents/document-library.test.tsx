import * as React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import axe from 'axe-core';
import { beforeEach, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app-providers';
import { useSession } from '@/auth/session';
import { recordPath, type DocumentRecord } from '@/records/model';
import { recordService, resetRecordsPlaceholder } from '@/records/record-service';
import { routes } from '@/routes';
import { sampleVaults } from '@/sample/workspace';
import { resetItemsPlaceholder } from '@/vault/item-service';
import { resetVaultsPlaceholder } from '@/vault/vault-service';

const defaultVault = sampleVaults[0];
if (!defaultVault) throw new Error('Missing synthetic vault');
const vaultId = defaultVault.id;
const header = (name: string) => screen.findByRole('heading', { level: 1, name });
const panel = () => within(screen.getByRole('region', { name: 'Digital attachments' }));
const selection = () => within(screen.getByRole('list', { name: 'Selected files' }));
const pdf = (name: string) =>
  new File(['fixture'], name, { type: 'application/pdf', lastModified: 0 });

const renderAt = (path: string) => {
  const user = userEvent.setup({ applyAccept: false });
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

const createDocument = async (name: string): Promise<DocumentRecord> => {
  const saved = await recordService.saveRecord({
    kind: 'document',
    vaultId,
    name,
    category: 'Insurance',
  });
  if (!saved.ok || saved.value.kind !== 'document')
    throw new Error('Couldn’t make a sample document');
  return saved.value;
};

beforeEach(() => {
  resetVaultsPlaceholder();
  resetItemsPlaceholder();
  resetRecordsPlaceholder();
});

it(
  'saves a physical-only document, optional issue information and a searchable title',
  { timeout: 15_000 },
  async () => {
    const { user } = renderAt('/documents');
    await user.click(await screen.findByRole('button', { name: 'Add document' }));
    const form = within(await screen.findByRole('dialog', { name: 'Add document' }));
    await user.type(form.getByLabelText('Name'), 'University Certificate');
    await user.type(form.getByLabelText('Physical location (optional)'), 'Bedroom drawer');
    await user.click(form.getByText('Additional details'));
    await user.type(form.getByLabelText('Reference number (optional)'), 'EDU-DEMO-42');
    fireEvent.change(form.getByLabelText('Issue date (optional)'), {
      target: { value: '2020-06-12' },
    });
    await user.click(form.getByRole('button', { name: 'Add document' }));
    await header('University Certificate');
    expect(screen.getByText('Bedroom drawer')).toBeVisible();
    expect(screen.getByText('EDU-DEMO-42')).toBeVisible();
    expect(await screen.findByText('This document has no digital attachments yet.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Search all vaults' }));
    const search = within(await screen.findByRole('dialog', { name: 'Search all vaults' }));
    const query = search.getByRole('combobox');
    await user.type(query, 'EDU-DEMO-42');
    expect(search.queryByRole('option')).not.toBeInTheDocument();
    await user.clear(query);
    await user.type(query, 'University Certificate');
    expect(search.getByRole('group', { name: 'Personal' })).toBeVisible();
    expect(search.getByRole('option', { name: /University Certificate/ })).toBeVisible();
  },
);

it(
  'creates individual documents and preserves successful files while a transient failure is retried',
  { timeout: 15_000 },
  async () => {
    const { user } = renderAt('/documents/from-files');
    await header('Create documents from files');
    await user.click(await screen.findByRole('button', { name: 'Use sample files' }));
    await user.type(screen.getByLabelText('Common category (optional)'), 'Household');
    const title = selection().getByRole('textbox', { name: /Document title for Sample insurance/ });
    expect(title).toHaveValue('Sample insurance certificate');
    await user.clear(title);
    await user.type(title, 'Insurance 2026');
    const category = selection().getByRole('textbox', {
      name: /Category for Sample supporting receipt/,
    });
    await user.clear(category);
    await user.type(category, 'Receipts');
    await user.upload(
      screen.getByLabelText('Choose files'),
      new File(['x'], 'unsupported.html', { type: 'text/html' }),
    );
    expect(selection().getByText(/This file type isn’t supported/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Create 3 documents' }));
    expect(selection().getAllByRole('progressbar')).toHaveLength(3);
    const retry = await selection().findByRole(
      'button',
      { name: /Retry Sample notes/ },
      { timeout: 4000 },
    );
    expect(
      recordService.snapshot().records.some(({ name }) => name === 'Sample notes (retry example)'),
    ).toBe(false);
    await user.click(retry);
    expect(
      await screen.findByText('4 of 4 processed · 3 successful', {}, { timeout: 5000 }),
    ).toBeVisible();
    expect(selection().getAllByRole('link', { name: 'Open document' })).toHaveLength(3);
    expect(recordService.snapshot().records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Insurance 2026', category: 'Household' }),
        expect.objectContaining({ name: 'Sample supporting receipt', category: 'Receipts' }),
      ]),
    );
  },
);

it(
  'manages attachments, preview and version history on one related document',
  { timeout: 20_000 },
  async () => {
    const document = await createDocument('Renewal insurance copy');
    const source = recordService.snapshot().records.find(({ name }) => name === 'Silver hatchback');
    if (!source) throw new Error('Missing asset');
    await recordService.link(source, document);
    const packet = await recordService.saveRecord({
      kind: 'emergency-packet',
      vaultId,
      name: 'Vehicle checklist',
      purpose: '',
      members: [{ id: 'insurance', ref: document }],
    });
    if (!packet.ok) throw new Error('Missing packet');
    const { user, router } = renderAt(recordPath(source));
    await user.click(await screen.findByRole('link', { name: document.name }));
    await header(document.name);
    await user.click(await screen.findByRole('button', { name: 'Add files' }));
    const choose = await screen.findByLabelText('Choose files');
    await user.upload(choose, [
      pdf('policy.pdf'),
      pdf('receipt.pdf'),
      new File(['fixture'], 'letter.docx'),
    ]);
    await user.upload(choose, pdf('receipt.pdf'));
    expect(selection().getAllByText(/same name, size and modified date/)).toHaveLength(2);
    const duplicate = selection().getAllByRole('button', {
      name: 'Remove receipt.pdf from selection',
    })[1];
    if (!duplicate) throw new Error('Missing duplicate row');
    await user.click(duplicate);
    await user.click(panel().getByRole('button', { name: 'Upload 3 files' }));
    expect(
      await panel().findByText('3 of 3 processed · 3 successful', {}, { timeout: 5000 }),
    ).toBeVisible();
    await user.click(panel().getByRole('button', { name: 'Close editor' }));
    await user.click(panel().getByRole('button', { name: 'Preview letter.docx' }));
    const office = within(await screen.findByRole('dialog', { name: 'letter.docx' }));
    expect(await office.findByText('Preview unavailable for this format')).toBeVisible();
    expect(office.getByRole('button', { name: 'Download sample' })).toBeEnabled();
    await user.keyboard('{Escape}');
    await user.click(panel().getByRole('button', { name: 'Actions for receipt.pdf' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Make primary' }));
    const rows = within(panel().getByRole('list', { name: 'Document attachments' }));
    expect(rows.getAllByRole('listitem')[0]).toHaveTextContent(/receipt\.pdf.*Primary/);
    await user.click(panel().getByRole('button', { name: 'Actions for receipt.pdf' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    await user.clear(panel().getByLabelText('Display name'));
    await user.type(panel().getByLabelText('Display name'), 'Supporting receipt');
    await user.click(panel().getByRole('button', { name: 'Save attachment name' }));
    await user.click(panel().getByRole('button', { name: 'Actions for Supporting receipt' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Replace' }));
    await user.upload(
      await screen.findByLabelText('Choose replacement file'),
      new File(['x'], 'renewed.txt', { type: 'text/plain' }),
    );
    await user.click(panel().getByRole('button', { name: 'Replace attachment' }));
    expect(await panel().findByText('TXT · 1 B · Version 2', {}, { timeout: 4000 })).toBeVisible();
    expect(router.state.location.pathname).toBe(recordPath(document));
    await user.click(panel().getByRole('button', { name: 'Preview primary' }));
    const preview = within(await screen.findByRole('dialog', { name: 'Supporting receipt' }));
    expect(await preview.findByText(/This specimen contains fabricated information/)).toBeVisible();
    expect(preview.getByLabelText('Version history')).toHaveDisplayValue(/Version 2.*current/);
    expect(preview.getByRole('option', { name: /Version 1/ })).toBeVisible();
    expect(
      (
        await axe.run(preview.getByRole('heading').closest('[role="dialog"]') as HTMLElement, {
          rules: { 'color-contrast': { enabled: false } },
        })
      ).violations,
    ).toEqual([]);
    await user.keyboard('{Escape}');
    await user.click(panel().getByRole('button', { name: 'Actions for policy.pdf' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Remove attachment',
      }),
    );
    expect(panel().queryByRole('button', { name: 'Preview policy.pdf' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Silver hatchback' })).toBeVisible();
    await act(async () => {
      await router.navigate(recordPath(packet.value));
    });
    await header('Vehicle checklist');
    await user.click(screen.getByRole('link', { name: document.name }));
    expect(await screen.findByRole('button', { name: 'Preview Supporting receipt' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const confirm = within(await screen.findByRole('alertdialog'));
    expect(confirm.getByText(/removes 2 attachments and all retained versions/)).toBeVisible();
    await user.click(confirm.getByRole('button', { name: 'Delete record' }));
    await header('Documents');
    await act(async () => {
      await router.navigate(recordPath(packet.value));
    });
    expect(await screen.findByText('Unavailable record')).toBeVisible();
  },
);

it(
  'revokes a protected preview and cancels pending uploads on lock',
  { timeout: 15_000 },
  async () => {
    const document = await createDocument('Lock fixture');
    const descriptors = [
      Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
      Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    ];
    const createUrl = vi.fn(() => 'blob:controlled-preview');
    const revokeUrl = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createUrl });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeUrl });
    try {
      const { user, lock } = renderAt(recordPath(document));
      await user.click(await screen.findByRole('button', { name: 'Add files' }));
      await user.upload(
        await screen.findByLabelText('Choose files'),
        pdf('sample-certificate.pdf'),
      );
      await user.click(panel().getByRole('button', { name: 'Upload 1 file' }));
      await panel().findByText('1 of 1 processed · 1 successful', {}, { timeout: 4000 });
      await user.upload(screen.getByLabelText('Choose files'), pdf('pending.pdf'));
      await user.click(panel().getByRole('button', { name: 'Upload 1 file' }));
      await user.click(panel().getByRole('button', { name: 'Preview primary' }));
      expect(await screen.findByRole('img', { name: 'Synthetic sample document' })).toHaveAttribute(
        'src',
        'blob:controlled-preview',
      );
      act(lock);
      await header('Unlock your vault');
      expect(revokeUrl).toHaveBeenCalledWith('blob:controlled-preview');
      expect(screen.queryByText('pending.pdf')).not.toBeInTheDocument();
      expect(
        screen.queryByRole('img', { name: 'Synthetic sample document' }),
      ).not.toBeInTheDocument();
    } finally {
      for (const [index, key] of ['createObjectURL', 'revokeObjectURL'].entries()) {
        const descriptor = descriptors[index];
        if (descriptor) Object.defineProperty(URL, key, descriptor);
        else Reflect.deleteProperty(URL, key);
      }
    }
  },
);
