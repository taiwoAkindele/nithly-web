import * as React from 'react';
import {
  CircleCheckIcon,
  FileKeyIcon,
  FingerprintIcon,
  KeyRoundIcon,
  MailIcon,
} from 'lucide-react';
import { Navigate, useNavigate } from 'react-router';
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
  NewMasterPasswordFields,
  PrototypeNotice,
  TextLink,
  readField,
  useFocusFirstError,
  validateNewMasterPassword,
  type FieldErrors,
} from '../form-parts';
import { ConfirmKitForm, RecoveryKit } from '../recovery-kit';
import { useSignUpFlow } from './signup-flow';

const signInLink = <TextLink to="/signin">Sign in</TextLink>;
const startOver = <Navigate to="/signup" replace />;

const emailSchema = z.email();

/** Step 1: email. */
export const SignUpEmailPage = () => {
  const { draft, update } = useSignUpFlow();
  const navigate = useNavigate();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AuthError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = readField(form, 'name').trim();
    const email = readField(form, 'email').trim();
    const fieldErrors: FieldErrors = {};

    if (!name) fieldErrors['name'] = 'Enter your name.';
    if (!emailSchema.safeParse(email).success) {
      fieldErrors['email'] = 'Enter an email address like name@example.com.';
    }

    setErrors(fieldErrors);
    if (Object.keys(fieldErrors).length > 0) return;

    setErrors({});
    setBusy(true);
    const result = await authService.requestEmailCode(email);
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    update({ name, email, emailVerified: false });
    navigate('/signup/verify');
  };

  return (
    <AuthScreen
      step={1}
      title="Create your Nithly account"
      description="Start with your name and email. We’ll send a code to check the email is yours."
      headerAction={signInLink}
    >
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError error={error} />
        <Field
          label="Your name"
          hint="How Nithly greets you, and what people you share with see."
          error={errors['name']}
        >
          {(control) => (
            <Input name="name" autoComplete="name" defaultValue={draft.name} {...control} />
          )}
        </Field>
        <Field label="Email" error={errors['email']}>
          {(control) => (
            <Input
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={draft.email}
              {...control}
            />
          )}
        </Field>
        <BusyButton type="submit" busy={busy} busyLabel="Sending code…">
          Continue
        </BusyButton>
      </form>
      <FormLinks>
        <span>
          Already have an account? <TextLink to="/signin">Sign in</TextLink>
        </span>
      </FormLinks>
    </AuthScreen>
  );
};

/** Step 2: the code from the email. */
export const SignUpVerifyPage = () => {
  const { draft, update } = useSignUpFlow();
  const navigate = useNavigate();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [busy, setBusy] = React.useState(false);
  const [resent, setResent] = React.useState(false);
  useFocusFirstError(formRef, errors);

  const { email } = draft;
  if (!email) return startOver;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = readField(event.currentTarget, 'code');

    setBusy(true);
    const result = await authService.verifyEmailCode(email, code);
    setBusy(false);

    if (!result.ok) {
      setErrors({ code: 'That code isn’t right or has expired. Check the email and try again.' });
      return;
    }
    update({ emailVerified: true });
    navigate('/signup/passkey');
  };

  const resend = async () => {
    await authService.requestEmailCode(email);
    setResent(true);
  };

  return (
    <AuthScreen
      step={2}
      icon={MailIcon}
      title="Check your email"
      description={
        <>
          We sent a 6-digit code to <strong className="text-foreground">{email}</strong>. It expires
          in 10 minutes.
        </>
      }
      headerAction={signInLink}
    >
      <PrototypeNotice />
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Code" hint="Sample: any 6 digits." error={errors['code']}>
          {(control) => (
            <Input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              {...control}
            />
          )}
        </Field>
        <BusyButton type="submit" busy={busy} busyLabel="Checking…">
          Verify email
        </BusyButton>
      </form>
      {resent && (
        <p role="status" className="text-center text-sm text-muted-foreground">
          We sent a new code.
        </p>
      )}
      <FormLinks>
        <Button variant="link" className="min-h-(--control-min-height)" onClick={resend}>
          Send a new code
        </Button>
        <TextLink to="/signup">Use a different email</TextLink>
      </FormLinks>
    </AuthScreen>
  );
};

/** Step 3: passkey. */
export const SignUpPasskeyPage = () => {
  const { draft, update } = useSignUpFlow();
  const navigate = useNavigate();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AuthError>();

  if (!draft.emailVerified) return startOver;

  const create = async () => {
    setError(undefined);
    setBusy(true);
    const result = await authService.createPasskey();
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    update({ passkeyCreated: true });
    navigate('/signup/master-password');
  };

  return (
    <AuthScreen
      step={3}
      icon={FingerprintIcon}
      title="Create a passkey"
      description="A passkey signs you in with your fingerprint, face or device PIN. There’s nothing to type and nothing to steal."
      headerAction={signInLink}
    >
      <PrototypeNotice />
      <FormError error={error} />
      <BusyButton busy={busy} busyLabel="Waiting for your device…" onClick={create}>
        Create passkey
      </BusyButton>
      <FormLinks>
        <span>You can add more passkeys later in Account.</span>
      </FormLinks>
    </AuthScreen>
  );
};

/** Step 4: master password. */
export const SignUpMasterPasswordPage = () => {
  const { draft, update } = useSignUpFlow();
  const navigate = useNavigate();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AuthError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  if (!draft.passkeyCreated) return startOver;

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
    const result = await authService.setUpVault(masterPassword);
    setBusy(false);
    form.reset();

    if (!result.ok) {
      setError(result.error);
      return;
    }
    update({ recoveryKey: result.value.recoveryKey });
    navigate('/signup/recovery-kit');
  };

  return (
    <AuthScreen
      step={4}
      icon={KeyRoundIcon}
      title="Choose your master password"
      description="This unlocks your vault on your device. It’s different from your passkey."
      headerAction={signInLink}
    >
      <Alert title="Nithly can’t reset this" variant="warning">
        We never see it. If you forget it, only your recovery kit (next step) gets you back in.
      </Alert>
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError error={error} />
        <NewMasterPasswordFields errors={errors} />
        <BusyButton type="submit" busy={busy} busyLabel="Setting up your vault…">
          Continue
        </BusyButton>
      </form>
    </AuthScreen>
  );
};

/** Step 5: save the recovery kit. */
export const SignUpRecoveryKitPage = () => {
  const { draft } = useSignUpFlow();
  const navigate = useNavigate();

  if (!draft.recoveryKey) return startOver;

  return (
    <AuthScreen
      step={5}
      icon={FileKeyIcon}
      title="Save your recovery kit"
      description="If you forget your master password, this is the only way back into your vault."
      headerAction={signInLink}
    >
      <PrototypeNotice />
      <RecoveryKit recoveryKey={draft.recoveryKey} />
      <Button onClick={() => navigate('/signup/confirm-kit')}>I’ve saved it</Button>
    </AuthScreen>
  );
};

/** Step 6: prove the kit was saved. */
export const SignUpConfirmKitPage = () => {
  const { draft, update } = useSignUpFlow();
  const navigate = useNavigate();

  if (!draft.recoveryKey) return startOver;

  return (
    <AuthScreen
      step={6}
      title="Check your recovery kit"
      description="Type the last group of your recovery key, to make sure you saved the right one."
      headerAction={signInLink}
    >
      <ConfirmKitForm
        recoveryKey={draft.recoveryKey}
        onConfirmed={() => {
          update({ kitConfirmed: true });
          navigate('/signup/done');
        }}
      >
        <FormLinks>
          <TextLink to="/signup/recovery-kit">Show my recovery kit again</TextLink>
        </FormLinks>
      </ConfirmKitForm>
    </AuthScreen>
  );
};

/** Step 7: done. */
export const SignUpDonePage = () => {
  const { draft } = useSignUpFlow();
  const { signIn, unlock } = useSession();

  const { name, email } = draft;
  if (!name || !email || !draft.kitConfirmed) return startOver;

  const open = () => {
    // The route guard then moves on to the app.
    signIn({ name, email });
    unlock();
  };

  return (
    <AuthScreen
      step={7}
      icon={CircleCheckIcon}
      tone="success"
      title="You’re all set"
      description="Your account is ready, and we made a Personal vault for you."
    >
      <Alert title="One more thing, when you have a minute" variant="success">
        Add a second passkey in Account, so you can still sign in if you lose this device.
      </Alert>
      <Button onClick={open}>Open Nithly</Button>
    </AuthScreen>
  );
};
