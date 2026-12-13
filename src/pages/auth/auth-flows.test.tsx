import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { directory, sampleCredentials } from '@/accounts/directory';
import { AppProviders } from '@/app-providers';
import { RESEND_COOLDOWN_MS, setAuthClock } from '@/auth/auth-service';
import { failNextPasskeyPrompt } from '@/auth/passkey-prompt';
import type { Session } from '@/auth/session';
import { routes } from '@/routes';
import { ALEX_ACCOUNT_ID, CASEY_ACCOUNT_ID, sessionFor, workspaceOf } from '@/test/accounts';

const alex = sampleCredentials[ALEX_ACCOUNT_ID];
const casey = sampleCredentials[CASEY_ACCOUNT_ID];

const renderAt = (path: string, initialSession?: Session) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  render(
    <AppProviders {...(initialSession ? { initialSession } : {})}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, user };
};

const heading = (name: RegExp) => screen.findByRole('heading', { level: 1, name });

/** Picks a passkey in the simulated passkey prompt. */
const choosePasskey = async (user: ReturnType<typeof userEvent.setup>, account: RegExp) => {
  const prompt = await screen.findByRole('dialog', { name: 'Simulated passkey prompt' });
  await user.click(within(prompt).getByRole('button', { name: account }));
};

const expectNoAxeViolations = async () => {
  const results = await axe.run(document.body, {
    // jsdom has no layout or computed colours; contrast is checked in the browser.
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
};

describe('route guards', () => {
  it('sends a signed-out visitor to sign in', async () => {
    const { router } = renderAt('/overview');
    await heading(/sign in to nithly/i);
    expect(router.state.location.pathname).toBe('/signin');
  });

  it('sends a signed-in but locked account to unlock', async () => {
    const { router } = renderAt('/overview', sessionFor('locked'));
    await heading(/unlock your vault/i);
    expect(router.state.location.pathname).toBe('/unlock');
  });

  it('jumps back to the start of sign-up when a later step is opened directly', async () => {
    const { router } = renderAt('/signup/master-password');
    await heading(/create your nithly account/i);
    expect(router.state.location.pathname).toBe('/signup');
  });

  it('sends old recipient links to Shared with me', async () => {
    const { router } = renderAt('/received', sessionFor());
    await heading(/^shared with me$/i);
    expect(router.state.location.pathname).toBe('/people/shared-with-me');
  });
});

describe('sign up', () => {
  it('resumes setup after re-verification and creates the account only when the kit is confirmed', async () => {
    const { router, user } = renderAt('/signup');
    let now = Date.now();
    setAuthClock(() => now);
    const locations: string[] = [];
    router.subscribe(({ location }) => {
      locations.push(`${location.pathname}${location.search}${location.hash}`);
    });

    await heading(/create your nithly account/i);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Enter your name.')).toBeInTheDocument();
    expect(screen.getByText(/enter an email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Your name')).toHaveFocus();

    await user.type(screen.getByLabelText('Your name'), 'Jordan Lee');
    await user.type(screen.getByLabelText('Email'), 'jordan@example.com');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/check your email/i);
    const inbox = screen.getByText(/demo inbox/i).closest('div');
    const code = inbox?.textContent?.match(/\d{6}/)?.[0];
    if (!code) throw new Error('No code in the demo inbox');
    await user.type(screen.getByLabelText('Code'), code === '000000' ? '000001' : '000000');
    await user.click(screen.getByRole('button', { name: 'Verify email' }));
    expect(await screen.findByText(/that code isn’t right/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Code'));
    await user.type(screen.getByLabelText('Code'), code);
    await user.click(screen.getByRole('button', { name: 'Verify email' }));

    await heading(/create a passkey/i);
    await user.click(screen.getByRole('button', { name: 'Create passkey' }));

    await heading(/choose your master password/i);
    await user.type(screen.getByLabelText('Master password'), 'correct horse battery staple');
    await user.type(screen.getByLabelText('Type it again'), 'correct horse battery staple');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/only accepts sample passwords/i)).toBeInTheDocument();

    const password = 'sample jordan meadow kite';
    await user.clear(screen.getByLabelText('Master password'));
    await user.clear(screen.getByLabelText('Type it again'));
    await user.type(screen.getByLabelText('Master password'), password);
    await user.type(screen.getByLabelText('Type it again'), password);
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/save your recovery kit/i);
    const recoveryKey = screen.getByText(/^SMPL(-[A-Z0-9]{4}){7}$/).textContent ?? '';
    expect(directory.accountForEmail('jordan@example.com')).toBeUndefined();

    await user.click(screen.getByRole('link', { name: 'Sign in' }));
    await heading(/sign in to nithly/i);
    await user.click(screen.getByRole('link', { name: 'Create account' }));
    await heading(/create your nithly account/i);
    now += RESEND_COOLDOWN_MS;
    await user.type(screen.getByLabelText('Your name'), 'Jordan Lee');
    await user.type(screen.getByLabelText('Email'), 'jordan@example.com');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await heading(/check your email/i);
    const resumedInbox = screen.getByText(/demo inbox/i).closest('div');
    const resumedCode = resumedInbox?.textContent?.match(/\d{6}/)?.[0];
    if (!resumedCode) throw new Error('No code in the demo inbox');
    await user.type(screen.getByLabelText('Code'), resumedCode);
    await user.click(screen.getByRole('button', { name: 'Verify email' }));
    await heading(/save your recovery kit/i);
    expect(screen.getByText(recoveryKey)).toBeVisible();
    expect(directory.accountForEmail('jordan@example.com')).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'I’ve saved it' }));

    await heading(/check your recovery kit/i);
    await user.type(screen.getByLabelText('Last group'), 'WRONG');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/doesn’t match your recovery key/i)).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Last group'));
    await user.type(screen.getByLabelText('Last group'), recoveryKey.split('-').at(-1) ?? '');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await heading(/you’re all set/i);
    const accountId = directory.accountForEmail('jordan@example.com');
    if (!accountId) throw new Error('Registration did not create an account');
    expect(accountId).toMatch(/^acct-/);
    expect(accountId).not.toContain('jordan');
    await user.click(screen.getByRole('button', { name: 'Open Nithly' }));

    await heading(/welcome to nithly, jordan/i);
    expect(router.state.location.pathname).toBe('/welcome');
    expect(screen.getByText(/adding a trusted person shares nothing/i)).toBeVisible();
    await expectNoAxeViolations();
    await user.click(screen.getByRole('link', { name: 'Skip for now' }));

    await heading(/^life overview$/i);
    expect(router.state.location.pathname).toBe('/overview');
    expect(screen.getByText('Good to see you, Jordan.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /jordan lee, account menu/i })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(password);

    // A new account is offered a few first steps, and can hide them for good.
    const gettingStarted = screen.getByRole('region', { name: 'Get started' });
    expect(
      within(gettingStarted).getByRole('link', { name: /add a second passkey/i }),
    ).toBeVisible();
    await user.click(within(gettingStarted).getByRole('button', { name: 'Hide' }));
    expect(screen.queryByRole('region', { name: 'Get started' })).not.toBeInTheDocument();
    expect(directory.settings(accountId)?.gettingStarted).toBe('dismissed');

    const alexBefore = workspaceOf(ALEX_ACCOUNT_ID).records.snapshot();
    const caseyBefore = workspaceOf(CASEY_ACCOUNT_ID).records.snapshot();
    expect(workspaceOf(accountId).records.snapshot().records).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Add asset' }));
    const firstAsset = within(await screen.findByRole('dialog', { name: 'Add asset' }));
    expect(firstAsset.getByLabelText('Vault')).toHaveDisplayValue('Personal');
    await user.type(firstAsset.getByLabelText('Name'), 'Sample first asset');
    await user.click(firstAsset.getByRole('button', { name: 'Add asset' }));
    await heading(/^sample first asset$/i);
    expect(
      workspaceOf(accountId)
        .records.snapshot()
        .records.map(({ name }) => name),
    ).toEqual(['Sample first asset']);
    expect(workspaceOf(ALEX_ACCOUNT_ID).records.snapshot()).toEqual(alexBefore);
    expect(workspaceOf(CASEY_ACCOUNT_ID).records.snapshot()).toEqual(caseyBefore);

    for (const location of locations) {
      expect(location).not.toMatch(/@|example|jordan|SMPL/i);
      expect(location).not.toMatch(/(?:^|[/=?&#])\d{6}(?:$|[/&#])/);
    }
  }, 20_000);

  it('answers an address that already has an account the same way, without a code', async () => {
    const { user } = renderAt('/signup');
    await heading(/create your nithly account/i);
    await user.type(screen.getByLabelText('Your name'), 'Someone');
    await user.type(screen.getByLabelText('Email'), 'casey@example.com');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/check your email/i);
    expect(screen.getByText(/if the address can be used/i)).toBeInTheDocument();
    expect(screen.getByText(/already has one/i)).toBeInTheDocument();
    expect(screen.getByText(/demo inbox/i).closest('div')?.textContent).not.toMatch(/\d{6}/);
  });
});

describe('sign in', () => {
  it('signs in to the account whose passkey was chosen, unlocks, locks and signs out', async () => {
    const { router, user } = renderAt('/signin');

    await heading(/sign in to nithly/i);
    await user.click(screen.getByRole('button', { name: /sign in with a passkey/i }));
    await choosePasskey(user, /casey rivera/i);

    await heading(/unlock your vault/i);
    expect(screen.getByText('casey@example.com')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText('Enter your master password.')).toBeInTheDocument();

    // Another account's master password never unlocks this one.
    await user.type(screen.getByLabelText('Master password'), alex.masterPassword);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText(/master password isn’t right/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Master password'));
    await user.type(screen.getByLabelText('Master password'), casey.masterPassword);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    await heading(/^life overview$/i);
    expect(screen.getByRole('button', { name: /casey rivera, account menu/i })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Lock' }));
    await heading(/unlock your vault/i);
    expect(screen.getByLabelText('Master password')).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await heading(/sign in to nithly/i);
    expect(router.state.location.pathname).toBe('/signin');
    expect(
      directory.sessions(CASEY_ACCOUNT_ID).some(({ device }) => device === 'This browser'),
    ).toBe(false);
  });

  it('reports a cancelled or unsupported passkey prompt', async () => {
    const { user } = renderAt('/signin');
    await heading(/sign in to nithly/i);

    await user.click(screen.getByRole('button', { name: /sign in with a passkey/i }));
    const prompt = await screen.findByRole('dialog', { name: 'Simulated passkey prompt' });
    await user.click(within(prompt).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText(/didn’t finish the passkey step/i)).toBeInTheDocument();

    failNextPasskeyPrompt('unsupported');
    await user.click(screen.getByRole('button', { name: /sign in with a passkey/i }));
    expect(await screen.findByText(/this device can’t use passkeys/i)).toBeInTheDocument();
  });

  it('signs in with one of the account’s own single-use recovery codes', async () => {
    const { router, user } = renderAt('/signin/help');

    await heading(/can’t sign in/i);
    await user.click(screen.getByRole('button', { name: /use a recovery code/i }));

    await heading(/use a recovery code/i);
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    // Casey's code is not Alex's, and Alex's first code was already used.
    for (const code of [casey.recoveryCodes[1], alex.recoveryCodes[0]]) {
      await user.clear(screen.getByLabelText('Recovery code'));
      await user.type(screen.getByLabelText('Recovery code'), code);
      await user.click(screen.getByRole('button', { name: 'Sign in' }));
      expect(await screen.findByText(/recovery code don’t match/i)).toBeInTheDocument();
    }

    await user.clear(screen.getByLabelText('Recovery code'));
    await user.type(screen.getByLabelText('Recovery code'), alex.recoveryCodes[1].toLowerCase());
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await heading(/add a passkey on this device/i);
    expect(screen.getByText(/you have 6 left/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip for now' }));

    await heading(/unlock your vault/i);
    expect(router.state.location.pathname).toBe('/unlock');
    expect(
      directory
        .credentials(ALEX_ACCOUNT_ID)
        ?.recoveryCodes.find(({ code }) => code === alex.recoveryCodes[1])?.used,
    ).toBe(true);
  });
});

describe('forgot master password', () => {
  it('needs this account’s kit, and changes nothing until the new kit is confirmed', async () => {
    const { router, user } = renderAt('/unlock', sessionFor('locked'));

    await heading(/unlock your vault/i);
    await user.click(screen.getByRole('link', { name: 'Forgot master password?' }));

    await heading(/forgot your master password/i);
    await user.type(screen.getByLabelText('Recovery key'), casey.recoveryKey);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/check each group/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Recovery key'));
    await user.type(screen.getByLabelText('Recovery key'), alex.recoveryKey.toLowerCase());
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/choose a new master password/i);
    const password = 'sample new lantern path';
    await user.type(screen.getByLabelText('New master password'), password);
    await user.type(screen.getByLabelText('Type it again'), password);
    await user.click(screen.getByRole('button', { name: 'Save new master password' }));

    await heading(/save your new recovery kit/i);
    const newKey = screen.getByText(/^SMPL(-[A-Z0-9]{4}){7}$/).textContent ?? '';
    // Before the commit point, the old password and kit still work.
    expect(directory.credentials(ALEX_ACCOUNT_ID)).toMatchObject({
      masterPassword: alex.masterPassword,
      recoveryKey: alex.recoveryKey,
    });
    await user.click(screen.getByRole('button', { name: 'I’ve saved it' }));

    await heading(/check your new recovery kit/i);
    await user.type(screen.getByLabelText('Last group'), newKey.split('-').at(-1) ?? '');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await heading(/^life overview$/i);
    expect(router.state.location.pathname).toBe('/overview');
    expect(directory.credentials(ALEX_ACCOUNT_ID)).toMatchObject({
      masterPassword: password,
      recoveryKey: newKey,
    });
    // Casey's account is untouched.
    expect(directory.credentials(CASEY_ACCOUNT_ID)).toMatchObject({
      masterPassword: casey.masterPassword,
      recoveryKey: casey.recoveryKey,
    });
  });
});

describe('interrupted and lost recovery', () => {
  it('starts an expired recovery again, saying nothing changed', async () => {
    let now = Date.now();
    setAuthClock(() => now);
    const { router, user } = renderAt('/unlock/recover', sessionFor('locked'));

    await heading(/forgot your master password/i);
    await user.type(screen.getByLabelText('Recovery key'), alex.recoveryKey);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await heading(/choose a new master password/i);
    const password = 'sample late lantern path';
    await user.type(screen.getByLabelText('New master password'), password);
    await user.type(screen.getByLabelText('Type it again'), password);
    await user.click(screen.getByRole('button', { name: 'Save new master password' }));
    await heading(/save your new recovery kit/i);
    const newKey = screen.getByText(/^SMPL(-[A-Z0-9]{4}){7}$/).textContent ?? '';
    await user.click(screen.getByRole('button', { name: 'I’ve saved it' }));
    await heading(/check your new recovery kit/i);

    now += 31 * 60_000;
    await user.type(screen.getByLabelText('Last group'), newKey.split('-').at(-1) ?? '');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await heading(/forgot your master password/i);
    expect(router.state.location.pathname).toBe('/unlock/recover');
    expect(screen.getByText(/your master password and kit haven’t changed/i)).toBeVisible();
    expect(directory.credentials(ALEX_ACCOUNT_ID)).toMatchObject({
      masterPassword: alex.masterPassword,
      recoveryKey: alex.recoveryKey,
    });
  });

  it('is plain that a lost kit means the vault cannot be recovered, with no way around it', async () => {
    const { user } = renderAt('/unlock/recover', sessionFor('locked'));
    await heading(/forgot your master password/i);
    await user.click(screen.getByRole('link', { name: 'I can’t find my recovery kit' }));

    await heading(/can’t find your recovery kit/i);
    expect(screen.getByText(/nithly can’t open your vault for you/i)).toBeVisible();
    expect(screen.getByText(/can’t be recovered, by you or by nithly/i)).toBeVisible();
    expect(screen.queryByRole('button', { name: /reset|email/i })).not.toBeInTheDocument();
    await expectNoAxeViolations();
  });

  it('explains losing every passkey and code without offering email sign-in', async () => {
    const { user } = renderAt('/signin/help');
    await heading(/can’t sign in/i);
    await user.click(screen.getByText('I’ve lost every passkey and recovery code'));
    expect(screen.getByText(/can’t restore sign-in by email or through support/i)).toBeVisible();
    expect(screen.queryByRole('textbox', { name: /email/i })).not.toBeInTheDocument();
    await expectNoAxeViolations();
  });
});

describe('accessibility', () => {
  it.each([
    ['/signin', false, /sign in to nithly/i],
    ['/signin/help', false, /can’t sign in/i],
    ['/signin/recovery-code', false, /use a recovery code/i],
    ['/signup', false, /create your nithly account/i],
    ['/unlock', true, /unlock your vault/i],
    ['/unlock/recover', true, /forgot your master password/i],
  ] as const)('%s has no automatically detectable violations', async (path, locked, name) => {
    renderAt(path, locked ? sessionFor('locked') : undefined);
    await heading(name);
    await expectNoAxeViolations();
  });

  it('the simulated passkey prompt has no automatically detectable violations', async () => {
    const { user } = renderAt('/signin');
    await heading(/sign in to nithly/i);
    await user.click(screen.getByRole('button', { name: /sign in with a passkey/i }));
    await screen.findByRole('dialog', { name: 'Simulated passkey prompt' });
    await expectNoAxeViolations();
  });
});
