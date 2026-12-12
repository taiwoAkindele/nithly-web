import * as React from 'react';
import { FingerprintIcon } from 'lucide-react';
import { accountService, type AccountError } from '@/account/account-service';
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
const PasskeyCheck = ({ onConfirmed }: { onConfirmed: () => void }) => {
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  const confirm = async () => {
    setFailed(false);
    setBusy(true);
    const result = await accountService.confirmWithPasskey();
    setBusy(false);

    if (!result.ok) {
      setFailed(true);
      return;
    }
    onConfirmed();
  };

  return (
    <>
      <p className="text-muted-foreground">
        For your safety, confirm it’s you with your passkey before you change this.
      </p>
      <AccountErrorAlert error={failed ? 'passkey_cancelled' : undefined} />
      <BusyButton busy={busy} busyLabel="Waiting for your device…" onClick={confirm}>
        <FingerprintIcon aria-hidden />
        Confirm with passkey
      </BusyButton>
    </>
  );
};

/** Shows its children only after a fresh passkey check. */
export const RequirePasskeyCheck = ({ children }: { children: React.ReactNode }) => {
  const [confirmed, setConfirmed] = React.useState(false);
  if (!confirmed) return <PasskeyCheck onConfirmed={() => setConfirmed(true)} />;
  return <>{children}</>;
};
