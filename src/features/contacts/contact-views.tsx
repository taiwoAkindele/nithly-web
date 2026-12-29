// Saved views and tags: the dialogs that keep them.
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  contactLimits,
  type ContactOptions,
  type ContactView,
  type ContactViewInput,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { CheckField } from '@/features/forms/builder-controls';
import { useFeedback } from '@/hooks/use-feedback';
import { asJson, sendJson } from './contact-controls';
import { FormDialog } from './contact-dialogs';
import type { ContactsResult, ListIntent } from './contact-route';

const listPath = (orgId: string) => ({ ...sendJson, action: `/organizations/${orgId}/contacts` });

export const SaveViewDialog = ({
  orgId,
  view,
  current,
  canShare,
  onSaved,
  onClose,
}: {
  orgId: string;
  /** The view to change, or null for a new one. */
  view: ContactView | null;
  current: Omit<ContactViewInput, 'name' | 'shared'>;
  canShare: boolean;
  onSaved: (viewId: string) => void;
  onClose: () => void;
}) => {
  const saving = useFetcher<ContactsResult>();
  const [name, setName] = useState(view?.name ?? '');
  const [shared, setShared] = useState(view?.shared ?? false);
  const pending = saving.state !== 'idle';
  useFeedback(saving, {
    inlineErrors: true,
    onDone: () => {
      if (saving.data?.view) onSaved(saving.data.view);
      onClose();
    },
  });
  return (
    <FormDialog
      title={view ? 'Change this view' : 'Save this view'}
      description="Keeps the filters, sorting and columns you see now. Search text isn’t saved."
      submit="Save view"
      fetcher={saving}
      valid={Boolean(name.trim())}
      onClose={onClose}
      onSubmit={() =>
        void saving.submit(
          asJson({
            intent: 'save-view',
            viewId: view?.id ?? null,
            input: { ...current, name: name.trim(), shared },
          }),
          listPath(orgId),
        )
      }
    >
      <Field label="Name" error={pending ? undefined : saving.data?.fields?.['name']}>
        {(control) => (
          <Input
            {...control}
            value={name}
            maxLength={contactLimits.viewName}
            autoComplete="off"
            readOnly={pending}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      {canShare && (
        <CheckField
          label="Show it to everyone who can see contacts"
          checked={shared}
          disabled={pending}
          onChange={setShared}
        />
      )}
    </FormDialog>
  );
};

export const DeleteViewDialog = ({
  orgId,
  view,
  onDeleted,
  onClose,
}: {
  orgId: string;
  view: ContactView;
  onDeleted: () => void;
  onClose: () => void;
}) => {
  const deleting = useFetcher<ContactsResult>();
  const pending = deleting.state !== 'idle';
  useFeedback(deleting, {
    inlineErrors: true,
    onDone: () => {
      onDeleted();
      onClose();
    },
  });
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">
            Delete the view {view.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            {view.shared ? 'It goes for everyone in this workspace. ' : ''}No contact changes.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!pending && deleting.data?.error && <RequestError {...deleting.data.error} />}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              void deleting.submit(
                { intent: 'delete-view', viewId: view.id } satisfies ListIntent,
                listPath(orgId),
              )
            }
          >
            {pending ? 'Deleting…' : 'Delete view'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

type Tag = ContactOptions['tags'][number];

const TagEditor = ({ orgId, tag, onDone }: { orgId: string; tag: Tag; onDone: () => void }) => {
  const saving = useFetcher<ContactsResult>();
  const [name, setName] = useState(tag.name);
  const pending = saving.state !== 'idle';
  useFeedback(saving, { onDone });
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void saving.submit(
          { intent: 'rename-tag', tagId: tag.id, input: { name } } satisfies ListIntent,
          listPath(orgId),
        );
      }}
    >
      <Field
        label={`New name for ${tag.name}`}
        className="min-w-48 flex-1"
        error={pending ? undefined : saving.data?.fields?.['name']}
      >
        {(control) => (
          <Input
            {...control}
            value={name}
            maxLength={contactLimits.tagName}
            autoComplete="off"
            readOnly={pending}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
      <Button variant="secondary" onClick={onDone}>
        Cancel
      </Button>
      <Button type="submit" disabled={pending || !name.trim()}>
        {pending ? 'Saving…' : 'Save'}
      </Button>
    </form>
  );
};

const TagRemoval = ({ orgId, tag, onDone }: { orgId: string; tag: Tag; onDone: () => void }) => {
  const deleting = useFetcher<ContactsResult>();
  const pending = deleting.state !== 'idle';
  useFeedback(deleting, { onDone });
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 flex-1 text-sm wrap-anywhere">
        Delete <strong className="font-medium">{tag.name}</strong>? It comes off every contact that
        has it.
      </p>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={onDone}>
          Keep it
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={pending}
          autoFocus
          onClick={() =>
            void deleting.submit(
              { intent: 'delete-tag', tagId: tag.id } satisfies ListIntent,
              listPath(orgId),
            )
          }
        >
          {pending ? 'Deleting…' : 'Delete tag'}
        </Button>
      </div>
    </div>
  );
};

export const TagsDialog = ({
  orgId,
  tags,
  onClose,
}: {
  orgId: string;
  tags: readonly Tag[];
  onClose: () => void;
}) => {
  const [active, setActive] = useState<{ id: string; mode: 'rename' | 'delete' } | null>(null);
  const done = () => setActive(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tags</DialogTitle>
          <DialogDescription>
            Tags group contacts in your own words. New ones are made where you add them to a
            contact.
          </DialogDescription>
        </DialogHeader>
        {tags.length === 0 ? (
          <p className="text-sm text-muted-foreground">This workspace has no tags yet.</p>
        ) : (
          <ul className="divide-y divide-divider border-y border-divider">
            {tags.map((tag) => (
              <li key={tag.id} className="flex min-h-13 items-center gap-2 py-2">
                {active?.id === tag.id && active.mode === 'rename' && (
                  <TagEditor orgId={orgId} tag={tag} onDone={done} />
                )}
                {active?.id === tag.id && active.mode === 'delete' && (
                  <TagRemoval orgId={orgId} tag={tag} onDone={done} />
                )}
                {active?.id !== tag.id && (
                  <>
                    <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">
                      {tag.name}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Rename ${tag.name}`}
                      onClick={() => setActive({ id: tag.id, mode: 'rename' })}
                    >
                      Rename
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete ${tag.name}`}
                      onClick={() => setActive({ id: tag.id, mode: 'delete' })}
                    >
                      Delete
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
};
