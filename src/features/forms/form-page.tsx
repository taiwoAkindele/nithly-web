// The form page: the editor shell, its tabs, publishing and the form's lifecycle.
import { useEffect, useMemo, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { Link, useBlocker, useFetcher, useLoaderData, useLocation } from 'react-router';
import { Alert } from '@/components/ui/alert';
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
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/layouts/page-header';
import { cn } from '@/lib/utils';
import {
  type FormDetail,
  type FormNotifications,
  type FormDraftInput,
  type ResponseDetail,
} from '@/api/contracts/contracts';
import { FormBuilder } from './form-builder';
import { problemsFor } from './form-draft';
import { FormPreview, answerMessage, type PreviewAnswers } from './form-preview';
import { FormResponses, type ResponsesView } from '@/features/responses/form-responses';
import { FormShare } from './form-share';
import { archiveDescription } from './forms';
import { RequestError } from '@/app/layout';
import { can } from '@/lib/permissions';
import { StatusBadge } from '@/components/status-badge';
import { useFeedback } from '@/hooks/use-feedback';
import { tabOf, tabs, type loadForm, type manageForm } from './form-route';
import { FormSettings } from './form-settings';

const RenameDialog = ({
  open,
  onOpenChange,
  form,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: FormDetail;
}) => {
  const renaming = useFetcher<typeof manageForm>();
  const pending = renaming.state !== 'idle';
  const [name, setName] = useState(form.name);
  useFeedback(renaming, { onDone: () => onOpenChange(false), inlineErrors: true });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename form</DialogTitle>
          <DialogDescription>
            The name your team sees. People filling in the form see its title.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void renaming.submit(
              { intent: 'rename', revision: form.revision, name },
              { method: 'post', encType: 'application/json' },
            );
          }}
        >
          {renaming.data?.error && <RequestError {...renaming.data.error} />}
          <Field label="Form name" error={renaming.data?.fields?.name}>
            {(control) => (
              <Input
                {...control}
                value={name}
                required
                maxLength={80}
                readOnly={pending}
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/** One clear sentence for where the draft stands, shown beside the tabs. */
const draftState = ({
  dirty,
  form,
  problemCount,
}: {
  dirty: boolean;
  form: FormDetail;
  problemCount: number;
}) => {
  if (dirty) return 'Unsaved changes';
  if (problemCount > 0) {
    return `${problemCount.toLocaleString()} ${problemCount === 1 ? 'thing' : 'things'} to fix before publishing`;
  }
  if (form.currentVersion === null) return 'Ready to publish';
  return form.draftChanged ? 'Unpublished changes' : 'Published version is up to date';
};

/** Why the form takes no responses even though it may be published. */
const intakeNote = (form: FormDetail) => {
  if (form.status === 'archived') return null;
  if (form.website.status === 'archived') {
    return `${form.website.name} is archived, so this form takes no responses until the website is restored.`;
  }
  if (!form.website.productionEligible) {
    return `${form.website.name}’s domain isn’t verified yet, so this form takes no responses until it is.`;
  }
  if (!form.collection.ready) {
    return 'This form takes no real responses until your workspace’s privacy setup is complete and Nithly approves it. The Share tab says what’s left.';
  }
  return null;
};

const FormEditor = ({
  form,
  organization,
  notifications,
  responses,
  detail,
}: {
  form: FormDetail;
  organization: ReturnType<typeof useLoaderData<typeof loadForm>>['organization'];
  notifications: FormNotifications;
  responses: ResponsesView | null;
  detail: ResponseDetail | null;
}) => {
  const location = useLocation();
  const canReadResponses = can(organization, 'submissions.read');
  const requestedTab = tabOf(location.search);
  // People who can't read responses don't get the tab; its address falls back to Build.
  const tab =
    requestedTab === 'responses' && (!canReadResponses || !responses) ? 'build' : requestedTab;
  const shownTabs = tabs.filter(({ key }) => key !== 'responses' || canReadResponses);
  const canManage = can(organization, 'forms.manage');
  const archived = form.status === 'archived';
  const editable = canManage && !archived;
  const saved = form.draft as FormDraftInput;
  const [draft, setDraft] = useState<FormDraftInput>(saved);
  const [sentDraft, setSentDraft] = useState<string | null>(null);
  const [base, setBase] = useState(() => ({
    revision: form.draftRevision,
    json: JSON.stringify(form.draft),
  }));
  const saving = useFetcher<typeof manageForm>();
  // When the saved draft moves on, take it, with the identifiers the server gave new questions:
  // unless that would drop edits made since, which stay and are still unsaved. What this page sent
  // counts as saved only if the save succeeded: refused because someone else saved first, the
  // page keeps its edits and says so, instead of quietly taking theirs.
  if (base.revision !== form.draftRevision) {
    const local = JSON.stringify(draft);
    const sentWasSaved = local === sentDraft && saving.data?.notice !== undefined;
    if (local === base.json || sentWasSaved) setDraft(saved);
    setBase({ revision: form.draftRevision, json: JSON.stringify(form.draft) });
  }
  const [openField, setOpenField] = useState<string | null>(null);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const problems = useMemo(() => problemsFor(draft), [draft]);

  const publishing = useFetcher<typeof manageForm>();
  const lifecycle = useFetcher<typeof manageForm>();
  const testing = useFetcher<typeof manageForm>();
  const notifying = useFetcher<typeof manageForm>();
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState<'publish' | 'archive' | null>(null);
  const [attemptId, setAttemptId] = useState(() => crypto.randomUUID());
  const [testKey, setTestKey] = useState(0);
  useFeedback(saving);
  useFeedback(publishing, { onDone: () => setConfirming(null) });
  useFeedback(lifecycle, { onDone: () => setConfirming(null) });
  useFeedback(testing);
  useFeedback(notifying);
  const busy = [saving, publishing, lifecycle].some((fetcher) => fetcher.state !== 'idle');

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = () => {
    const json = JSON.stringify(draft);
    setSentDraft(json);
    void saving.submit(
      { intent: 'save', draftRevision: form.draftRevision, draft: json },
      { method: 'post', encType: 'application/json' },
    );
  };
  const act = (intent: 'close' | 'reopen' | 'archive' | 'restore') =>
    void lifecycle.submit({ intent }, { method: 'post', encType: 'application/json' });

  const publishBlocked =
    dirty ||
    problems.length > 0 ||
    form.website.status === 'archived' ||
    (form.currentVersion !== null && !form.draftChanged);
  const firstPublish = form.currentVersion === null;
  const note = intakeNote(form);
  const testReason = (() => {
    if (!canManage) return 'Only people who can manage forms can send test responses.';
    if (archived) return 'Restore this form to send test responses.';
    if (dirty) return 'Save your changes to send a test response.';
    if (problems.length > 0) return 'Fix the problems listed under Build to send a test response.';
    return undefined;
  })();
  const testErrors = Object.fromEntries(
    Object.entries(testing.data?.testErrors ?? {}).flatMap(([fieldId, code]) => {
      const field = draft.fields.find((item) => item.id === fieldId);
      return field ? [[fieldId, answerMessage(field, code)]] : [];
    }),
  );
  const tested = testing.state === 'idle' ? testing.data?.tested : undefined;

  const actions = editable ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="secondary" disabled={!dirty || busy} onClick={save}>
        {saving.state !== 'idle' ? 'Saving…' : 'Save draft'}
      </Button>
      <Button size="sm" disabled={publishBlocked || busy} onClick={() => setConfirming('publish')}>
        {firstPublish ? 'Publish' : 'Publish changes'}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="size-9 px-0"
            aria-label="More actions"
            disabled={busy}
          >
            <Ellipsis aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {form.status === 'live' && (
            <DropdownMenuItem onSelect={() => act('close')}>Close form</DropdownMenuItem>
          )}
          {form.status === 'closed' && (
            <DropdownMenuItem
              disabled={form.website.status === 'archived'}
              onSelect={() => act('reopen')}
            >
              Reopen form
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setRenaming(true)}>Rename</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setConfirming('archive')}>
            Archive form
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  ) : null;

  return (
    <div className="min-w-0">
      <PageHeader
        title={form.name}
        badge={<StatusBadge status={form.status} />}
        description={
          <>
            <Link to={`/organizations/${organization.id}/websites/${form.website.id}`}>
              {form.website.name}
            </Link>
            {' · '}
            {form.currentVersion === null
              ? 'Not published yet'
              : `Version ${form.currentVersion.toLocaleString()} published`}
          </>
        }
        action={actions}
      />
      <div className="mb-6 space-y-4 empty:hidden">
        {archived && (
          <Alert variant="warning" title="This form is archived">
            <p>It takes no responses and changes are paused.</p>
            {canManage && (
              <Button size="sm" className="mt-3" disabled={busy} onClick={() => act('restore')}>
                {lifecycle.state !== 'idle' ? 'Restoring…' : 'Restore form'}
              </Button>
            )}
          </Alert>
        )}
        {form.status === 'closed' && (
          <Alert variant="info" title="This form is closed">
            It isn’t taking responses. Reopen it from More actions when you’re ready.
          </Alert>
        )}
        {note && tab !== 'share' && (form.status === 'live' || form.status === 'draft') && (
          <Alert variant="info" title="Not taking responses yet">
            {note}
          </Alert>
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-divider">
        <nav aria-label="Form sections" className="flex gap-5">
          {shownTabs.map(({ key, label }) => (
            <Link
              key={key}
              to={{ pathname: location.pathname, search: key === 'build' ? '' : `?tab=${key}` }}
              aria-current={key === tab ? 'page' : false}
              preventScrollReset
              className={cn(
                'relative -mb-px border-b-2 border-transparent px-1 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground',
                key === tab && 'border-link text-foreground',
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        {editable && (
          <p aria-live="polite" className="pb-2.5 text-sm text-muted-foreground">
            {draftState({ dirty, form, problemCount: problems.length })}
          </p>
        )}
      </div>

      {tab === 'build' && (
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="min-w-0 space-y-6">
            {editable && problems.length > 0 && (
              <Alert variant="warning" title="Before you can publish">
                <ul className="list-disc space-y-1 pl-5">
                  {problems.map((problem) => {
                    const field = draft.fields.find((item) => item.id === problem.fieldId);
                    return (
                      <li key={`${problem.fieldId ?? 'form'}:${problem.message}`}>
                        {field ? (
                          <button
                            type="button"
                            className="cursor-pointer text-left underline underline-offset-2"
                            onClick={() => setOpenField(field.id)}
                          >
                            {field.label || 'Untitled question'}: {problem.message}
                          </button>
                        ) : (
                          problem.message
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Alert>
            )}
            <FormBuilder
              draft={draft}
              onChange={setDraft}
              problems={problems}
              disabled={!editable}
              openField={openField}
              onOpenField={setOpenField}
            />
          </div>
          <section
            aria-labelledby="live-preview"
            className="min-w-0 space-y-3 lg:sticky lg:top-6 lg:self-start"
          >
            <h2 id="live-preview" className="text-lg font-semibold">
              Live preview
            </h2>
            <div className="rounded-md border border-divider bg-surface p-4 sm:p-5">
              <FormPreview
                draft={draft}
                policyUrl={draft.privacy.policyUrl}
                disabledReason="Send test responses from Preview."
                headingLevel="h3"
              />
            </div>
          </section>
        </div>
      )}

      {tab === 'preview' && (
        <div className="mx-auto max-w-2xl space-y-4">
          <p className="text-sm text-muted-foreground">
            Only your team can see this preview. A test response is saved as test data and never
            counts as a conversion.
          </p>
          <div aria-live="polite">
            {tested && (
              <Alert variant="success" title="Test response saved">
                <p>It’s kept as test data, separate from real responses.</p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-3"
                  onClick={() => {
                    setTestKey((key) => key + 1);
                    setAttemptId(crypto.randomUUID());
                  }}
                >
                  Send another
                </Button>
              </Alert>
            )}
            {testing.data?.error && testing.state === 'idle' && (
              <RequestError {...testing.data.error} />
            )}
          </div>
          <div className="rounded-md border border-divider bg-surface p-4 sm:p-5">
            <FormPreview
              key={testKey}
              draft={draft}
              policyUrl={draft.privacy.policyUrl}
              pending={testing.state !== 'idle'}
              errors={testErrors}
              submitLabel="Send test response"
              disabledReason={tested ? 'Sent. Choose Send another to send a new one.' : testReason}
              onSubmit={(answers: PreviewAnswers, marketingConsent: boolean) => {
                const nextAttempt = testing.data?.testErrors ? crypto.randomUUID() : attemptId;
                setAttemptId(nextAttempt);
                void testing.submit(
                  {
                    intent: 'test',
                    attemptId: nextAttempt,
                    draftRevision: form.draftRevision,
                    answers,
                    marketingConsent,
                  },
                  { method: 'post', encType: 'application/json' },
                );
              }}
            />
          </div>
        </div>
      )}

      {tab === 'share' && (
        <FormShare
          form={form}
          organizationId={organization.id}
          canOpenPrivacy={can(organization, 'privacy.read')}
          canManageKeys={can(organization, 'integrations.manage')}
        />
      )}

      {tab === 'responses' && responses && (
        <FormResponses organization={organization} form={form} view={responses} detail={detail} />
      )}

      {tab === 'settings' && (
        <FormSettings
          form={form}
          organization={organization}
          draft={draft}
          setDraft={setDraft}
          editable={editable}
          notifications={notifications}
          notifying={notifying}
          setRenaming={setRenaming}
        />
      )}

      {editable && (
        <RenameDialog
          key={String(renaming)}
          open={renaming}
          onOpenChange={setRenaming}
          form={form}
        />
      )}
      <AlertDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
      >
        <AlertDialogContent>
          {confirming === 'archive' ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle className="wrap-anywhere">Archive {form.name}?</AlertDialogTitle>
                <AlertDialogDescription>{archiveDescription}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Go back</AlertDialogCancel>
                <Button variant="destructive" disabled={busy} onClick={() => act('archive')}>
                  {lifecycle.state !== 'idle' ? 'Archiving…' : 'Archive form'}
                </Button>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {firstPublish
                    ? `Publish ${form.name}?`
                    : `Publish version ${((form.currentVersion ?? 0) + 1).toLocaleString()}?`}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {firstPublish
                    ? 'This draft becomes version 1, the one people answer. Published versions never change; later edits become new versions.'
                    : 'People who opened the form in the last 24 hours can still send the version they saw. Earlier responses keep the version they answered.'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Go back</AlertDialogCancel>
                <Button
                  disabled={busy}
                  onClick={() =>
                    void publishing.submit(
                      { intent: 'publish', draftRevision: form.draftRevision },
                      { method: 'post', encType: 'application/json' },
                    )
                  }
                >
                  {publishing.state !== 'idle' ? 'Publishing…' : 'Publish'}
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={blocker.state === 'blocked'}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes to this form haven’t been saved and will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => blocker.reset?.()}>Stay</AlertDialogCancel>
            <Button variant="destructive" onClick={() => blocker.proceed?.()}>
              Leave
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

/** One form: build, preview and settings. */
export const FormPage = () => {
  const { organization, form, notifications, responses, detail } = useLoaderData<typeof loadForm>();
  return (
    <FormEditor
      key={form.id}
      form={form}
      organization={organization}
      notifications={notifications}
      responses={responses}
      detail={detail}
    />
  );
};
