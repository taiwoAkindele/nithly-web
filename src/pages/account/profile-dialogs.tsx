import * as React from 'react';
import { z } from 'zod';
import {
  AUTO_LOCK_CHOICES,
  demoEmailCode,
  isAutoLockMinutes,
  type AccountError,
  type AutoLockMinutes,
} from '@/account/account-service';
import { useAutoLock } from '@/account/auto-lock';
import { useAccountService } from '@/account/use-account-service';
import { useProfile, useSession, useSignedIn } from '@/auth/session';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  BusyButton,
  PrototypeNotice,
  readField,
  useFocusFirstError,
  type FieldErrors,
} from '../auth/form-parts';
import { AccountErrorAlert, ActionDialog, RequirePasskeyCheck } from './dialog-frame';

const emailSchema = z.email();

/** Enter the code sent to the new address. Only then does the email change. */
const ConfirmNewEmail = ({ newEmail, onDone }: { newEmail: string; onDone: () => void }) => {
  const accountService = useAccountService();
  const { accountId } = useSignedIn();
  const { updateProfile } = useSession();
  const notify = useToast();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [busy, setBusy] = React.useState(false);
  const [sending, setSending] = React.useState(true);
  const [error, setError] = React.useState<AccountError>();
  /** The demo inbox: the synthetic code a real email would carry. */
  const [inboxCode, setInboxCode] = React.useState<string>();
  useFocusFirstError(formRef, errors);

  React.useEffect(() => {
    let cancelled = false;
    void accountService.requestEmailChange(newEmail).then((result) => {
      if (cancelled) return;
      setSending(false);
      if (!result.ok) setError(result.error);
      else setInboxCode(demoEmailCode(accountId));
    });
    return () => {
      cancelled = true;
    };
  }, [accountService, accountId, newEmail]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = readField(event.currentTarget, 'code');

    setBusy(true);
    const result = await accountService.confirmEmailChange(newEmail, code);
    setBusy(false);

    if (!result.ok) {
      setErrors({ code: 'That code isn’t right or has expired. Check the email and try again.' });
      return;
    }
    updateProfile({ email: newEmail });
    notify({ title: 'Email changed', variant: 'success' });
    onDone();
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <p className="text-muted-foreground">
        {sending ? 'Sending a code to ' : 'We sent a 6-digit code to '}
        <strong className="text-foreground">{newEmail}</strong>. Your email changes once you enter
        it.
      </p>
      <PrototypeNotice />
      <AccountErrorAlert error={error} />
      {inboxCode && (
        <p className="rounded-md border border-dashed border-input bg-background p-3 text-sm">
          <span className="font-semibold">Demo inbox (simulated email):</span> your code is{' '}
          <span className="font-mono font-semibold tracking-wider">{inboxCode}</span>
        </p>
      )}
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
        Change email
      </BusyButton>
    </form>
  );
};

type ProfileStep = { kind: 'form' } | { kind: 'confirm-email'; newEmail: string };

/**
 * Edit name and email. A name change saves straight away; an email change needs
 * a passkey check and a code sent to the new address.
 */
export const EditProfileDialog = ({ onClosed }: { onClosed: () => void }) => {
  return (
    <ActionDialog
      trigger={<Button variant="secondary">Edit</Button>}
      title="Edit profile"
      description="Your name is shown to people you share information with."
      onClosed={onClosed}
    >
      {(close) => <EditProfileContent close={close} />}
    </ActionDialog>
  );
};

const EditProfileContent = ({ close }: { close: () => void }) => {
  const accountService = useAccountService();
  const profile = useProfile();
  const { updateProfile } = useSession();
  const notify = useToast();
  const formRef = React.useRef<HTMLFormElement>(null);
  const [step, setStep] = React.useState<ProfileStep>({ kind: 'form' });
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [error, setError] = React.useState<AccountError>();
  const [busy, setBusy] = React.useState(false);
  useFocusFirstError(formRef, errors);

  if (step.kind === 'confirm-email') {
    return (
      <RequirePasskeyCheck>
        <ConfirmNewEmail newEmail={step.newEmail} onDone={close} />
      </RequirePasskeyCheck>
    );
  }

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

    if (name !== profile.name) {
      setBusy(true);
      const result = await accountService.updateName(name);
      setBusy(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      updateProfile({ name });
      notify({ title: 'Name saved', variant: 'success' });
    }

    if (email.toLowerCase() !== profile.email.toLowerCase()) {
      setStep({ kind: 'confirm-email', newEmail: email });
      return;
    }
    close();
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <AccountErrorAlert error={error} />
      <Field label="Name" error={errors['name']}>
        {(control) => (
          <Input name="name" autoComplete="name" defaultValue={profile.name} {...control} />
        )}
      </Field>
      <Field
        label="Email"
        hint="Changing it needs your passkey and a code sent to the new address."
        error={errors['email']}
      >
        {(control) => (
          <Input
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={profile.email}
            {...control}
          />
        )}
      </Field>
      <BusyButton type="submit" busy={busy} busyLabel="Saving…">
        Save
      </BusyButton>
    </form>
  );
};

const minutesLabel = (minutes: number) => `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;

/** How long the vault stays unlocked without activity. Saved with the account, on the server. */
export const AutoLockDialog = () => {
  return (
    <ActionDialog
      trigger={<Button variant="secondary">Change</Button>}
      title="Lock after inactivity"
      description="Nithly locks your vault on every device after this long without activity."
    >
      {(close) => <AutoLockContent close={close} />}
    </ActionDialog>
  );
};

const AutoLockContent = ({ close }: { close: () => void }) => {
  const { minutes, setMinutes } = useAutoLock();
  const notify = useToast();
  const [choice, setChoice] = React.useState<AutoLockMinutes>(minutes);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const labelId = React.useId();

  const save = async () => {
    setFailed(false);
    setBusy(true);
    const saved = await setMinutes(choice);
    setBusy(false);

    if (!saved) {
      setFailed(true);
      return;
    }
    notify({ title: `Locks after ${minutesLabel(choice)}`, variant: 'success' });
    close();
  };

  return (
    <>
      <AccountErrorAlert error={failed ? 'unavailable' : undefined} />
      <div className="flex flex-col gap-2">
        <Label id={labelId} asChild>
          <span>Lock after</span>
        </Label>
        <ToggleGroup
          type="single"
          value={String(choice)}
          onValueChange={(value) => {
            const next = Number(value);
            if (isAutoLockMinutes(next)) setChoice(next);
          }}
          aria-labelledby={labelId}
          className="flex-wrap"
        >
          {AUTO_LOCK_CHOICES.map((option) => (
            <ToggleGroupItem key={option} value={String(option)}>
              {minutesLabel(option)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <BusyButton busy={busy} busyLabel="Saving…" onClick={save}>
        Save
      </BusyButton>
    </>
  );
};

export { minutesLabel };
