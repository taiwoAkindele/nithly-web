import * as React from 'react';
import { CopyIcon, DownloadIcon } from 'lucide-react';
import { normaliseKey } from '@/auth/auth-service';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { readField, useFocusFirstError, type FieldErrors } from './form-parts';

const kitText = (recoveryKey: string) =>
  [
    'Nithly recovery kit — SYNTHETIC DEMO',
    'This sample key protects nothing. It works only in the Nithly demo until you refresh.',
    '',
    `Recovery key: ${recoveryKey}`,
    '',
    'If you forget your master password, this key is the only way back into your vault.',
    'Keep it somewhere safe and offline. Nithly cannot recover it for you.',
    '',
  ].join('\n');

/** The recovery key, with Copy and Download. Both happen only when the user asks. */
export const RecoveryKit = ({ recoveryKey }: { recoveryKey: string }) => {
  const notify = useToast();

  const copy = () => {
    void navigator.clipboard?.writeText(recoveryKey).catch(() => undefined);
    notify({ title: 'Recovery key copied', variant: 'success' });
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([kitText(recoveryKey)], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nithly-recovery-kit.txt';
    link.click();
    URL.revokeObjectURL(url);
    notify({ title: 'Recovery kit downloaded', variant: 'success' });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-md border border-dashed border-input bg-background p-4">
        <p className="text-sm font-semibold text-muted-foreground">
          Recovery key <span className="font-normal">(synthetic demo)</span>
        </p>
        <p className="font-mono text-base font-semibold tracking-wider break-all">{recoveryKey}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={copy}>
          <CopyIcon aria-hidden />
          Copy
        </Button>
        <Button variant="secondary" onClick={download}>
          <DownloadIcon aria-hidden />
          Download
        </Button>
      </div>
    </div>
  );
};

const lastGroup = (recoveryKey: string) => recoveryKey.split('-').at(-1) ?? '';

/** Asks for the last group of the key, to prove the kit was saved (PRD P-01). */
export const ConfirmKitForm = ({
  recoveryKey,
  onConfirmed,
  children,
}: {
  recoveryKey: string;
  onConfirmed: () => void | Promise<void>;
  /** Rendered under the button. */
  children?: React.ReactNode;
}) => {
  const formRef = React.useRef<HTMLFormElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  useFocusFirstError(formRef, errors);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const typed = normaliseKey(readField(event.currentTarget, 'lastGroup'));

    if (typed !== normaliseKey(lastGroup(recoveryKey))) {
      setErrors({
        lastGroup: 'That doesn’t match your recovery key. Check the kit and try again.',
      });
      return;
    }
    void onConfirmed();
  };

  return (
    <form ref={formRef} noValidate onSubmit={submit} className="flex flex-col gap-5">
      <Field label="Last group" error={errors['lastGroup']}>
        {(control) => (
          <Input
            name="lastGroup"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-mono uppercase"
            {...control}
          />
        )}
      </Field>
      <Button type="submit">Confirm</Button>
      {children}
    </form>
  );
};
