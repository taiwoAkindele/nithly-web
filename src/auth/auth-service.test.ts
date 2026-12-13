/**
 * The synthetic auth fixtures are account-specific and deterministic (Step 3F §9).
 * Passing these proves only that the placeholder behaves; nothing here is
 * production security.
 */
import { describe, expect, it } from 'vitest';
import { accountServiceFor } from '@/account/account-service';
import {
  ALEX_ACCOUNT_ID,
  CASEY_ACCOUNT_ID,
  directory,
  sampleCredentials,
} from '@/accounts/directory';
import { sessionFor } from '@/test/accounts';
import {
  authService,
  demoInbox,
  EMAIL_CODE_LIFETIME_MS,
  failNextAuthCall,
  RESEND_COOLDOWN_MS,
  setAuthClock,
  type AuthResult,
} from './auth-service';

const alex = sampleCredentials[ALEX_ACCOUNT_ID];
const casey = sampleCredentials[CASEY_ACCOUNT_ID];

const unwrap = <T>(result: AuthResult<T>): T => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

const scopeOf = (accountId = ALEX_ACCOUNT_ID) => {
  const { sessionId } = sessionFor('locked', accountId);
  return { accountId, sessionId };
};

/** A clock the test moves by hand. */
const manualClock = () => {
  let now = 1_000_000;
  setAuthClock(() => now);
  return (ms: number) => {
    now += ms;
  };
};

const latestCode = (email: string) => {
  const message = demoInbox(email);
  if (message?.kind !== 'code') throw new Error('No code in the demo inbox');
  return message.code;
};

describe('account-specific credentials', () => {
  it('opens each vault only with its own master password', async () => {
    const alexScope = scopeOf(ALEX_ACCOUNT_ID);
    const caseyScope = scopeOf(CASEY_ACCOUNT_ID);

    expect(await authService.unlockVault(alexScope, alex.masterPassword)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(await authService.unlockVault(alexScope, casey.masterPassword)).toEqual({
      ok: false,
      error: 'wrong_master_password',
    });
    expect(await authService.unlockVault(caseyScope, alex.masterPassword)).toEqual({
      ok: false,
      error: 'wrong_master_password',
    });
  });

  it("never verifies one account's recovery key for another", async () => {
    expect(
      await authService.verifyRecoveryKey(scopeOf(CASEY_ACCOUNT_ID), alex.recoveryKey),
    ).toEqual({ ok: false, error: 'invalid_recovery_key' });
    expect((await authService.verifyRecoveryKey(scopeOf(), alex.recoveryKey)).ok).toBe(true);
  });

  it("signs in the passkey's own account, and nobody's for an unknown passkey", async () => {
    const signedIn = unwrap(await authService.signInWithPasskey('pk-casey-1'));
    expect(signedIn.accountId).toBe(CASEY_ACCOUNT_ID);
    expect(signedIn.accountId).not.toContain('@');
    expect(await authService.signInWithPasskey('pk-unknown')).toEqual({
      ok: false,
      error: 'unknown_passkey',
    });
  });

  it("refuses another account's recovery code, and each code works once", async () => {
    const [code] = casey.recoveryCodes;
    if (!code) throw new Error('Missing code');

    expect(await authService.signInWithRecoveryCode('alex@example.com', code)).toEqual({
      ok: false,
      error: 'invalid_recovery_code',
    });
    const first = unwrap(await authService.signInWithRecoveryCode('casey@example.com', code));
    expect(first.accountId).toBe(CASEY_ACCOUNT_ID);
    expect(await authService.signInWithRecoveryCode('casey@example.com', code)).toEqual({
      ok: false,
      error: 'invalid_recovery_code',
    });
    // The same answer for an address with no account.
    expect(await authService.signInWithRecoveryCode('nobody@example.com', code)).toEqual({
      ok: false,
      error: 'invalid_recovery_code',
    });
  });
});

describe('replaced materials', () => {
  it('stops old recovery codes once new ones are made', async () => {
    const scope = scopeOf();
    const { codes } = await accountServiceFor(scope)
      .replaceRecoveryCodes()
      .then((result) => {
        if (!result.ok) throw new Error(result.error);
        return result.value;
      });
    const [oldCode] = alex.recoveryCodes.slice(1);
    if (!oldCode || !codes[0]) throw new Error('Missing codes');

    expect((await authService.signInWithRecoveryCode('alex@example.com', oldCode)).ok).toBe(false);
    expect((await authService.signInWithRecoveryCode('alex@example.com', codes[0])).ok).toBe(true);
  });

  it('keeps the old kit until a replacement is confirmed, then only the new one', async () => {
    const scope = scopeOf();
    const proof = await accountServiceFor(scope).confirmWithPasskey('pk-alex-1');
    if (!proof.ok) throw new Error(proof.error);
    const account = accountServiceFor(scope, proof.value);
    const replaced = await account.replaceRecoveryKit();
    if (!replaced.ok) throw new Error(replaced.error);
    const { recoveryKey } = replaced.value;

    // Not yet confirmed: the working kit still works, the new one does not.
    expect((await authService.verifyRecoveryKey(scope, alex.recoveryKey)).ok).toBe(true);
    expect((await authService.verifyRecoveryKey(scope, recoveryKey)).ok).toBe(false);

    expect((await account.confirmRecoveryKit(recoveryKey)).ok).toBe(true);
    expect((await authService.verifyRecoveryKey(scope, alex.recoveryKey)).ok).toBe(false);
    expect((await authService.verifyRecoveryKey(scope, recoveryKey)).ok).toBe(true);
  });
});

describe('email codes', () => {
  it('replaces a superseded code, and refuses resends during the cooldown', async () => {
    const advance = manualClock();
    const email = 'new.person@example.com';

    unwrap(await authService.requestEmailCode(email));
    const first = latestCode(email);
    expect(await authService.requestEmailCode(email)).toEqual({
      ok: false,
      error: 'resend_too_soon',
    });

    advance(RESEND_COOLDOWN_MS);
    unwrap(await authService.requestEmailCode(email));
    const second = latestCode(email);
    if (first !== second) {
      expect(await authService.verifyEmailCode(email, 'New Person', first)).toEqual({
        ok: false,
        error: 'invalid_email_code',
      });
    }
    expect((await authService.verifyEmailCode(email, 'New Person', second)).ok).toBe(true);
    // Used once, it's gone.
    expect((await authService.verifyEmailCode(email, 'New Person', second)).ok).toBe(false);
  });

  it('expires a code after its lifetime', async () => {
    const advance = manualClock();
    const email = 'late.person@example.com';
    unwrap(await authService.requestEmailCode(email));
    advance(EMAIL_CODE_LIFETIME_MS);
    expect(await authService.verifyEmailCode(email, 'Late Person', latestCode(email))).toEqual({
      ok: false,
      error: 'expired_email_code',
    });
  });

  it('answers an existing address the same way, and sends no usable code', async () => {
    const result = await authService.requestEmailCode('alex@example.com');
    expect(result).toEqual({ ok: true, value: undefined });
    expect(demoInbox('alex@example.com')).toEqual({ kind: 'existing-account' });
  });
});

describe('unavailable and interrupted states', () => {
  it('resumes a pending setup only with a new code and invalidates the earlier attempt', async () => {
    const advance = manualClock();
    const email = 'returning.person@example.com';
    unwrap(await authService.requestEmailCode(email));
    const earlier = unwrap(
      await authService.verifyEmailCode(email, 'Returning Person', latestCode(email)),
    );
    unwrap(await authService.createPasskey(earlier.registrationId));
    const staged = unwrap(await authService.setUpVault(earlier.registrationId, 'sample return'));

    advance(RESEND_COOLDOWN_MS);
    unwrap(await authService.requestEmailCode(email));
    const resumed = unwrap(
      await authService.verifyEmailCode(email, 'Returning Person', latestCode(email)),
    );
    expect(resumed.registrationId).not.toBe(earlier.registrationId);
    expect(resumed.passkeyCreated).toBe(true);
    expect(resumed.recoveryKey).toBe(staged.recoveryKey);
    expect(await authService.completeRegistration(earlier.registrationId)).toEqual({
      ok: false,
      error: 'registration_expired',
    });
    expect(directory.accountForEmail(email)).toBeUndefined();
    expect((await authService.completeRegistration(resumed.registrationId)).ok).toBe(true);
  });

  it('reports an unavailable service without changing anything', async () => {
    const before = directory.sessions(ALEX_ACCOUNT_ID).length;
    failNextAuthCall('unavailable');
    expect(await authService.signInWithPasskey('pk-alex-1')).toEqual({
      ok: false,
      error: 'unavailable',
    });
    expect(directory.sessions(ALEX_ACCOUNT_ID)).toHaveLength(before);
    // The failure was for that one call only.
    expect((await authService.signInWithPasskey('pk-alex-1')).ok).toBe(true);
  });

  it('refuses vault access once the sign-in has ended', async () => {
    const scope = scopeOf();
    directory.endSession(scope.accountId, scope.sessionId);
    expect(await authService.unlockVault(scope, alex.masterPassword)).toEqual({
      ok: false,
      error: 'session_ended',
    });
  });

  it('expires an unfinished registration, leaving no account behind', async () => {
    const advance = manualClock();
    const email = 'slow.person@example.com';
    unwrap(await authService.requestEmailCode(email));
    const { registrationId } = unwrap(
      await authService.verifyEmailCode(email, 'Slow Person', latestCode(email)),
    );
    unwrap(await authService.createPasskey(registrationId));
    unwrap(await authService.setUpVault(registrationId, 'sample slow meadow'));
    advance(30 * 60_000);

    expect(await authService.completeRegistration(registrationId)).toEqual({
      ok: false,
      error: 'registration_expired',
    });
    expect(directory.accountForEmail(email)).toBeUndefined();
  });

  it('binds a recovery to the account and sign-in that started it', async () => {
    const scope = scopeOf();
    const other = scopeOf();
    const { recoveryId } = unwrap(await authService.verifyRecoveryKey(scope, alex.recoveryKey));

    expect(
      await authService.prepareNewMasterPassword(other, recoveryId, 'sample other tab'),
    ).toEqual({ ok: false, error: 'recovery_expired' });
    expect(
      await authService.prepareNewMasterPassword(
        scopeOf(CASEY_ACCOUNT_ID),
        recoveryId,
        'sample other account',
      ),
    ).toEqual({ ok: false, error: 'recovery_expired' });
  });
});

describe('reauthentication', () => {
  it("accepts only this account's passkey, for this sign-in, for five minutes", async () => {
    const scope = scopeOf();
    expect(await accountServiceFor(scope).confirmWithPasskey('pk-casey-1')).toEqual({
      ok: false,
      error: 'wrong_account_passkey',
    });

    const proof = await accountServiceFor(scope).confirmWithPasskey('pk-alex-1');
    if (!proof.ok) throw new Error(proof.error);

    // The same proof does nothing for another sign-in of the same account, or another account.
    const otherSession = accountServiceFor(scopeOf(), proof.value);
    expect(await otherSession.signOutOtherSessions()).toEqual({
      ok: false,
      error: 'reauthentication_required',
    });
    const otherAccount = accountServiceFor(scopeOf(CASEY_ACCOUNT_ID), proof.value);
    expect(await otherAccount.closeAccount()).toEqual({
      ok: false,
      error: 'reauthentication_required',
    });

    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 5 * 60_000;
      expect(await accountServiceFor(scope, proof.value).replaceRecoveryKit()).toEqual({
        ok: false,
        error: 'reauthentication_required',
      });
    } finally {
      Date.now = realNow;
    }
    expect((await accountServiceFor(scope, proof.value).replaceRecoveryKit()).ok).toBe(true);
  });
});
