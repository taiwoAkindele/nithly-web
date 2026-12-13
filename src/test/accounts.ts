import { resetAccountPlaceholder } from '@/account/account-service';
import { ALEX_ACCOUNT_ID, directory, syntheticKey, type AccountId } from '@/accounts/directory';
import { workspaces, type Workspace } from '@/accounts/workspaces';
import { resetAuthPlaceholder } from '@/auth/auth-service';
import type { Session } from '@/auth/session';
import { commercialStore } from '@/billing/commercial-store';
import type { Actor } from '@/sharing/model';

export { ALEX_ACCOUNT_ID, CASEY_ACCOUNT_ID } from '@/accounts/directory';

/** Every account, workspace and pending auth step, as the demo starts. Runs before each test. */
export const resetAccounts = () => {
  directory.reset();
  workspaces.reset();
  commercialStore.reset();
  resetAccountPlaceholder();
  resetAuthPlaceholder();
};

/** A real sign-in for the account, so services that check the session accept it. */
export const sessionFor = (
  status: 'unlocked' | 'locked' = 'unlocked',
  accountId: AccountId = ALEX_ACCOUNT_ID,
): Extract<Session, { status: 'unlocked' | 'locked' }> => {
  const profile = directory.profile(accountId);
  const sessionId = directory.startSession(accountId);
  if (!profile || !sessionId) throw new Error(`No active account ${accountId}`);
  return { status, accountId, sessionId, profile };
};

/** A sharing actor with its own active sign-in. */
export const actorFor = (
  accountId: AccountId = ALEX_ACCOUNT_ID,
  signal: AbortSignal = new AbortController().signal,
): Actor => {
  const { sessionId, profile } = sessionFor('unlocked', accountId);
  return { id: accountId, sessionId, profile, signal };
};

/** The account registered with this email, or a new SYNTHETIC one for it. */
export const accountFor = (email: string, name = 'Sample person'): AccountId =>
  directory.accountForEmail(email) ??
  directory.register({
    profile: { name, email },
    masterPassword: 'sample test password',
    recoveryKey: syntheticKey(7),
    passkeyName: 'Test device',
  });

export const workspaceOf = (accountId: AccountId = ALEX_ACCOUNT_ID): Workspace => {
  const workspace = workspaces.of(accountId);
  if (!workspace) throw new Error(`No workspace for ${accountId}`);
  return workspace;
};

/** Alex's current services. Read through the getters, so each test gets its fresh workspace. */
export const alex = {
  get vaults() {
    return workspaceOf().vaults;
  },
  get items() {
    return workspaceOf().items;
  },
  get records() {
    return workspaceOf().records;
  },
  get attachments() {
    return workspaceOf().attachments;
  },
};
