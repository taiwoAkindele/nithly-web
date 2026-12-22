import { useEffect, useMemo, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import {
  Link,
  useBlocker,
  useFetcher,
  useLoaderData,
  useLocation,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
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
import { ApiFailure, formFailure, marketingApi, requireAuthentication } from './api';
import {
  formDraftInput,
  formName,
  type FormDetail,
  type FormNotifications,
  type FormDraftInput,
  type ResponseDetail,
  type ResponseFilter,
} from './contracts';
import { FormBuilder, PrivacyEditor, lawfulBasisLabels, problemsFor } from './form-builder';
import { FormPreview, answerMessage, type PreviewAnswers } from './form-preview';
import { FormNotificationsSection } from './form-notifications';
import {
  FormResponses,
  openedResponse,
  readResponsesQuery,
  responseFilterFor,
  type ResponsesResult,
  type ResponsesView,
} from './form-responses';
import { FormShare } from './form-share';
import { archiveDescription, formatDate, routeIds } from './forms';
import { RequestError } from './layout';
import { can } from './permissions';
import { SettingsRow, SettingsSection } from './settings-layout';
import { StatusBadge } from './status-badge';
import { useFeedback } from './use-feedback';

const tabs = [
  { key: 'build', label: 'Build' },
  { key: 'preview', label: 'Preview' },
  { key: 'share', label: 'Share' },
  { key: 'responses', label: 'Responses' },
  { key: 'settings', label: 'Settings' },
] as const;
type Tab = (typeof tabs)[number]['key'];
const tabOf = (search: string): Tab => {
  const value = new URLSearchParams(search).get('tab');
  return tabs.find(({ key }) => key === value)?.key ?? 'build';
};

/** Answers the Responses tab needs, or null for anyone who may not read responses. */
const loadResponses = (orgId: string, formId: string, url: URL, signal: AbortSignal) => {
  const query = readResponsesQuery(url.searchParams);
  const list = marketingApi
    .responses(
      orgId,
      formId,
      { ...responseFilterFor(query), page: query.page, pageSize: query.pageSize },
      signal,
    )
    .then((result): ResponsesView => ({ query, result, error: null }))
    .catch((error: unknown): ResponsesView | null => {
      if (signal.aborted || !(error instanceof ApiFailure)) throw error;
      if (error.status === 403) return null;
      if (error.status === 422 || error.status >= 500) {
        return { query, result: null, error: error.message };
      }
      throw error;
    });
  const opened = openedResponse(url.searchParams);
  const detail = opened
    ? marketingApi.response(orgId, formId, opened, signal).catch((error: unknown) => {
        if (error instanceof ApiFailure && [403, 404].includes(error.status)) return null;
        throw error;
      })
    : Promise.resolve(null);
  return Promise.all([list, detail]);
};

export const loadForm = async ({ params, request }: LoaderFunctionArgs) => {
  const { orgId, formId } = routeIds(params);
  if (!formId) throw new Response(null, { status: 404 });
  const { signal } = request;
  const url = new URL(request.url);
  const [organization, form, notifications, [responses, detail]] = await requireAuthentication(
    Promise.all([
      marketingApi.organization(orgId, signal),
      marketingApi.form(orgId, formId, signal),
      marketingApi.formNotifications(orgId, formId, signal),
      tabOf(url.search) === 'responses'
        ? loadResponses(orgId, formId, url, signal)
        : Promise.resolve([null, null] as const),
    ]),
  );
  return { organization, form, notifications, responses, detail };
};

type FormResult = ResponsesResult & {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  fields?: Record<string, string>;
  /** Answer problems from a test response, by field. */
  testErrors?: Record<string, string>;
  tested?: { submissionId: string };
};

type Intent =
  | { intent: 'save'; draftRevision: number; draft: string }
  | { intent: 'publish'; draftRevision: number }
  | { intent: 'rename'; revision: number; name: unknown }
  | { intent: 'notifications'; revision: number; userIds: string[] }
  | { intent: 'close' | 'reopen' | 'archive' | 'restore' }
  | { intent: 'review'; submissionId: string; verdict: 'spam' | 'not-spam' }
  | { intent: 'correct'; submissionId: string; fieldId: string; value: string | string[] }
  | { intent: 'restrict'; submissionId: string; restricted: boolean }
  | { intent: 'withdraw' | 'delete'; submissionId: string }
  | ({ intent: 'export' } & ResponseFilter)
  | {
      intent: 'search';
      email: string;
      environment: ResponseFilter['environment'];
      status: ResponseFilter['status'];
    }
  | {
      intent: 'test';
      attemptId: string;
      draftRevision: number;
      answers: PreviewAnswers;
      marketingConsent: boolean;
    };

const notices = {
  close: 'Form closed. It no longer takes responses.',
  reopen: 'Form reopened.',
  archive: 'Form archived.',
  restore: 'Form restored.',
} as const;

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const isIntent = (value: unknown): value is Intent =>
  typeof value === 'object' && value !== null && 'intent' in value;

export const manageForm = async ({ params, request }: ActionFunctionArgs): Promise<FormResult> => {
  const { orgId, formId } = routeIds(params);
  if (!formId) throw new Response(null, { status: 404 });
  const body: unknown = await request.json();
  const { signal } = request;
  if (!isIntent(body)) {
    return { error: { message: 'That action is unavailable.', requestId: undefined } };
  }
  try {
    switch (body.intent) {
      case 'save': {
        const draft = formDraftInput.safeParse(parseJson(body.draft));
        if (!draft.success) {
          return { error: { message: 'Check the form and try again.', requestId: undefined } };
        }
        await requireAuthentication(
          marketingApi.saveFormDraft(
            orgId,
            formId,
            { draftRevision: body.draftRevision, draft: draft.data },
            signal,
          ),
        );
        return { notice: 'Draft saved.' };
      }
      case 'publish': {
        const form = await requireAuthentication(
          marketingApi.publishForm(orgId, formId, { draftRevision: body.draftRevision }, signal),
        );
        return { notice: `Version ${form.currentVersion ?? 1} published.` };
      }
      case 'rename': {
        const name = formName.safeParse(body.name);
        if (!name.success) return { fields: { name: 'Enter a form name of up to 80 characters.' } };
        await requireAuthentication(
          marketingApi.renameForm(
            orgId,
            formId,
            { revision: body.revision, name: name.data },
            signal,
          ),
        );
        return { notice: 'Form renamed.' };
      }
      case 'notifications': {
        await requireAuthentication(
          marketingApi.setFormNotifications(
            orgId,
            formId,
            { revision: body.revision, userIds: body.userIds },
            signal,
          ),
        );
        return { notice: 'Notifications saved.' };
      }
      case 'test': {
        const result = await requireAuthentication(
          marketingApi.sendTestSubmission(
            orgId,
            formId,
            {
              attemptId: body.attemptId,
              draftRevision: body.draftRevision,
              answers: body.answers,
              marketingConsent: body.marketingConsent,
            },
            signal,
          ),
        );
        return { tested: { submissionId: result.submissionId } };
      }
      case 'review': {
        const reviewed = await requireAuthentication(
          marketingApi.reviewResponse(orgId, formId, body.submissionId, body.verdict, signal),
        );
        if (!reviewed.changed) return { notice: 'Nothing changed: it was already marked.' };
        return { notice: body.verdict === 'spam' ? 'Marked as spam.' : 'Marked as not spam.' };
      }
      case 'correct': {
        await requireAuthentication(
          marketingApi.correctResponse(
            orgId,
            formId,
            body.submissionId,
            { fieldId: body.fieldId, value: body.value },
            signal,
          ),
        );
        return { notice: 'Answer corrected.' };
      }
      case 'restrict': {
        const result = await requireAuthentication(
          marketingApi.restrictResponse(orgId, formId, body.submissionId, body.restricted, signal),
        );
        return { notice: result.restricted ? 'Processing restricted.' : 'Restriction lifted.' };
      }
      case 'withdraw': {
        const result = await requireAuthentication(
          marketingApi.withdrawResponseConsent(orgId, formId, body.submissionId, signal),
        );
        return {
          notice:
            result.withdrawn > 0
              ? 'Marketing consent withdrawn.'
              : 'Nothing changed: consent was already withdrawn.',
        };
      }
      case 'delete': {
        await requireAuthentication(
          marketingApi.deleteResponse(orgId, formId, body.submissionId, signal),
        );
        return { notice: 'Response deleted.' };
      }
      case 'export': {
        const { environment, status, from, to } = body;
        const download = await requireAuthentication(
          marketingApi.createResponseExport(
            orgId,
            formId,
            { environment, status, ...(from && { from }), ...(to && { to }) },
            signal,
          ),
        );
        return { download };
      }
      case 'search': {
        const { email, environment, status } = body;
        const result = await requireAuthentication(
          marketingApi.searchResponses(orgId, formId, { email, environment, status }, signal),
        );
        return { search: { ...result, email } };
      }
      default:
        await requireAuthentication(
          marketingApi.changeFormStatus(orgId, formId, body.intent, signal),
        );
        return { notice: notices[body.intent] };
    }
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 422 && error.fields) {
      if (body.intent === 'test') return { testErrors: error.fields };
      if (
        body.intent === 'rename' ||
        body.intent === 'notifications' ||
        body.intent === 'correct'
      ) {
        return { fields: error.fields };
      }
      return { error: { message: error.message, requestId: error.requestId } };
    }
    return { error: formFailure(error) };
  }
};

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
        />
      )}

      {tab === 'responses' && responses && (
        <FormResponses organization={organization} form={form} view={responses} detail={detail} />
      )}

      {tab === 'settings' && (
        <div className="space-y-10">
          {editable ? (
            <section aria-labelledby="form-privacy" className="space-y-3">
              <h2 id="form-privacy" className="text-lg font-semibold">
                Privacy
              </h2>
              <PrivacyEditor draft={draft} onChange={setDraft} disabled={false} />
            </section>
          ) : (
            <SettingsSection id="form-privacy" title="Privacy">
              {[
                ['Purpose', draft.privacy.purpose || 'Not set'],
                [
                  'Lawful basis',
                  draft.privacy.lawfulBasis
                    ? lawfulBasisLabels[draft.privacy.lawfulBasis]
                    : 'Not set',
                ],
                ['Privacy notice', draft.privacy.notice || 'Not set'],
                [
                  'Keep responses for',
                  draft.privacy.retentionDays === null
                    ? 'Workspace default'
                    : `${draft.privacy.retentionDays.toLocaleString()} days`,
                ],
                ['Marketing consent', draft.privacy.marketingConsent ? 'Asked' : 'Not asked'],
              ].map(([label = '', value]) => (
                <SettingsRow key={label} label={label}>
                  <span className="whitespace-pre-line">{value}</span>
                </SettingsRow>
              ))}
            </SettingsSection>
          )}
          <FormNotificationsSection
            key={`${notifications.revision}:${notifications.recipients.join()}`}
            notifications={notifications}
            editable={editable}
            pending={notifying.state !== 'idle'}
            error={notifying.state === 'idle' ? notifying.data?.fields?.['userIds'] : undefined}
            onSave={(userIds) =>
              void notifying.submit(
                { intent: 'notifications', revision: notifications.revision, userIds },
                { method: 'post', encType: 'application/json' },
              )
            }
          />
          <SettingsSection id="form-details" title="Details">
            <SettingsRow
              label="Name"
              action={
                editable && (
                  <Button size="sm" variant="secondary" onClick={() => setRenaming(true)}>
                    Rename
                  </Button>
                )
              }
            >
              <span className="font-medium wrap-anywhere">{form.name}</span>
            </SettingsRow>
            <SettingsRow label="Website">
              <Link to={`/organizations/${organization.id}/websites/${form.website.id}`}>
                {form.website.name}
              </Link>
            </SettingsRow>
            <SettingsRow label="Status">
              <StatusBadge status={form.status} />
              {form.archivedAt && (
                <span className="text-muted-foreground"> since {formatDate(form.archivedAt)}</span>
              )}
            </SettingsRow>
            <SettingsRow label="Created">{formatDate(form.createdAt)}</SettingsRow>
          </SettingsSection>
          <section aria-labelledby="form-versions" className="space-y-3">
            <h2 id="form-versions" className="text-lg font-semibold">
              Versions
            </h2>
            {form.versions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing is published yet. Each time you publish, a new version is kept here and
                never changes.
              </p>
            ) : (
              <ul className="divide-y divide-divider rounded-md border border-divider bg-surface text-sm">
                {form.versions.map((version) => (
                  <li
                    key={version.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3"
                  >
                    <span className="font-medium">
                      Version {version.version.toLocaleString()}
                      {version.retiredAt === null && (
                        <span className="font-normal text-muted-foreground"> · Current</span>
                      )}
                    </span>
                    <span className="text-muted-foreground">
                      Published {formatDate(version.publishedAt)}
                      {version.publishedBy &&
                        ` by ${version.publishedBy.name ?? version.publishedBy.email}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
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
