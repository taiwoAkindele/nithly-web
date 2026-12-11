import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { AppProviders } from '@/app-providers';
import { SAMPLE_RECOVERY_KEY, SAMPLE_REPLACEMENT_RECOVERY_KEY } from '@/auth/auth-service';
import type { Session } from '@/auth/session';
import { routes } from '@/routes';

const SAMPLE_MASTER_PASSWORD = 'sample correct horse battery';
const locked: Session = {
  status: 'locked',
  profile: { name: 'Alex Morgan', email: 'alex@example.com' },
};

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
    const { router } = renderAt('/overview', locked);
    await heading(/unlock your vault/i);
    expect(router.state.location.pathname).toBe('/unlock');
  });

  it('jumps back to the start of sign-up when a later step is opened directly', async () => {
    const { router } = renderAt('/signup/master-password');
    await heading(/create your nithly account/i);
    expect(router.state.location.pathname).toBe('/signup');
  });
});

describe('sign up', () => {
  it('runs from email to an unlocked app, with nothing sensitive in the address', async () => {
    const { router, user } = renderAt('/signup');
    const paths: string[] = [];
    router.subscribe((state) => paths.push(state.location.pathname));

    await heading(/create your nithly account/i);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Enter your name.')).toBeInTheDocument();
    expect(screen.getByText(/enter an email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Your name')).toHaveFocus();

    await user.type(screen.getByLabelText('Your name'), 'Casey Doe');
    await user.type(screen.getByLabelText('Email'), 'casey@example.com');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/check your email/i);
    await user.type(screen.getByLabelText('Code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify email' }));

    await heading(/create a passkey/i);
    await user.click(screen.getByRole('button', { name: 'Create passkey' }));

    await heading(/choose your master password/i);
    await user.type(screen.getByLabelText('Master password'), SAMPLE_MASTER_PASSWORD);
    await user.type(screen.getByLabelText('Type it again'), 'something else entirely');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/don’t match/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Master password'));
    await user.clear(screen.getByLabelText('Type it again'));
    await user.type(screen.getByLabelText('Master password'), SAMPLE_MASTER_PASSWORD);
    await user.type(screen.getByLabelText('Type it again'), SAMPLE_MASTER_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/save your recovery kit/i);
    expect(screen.getByText(SAMPLE_RECOVERY_KEY)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'I’ve saved it' }));

    await heading(/check your recovery kit/i);
    await user.type(screen.getByLabelText('Last group'), 'WRONG');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/doesn’t match your recovery key/i)).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Last group'));
    await user.type(screen.getByLabelText('Last group'), 'q5le');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await heading(/you’re all set/i);
    await user.click(screen.getByRole('button', { name: 'Open Nithly' }));

    await heading(/^life overview$/i);
    expect(router.state.location.pathname).toBe('/overview');
    expect(screen.getByText('Good to see you, Casey.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /casey doe, account menu/i })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SAMPLE_MASTER_PASSWORD);
    for (const path of paths) {
      expect(path).not.toMatch(/@|example|casey|SMPL|\d{6}/i);
    }
  }, 15_000);
});

describe('sign in', () => {
  it('signs in with a passkey, unlocks, locks and signs out', async () => {
    const { router, user } = renderAt('/signin');

    await heading(/sign in to nithly/i);
    await user.click(screen.getByRole('button', { name: /sign in with a passkey/i }));

    await heading(/unlock your vault/i);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(await screen.findByText('Enter your master password.')).toBeInTheDocument();

    const field = screen.getByLabelText('Master password');
    await user.type(field, SAMPLE_MASTER_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Unlock' }));

    await heading(/^life overview$/i);
    await user.click(screen.getByRole('button', { name: /account menu/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Lock' }));
    await heading(/unlock your vault/i);
    expect(screen.getByLabelText('Master password')).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await heading(/sign in to nithly/i);
    expect(router.state.location.pathname).toBe('/signin');
  });

  it('signs in with a recovery code, then offers a new passkey before unlock', async () => {
    const { router, user } = renderAt('/signin/help');

    await heading(/can’t sign in/i);
    await user.click(screen.getByRole('button', { name: /use a recovery code/i }));

    await heading(/use a recovery code/i);
    await user.type(screen.getByLabelText('Email'), 'alex@example.com');
    await user.type(screen.getByLabelText('Recovery code'), 'ABC');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/recovery code don’t match/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Recovery code'));
    await user.type(screen.getByLabelText('Recovery code'), 'SMPL-1234-ABCD');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await heading(/add a passkey on this device/i);
    expect(screen.getByText(/you have 7 left/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Skip for now' }));

    await heading(/unlock your vault/i);
    expect(router.state.location.pathname).toBe('/unlock');
  });
});

describe('forgot master password', () => {
  it('restores the vault with the recovery kit and replaces the kit', async () => {
    const { router, user } = renderAt('/unlock', locked);

    await heading(/unlock your vault/i);
    await user.click(screen.getByRole('link', { name: 'Forgot master password?' }));

    await heading(/forgot your master password/i);
    await user.type(screen.getByLabelText('Recovery key'), 'SMPL-0000');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/check each group/i)).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Recovery key'));
    await user.type(screen.getByLabelText('Recovery key'), SAMPLE_RECOVERY_KEY.toLowerCase());
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await heading(/choose a new master password/i);
    await user.type(screen.getByLabelText('New master password'), SAMPLE_MASTER_PASSWORD);
    await user.type(screen.getByLabelText('Type it again'), SAMPLE_MASTER_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Save new master password' }));

    await heading(/master password changed/i);
    expect(screen.getByText(SAMPLE_REPLACEMENT_RECOVERY_KEY)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'I’ve saved it' }));

    await heading(/check your new recovery kit/i);
    await user.type(screen.getByLabelText('Last group'), 'J9FS');
    await user.click(screen.getByRole('button', { name: 'Confirm' }));

    await heading(/^life overview$/i);
    expect(router.state.location.pathname).toBe('/overview');
  });
});

describe('accessibility', () => {
  it.each([
    ['/signin', undefined, /sign in to nithly/i],
    ['/signin/help', undefined, /can’t sign in/i],
    ['/signin/recovery-code', undefined, /use a recovery code/i],
    ['/signup', undefined, /create your nithly account/i],
    ['/unlock', locked, /unlock your vault/i],
    ['/unlock/recover', locked, /forgot your master password/i],
  ] as const)('%s has no automatically detectable violations', async (path, session, name) => {
    renderAt(path, session);
    await heading(name);
    await expectNoAxeViolations();
  });
});
