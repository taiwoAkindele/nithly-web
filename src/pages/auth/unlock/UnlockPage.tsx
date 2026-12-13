import * as React from 'react';
import { LockIcon } from 'lucide-react';
import type { AuthError } from '@/auth/auth-service';
import { loadAuthService } from '@/auth/load-auth-service';
import { useSession, useSignedIn } from '@/auth/session';
import { useSignOut } from '@/auth/use-sign-out';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';
import { AuthScreen } from '../auth-screen';
import {
  BusyButton,
  FormError,
  FormLinks,
  PrototypeNotice,
  TextLink,
  readField,
  useFocusFirstError,
  type FieldErrors,
} from '../form-parts';

/** Sign out, shown in the header of every screen for a signed-in but locked account. */
export const SignOutButton = () => {
  const leave = useSignOut();

  return (
    <Button variant="link" className="min-h-(--control-min-height)" onClick={leave}>
      Sign out
    </Button>
  );
};

/** Unlock with the master password. Signing in and unlocking are separate (SEC §03). */
export const UnlockPage = () => {
  const { unlock } = useSession();
  const { accountId, sessionId, profile } = useSignedIn();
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
    const authService = await loadAuthService();
    const result = await authService.unlockVault({ accountId, sessionId }, masterPassword);
    setBusy(false);
    form.reset();

    if (!result.ok) {
      if (result.error === 'wrong_master_password') {
        setErrors({ masterPassword: 'That master password isn’t right. Try again.' });
      } else {
        setError(result.error);
      }
      return;
    }
    unlock();
  };

  return (
    <AuthScreen
      icon={LockIcon}
      title="Unlock your vault"
      description={
        <>
          You’re signed in as <strong className="text-foreground">{profile.email}</strong>. Enter
          your master password to open your vaults on this device.
        </>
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
