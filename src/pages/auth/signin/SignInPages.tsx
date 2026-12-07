import * as React from 'react';
import { FingerprintIcon, KeyRoundIcon } from 'lucide-react';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { authService, type AuthError } from '@/auth/auth-service';
import { useSession } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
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

const createAccountLink = <TextLink to="/signup">Create account</TextLink>;

/** Sign in with a passkey. No email or password to type (SEC §04). */
export const SignInPage = () => {
  const { signIn } = useSession();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AuthError>();

  const start = async () => {
    setError(undefined);
    setBusy(true);
    const result = await authService.signInWithPasskey();
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    signIn({ email: result.value.email, name: result.value.name });
  };

  return (
    <AuthScreen
      title="Sign in to Nithly"
      description="Use the passkey on this device, or one on your phone."
      headerAction={createAccountLink}
    >
      <PrototypeNotice />
      <FormError error={error} />
      <BusyButton busy={busy} busyLabel="Waiting for your device…" onClick={start}>
        <FingerprintIcon aria-hidden />
        Sign in with a passkey
      </BusyButton>
      <FormLinks>
        <TextLink to="/signin/help">Can’t sign in?</TextLink>
      </FormLinks>
    </AuthScreen>
  );
};

/** The choice screen that stands in for "forgot password". */
export const CantSignInPage = () => {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AuthError>();

  const signInWithAnotherPasskey = async () => {
    setError(undefined);
    setBusy(true);
    const result = await authService.signInWithPasskey();
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    signIn({ email: result.value.email, name: result.value.name });
  };

  return (
    <AuthScreen
      title="Can’t sign in?"
      description="Choose what you still have."
      headerAction={createAccountLink}
    >
      <FormError error={error} />
      <div className="flex flex-col gap-3">
        <BusyButton
          variant="secondary"
          className="h-auto justify-start py-3 text-left whitespace-normal"
          busy={busy}
          busyLabel="Waiting for your device…"
          onClick={signInWithAnotherPasskey}
        >
          <FingerprintIcon aria-hidden />
          <span className="flex flex-col">
            Use another passkey
            <span className="text-sm font-normal text-muted-foreground">
              On your phone, a security key or another computer
            </span>
          </span>
        </BusyButton>
        <Button
          variant="secondary"
          className="h-auto justify-start py-3 text-left whitespace-normal"
          onClick={() => navigate('/signin/recovery-code')}
        >
          <KeyRoundIcon aria-hidden />
          <span className="flex flex-col">
            Use a recovery code
            <span className="text-sm font-normal text-muted-foreground">
              One of the single-use codes you saved
            </span>
          </span>
        </Button>
      </div>
      <Alert title="We can’t sign you in by email" variant="warning">
        That keeps someone with access to your inbox out of your account.
      </Alert>
      <FormLinks>
        <TextLink to="/signin">Back to sign in</TextLink>
      </FormLinks>
    </AuthScreen>
  );
};

const emailSchema = z.email();

/** Sign in with a single-use recovery code. Restores sign-in only, not the vault. */
export const RecoveryCodePage = () => {
  const { signInWithRecoveryCode } = useSession();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AuthError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const email = readField(form, 'email').trim();
    const code = readField(form, 'recoveryCode');

    if (!emailSchema.safeParse(email).success) {
      setErrors({ email: 'Enter an email address like name@example.com.' });
      return;
    }

    setErrors({});
    setError(undefined);
    setBusy(true);
    const result = await authService.signInWithRecoveryCode(email, code);
    setBusy(false);

    if (!result.ok) {
      // One message for a wrong email or a wrong code, so it doesn't reveal who has an account.
      setError(result.error);
      return;
    }
    signInWithRecoveryCode(
      { email: result.value.email, name: result.value.name },
      result.value.codesLeft,
    );
  };

  return (
    <AuthScreen
      title="Use a recovery code"
      description="Each code works once. We’ll email you to say one was used."
      headerAction={createAccountLink}
    >
      <PrototypeNotice />
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError error={error} />
        <Field label="Email" error={errors['email']}>
          {(control) => <Input name="email" type="email" autoComplete="email" {...control} />}
        </Field>
        <Field label="Recovery code" hint="Sample: any 12 letters or digits.">
          {(control) => (
            <Input
              name="recoveryCode"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX"
              className="font-mono"
              {...control}
            />
          )}
        </Field>
        <BusyButton type="submit" busy={busy} busyLabel="Checking…">
          Sign in
        </BusyButton>
      </form>
      <FormLinks>
        <TextLink to="/signin/help">Back</TextLink>
      </FormLinks>
    </AuthScreen>
  );
};

/** After a recovery code: add a passkey on this device. */
export const NewPasskeyPage = () => {
  const { session, finishRecoverySignIn } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AuthError>();
  const codesLeft = session.status === 'locked' ? session.recoveryCodesLeft : undefined;

  const goToUnlock = () => {
    finishRecoverySignIn();
    navigate('/unlock', { replace: true });
  };

  const add = async () => {
    setError(undefined);
    setBusy(true);
    const result = await authService.addPasskey();
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    goToUnlock();
  };

  return (
    <AuthScreen
      icon={FingerprintIcon}
      title="Add a passkey on this device"
      description="You’re signed in. Add a passkey now, so you won’t need a recovery code next time."
    >
      {codesLeft !== undefined && (
        <Alert title="That recovery code is now used up" variant="success">
          You have {codesLeft} left. Make new ones in Account if you’re running low.
        </Alert>
      )}
      <PrototypeNotice />
      <FormError error={error} />
      <BusyButton busy={busy} busyLabel="Waiting for your device…" onClick={add}>
        Add passkey
      </BusyButton>
      <FormLinks>
        <Button variant="link" className="min-h-(--control-min-height)" onClick={goToUnlock}>
          Skip for now
        </Button>
      </FormLinks>
    </AuthScreen>
  );
};
