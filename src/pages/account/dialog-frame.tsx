import * as React from 'react';
import { FingerprintIcon } from 'lucide-react';
import { type AccountError } from '@/account/account-service';
import { PasskeyProofProvider, useAccountService } from '@/account/use-account-service';
import { usePasskeyPrompt } from '@/auth/passkey-prompt';
import { Alert } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { BusyButton } from '../auth/form-parts';

export const accountErrorMessages: Record<AccountError, string> = {
  passkey_cancelled: 'Your device didn’t finish the passkey check. Try again when you’re ready.',
  passkey_unsupported:
    'This device can’t use passkeys. Use a device with one of your passkeys to make this change.',
  wrong_account_passkey:
    'That passkey isn’t for the account you’re signed in to. Choose one of your own passkeys.',
  reauthentication_required: 'Confirm it’s you with your passkey again, then retry.',
  email_taken: 'That email address can’t be used. Check it, or try another one.',
  sample_password_required:
    'This demo only accepts sample passwords. Start the new master password with “sample”.',
  invalid_email_code: 'That code isn’t right or has expired. Check the email and try again.',
  wrong_master_password: 'That isn’t your current master password.',
  last_passkey: 'You can’t remove your only passkey. Add another one first.',
  unavailable: 'Nithly can’t be reached right now. Try again in a moment.',
};

export const AccountErrorAlert = ({ error }: { error: AccountError | undefined }) => {
  if (!error) return null;
  return <Alert title={accountErrorMessages[error]} variant="danger" />;
};

/**
 * A dialog for one account action. Its content starts fresh each time it opens,
 * so nothing typed in an earlier attempt is left behind.
 */
export const ActionDialog = ({
  trigger,
  title,
  description,
  coverToasts,
  onClosed,
  children,
}: {
  trigger: React.ReactNode;
  title: string;
  description: string;
  coverToasts?: boolean;
  /** Called after the dialog closes, to refresh what the page shows. */
  onClosed?: () => void;
  children: (close: () => void) => React.ReactNode;
}) => {
  const [open, setOpen] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  const changeOpen = (next: boolean) => {
    setOpen(next);
    if (next) setAttempt((current) => current + 1);
    else onClosed?.();
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent data-cover-toasts={coverToasts ? '' : undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div key={attempt} className="flex flex-col gap-5">
          {children(() => changeOpen(false))}
        </div>
      </DialogContent>
    </Dialog>
  );
};

/** The fresh passkey check SEC §04 asks for before a high-risk change. */
const PasskeyCheck = ({ onConfirmed }: { onConfirmed: (proof: string) => void }) => {
  const accountService = useAccountService();
  const requestPasskey = usePasskeyPrompt();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<AccountError>();

  const confirm = async () => {
    setError(undefined);
    setBusy(true);
    const passkey = await requestPasskey({ purpose: 'Confirm it’s you before this change.' });
    if (!passkey.ok) {
      setBusy(false);
      setError(passkey.error === 'unsupported' ? 'passkey_unsupported' : 'passkey_cancelled');
      return;
    }

    const result = await accountService.confirmWithPasskey(passkey.passkeyId);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onConfirmed(result.value);
  };

  return (
    <>
      <p className="text-muted-foreground">
        For your safety, confirm it’s you with your passkey before you change this.
      </p>
      <AccountErrorAlert error={error} />
      <BusyButton busy={busy} busyLabel="Waiting for your device…" onClick={confirm}>
        <FingerprintIcon aria-hidden />
        Confirm with passkey
      </BusyButton>
    </>
  );
};

/**
 * Shows its children only after a fresh passkey check, and gives the account
 * actions inside it that check. The service still verifies it on every change.
 */
export const RequirePasskeyCheck = ({ children }: { children: React.ReactNode }) => {
  const [proof, setProof] = React.useState<string>();
  if (!proof) return <PasskeyCheck onConfirmed={setProof} />;
  return <PasskeyProofProvider value={proof}>{children}</PasskeyProofProvider>;
};
