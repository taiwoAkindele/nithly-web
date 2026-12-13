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
import { authService, demoInbox, type AuthError } from '@/auth/auth-service';
import { useSession } from '@/auth/session';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { AuthScreen } from '../auth-screen';
import {
  authErrorMessages,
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
  const { draft, start } = useSignUpFlow();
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
    setError(undefined);
    setBusy(true);
    // Going back before verification can reuse the code already sent to this address.
    const result =
      email === draft.email && !draft.emailVerified
        ? { ok: true as const }
        : await authService.requestEmailCode(email);
    setBusy(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }
    start({ name, email });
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

/**
 * The demo inbox: what the email to this address said. A stand-in for real
 * email, labelled as such, shown only on the screen that sent it.
 */
const DemoInbox = ({ email, revision }: { email: string; revision: number }) => {
  // Read again whenever a new code is sent.
  const message = React.useMemo(
    () => (revision >= 0 ? demoInbox(email) : undefined),
    [email, revision],
  );
  if (!message) return null;

  return (
    <div className="rounded-md border border-dashed border-input bg-background p-3 text-sm">
      <p className="font-semibold">Demo inbox (simulated email to {email})</p>
      {message.kind === 'code' ? (
        <p>
          Your Nithly code is{' '}
          <span className="font-mono font-semibold tracking-wider">{message.code}</span>. It expires
          in 10 minutes.
        </p>
      ) : (
        <p>Someone tried to create a Nithly account with this address, which already has one.</p>
      )}
    </div>
  );
};

/** Step 2: the code from the email. */
export const SignUpVerifyPage = () => {
  const { draft, update } = useSignUpFlow();
  const navigate = useNavigate();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AuthError>();
  const [busy, setBusy] = React.useState(false);
  const [resent, setResent] = React.useState(false);
  const [sent, setSent] = React.useState(0);
  useFocusFirstError(formRef, errors);

  const { email, name } = draft;
  if (!email || !name) return startOver;

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = readField(event.currentTarget, 'code');

    setError(undefined);
    setBusy(true);
    const result = await authService.verifyEmailCode(email, name, code);
    setBusy(false);

    if (!result.ok) {
      if (result.error === 'invalid_email_code' || result.error === 'expired_email_code') {
        setErrors({ code: authErrorMessages[result.error] });
      } else {
        setError(result.error);
      }
      return;
    }
    const { registrationId, passkeyCreated, recoveryKey } = result.value;
    update({
      emailVerified: true,
      registrationId,
      passkeyCreated,
      ...(recoveryKey ? { recoveryKey } : {}),
    });
    if (recoveryKey) navigate('/signup/recovery-kit');
    else navigate(passkeyCreated ? '/signup/master-password' : '/signup/passkey');
  };

  const resend = async () => {
    setError(undefined);
    setResent(false);
    const result = await authService.requestEmailCode(email);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSent((count) => count + 1);
    setResent(true);
  };

  return (
    <AuthScreen
      step={2}
      icon={MailIcon}
      title="Check your email"
      description={
        <>
          We sent an email to <strong className="text-foreground">{email}</strong>. If the address
          can be used, it has a 6-digit code that expires in 10 minutes.
        </>
      }
      headerAction={signInLink}
    >
      <PrototypeNotice />
      <DemoInbox email={email} revision={sent} />
      <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError error={error} />
        <Field label="Code" error={errors['code']}>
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
          We sent a new email. Earlier codes no longer work.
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

  const { registrationId } = draft;
  if (!draft.emailVerified || !registrationId) return startOver;

  const create = async () => {
    setError(undefined);
    setBusy(true);
    const result = await authService.createPasskey(registrationId);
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

  const { registrationId } = draft;
  if (!draft.passkeyCreated || !registrationId) return startOver;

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
    const result = await authService.setUpVault(registrationId, masterPassword);
    setBusy(false);
    form.reset();

    if (!result.ok) {
      setError(result.error);
      return;
    }
    update({ recoveryKey: result.value.recoveryKey, kitConfirmed: false });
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
  const [error, setError] = React.useState<AuthError>();

  const { recoveryKey, registrationId } = draft;
  if (!recoveryKey || !registrationId) return startOver;

  // The commit point: only now is the account created.
  const create = async () => {
    setError(undefined);
    const result = await authService.completeRegistration(registrationId);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    update({ kitConfirmed: true, account: result.value });
    navigate('/signup/done');
  };

  return (
    <AuthScreen
      step={6}
      title="Check your recovery kit"
      description="Type the last group of your recovery key, to make sure you saved the right one."
      headerAction={signInLink}
    >
      <FormError error={error} />
      <ConfirmKitForm recoveryKey={recoveryKey} onConfirmed={create}>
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
  const { signIn, unlock, invitationId, setReturnTo } = useSession();

  const { account } = draft;
  if (!account || !draft.kitConfirmed) return startOver;

  const open = () => {
    // The route guard then moves on: to an invitation being answered, or the welcome page.
    signIn(account);
    if (!invitationId) setReturnTo('/welcome');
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
