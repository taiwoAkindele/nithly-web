import { useEffect, useRef, useState } from 'react';
import { useFetcher, useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RequestError } from '@/app/layout';
import { VerifyEmail } from '@/features/account/email-verification';
import type { registerOrganization } from './organizations';
import {
  agreementsLoaded,
  usePublishedWorkspaceAgreements,
  WorkspaceAgreementField,
} from './workspace-agreement-field';

/**
 * Creates a workspace from anywhere in the app. The request goes to the workspace
 * list's action, which opens the new workspace when it succeeds.
 */
export const NewWorkspaceDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const registration = useFetcher<typeof registerOrganization>();
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const { pathname } = useLocation();
  const shownAt = useRef(pathname);
  const agreements = usePublishedWorkspaceAgreements(open);
  const pending = registration.state !== 'idle';
  const error = registration.data;

  // Close once the new workspace opens.
  useEffect(() => {
    if (shownAt.current !== pathname) {
      shownAt.current = pathname;
      onOpenChange(false);
    }
  }, [pathname, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New workspace</DialogTitle>
          <DialogDescription>
            A workspace holds one business’s team and, later, its websites and leads. You’ll be its
            owner.
          </DialogDescription>
        </DialogHeader>
        <registration.Form method="post" action="/organizations" className="space-y-4">
          {error && 'message' in error && <RequestError {...error} />}
          {error && 'code' in error && error.code === 'email_unverified' && <VerifyEmail />}
          <input type="hidden" name="operationId" value={operationId} />
          <Field
            label="Workspace name"
            error={error && 'fieldError' in error ? error.fieldError : undefined}
          >
            {(control) => (
              <Input
                {...control}
                name="name"
                autoComplete="organization"
                required
                minLength={2}
                maxLength={100}
                readOnly={pending}
                autoFocus
                onChange={() => setOperationId(crypto.randomUUID())}
              />
            )}
          </Field>
          <WorkspaceAgreementField
            state={agreements}
            error={error && 'agreementError' in error ? error.agreementError : undefined}
            disabled={pending}
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending || !agreementsLoaded(agreements)}>
              {pending ? 'Creating…' : 'Create workspace'}
            </Button>
          </DialogFooter>
        </registration.Form>
      </DialogContent>
    </Dialog>
  );
};
