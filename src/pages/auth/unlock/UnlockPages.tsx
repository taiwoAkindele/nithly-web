import * as React from 'react';
import { CircleCheckIcon, FileKeyIcon, KeyRoundIcon } from 'lucide-react';
import { Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router';
import { authService, type AuthError } from '@/auth/auth-service';
import { useSession, useSignedIn } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { AuthScreen } from '../auth-screen';
import {
  BusyButton,
  FormError,
  FormLinks,
  NewMasterPasswordFields,
  PrototypeNotice,
  TextLink,
  readField,
  useFocusFirstError,
  validateNewMasterPassword,
  type FieldErrors,
} from '../form-parts';
import { ConfirmKitForm, RecoveryKit } from '../recovery-kit';
import { SignOutButton } from './UnlockPage';

/**
 * What the forgot-master-password flow has done so far. Memory only. Nothing
 * changes on the account until the new kit is confirmed: until then the old
 * master password and recovery kit keep working.
 */
type RecoverVaultState = {
  recoveryId?: string | undefined;
  newRecoveryKey?: string | undefined;
};

type RecoverVaultContext = {
  state: RecoverVaultState;
  update: (changes: Partial<RecoverVaultState>) => void;
};

/** Layout route for /unlock/recover. */
export const RecoverVaultFlow = () => {
  const [state, setState] = React.useState<RecoverVaultState>({});

  const update = React.useCallback((changes: Partial<RecoverVaultState>) => {
    setState((current) => ({ ...current, ...changes }));
  }, []);

  return <Outlet context={{ state, update } satisfies RecoverVaultContext} />;
};

const useRecoverVault = () => useOutletContext<RecoverVaultContext>();
const backToStart = <Navigate to="/unlock/recover" replace />;

/** Route state that tells the first step why it is shown again. */
type RestartState = { expired?: boolean };

/**
 * A recovery that expired changed nothing, so it starts again from the
 * recovery key, saying so. The stale IDs are left in place: clearing them here
 * would redirect without the message, and the next key check replaces them.
 * The server refuses them anyway.
 */
const useRestartRecovery = () => {
  const navigate = useNavigate();
  return React.useCallback(() => {
    void navigate('/unlock/recover', {
      replace: true,
      state: { expired: true } satisfies RestartState,
    });
  }, [navigate]);
};

/** Enter the recovery key. Restores the vault, not sign-in: the user is already signed in. */
export const RecoverKeyPage = () => {
  const { update } = useRecoverVault();
  const { accountId, sessionId } = useSignedIn();
  const restarted = (useLocation().state as RestartState | null)?.expired === true;
  const [error, setError] = React.useState<AuthError | undefined>(
    restarted ? 'recovery_expired' : undefined,
  );
  const navigate = useNavigate();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const recoveryKey = readField(form, 'recoveryKey');

    setError(undefined);
    setBusy(true);
    const result = await authService.verifyRecoveryKey({ accountId, sessionId }, recoveryKey);
    setBusy(false);

    if (!result.ok) {
      if (result.error === 'invalid_recovery_key') {
        setErrors({
          recoveryKey: 'That doesn’t match your recovery key. Check each group against your kit.',
        });
      } else {
        setError(result.error);
      }
      return;
    }
    form.reset();
    update({ recoveryId: result.value.recoveryId, newRecoveryKey: undefined });
    navigate('/unlock/recover/new-password');
  };

  return (
    <AuthScreen
      icon={FileKeyIcon}
      title="Forgot your master password?"
      description="Enter the recovery key from the kit you saved when you signed up."
      headerAction={<SignOutButton />}
    >
      <Alert title="Without it, your vault can’t be recovered" variant="warning">
        Not by you, and not by Nithly. We never have the keys.
      </Alert>
      <PrototypeNotice />
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError error={error} />
        <Field
          label="Recovery key"
          hint="The key from this account’s own kit. Sample keys start with SMPL."
          error={errors['recoveryKey']}
        >
          {(control) => (
            <Input
              name="recoveryKey"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="font-mono"
              {...control}
            />
          )}
        </Field>
        <BusyButton type="submit" busy={busy} busyLabel="Checking…">
          Continue
        </BusyButton>
      </form>
      <FormLinks>
        <TextLink to="/unlock/recover/lost">I can’t find my recovery kit</TextLink>
        <TextLink to="/unlock">Back to unlock</TextLink>
      </FormLinks>
    </AuthScreen>
  );
};

/** Choose a new master password after the recovery key checked out. */
export const RecoverNewPasswordPage = () => {
  const { state, update } = useRecoverVault();
  const { accountId, sessionId } = useSignedIn();
  const navigate = useNavigate();
  const restart = useRestartRecovery();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AuthError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const { recoveryId } = state;
  if (!recoveryId) return backToStart;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const masterPassword = readField(form, 'masterPassword');
    const fieldErrors = validateNewMasterPassword(
      masterPassword,
      readField(form, 'confirmMasterPassword'),
    );

    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setBusy(true);
    const result = await authService.prepareNewMasterPassword(
      { accountId, sessionId },
      recoveryId,
      masterPassword,
    );
    setBusy(false);
    form.reset();

    if (!result.ok) {
      if (result.error === 'recovery_expired') restart();
      else setError(result.error);
      return;
    }
    update({ newRecoveryKey: result.value.recoveryKey });
    navigate('/unlock/recover/new-kit');
  };

  return (
    <AuthScreen
      icon={KeyRoundIcon}
      title="Choose a new master password"
      description="Your recovery key checked out. Pick a new master password to unlock with from now on."
      headerAction={<SignOutButton />}
    >
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError error={error} />
        <NewMasterPasswordFields label="New master password" errors={errors} />
        <BusyButton type="submit" busy={busy} busyLabel="Saving…">
          Save new master password
        </BusyButton>
      </form>
      <FormLinks>
        <span>Nothing changes until you confirm your new recovery kit.</span>
      </FormLinks>
    </AuthScreen>
  );
};

/** The used kit is replaced as part of the same change (PRD §03). */
export const RecoverNewKitPage = () => {
  const { state } = useRecoverVault();
  const navigate = useNavigate();

  if (!state.newRecoveryKey) return backToStart;

  return (
    <AuthScreen
      icon={CircleCheckIcon}
      tone="success"
      title="Save your new recovery kit"
      description="Your new master password and this kit take effect together, once you confirm the kit. Until then, your old ones still work."
      headerAction={<SignOutButton />}
    >
      <PrototypeNotice />
      <RecoveryKit recoveryKey={state.newRecoveryKey} />
      <Button onClick={() => navigate('/unlock/recover/confirm-kit')}>I’ve saved it</Button>
    </AuthScreen>
  );
};

export const RecoverConfirmKitPage = () => {
  const { state, update } = useRecoverVault();
  const { unlock } = useSession();
  const restart = useRestartRecovery();
  const { accountId, sessionId } = useSignedIn();
  const [error, setError] = React.useState<AuthError>();

  const { recoveryId, newRecoveryKey } = state;
  if (!recoveryId || !newRecoveryKey) return backToStart;

  const commit = async () => {
    setError(undefined);
    const result = await authService.completeRecovery({ accountId, sessionId }, recoveryId);
    if (!result.ok) {
      if (result.error === 'recovery_expired') restart();
      else setError(result.error);
      return;
    }
    update({ recoveryId: undefined, newRecoveryKey: undefined });
    unlock();
  };

  return (
    <AuthScreen
      title="Check your new recovery kit"
      description="Type the last group of your new recovery key, to make sure you saved it."
      headerAction={<SignOutButton />}
    >
      <FormError error={error} />
      <ConfirmKitForm recoveryKey={newRecoveryKey} onConfirmed={commit}>
        <FormLinks>
          <TextLink to="/unlock/recover/new-kit">Show my new recovery kit again</TextLink>
        </FormLinks>
      </ConfirmKitForm>
    </AuthScreen>
  );
};

/** No master password and no recovery kit. Honest about what can't be done. */
export const RecoverLostPage = () => (
  <AuthScreen
    icon={FileKeyIcon}
    title="Can’t find your recovery kit?"
    description="Your master password and your recovery kit are the only ways to open your vault."
    headerAction={<SignOutButton />}
  >
    <Alert title="Nithly can’t open your vault for you" variant="warning">
      We never have your keys, so support can’t reset your master password or recover what’s in your
      vault.
    </Alert>
    <div className="flex flex-col gap-3 text-sm">
      <p>Before you give up:</p>
      <ul className="list-disc space-y-1.5 pl-5">
        <li>
          Look where you keep important papers, or in the downloads folder of a device you used.
        </li>
        <li>Try master passwords you might have used. Nothing locks you out for trying.</li>
      </ul>
      <p>
        If it’s gone for good, what’s in this vault can’t be recovered, by you or by Nithly. You can
        still sign in, and manage your passkeys and devices from Account settings.
      </p>
    </div>
    <FormLinks>
      <TextLink to="/unlock/recover">I found my recovery kit</TextLink>
      <TextLink to="/unlock/account">Account settings</TextLink>
      <TextLink to="/unlock">Back to unlock</TextLink>
    </FormLinks>
  </AuthScreen>
);
