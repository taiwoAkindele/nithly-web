import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoEmailCode } from '@/account/account-service';
import { directory, sampleCredentials } from '@/accounts/directory';
import { AppProviders } from '@/app-providers';
import type { Session } from '@/auth/session';
import { routes } from '@/routes';
import { ALEX_ACCOUNT_ID, CASEY_ACCOUNT_ID, sessionFor } from '@/test/accounts';

const profile = { name: 'Alex Morgan', email: 'alex@example.com' };

const renderAt = (path: string, session: Session = sessionFor()) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  render(
    <AppProviders initialSession={session}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user };
};

const heading = (name: RegExp) => screen.findByRole('heading', { level: 1, name });

/** The Account page row with this title. */
const row = (title: string) => {
  const label = screen.getAllByText(title).find((element) => element.closest('.flex-wrap'));
  const container = label?.closest('.flex-wrap');
  if (!(container instanceof HTMLElement)) throw new Error(`No setting row "${title}"`);
  return container;
};

const openDialog = async (
  user: ReturnType<typeof userEvent.setup>,
  rowTitle: string,
  button: string,
  dialogName: string,
) => {
  await user.click(within(row(rowTitle)).getByRole('button', { name: button }));
  return screen.findByRole('dialog', { name: dialogName });
};

/** Confirms with a passkey from the simulated prompt: Alex's own, unless another is named. */
const confirmWithPasskey = async (
  user: ReturnType<typeof userEvent.setup>,
  dialog: HTMLElement,
  account = /alex morgan/i,
) => {
  await user.click(within(dialog).getByRole('button', { name: /confirm with passkey/i }));
  const prompt = await screen.findByRole('dialog', { name: 'Simulated passkey prompt' });
  await user.click(within(prompt).getByRole('button', { name: account }));
};

afterEach(() => {
  vi.useRealTimers();
});

describe('account page', () => {
  it('saves a new name and shows it in the account menu', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findAllByText('Alex Morgan');

    const dialog = await openDialog(user, 'Alex Morgan', 'Edit', 'Edit profile');
    const name = within(dialog).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Alex Rivera');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('button', { name: /alex rivera, account menu/i })).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('changes the email only after a passkey check and a code', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findAllByText('Alex Morgan');

    const dialog = await openDialog(user, 'Alex Morgan', 'Edit', 'Edit profile');
    const email = within(dialog).getByLabelText('Email');
    await user.clear(email);
    await user.type(email, 'alex.new@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await confirmWithPasskey(user, dialog);
    const field = await within(dialog).findByLabelText('Code');
    await within(dialog).findByText(/demo inbox/i);
    const code = demoEmailCode(ALEX_ACCOUNT_ID) ?? '';
    await user.type(field, code === '000000' ? '111111' : '000000');
    await user.click(within(dialog).getByRole('button', { name: 'Change email' }));
    expect(await within(dialog).findByText(/code isn’t right/i)).toBeVisible();

    await user.clear(field);
    await user.type(field, code);
    await user.click(within(dialog).getByRole('button', { name: 'Change email' }));

    expect(await screen.findByText('alex.new@example.com · verified')).toBeInTheDocument();
    expect(directory.profile(ALEX_ACCOUNT_ID)?.email).toBe('alex.new@example.com');
    expect(directory.profile(CASEY_ACCOUNT_ID)?.email).toBe('casey@example.com');
  });

  it('refuses another account’s passkey for the check, without saying whose it is', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Master password');

    const dialog = await openDialog(user, 'Master password', 'Change', 'Change master password');
    await confirmWithPasskey(user, dialog, /casey rivera/i);
    expect(
      await within(dialog).findByText(/isn’t for the account you’re signed in to/i),
    ).toBeVisible();
    expect(within(dialog).queryByLabelText('Current master password')).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/casey/i)).not.toBeInTheDocument();
  });

  it('rejects a wrong current master password, then changes it and signs out other devices', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Signed-in devices');
    expect(within(row('Signed-in devices')).getByText('3 signed in')).toBeInTheDocument();

    const dialog = await openDialog(user, 'Master password', 'Change', 'Change master password');
    await confirmWithPasskey(user, dialog);

    const newPassword = 'sample new battery staple';
    await user.type(await within(dialog).findByLabelText('Current master password'), 'wrong');
    await user.type(within(dialog).getByLabelText('New master password'), newPassword);
    await user.type(within(dialog).getByLabelText('Type it again'), newPassword);
    await user.click(within(dialog).getByRole('button', { name: 'Change master password' }));
    expect(await within(dialog).findByText(/isn’t your current master password/i)).toBeVisible();

    // The form empties its fields after a failed attempt. user-event does not see
    // form.reset() in jsdom, so clear each field before typing again.
    const retype = async (label: string, value: string) => {
      const field = within(dialog).getByLabelText(label);
      await user.clear(field);
      await user.type(field, value);
    };
    await retype('Current master password', sampleCredentials[ALEX_ACCOUNT_ID].masterPassword);
    await retype('New master password', newPassword);
    await retype('Type it again', newPassword);
    await user.click(within(dialog).getByRole('button', { name: 'Change master password' }));

    expect(await within(row('Signed-in devices')).findByText('1 signed in')).toBeInTheDocument();
    // Casey's sign-ins and password are untouched.
    expect(directory.sessions(CASEY_ACCOUNT_ID)).toHaveLength(1);
    expect(directory.credentials(CASEY_ACCOUNT_ID)?.masterPassword).toBe(
      sampleCredentials[CASEY_ACCOUNT_ID].masterPassword,
    );
  });

  it('removes a passkey but never the last one, and adds a new one', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Passkeys');

    const dialog = await openDialog(user, 'Passkeys', 'Manage', 'Passkeys');
    await confirmWithPasskey(user, dialog);

    await user.click(await within(dialog).findByRole('button', { name: 'Remove Phone' }));
    await user.click(within(dialog).getByRole('button', { name: 'Remove passkey' }));
    expect(within(dialog).queryByText('Phone')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Remove This laptop' })).toBeDisabled();

    await user.click(within(dialog).getByRole('button', { name: 'Add a passkey' }));
    await user.type(within(dialog).getByLabelText('Passkey name'), 'Work laptop');
    await user.click(within(dialog).getByRole('button', { name: 'Create passkey' }));
    expect(await within(dialog).findByText('Work laptop')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(await within(row('Passkeys')).findByText('2 registered')).toBeInTheDocument();
  });

  it('signs out one device, then every other device after a confirmation and passkey check', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Signed-in devices');

    const dialog = await openDialog(user, 'Signed-in devices', 'Review', 'Signed-in devices');
    await user.click(within(dialog).getByRole('button', { name: 'Sign out Chrome on macOS' }));
    const confirmOne = within(dialog).getByRole('group', { name: 'Sign out Chrome on macOS?' });
    await user.click(within(confirmOne).getByRole('button', { name: 'Sign out device' }));
    expect(await within(dialog).findByText('Safari on iPhone')).toBeInTheDocument();
    expect(within(dialog).queryByText('Chrome on macOS')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Sign out all other devices' }));
    const confirm = within(dialog).getByRole('group', { name: 'Sign out all other devices?' });
    await confirmWithPasskey(user, confirm);
    await user.click(await within(dialog).findByRole('button', { name: 'Sign out other devices' }));
    expect((await screen.findAllByText('Signed out all other devices')).length).toBeGreaterThan(0);
    expect(within(dialog).queryByText('Safari on iPhone')).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: 'Sign out all other devices' }),
    ).toBeDisabled();
  });

  it('replaces the recovery kit after checking the new one was saved', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Recovery kit');

    const dialog = await openDialog(user, 'Recovery kit', 'Replace', 'Replace recovery kit');
    await confirmWithPasskey(user, dialog);
    await user.click(
      await within(dialog).findByRole('button', { name: 'Make a new recovery kit' }),
    );
    const newKey = (await within(dialog).findByText(/^SMPL(-[A-Z0-9]{4}){7}$/)).textContent ?? '';
    // Until the new kit is confirmed, the current one keeps working.
    expect(directory.credentials(ALEX_ACCOUNT_ID)?.recoveryKey).toBe(
      sampleCredentials[ALEX_ACCOUNT_ID].recoveryKey,
    );
    await user.click(within(dialog).getByRole('button', { name: 'I’ve saved it' }));
    await user.type(within(dialog).getByLabelText('Last group'), newKey.split('-').at(-1) ?? '');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    expect(await within(row('Recovery kit')).findByText(/confirmed today/i)).toBeInTheDocument();
    expect(directory.credentials(ALEX_ACCOUNT_ID)?.recoveryKey).toBe(newKey);
  });

  it('makes new recovery codes and shows each once', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Recovery codes');
    expect(within(row('Recovery codes')).getByText(/7 codes left/i)).toBeInTheDocument();

    const dialog = await openDialog(user, 'Recovery codes', 'Make new codes', 'Recovery codes');
    await confirmWithPasskey(user, dialog);
    await user.click(await within(dialog).findByRole('button', { name: 'Make new codes' }));
    expect(await within(dialog).findAllByText(/^SMPL-/)).toHaveLength(8);
    await user.click(within(dialog).getByRole('button', { name: 'I’ve saved them' }));

    expect(await within(row('Recovery codes')).findByText(/8 codes left/i)).toBeInTheDocument();
  });

  it('saves the lock time on the server', async () => {
    const { user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Lock after inactivity');

    const dialog = await openDialog(
      user,
      'Lock after inactivity',
      'Change',
      'Lock after inactivity',
    );
    await user.click(within(dialog).getByRole('radio', { name: '15 minutes' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('15 minutes, on every device')).toBeInTheDocument();
    expect(directory.settings(ALEX_ACCOUNT_ID)?.autoLockMinutes).toBe(15);
    expect(directory.settings(CASEY_ACCOUNT_ID)?.autoLockMinutes).toBe(5);
  });

  it('closes the account only after typing the email, then signs out', async () => {
    const { router, user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findAllByText('Close account');

    const dialog = await openDialog(user, 'Close account', 'Close account', 'Close your account');
    await confirmWithPasskey(user, dialog);
    await user.type(
      await within(dialog).findByLabelText(/type .* to confirm/i),
      'someone@example.com',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Close my account' }));
    expect(await within(dialog).findByText(/type your email exactly/i)).toBeVisible();

    const field = within(dialog).getByLabelText(/type .* to confirm/i);
    await user.clear(field);
    await user.type(field, profile.email);
    await user.click(within(dialog).getByRole('button', { name: 'Close my account' }));

    await heading(/sign in to nithly/i);
    expect(router.state.location.pathname).toBe('/signin');
    expect(screen.getByText('Your account is closed')).toBeInTheDocument();
    expect(directory.isActive(ALEX_ACCOUNT_ID)).toBe(false);
    expect(directory.isActive(CASEY_ACCOUNT_ID)).toBe(true);
  });

  it('has no automatically detectable accessibility violations', async () => {
    renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Security activity');
    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

describe('auto-lock', () => {
  it('locks after the saved time without activity', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    directory.update(ALEX_ACCOUNT_ID, (account) => ({
      ...account,
      settings: { ...account.settings, autoLockMinutes: 1 },
    }));
    renderAt('/overview');
    await heading(/^life overview$/i);

    // Let the saved time arrive from the placeholder service before the clock moves.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(65_000);
    });

    expect(await heading(/unlock your vault/i)).toBeInTheDocument();
    expect(screen.getAllByText(/locked after 1 minute without activity/i).length).toBeGreaterThan(
      0,
    );
  });
});

describe('account settings while locked', () => {
  it('offers only passkeys and signed-in devices', async () => {
    const { user } = renderAt('/unlock', sessionFor('locked'));
    await heading(/unlock your vault/i);
    await user.click(screen.getByRole('link', { name: 'Account settings' }));

    await heading(/account settings/i);
    expect(await screen.findByText('Passkeys')).toBeInTheDocument();
    expect(screen.getByText('Signed-in devices')).toBeInTheDocument();
    expect(screen.queryByText('Master password')).not.toBeInTheDocument();
    expect(screen.queryByText('Recovery kit')).not.toBeInTheDocument();

    const results = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('keeps the full Account page behind unlock', async () => {
    const { router } = renderAt('/account', sessionFor('locked'));
    await heading(/unlock your vault/i);
    expect(router.state.location.pathname).toBe('/unlock');
  });
});

describe('Account page, Step 3F', () => {
  it('groups settings and links to subscription management from Account', async () => {
    renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Security activity');
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titles).toEqual([
      'Profile',
      'Sign-in and devices',
      'Vault protection',
      'Security activity',
      'Preferences',
      'Plan and subscription',
      'Your data',
    ]);
    expect(screen.getByRole('link', { name: 'Manage plan' })).toHaveAttribute(
      'href',
      '/account/plan',
    );
    expect(screen.getByText('Sample activity. Not an audit log.')).toBeVisible();
  });

  it('records failed unlocks in the account’s own activity, without what was typed', async () => {
    const { user } = renderAt('/unlock', sessionFor('locked'));
    await heading(/unlock your vault/i);
    await user.type(screen.getByLabelText('Master password'), 'sample wrong guess');
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    await screen.findByText(/isn’t right/i);

    const labels = directory.events(ALEX_ACCOUNT_ID).map(({ label }) => label);
    expect(labels[0]).toBe('Unlock failed');
    expect(JSON.stringify(directory.events(ALEX_ACCOUNT_ID))).not.toContain('wrong guess');
    expect(directory.events(CASEY_ACCOUNT_ID).map(({ label }) => label)).not.toContain(
      'Unlock failed',
    );
  });

  it('signs this tab out when its session ends, and leaves other sign-ins alone', async () => {
    const other = sessionFor('unlocked');
    const { router, user } = renderAt('/account');
    await heading(/^account$/i);
    await screen.findByText('Signed-in devices');

    const dialog = await openDialog(user, 'Signed-in devices', 'Review', 'Signed-in devices');
    await user.click(within(dialog).getByRole('button', { name: 'Simulate this session ending' }));

    await heading(/sign in to nithly/i);
    expect(router.state.location.pathname).toBe('/signin');
    expect(screen.getByText('You were signed out')).toBeVisible();
    expect(directory.sessionActive(ALEX_ACCOUNT_ID, other.sessionId)).toBe(true);
  });
});

describe('export', () => {
  it('prepares a counts-only manifest of the chosen vaults, and can be cancelled', async () => {
    const { user } = renderAt('/account/export');
    await heading(/export your data/i);
    // The heading also renders while vaults load; the notice comes with the ready form.
    expect(await screen.findByText(/this demo file is not encrypted/i)).toBeVisible();

    await user.click(await screen.findByRole('button', { name: 'Review' }));
    expect(await screen.findByText(/information others shared with you/i)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Prepare export' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Prepare export' })).toBeVisible();
    expect(directory.events(ALEX_ACCOUNT_ID)[0]?.label).not.toBe('Export prepared');

    await user.click(screen.getByRole('button', { name: 'Prepare export' }));
    expect(
      await screen.findByRole('heading', { name: 'Your export is ready' }, { timeout: 3_000 }),
    ).toBeVisible();
    expect(directory.events(ALEX_ACCOUNT_ID)[0]?.label).toBe('Export prepared');
  });

  it('offers Retry when preparation fails', async () => {
    const { failNextExport } = await import('./ExportPage');
    failNextExport(true);
    const { user } = renderAt('/account/export');
    await user.click(await screen.findByRole('button', { name: 'Review' }));
    await user.click(screen.getByRole('button', { name: 'Prepare export' }));
    expect(
      await screen.findByRole('heading', { name: /couldn’t be prepared/i }, { timeout: 3_000 }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByRole('heading', { name: 'Your export is ready' }, { timeout: 3_000 }),
    ).toBeVisible();
  });
});
