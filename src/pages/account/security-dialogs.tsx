import * as React from 'react';
import { CopyIcon, DownloadIcon, PlusIcon } from 'lucide-react';
import { Link } from 'react-router';
import { type AccountError, type DeviceSession, type Passkey } from '@/account/account-service';
import { useAccountService } from '@/account/use-account-service';
import { useProfile, useSession } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { useToast } from '@/components/ui/toast';
import {
  BusyButton,
  NewMasterPasswordFields,
  PrototypeNotice,
  readField,
  useFocusFirstError,
  validateNewMasterPassword,
  type FieldErrors,
} from '../auth/form-parts';
import { ConfirmKitForm, RecoveryKit } from '../auth/recovery-kit';
import { AccountErrorAlert, ActionDialog, RequirePasskeyCheck } from './dialog-frame';

/* ------------------------------------------------------------------ */
/* Master password                                                     */
/* ------------------------------------------------------------------ */

export const MasterPasswordDialog = ({ onClosed }: { onClosed: () => void }) => {
  return (
    <ActionDialog
      trigger={<Button variant="secondary">Change</Button>}
      title="Change master password"
      description="Your vault is re-locked with the new password on this device. Nithly never sees either one."
      onClosed={onClosed}
    >
      {(close) => (
        <RequirePasskeyCheck>
          <MasterPasswordForm close={close} />
        </RequirePasskeyCheck>
      )}
    </ActionDialog>
  );
};

const MasterPasswordForm = ({ close }: { close: () => void }) => {
  const accountService = useAccountService();
  const notify = useToast();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AccountError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const current = readField(form, 'currentMasterPassword');
    const next = readField(form, 'masterPassword');
    const fieldErrors: FieldErrors = current
      ? validateNewMasterPassword(next, readField(form, 'confirmMasterPassword'))
      : { currentMasterPassword: 'Enter your current master password.' };

    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setError(undefined);
    setBusy(true);
    const result = await accountService.changeMasterPassword(current, next);
    setBusy(false);
    form.reset();

    if (!result.ok) {
      if (result.error === 'wrong_master_password') {
        setErrors({ currentMasterPassword: 'That isn’t your current master password.' });
      } else {
        setError(result.error);
      }
      return;
    }
    notify({
      title: 'Master password changed',
      description: 'Your other devices were signed out.',
      variant: 'success',
    });
    close();
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <PrototypeNotice />
      <AccountErrorAlert error={error} />
      <Field
        label="Current master password"
        hint="This demo uses sample passwords only."
        error={errors['currentMasterPassword']}
      >
        {(control) => <PasswordInput name="currentMasterPassword" {...control} />}
      </Field>
      <NewMasterPasswordFields label="New master password" errors={errors} />
      <p className="text-sm text-muted-foreground">Your other devices will be signed out.</p>
      <BusyButton type="submit" busy={busy} busyLabel="Saving…">
        Change master password
      </BusyButton>
    </form>
  );
};

/* ------------------------------------------------------------------ */
/* Passkeys                                                            */
/* ------------------------------------------------------------------ */

export const PasskeysDialog = ({
  passkeys,
  onClosed,
}: {
  passkeys: readonly Passkey[];
  onClosed: () => void;
}) => {
  return (
    <ActionDialog
      trigger={<Button variant="secondary">Manage</Button>}
      title="Passkeys"
      description="Each passkey can sign you in. Keep at least two, so losing a device doesn’t lock you out."
      onClosed={onClosed}
    >
      {() => (
        <RequirePasskeyCheck>
          <PasskeyManager initial={passkeys} />
        </RequirePasskeyCheck>
      )}
    </ActionDialog>
  );
};

type PasskeyRowMode = { id: string; kind: 'rename' | 'remove' } | null;

const PasskeyManager = ({ initial }: { initial: readonly Passkey[] }) => {
  const accountService = useAccountService();
  const notify = useToast();
  const [passkeys, setPasskeys] = React.useState<readonly Passkey[]>(initial);
  const [mode, setMode] = React.useState<PasskeyRowMode>(null);
  const [adding, setAdding] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AccountError>();
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const onlyOne = passkeys.length <= 1;

  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = readField(event.currentTarget, 'passkeyName').trim();
    if (!name) {
      setErrors({ passkeyName: 'Name it after the device, like “Work laptop”.' });
      return;
    }
    setErrors({});
    setBusy(true);
    const result = await accountService.addPasskey(name);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPasskeys((current) => [...current, result.value]);
    setAdding(false);
    notify({ title: 'Passkey added', variant: 'success' });
  };

  const rename = async (event: React.FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault();
    const name = readField(event.currentTarget, 'newName').trim();
    if (!name) return;
    const result = await accountService.renamePasskey(id, name);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPasskeys((current) =>
      current.map((passkey) => (passkey.id === id ? { ...passkey, name } : passkey)),
    );
    setMode(null);
  };

  const remove = async (passkey: Passkey) => {
    const result = await accountService.removePasskey(passkey.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPasskeys((current) => current.filter((candidate) => candidate.id !== passkey.id));
    setMode(null);
    notify({ title: `“${passkey.name}” removed`, variant: 'info' });
  };

  return (
    <>
      <PrototypeNotice />
      <AccountErrorAlert error={error} />
      <ul className="flex flex-col rounded-md border border-divider">
        {passkeys.map((passkey) => (
          <li
            key={passkey.id}
            className="flex flex-col gap-3 border-t border-divider p-3 first:border-t-0"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2 font-semibold">
                  {passkey.name}
                  {passkey.thisDevice && <Badge variant="outline">This device</Badge>}
                </span>
                <span className="text-sm text-muted-foreground">
                  Added {passkey.added.toLowerCase()} · last used {passkey.lastUsed.toLowerCase()}
                </span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Rename ${passkey.name}`}
                onClick={() => setMode({ id: passkey.id, kind: 'rename' })}
              >
                Rename
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={onlyOne}
                aria-label={`Remove ${passkey.name}`}
                onClick={() => setMode({ id: passkey.id, kind: 'remove' })}
              >
                Remove
              </Button>
            </div>

            {mode?.id === passkey.id && mode.kind === 'rename' && (
              <form
                noValidate
                onSubmit={(event) => rename(event, passkey.id)}
                className="flex flex-wrap items-end gap-2"
              >
                <Field label="New name" className="min-w-40 flex-1">
                  {(control) => (
                    <Input name="newName" defaultValue={passkey.name} autoFocus {...control} />
                  )}
                </Field>
                <Button type="submit">Save</Button>
                <Button variant="secondary" onClick={() => setMode(null)}>
                  Cancel
                </Button>
              </form>
            )}

            {mode?.id === passkey.id && mode.kind === 'remove' && (
              <div
                className="flex flex-col gap-3 rounded-md bg-background p-3"
                role="group"
                aria-label={`Remove ${passkey.name}?`}
              >
                <p className="text-sm">
                  Remove “{passkey.name}”? It won’t be able to sign you in any more.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="destructive" onClick={() => remove(passkey)}>
                    Remove passkey
                  </Button>
                  <Button variant="secondary" onClick={() => setMode(null)}>
                    Keep it
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {onlyOne && (
        <p className="text-sm text-muted-foreground">
          You can’t remove your only passkey. Add another one first.
        </p>
      )}

      {adding ? (
        <form noValidate onSubmit={add} className="flex flex-col gap-4">
          <Field
            label="Passkey name"
            hint="Name it after the device."
            error={errors['passkeyName']}
          >
            {(control) => <Input name="passkeyName" autoFocus {...control} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <BusyButton type="submit" busy={busy} busyLabel="Waiting for your device…">
              Create passkey
            </BusyButton>
            <Button variant="secondary" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" onClick={() => setAdding(true)}>
          <PlusIcon aria-hidden />
          Add a passkey
        </Button>
      )}
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Signed-in devices                                                   */
/* ------------------------------------------------------------------ */

/**
 * Signing out one other device asks for confirmation, but no passkey check.
 * Signing out every other device at once needs both (SEC §04).
 */
export const SessionsDialog = ({
  sessions,
  onClosed,
}: {
  sessions: readonly DeviceSession[];
  onClosed: () => void;
}) => {
  return (
    <ActionDialog
      trigger={<Button variant="secondary">Review</Button>}
      title="Signed-in devices"
      description="Sign out any device you don’t recognise or no longer use."
      onClosed={onClosed}
    >
      {() => <SessionList initial={sessions} />}
    </ActionDialog>
  );
};

const SessionList = ({ initial }: { initial: readonly DeviceSession[] }) => {
  const accountService = useAccountService();
  const notify = useToast();
  const [sessions, setSessions] = React.useState<readonly DeviceSession[]>(initial);
  const [error, setError] = React.useState<AccountError>();
  const [confirmingAll, setConfirmingAll] = React.useState(false);
  const [confirmingOne, setConfirmingOne] = React.useState<string>();
  const others = sessions.filter((session) => !session.current);

  const signOutOne = async (session: DeviceSession) => {
    const result = await accountService.signOutSession(session.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setConfirmingOne(undefined);
    setSessions((current) => current.filter((candidate) => candidate.id !== session.id));
    notify({ title: `Signed out ${session.device}`, variant: 'success' });
  };

  const signedOutOthers = () => {
    setConfirmingAll(false);
    setSessions((current) => current.filter((session) => session.current));
    notify({ title: 'Signed out all other devices', variant: 'success' });
  };

  return (
    <>
      <PrototypeNotice />
      <AccountErrorAlert error={error} />
      <ul className="flex flex-col rounded-md border border-divider">
        {sessions.map((session) => (
          <li
            key={session.id}
            className="flex flex-wrap items-center gap-2 border-t border-divider p-3 first:border-t-0"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-2 font-semibold">
                {session.device}
                {session.current && <Badge variant="outline">This device</Badge>}
              </span>
              <span className="text-sm text-muted-foreground">
                Active {session.lastActive.toLowerCase()}
              </span>
            </span>
            {!session.current && confirmingOne !== session.id && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Sign out ${session.device}`}
                onClick={() => setConfirmingOne(session.id)}
              >
                Sign out
              </Button>
            )}
            {confirmingOne === session.id && (
              <div
                role="group"
                aria-label={`Sign out ${session.device}?`}
                className="flex w-full flex-wrap items-center gap-2"
              >
                <span className="text-sm">It will need to sign in again.</span>
                <Button size="sm" onClick={() => void signOutOne(session)}>
                  Sign out device
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirmingOne(undefined)}>
                  Cancel
                </Button>
              </div>
            )}
            {session.current && <SimulateSessionEnding />}
          </li>
        ))}
      </ul>
      {confirmingAll ? (
        <div
          className="flex flex-col gap-3 rounded-md bg-background p-3"
          role="group"
          aria-label="Sign out all other devices?"
        >
          <RequirePasskeyCheck>
            <SignOutOthers onDone={signedOutOthers} onCancel={() => setConfirmingAll(false)} />
          </RequirePasskeyCheck>
        </div>
      ) : (
        <Button
          variant="secondary"
          disabled={others.length === 0}
          onClick={() => setConfirmingAll(true)}
        >
          Sign out all other devices
        </Button>
      )}
    </>
  );
};

/**
 * DEMO CONTROL, labelled as such: ends this sign-in as if it expired or was
 * revoked elsewhere, so the signed-out state can be tried.
 */
const SimulateSessionEnding = () => {
  const accountService = useAccountService();
  const [error, setError] = React.useState<AccountError>();

  const end = async () => {
    const result = await accountService.simulateSessionEnding();
    if (!result.ok) setError(result.error);
  };

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => void end()}>
        Simulate this session ending
      </Button>
      {error && <AccountErrorAlert error={error} />}
    </>
  );
};

const SignOutOthers = ({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) => {
  const accountService = useAccountService();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AccountError>();

  const signOutOthers = async () => {
    setBusy(true);
    const result = await accountService.signOutOtherSessions();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
  };

  return (
    <>
      <p className="text-sm">
        Every other device signed in to this account will need to sign in again.
      </p>
      <AccountErrorAlert error={error} />
      <div className="flex flex-wrap gap-2">
        <BusyButton busy={busy} busyLabel="Signing out…" onClick={signOutOthers}>
          Sign out other devices
        </BusyButton>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Recovery kit                                                        */
/* ------------------------------------------------------------------ */

export const RecoveryKitDialog = ({ onClosed }: { onClosed: () => void }) => {
  return (
    <ActionDialog
      trigger={<Button variant="secondary">Replace</Button>}
      title="Replace recovery kit"
      description="Make a new kit if the old one was lost or someone else may have seen it. The old one keeps working until you confirm the new one."
      onClosed={onClosed}
    >
      {(close) => (
        <RequirePasskeyCheck>
          <ReplaceKit close={close} />
        </RequirePasskeyCheck>
      )}
    </ActionDialog>
  );
};

const ReplaceKit = ({ close }: { close: () => void }) => {
  const accountService = useAccountService();
  const notify = useToast();
  const [recoveryKey, setRecoveryKey] = React.useState<string>();
  const [checking, setChecking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AccountError>();

  const replace = async () => {
    setBusy(true);
    const result = await accountService.replaceRecoveryKit();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setRecoveryKey(result.value.recoveryKey);
  };

  if (!recoveryKey) {
    return (
      <>
        <Alert
          title="Your current kit stops working once you confirm the new one"
          variant="warning"
        >
          Until then, the current kit still works. Throw it away once the new one is confirmed.
        </Alert>
        <AccountErrorAlert error={error} />
        <BusyButton busy={busy} busyLabel="Making a new kit…" onClick={replace}>
          Make a new recovery kit
        </BusyButton>
      </>
    );
  }

  if (checking) {
    return (
      <>
        <p className="text-muted-foreground">
          Type the last group of your new recovery key, to make sure you saved it.
        </p>
        <ConfirmKitForm
          recoveryKey={recoveryKey}
          onConfirmed={async () => {
            // Only now does the new kit replace the old one.
            const result = await accountService.confirmRecoveryKit(recoveryKey);
            if (!result.ok) {
              setChecking(false);
              setError(result.error);
              return;
            }
            notify({ title: 'Recovery kit replaced', variant: 'success' });
            close();
          }}
        >
          <Button variant="link" className="self-center" onClick={() => setChecking(false)}>
            Show my new recovery kit again
          </Button>
        </ConfirmKitForm>
      </>
    );
  }

  return (
    <>
      <PrototypeNotice />
      <RecoveryKit recoveryKey={recoveryKey} />
      <Button onClick={() => setChecking(true)}>I’ve saved it</Button>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Recovery codes                                                      */
/* ------------------------------------------------------------------ */

/** Single-use codes that restore sign-in (not the vault) when every passkey is lost. */
export const RecoveryCodesDialog = ({ onClosed }: { onClosed: () => void }) => {
  return (
    <ActionDialog
      trigger={<Button variant="secondary">Make new codes</Button>}
      title="Recovery codes"
      description="Each code signs you in once if you lose all your passkeys. They don’t unlock your vault."
      onClosed={onClosed}
    >
      {(close) => (
        <RequirePasskeyCheck>
          <ReplaceCodes close={close} />
        </RequirePasskeyCheck>
      )}
    </ActionDialog>
  );
};

const ReplaceCodes = ({ close }: { close: () => void }) => {
  const accountService = useAccountService();
  const notify = useToast();
  const [codes, setCodes] = React.useState<readonly string[]>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AccountError>();

  const replace = async () => {
    setBusy(true);
    const result = await accountService.replaceRecoveryCodes();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setCodes(result.value.codes);
  };

  if (!codes) {
    return (
      <>
        <Alert title="Your current codes will stop working" variant="warning">
          Including any you haven’t used yet.
        </Alert>
        <AccountErrorAlert error={error} />
        <BusyButton busy={busy} busyLabel="Making new codes…" onClick={replace}>
          Make new codes
        </BusyButton>
      </>
    );
  }

  const text = ['Nithly recovery codes. Each works once.', '', ...codes, ''].join('\n');

  const copy = () => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    notify({ title: 'Recovery codes copied', variant: 'success' });
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nithly-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
    notify({ title: 'Recovery codes downloaded', variant: 'success' });
  };

  return (
    <>
      <PrototypeNotice />
      <p className="text-muted-foreground">Save these now. You won’t see them again.</p>
      <ul className="grid grid-cols-2 gap-2 rounded-md border border-dashed border-input bg-background p-4 font-mono text-sm font-semibold tracking-wider">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={copy}>
          <CopyIcon aria-hidden />
          Copy
        </Button>
        <Button variant="secondary" onClick={download}>
          <DownloadIcon aria-hidden />
          Download
        </Button>
      </div>
      <Button onClick={close}>I’ve saved them</Button>
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Close account                                                       */
/* ------------------------------------------------------------------ */

export const CloseAccountDialog = () => {
  return (
    <ActionDialog
      trigger={<Button variant="destructive">Close account</Button>}
      title="Close your account"
      description="This deletes your account and every vault in it. You can’t undo it."
    >
      {() => (
        <RequirePasskeyCheck>
          <CloseAccountForm />
        </RequirePasskeyCheck>
      )}
    </ActionDialog>
  );
};

const CloseAccountForm = () => {
  const accountService = useAccountService();
  const { email } = useProfile();
  const { signOut, getUnlockedSignal } = useSession();
  const notify = useToast();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AccountError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = readField(event.currentTarget, 'confirmEmail').trim();

    if (typed.toLowerCase() !== email.toLowerCase()) {
      setErrors({ confirmEmail: 'Type your email exactly as it’s shown.' });
      return;
    }

    setErrors({});
    setBusy(true);
    const signal = getUnlockedSignal();
    const result = await accountService.closeAccount();
    if (!signal || signal.aborted) return;
    setBusy(false);

    // Only report it closed once the server confirms (PRD §03).
    if (!result.ok) {
      setError(result.error);
      return;
    }
    signOut();
    notify({ title: 'Your account is closed', variant: 'info', retainOn: 'signed-out' });
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <PrototypeNotice />
      <p className="text-sm">
        Want a copy first?{' '}
        <Link to="/account/export" className="underline underline-offset-4">
          Export your data
        </Link>{' '}
        before you close.
      </p>
      <Alert title="What happens" variant="warning">
        <ul className="list-disc pl-5">
          <li>Your vaults and every record in them are deleted.</li>
          <li>Information you shared stops working for the people you shared it with.</li>
          <li>Invitations you sent are cancelled, and your trusted people are removed.</li>
          <li>
            Information others shared with you is no longer available to you. They keep their own
            records.
          </li>
          <li>
            You’re signed out on every device. Your passkeys, recovery kit and recovery codes stop
            working.
          </li>
        </ul>
      </Alert>
      <AccountErrorAlert error={error} />
      <Field label={`Type ${email} to confirm`} error={errors['confirmEmail']}>
        {(control) => (
          <Input
            name="confirmEmail"
            type="email"
            autoComplete="off"
            spellCheck={false}
            {...control}
          />
        )}
      </Field>
      <BusyButton type="submit" variant="destructive" busy={busy} busyLabel="Closing your account…">
        Close my account
      </BusyButton>
    </form>
  );
};
