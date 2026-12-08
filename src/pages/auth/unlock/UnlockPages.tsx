import * as React from 'react';
import { CircleCheckIcon, FileKeyIcon, KeyRoundIcon, LockIcon } from 'lucide-react';
import { Navigate, Outlet, useNavigate, useOutletContext } from 'react-router';
import { authService, type AuthError } from '@/auth/auth-service';
import { useSession } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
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

/** Sign out, shown in the header of every screen for a signed-in but locked account. */
const SignOutButton = () => {
  const { signOut } = useSession();

  const leave = async () => {
    await authService.signOut();
    signOut();
  };

  return (
    <Button variant="link" className="min-h-(--control-min-height)" onClick={leave}>
      Sign out
    </Button>
  );
};

/** Unlock with the master password. Signing in and unlocking are separate (SEC §03). */
export const UnlockPage = () => {
  const { session, unlock } = useSession();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AuthError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const masterPassword = readField(form, 'masterPassword');

    if (!masterPassword) {
      setErrors({ masterPassword: 'Enter your master password.' });
      return;
    }

    setErrors({});
    setError(undefined);
    setBusy(true);
    const result = await authService.unlockVault(masterPassword);
    setBusy(false);
    form.reset();

    if (!result.ok) {
      setError(result.error);
      return;
    }
    unlock();
  };

  return (
    <AuthScreen
      icon={LockIcon}
      title="Unlock your vault"
      description={
        session.status === 'signed-out' ? undefined : (
          <>
            You’re signed in as <strong className="text-foreground">{session.profile.email}</strong>
            . Enter your master password to open your vaults on this device.
          </>
        )
      }
      headerAction={
        <div className="flex items-center gap-4">
          <TextLink to="/unlock/account">Account settings</TextLink>
          <SignOutButton />
        </div>
      }
    >
      <PrototypeNotice />
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError error={error} />
        <Field label="Master password" error={errors['masterPassword']}>
          {(control) => <PasswordInput name="masterPassword" {...control} />}
        </Field>
        <BusyButton type="submit" busy={busy} busyLabel="Unlocking…">
          Unlock
        </BusyButton>
      </form>
      <FormLinks>
        <TextLink to="/unlock/recover">Forgot master password?</TextLink>
      </FormLinks>
    </AuthScreen>
  );
};

/** What the forgot-master-password flow has done so far. Memory only. */
type RecoverVaultState = {
  keyVerified: boolean;
  newRecoveryKey?: string;
};

type RecoverVaultContext = {
  state: RecoverVaultState;
  update: (changes: Partial<RecoverVaultState>) => void;
};

/** Layout route for /unlock/recover. */
export const RecoverVaultFlow = () => {
  const [state, setState] = React.useState<RecoverVaultState>({ keyVerified: false });

  const update = React.useCallback((changes: Partial<RecoverVaultState>) => {
    setState((current) => ({ ...current, ...changes }));
  }, []);

  return <Outlet context={{ state, update } satisfies RecoverVaultContext} />;
};

const useRecoverVault = () => useOutletContext<RecoverVaultContext>();
const backToStart = <Navigate to="/unlock/recover" replace />;

/** Enter the recovery key. Restores the vault, not sign-in: the user is already signed in. */
export const RecoverKeyPage = () => {
  const { update } = useRecoverVault();
  const navigate = useNavigate();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const recoveryKey = readField(form, 'recoveryKey');

    setBusy(true);
    const result = await authService.verifyRecoveryKey(recoveryKey);
    setBusy(false);

    if (!result.ok) {
      setErrors({
        recoveryKey: 'That doesn’t match your recovery key. Check each group against your kit.',
      });
      return;
    }
    form.reset();
    update({ keyVerified: true });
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
        <Field
          label="Recovery key"
          hint="Sample: SMPL-4K7Q-R2VD-9XTN-B6MH-3JWC-Z8PF-Q5LE"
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
        <TextLink to="/unlock">Back to unlock</TextLink>
      </FormLinks>
    </AuthScreen>
  );
};

/** Choose a new master password after the recovery key checked out. */
export const RecoverNewPasswordPage = () => {
  const { state, update } = useRecoverVault();
  const navigate = useNavigate();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AuthError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  if (!state.keyVerified) return backToStart;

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
    const result = await authService.replaceMasterPassword(masterPassword);
    setBusy(false);
    form.reset();

    if (!result.ok) {
      setError(result.error);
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
        <span>Your other devices will be signed out.</span>
      </FormLinks>
    </AuthScreen>
  );
};

/** The used kit is replaced straight away (PRD §03). */
export const RecoverNewKitPage = () => {
  const { state } = useRecoverVault();
  const navigate = useNavigate();

  if (!state.newRecoveryKey) return backToStart;

  return (
    <AuthScreen
      icon={CircleCheckIcon}
      tone="success"
      title="Master password changed"
      description="Your old recovery kit no longer works. Save this new one."
      headerAction={<SignOutButton />}
    >
      <PrototypeNotice />
      <RecoveryKit recoveryKey={state.newRecoveryKey} />
      <Button onClick={() => navigate('/unlock/recover/confirm-kit')}>I’ve saved it</Button>
    </AuthScreen>
  );
};

export const RecoverConfirmKitPage = () => {
  const { state } = useRecoverVault();
  const { unlock } = useSession();

  if (!state.newRecoveryKey) return backToStart;

  return (
    <AuthScreen
      title="Check your new recovery kit"
      description="Type the last group of your new recovery key, to make sure you saved it."
      headerAction={<SignOutButton />}
    >
      <ConfirmKitForm recoveryKey={state.newRecoveryKey} onConfirmed={unlock}>
        <FormLinks>
          <TextLink to="/unlock/recover/new-kit">Show my new recovery kit again</TextLink>
        </FormLinks>
      </ConfirmKitForm>
    </AuthScreen>
  );
};
