import * as React from 'react';
import { LoaderCircleIcon } from 'lucide-react';
import { Link } from 'react-router';
import type { AuthError } from '@/auth/auth-service';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';

export type FieldErrors = Partial<Record<string, string>>;

/** Shown on every step whose real work waits for the backend or the R0 review. */
export const PrototypeNotice = () => {
  return (
    <Alert title="Demo" variant="info">
      Synthetic sample accounts only. Nothing is sent or stored, and a refresh resets it.
    </Alert>
  );
};

export const authErrorMessages: Record<AuthError, string> = {
  invalid_email_code: 'That code isn’t right. Check the latest email, or send a new code.',
  expired_email_code: 'That code has expired. Send a new code and try again.',
  resend_too_soon: 'A code was just sent. Wait 30 seconds before asking for another.',
  passkey_cancelled: 'Your device didn’t finish the passkey step. Try again when you’re ready.',
  passkey_unsupported:
    'This device can’t use passkeys. Use a device with your passkey, or a recovery code.',
  unknown_passkey: 'That passkey isn’t registered with Nithly. Try another one.',
  invalid_recovery_code: 'That email and recovery code don’t match. Check them and try again.',
  invalid_recovery_key: 'That doesn’t match your recovery key. Check each group against your kit.',
  wrong_master_password: 'That master password isn’t right. Try again.',
  sample_password_required:
    'This demo only accepts sample passwords. Start your master password with “sample”.',
  registration_expired: 'This sign-up has expired. Start again; nothing was created.',
  recovery_expired:
    'This recovery has expired. Start again; your master password and kit haven’t changed.',
  session_ended: 'You were signed out. Sign in again to continue.',
  unavailable: 'Nithly can’t be reached right now. Try again in a moment.',
};

/** A failure that isn't tied to one field. */
export const FormError = ({ error }: { error: AuthError | undefined }) => {
  if (!error) return null;
  return <Alert title={authErrorMessages[error]} variant="danger" />;
};

/** Moves focus to the first field with an error after a failed submit. */
export const useFocusFirstError = (
  formRef: React.RefObject<HTMLFormElement | null>,
  errors: FieldErrors,
) => {
  React.useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors, formRef]);
};

export const BusyButton = ({
  busy,
  busyLabel,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { busy: boolean; busyLabel: string }) => {
  return (
    <Button {...props} disabled={busy} aria-live="polite">
      {busy ? (
        <>
          <LoaderCircleIcon className="animate-spin" aria-hidden />
          {busyLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
};

/** Centred links under a form. */
export const FormLinks = ({ children }: { children: React.ReactNode }) => {
  return (
    <div className="flex flex-col items-center gap-1 text-[0.9375rem] text-muted-foreground">
      {children}
    </div>
  );
};

export const TextLink = ({ to, children }: { to: string; children: React.ReactNode }) => {
  return (
    <Button asChild variant="link" className="min-h-(--control-min-height)">
      <Link to={to}>{children}</Link>
    </Button>
  );
};

export const MIN_MASTER_PASSWORD_LENGTH = 12;

export const validateNewMasterPassword = (password: string, confirmation: string): FieldErrors => {
  if (password.length < MIN_MASTER_PASSWORD_LENGTH) {
    return { masterPassword: `Use at least ${MIN_MASTER_PASSWORD_LENGTH} characters.` };
  }
  if (password !== confirmation) {
    return { confirmMasterPassword: 'The two passwords don’t match.' };
  }
  return {};
};

/** New master password, typed twice. Read from the form on submit; never kept in state. */
export const NewMasterPasswordFields = ({
  label = 'Master password',
  errors,
}: {
  label?: string;
  errors: FieldErrors;
}) => {
  return (
    <>
      <Field
        label={label}
        hint={`At least ${MIN_MASTER_PASSWORD_LENGTH} characters. A short sentence is easy to remember.`}
        error={errors['masterPassword']}
      >
        {(control) => <PasswordInput name="masterPassword" {...control} />}
      </Field>
      <Field label="Type it again" error={errors['confirmMasterPassword']}>
        {(control) => <PasswordInput name="confirmMasterPassword" {...control} />}
      </Field>
    </>
  );
};

/** Reads a text field from a submitted form. */
export const readField = (form: HTMLFormElement, name: string): string => {
  const value = new FormData(form).get(name);
  return typeof value === 'string' ? value : '';
};
