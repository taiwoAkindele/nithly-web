/**
 * The simulated passkey sheet itself. Loaded only when a prompt is first
 * needed, so the dialog code stays out of the first download.
 */
import { FingerprintIcon } from 'lucide-react';
import { directory } from '@/accounts/directory';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { PasskeyOutcome } from './passkey-prompt';

type PasskeyPromptDialogProps = {
  /** Why the passkey is needed; the dialog is open while this is set. */
  purpose: string | undefined;
  settle: (outcome: PasskeyOutcome) => void;
};

export const PasskeyPromptDialog = ({ purpose, settle }: PasskeyPromptDialogProps) => {
  const open = purpose !== undefined;
  const choices = open ? directory.passkeyChoices() : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) settle({ ok: false, error: 'cancelled' });
      }}
    >
      <DialogContent data-cover-toasts="">
        <DialogHeader>
          <DialogTitle>Simulated passkey prompt</DialogTitle>
          <DialogDescription>
            {purpose} This demo stands in for your device’s passkey sheet. The passkeys below are
            synthetic.
          </DialogDescription>
        </DialogHeader>
        {choices.length > 0 ? (
          <ul className="flex flex-col gap-2" aria-label="Passkeys on this device">
            {choices.map((choice) => (
              <li key={choice.passkeyId}>
                <Button
                  variant="secondary"
                  className="h-auto w-full justify-start gap-3 py-3 text-left"
                  onClick={() => settle({ ok: true, passkeyId: choice.passkeyId })}
                >
                  <FingerprintIcon aria-hidden />
                  <span className="flex flex-col">
                    <span className="font-medium">{choice.name}</span>
                    <span className="text-muted-foreground text-sm">
                      {choice.email} · {choice.passkeyName}
                    </span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">There are no passkeys on this device.</p>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => settle({ ok: false, error: 'unsupported' })}>
            This device can’t use passkeys
          </Button>
          <Button variant="secondary" onClick={() => settle({ ok: false, error: 'cancelled' })}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
