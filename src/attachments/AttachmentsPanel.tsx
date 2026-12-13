import { ImpactNotice } from '@/sharing/impact-notice';
import { useWorkspace } from '@/accounts/workspace-provider';
import * as React from 'react';
import { EllipsisIcon, PaperclipIcon, PlusIcon } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type { DocumentRef } from '@/records/model';
import type { AttachmentScope } from './attachment-service';
import { downloadAttachment } from './download-attachment';
import { formatBytes, type Attachment, type Replacement } from './model';

const UploadQueue = React.lazy(() => import('./UploadQueue'));
const AttachmentPreview = React.lazy(() => import('./AttachmentPreview'));

type Editor =
  | { kind: 'attach' }
  | { kind: 'replace'; replacement: Replacement }
  | { kind: 'rename'; id: string };
const pageSize = 12;

export const AttachmentsPanel = ({
  scope,
  document,
}: {
  scope: AttachmentScope;
  document: DocumentRef;
}) => {
  const { impact: sharingImpact } = useWorkspace();
  const [editor, setEditor] = React.useState<Editor>();
  const [preview, setPreview] = React.useState<string>();
  const [remove, setRemove] = React.useState<string>();
  const [page, setPage] = React.useState(0);
  const [error, setError] = React.useState('');
  const previewOpener = React.useRef<HTMLElement | null>(null);
  const primaryAction = React.useRef<HTMLButtonElement>(null);
  const labelId = React.useId();
  const group = scope.list(document);
  if (!group) return null;
  const primary = group.attachments.find(({ id }) => id === group.primaryId);
  const ordered = primary
    ? [primary, ...group.attachments.filter(({ id }) => id !== primary.id)]
    : group.attachments;
  const currentPage = Math.min(page, Math.max(0, Math.ceil(ordered.length / pageSize) - 1));
  const visible = ordered.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const find = (id: string | undefined) => group.attachments.find((entry) => entry.id === id);
  const editing = editor?.kind === 'rename' ? find(editor.id) : undefined;
  const removing = find(remove);
  const removeImpact = sharingImpact([
    { ...document, versions: removing?.versions.map(({ id }) => id) ?? [] },
  ]);

  const openPreview = (id: string) => {
    previewOpener.current =
      window.document.activeElement instanceof HTMLElement ? window.document.activeElement : null;
    setPreview(id);
  };

  const download = async (attachment: Attachment) => {
    setError('');
    const success = await downloadAttachment(
      scope,
      document,
      attachment.id,
      attachment.currentVersionId,
      attachment.displayName,
    ).catch(() => false);
    if (!success && !scope.signal.aborted) setError('The sample download couldn’t start.');
  };

  const rename = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
    const name = String(new FormData(event.currentTarget).get('displayName') ?? '');
    if (scope.rename(document, editing.id, name)) setEditor(undefined);
    else setError('Enter a display name for an available attachment.');
  };

  return (
    <section
      aria-labelledby={labelId}
      className="min-w-0 rounded-md border border-divider bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <h2 id={labelId} className="flex items-center gap-2 font-semibold">
          <PaperclipIcon className="size-5 text-link" aria-hidden /> Digital attachments
        </h2>
        <div className="flex flex-wrap gap-2">
          {primary && (
            <Button variant="secondary" ref={primaryAction} onClick={() => openPreview(primary.id)}>
              Preview primary
            </Button>
          )}
          <Button
            variant="secondary"
            disabled={editor?.kind === 'attach'}
            onClick={() => {
              setError('');
              setEditor({ kind: 'attach' });
            }}
          >
            <PlusIcon aria-hidden /> Add files
          </Button>
        </div>
      </div>
      {error && (
        <div className="px-4 pb-4 sm:px-5">
          <Alert title={error} variant="danger" />
        </div>
      )}
      {visible.length > 0 ? (
        <ul
          aria-label="Document attachments"
          className="divide-y divide-divider border-t border-divider"
        >
          {visible.map((attachment) => {
            const current = attachment.versions[0];
            if (!current) return null;
            return (
              <li
                key={attachment.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 wrap-anywhere font-medium">
                      {attachment.displayName}
                    </span>
                    {primary?.id === attachment.id && <Badge variant="outline">Primary</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {current.format.toUpperCase()} · {formatBytes(current.size)} · Version{' '}
                    {current.number}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant="ghost"
                    aria-label={`Preview ${attachment.displayName}`}
                    onClick={() => openPreview(attachment.id)}
                  >
                    Preview
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Actions for ${attachment.displayName}`}
                      >
                        <EllipsisIcon aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => void download(attachment)}>
                        Download sample
                      </DropdownMenuItem>
                      {attachment.versions.length > 1 && (
                        <DropdownMenuItem onSelect={() => openPreview(attachment.id)}>
                          Version history
                        </DropdownMenuItem>
                      )}
                      {primary?.id !== attachment.id && (
                        <DropdownMenuItem
                          onSelect={() => scope.makePrimary(document, attachment.id)}
                        >
                          Make primary
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem
                        onSelect={() => {
                          setError('');
                          setEditor({ kind: 'rename', id: attachment.id });
                        }}
                      >
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() => {
                          const replacement = scope.replacement(document, attachment.id);
                          if (replacement) {
                            setError('');
                            setEditor({ kind: 'replace', replacement });
                          }
                        }}
                      >
                        Replace
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setRemove(attachment.id)}>
                        Remove
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-5">
          This document has no digital attachments yet.
        </p>
      )}
      {ordered.length > pageSize && (
        <div className="flex justify-end gap-2 border-t border-divider p-4">
          <Button
            variant="secondary"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous files
          </Button>
          <Button
            variant="secondary"
            disabled={(currentPage + 1) * pageSize >= ordered.length}
            onClick={() => setPage(currentPage + 1)}
          >
            Next files
          </Button>
        </div>
      )}

      {editor && (
        <div className="space-y-4 border-t border-divider p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">
              {editor.kind === 'attach'
                ? 'Add files to this document'
                : editor.kind === 'replace'
                  ? 'Replace attachment'
                  : 'Rename attachment'}
            </h3>
            <Button
              variant="ghost"
              onClick={() => {
                setEditor(undefined);
                setError('');
              }}
            >
              Close editor
            </Button>
          </div>
          {editor.kind === 'rename' ? (
            editing && (
              <form key={editing.id} onSubmit={rename} className="space-y-3">
                <Field label="Display name">
                  {(control) => (
                    <Input
                      {...control}
                      required
                      name="displayName"
                      defaultValue={editing.displayName}
                      autoComplete="off"
                    />
                  )}
                </Field>
                <Button type="submit">Save attachment name</Button>
              </form>
            )
          ) : (
            <React.Suspense fallback={<p role="status">Loading file selection…</p>}>
              <UploadQueue
                key={editor.kind === 'replace' ? editor.replacement.expectedVersionId : editor.kind}
                scope={scope}
                mode={{ ...editor, document }}
              />
            </React.Suspense>
          )}
        </div>
      )}

      <Dialog
        open={preview !== undefined}
        onOpenChange={(open) => {
          if (!open) setPreview(undefined);
        }}
      >
        {preview !== undefined && (
          <DialogContent
            className="sm:max-w-2xl"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const opener = previewOpener.current;
              if (opener?.isConnected) opener.focus();
              else primaryAction.current?.focus();
            }}
          >
            <React.Suspense
              fallback={
                <>
                  <DialogTitle>Attachment preview</DialogTitle>
                  <DialogDescription role="status">Loading sample preview…</DialogDescription>
                </>
              }
            >
              <AttachmentPreview
                key={preview}
                scope={scope}
                document={document}
                attachment={find(preview)}
              />
            </React.Suspense>
          </DialogContent>
        )}
      </Dialog>
      <AlertDialog
        open={remove !== undefined}
        onOpenChange={(open) => {
          if (!open) setRemove(undefined);
        }}
      >
        {remove !== undefined && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove this attachment?</AlertDialogTitle>
              <AlertDialogDescription>
                {removing?.displayName} and its retained versions will be removed from this
                document.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ImpactNotice
              impact={removeImpact}
              message="Removing this attachment stops recipients opening the versions you shared."
            />
            <AlertDialogFooter>
              <AlertDialogCancel>Keep attachment</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (!scope.remove(document, remove, removeImpact.token))
                    setError(
                      'The attachment or its sharing impact changed. Open Remove again to review it.',
                    );
                  setRemove(undefined);
                }}
              >
                Remove attachment
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </section>
  );
};
