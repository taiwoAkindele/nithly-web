// The addresses replies to a workspace's emails go to: adding one, and taking one away.
import { useState } from 'react';
import { useFetcher } from 'react-router';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { addReplyAddress, type ReplyAddress } from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { FormDialog } from '@/features/contacts/contact-dialogs';
import { useFeedback } from '@/hooks/use-feedback';
import { automationRequest, type AutomationResult } from './automation-route';

export const AddReplyAddressDialog = ({
  orgId,
  onClose,
}: {
  orgId: string;
  onClose: () => void;
}) => {
  const adding = useFetcher<AutomationResult>();
  const [email, setEmail] = useState('');
  const [checked, setChecked] = useState(false);
  useFeedback(adding, { inlineErrors: true, onDone: onClose });
  const input = addReplyAddress.safeParse({ email });
  const refused = adding.state === 'idle' ? adding.data?.fields?.['email'] : undefined;
  return (
    <FormDialog
      title="Add a reply address"
      description="Your own account address works straight away. Any other address gets an email first, and someone who reads it must confirm within 3 days."
      submit="Add address"
      busyText="Adding…"
      fetcher={adding}
      onClose={onClose}
      onSubmit={() => {
        setChecked(true);
        if (!input.success) return;
        void adding.submit(...automationRequest(orgId, { intent: 'add-reply', input: input.data }));
      }}
    >
      <Field
        label="Email address"
        error={
          checked && !input.success
            ? 'Enter an email address, such as name@example.com.'
            : (refused ?? undefined)
        }
      >
        {(control) => (
          <Input
            {...control}
            type="email"
            autoComplete="email"
            maxLength={254}
            readOnly={adding.state !== 'idle'}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
      </Field>
    </FormDialog>
  );
};

export const RemoveReplyAddressDialog = ({
  orgId,
  address,
  onClose,
}: {
  orgId: string;
  address: ReplyAddress;
  onClose: () => void;
}) => {
  const removing = useFetcher<AutomationResult>();
  const pending = removing.state !== 'idle';
  useFeedback(removing, { inlineErrors: true, onDone: onClose });
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Remove {address.email}?</AlertDialogTitle>
          <AlertDialogDescription>
            Workflows can’t send replies to it any more. To use it again, add it again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!pending && removing.data?.error && <RequestError {...removing.data.error} />}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              void removing.submit(
                ...automationRequest(orgId, { intent: 'remove-reply', addressId: address.id }),
              )
            }
          >
            {pending ? 'Removing…' : 'Remove address'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
