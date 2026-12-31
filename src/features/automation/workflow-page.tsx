// One workflow: its setup, what it did, and its details.
import { useEffect, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import {
  Link,
  useBlocker,
  useFetcher,
  useLoaderData,
  useLocation,
  useNavigate,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { WorkflowActionType, WorkflowDetail } from '@/api/contracts/contracts';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { useListAddress } from '@/features/campaigns/use-list-address';
import { personName } from '@/features/contacts/contact-words';
import { useFeedback } from '@/hooks/use-feedback';
import { PageHeader } from '@/layouts/page-header';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import {
  automationRequest,
  workflowTabs,
  type AutomationResult,
  type loadWorkflow,
} from './automation-route';
import { automationPath, statusBadge } from './automation-words';
import { RunsTable } from './runs-table';
import { RenameWorkflowDialog, WorkflowStateDialog, type StateChange } from './workflow-dialogs';
import { WorkflowSetup, type WorkflowDraft } from './workflow-editor';
import { WorkflowVersions } from './workflow-versions';

type Loaded = Awaited<ReturnType<typeof loadWorkflow>>;

const draftState = (workflow: WorkflowDetail, dirty: boolean) => {
  if (dirty) return 'Unsaved changes';
  const active = workflow.status === 'active';
  const problems = workflow.issues.filter(({ blocking }) => blocking).length;
  if (problems > 0) {
    return `${problems.toLocaleString()} ${problems === 1 ? 'thing' : 'things'} to fix before ${active ? 'publishing' : 'turning it on'}`;
  }
  if (workflow.unpublishedChanges) return 'Unpublished changes';
  return active ? 'On, as shown here' : 'Ready to turn on';
};

/** What a change that turns something on means from now on. */
const Summary = ({
  workflow,
  change,
  actions,
  sender,
}: {
  workflow: WorkflowDetail;
  change: StateChange;
  actions: readonly WorkflowActionType[];
  sender: string | null;
}) => (
  <>
    <p className="wrap-anywhere">
      {change === 'changes'
        ? 'Responses that arrive from now on follow these changes. Ones already started finish as they were.'
        : `From now on, each new response to ${workflow.form?.name ?? 'its form'} will:`}
    </p>
    {change !== 'changes' && (
      <>
        <ul className="list-disc space-y-1 pl-5">
          {actions.includes('email.confirmation') && (
            <li className="wrap-anywhere">
              send a confirmation email{sender && ` from ${sender}`}, if the person asks for one
            </li>
          )}
          {actions.includes('contact.add_tags') && <li>add tags to their contact</li>}
        </ul>
        <p>Responses you already have aren’t affected.</p>
      </>
    )}
  </>
);

const Details = ({
  orgId,
  workflow,
  editable,
  canReadForms,
  onRename,
}: {
  orgId: string;
  workflow: WorkflowDetail;
  editable: boolean;
  canReadForms: boolean;
  onRename: () => void;
}) => {
  const { form, published } = workflow;
  const by = (person: WorkflowDetail['createdBy']) => person && ` by ${personName(person)}`;
  return (
    <SettingsSection id="workflow-details" title="Details">
      <SettingsRow
        label="Name"
        action={
          editable && (
            <Button size="sm" variant="secondary" onClick={onRename}>
              Rename
            </Button>
          )
        }
      >
        <span className="font-medium wrap-anywhere">{workflow.name}</span>
      </SettingsRow>
      <SettingsRow label="Form">
        {form && canReadForms ? (
          <Link
            to={`/organizations/${orgId}/forms/${form.id}?tab=automation`}
            className="wrap-anywhere"
          >
            {form.name}
          </Link>
        ) : (
          (form?.name ?? 'A deleted form')
        )}
      </SettingsRow>
      <SettingsRow label="State">
        <StatusBadge status={statusBadge[workflow.status]} />
        {workflow.activeSince && (
          <span className="text-muted-foreground">
            {' '}
            since {formatDateTime(workflow.activeSince)}
          </span>
        )}
      </SettingsRow>
      <SettingsRow label="Published version">
        {published ? (
          <>
            Version {published.version.toLocaleString()}
            <span className="text-muted-foreground">
              , {formatDateTime(published.publishedAt)}
              {by(published.publishedBy)}
            </span>
          </>
        ) : (
          'Not published yet'
        )}
      </SettingsRow>
      <SettingsRow label="Created">
        {formatDateTime(workflow.createdAt)}
        {by(workflow.createdBy)}
      </SettingsRow>
      <SettingsRow label="Last changed">
        {formatDateTime(workflow.updatedAt)}
        {by(workflow.updatedBy)}
      </SettingsRow>
    </SettingsSection>
  );
};

const WorkflowView = ({
  organization,
  workflow,
  options,
  replyAddresses,
  sending,
  tab,
  history,
  versions,
}: Loaded) => {
  const orgId = organization.id;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const address = useListAddress();
  const archived = workflow.status === 'archived';
  const canManage = can(organization, 'automation.manage');
  const canPublish = can(organization, 'automation.publish');
  const editable = canManage && !archived;

  const saved = workflow.draft;
  const savedJson = JSON.stringify(saved);
  const [draft, setDraft] = useState<WorkflowDraft>(saved);
  const draftJson = JSON.stringify(draft);
  const [sentDraft, setSentDraft] = useState<string | null>(null);
  const [base, setBase] = useState({ revision: workflow.revision, json: savedJson });
  const saving = useFetcher<AutomationResult>();
  const restoring = useFetcher<AutomationResult>();
  // As in the form editor: take a newer saved draft, unless that would drop edits made since.
  if (base.revision !== workflow.revision) {
    const sentWasSaved = draftJson === sentDraft && saving.data?.notice !== undefined;
    if (draftJson === base.json || sentWasSaved) setDraft(saved);
    setBase({ revision: workflow.revision, json: savedJson });
  }
  const dirty = draftJson !== savedJson;
  const [dialog, setDialog] = useState<StateChange | 'rename' | null>(null);
  // A workflow just deleted has nothing left to warn about.
  const [deleted, setDeleted] = useState(false);
  useFeedback(saving);
  useFeedback(restoring);
  const busy = saving.state !== 'idle' || restoring.state !== 'idle';

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !deleted && currentLocation.pathname !== nextLocation.pathname,
  );
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useEffect(() => {
    if (deleted) void navigate(automationPath(orgId));
  }, [deleted, navigate, orgId]);

  const save = () => {
    setSentDraft(draftJson);
    void saving.submit(
      ...automationRequest(orgId, {
        intent: 'save',
        workflowId: workflow.id,
        input: {
          revision: workflow.revision,
          actions: draft.actions,
          ...(workflow.version === null && { trigger: draft.trigger }),
        },
      }),
    );
  };

  const active = workflow.status === 'active';
  const { unpublishedChanges } = workflow;
  const primary: { change: StateChange; label: string } | null = active
    ? { change: 'changes', label: 'Publish changes' }
    : workflow.version === null || unpublishedChanges
      ? { change: 'publish', label: workflow.version === null ? 'Turn on' : 'Publish and turn on' }
      : { change: 'resume', label: 'Turn on' };
  const publishBlocked =
    dirty || workflow.issues.some(({ blocking }) => blocking) || (active && !unpublishedChanges);
  const actionTypes = (change: StateChange) =>
    (change === 'resume' ? (workflow.published?.actions ?? []) : saved.actions).map(
      ({ type }) => type,
    );

  return (
    <div className="min-w-0">
      <p className="mb-3 text-sm">
        <Link to={automationPath(orgId)} className="text-muted-foreground">
          ← All workflows
        </Link>
      </p>
      <PageHeader
        title={workflow.name}
        badge={<StatusBadge status={statusBadge[workflow.status]} />}
        description={
          workflow.version === null
            ? 'Never turned on'
            : `Version ${workflow.version.toLocaleString()} published`
        }
        action={
          !archived &&
          (canManage || canPublish) && (
            <div className="flex flex-wrap items-center gap-2">
              {canManage && (
                <Button size="sm" variant="secondary" disabled={!dirty || busy} onClick={save}>
                  {saving.state !== 'idle' ? 'Saving…' : 'Save draft'}
                </Button>
              )}
              {canPublish && (
                <Button
                  size="sm"
                  disabled={publishBlocked || busy}
                  onClick={() => setDialog(primary.change)}
                >
                  {primary.label}
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="size-9 px-0"
                    aria-label={`More actions for ${workflow.name}`}
                    disabled={busy}
                  >
                    <Ellipsis aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canPublish && !active && workflow.version !== null && unpublishedChanges && (
                    <DropdownMenuItem onSelect={() => setDialog('resume')}>
                      Turn on without the changes
                    </DropdownMenuItem>
                  )}
                  {canManage && active && (
                    <DropdownMenuItem onSelect={() => setDialog('pause')}>Pause</DropdownMenuItem>
                  )}
                  {canManage && (
                    <>
                      <DropdownMenuItem onSelect={() => setDialog('rename')}>
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setDialog('archive')}>
                        Archive
                      </DropdownMenuItem>
                      {workflow.version === null && (
                        <DropdownMenuItem onSelect={() => setDialog('delete')}>
                          Delete
                        </DropdownMenuItem>
                      )}
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        }
      />
      {archived && (
        <Alert variant="warning" title="This workflow is archived" className="mb-6">
          <p>It does nothing, and it can’t be changed. Its history is kept.</p>
          {canManage && (
            <Button
              size="sm"
              className="mt-3"
              disabled={busy}
              onClick={() =>
                void restoring.submit(
                  ...automationRequest(orgId, { intent: 'restore', workflowId: workflow.id }),
                )
              }
            >
              {restoring.state !== 'idle' ? 'Restoring…' : 'Restore workflow'}
            </Button>
          )}
        </Alert>
      )}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-divider">
        <nav aria-label="Workflow sections" className="flex gap-5">
          {workflowTabs.map(({ key, label }) => (
            <Link
              key={key}
              to={{ pathname, search: key === 'setup' ? '' : `?tab=${key}` }}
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
            {draftState(workflow, dirty)}
          </p>
        )}
      </div>

      {tab === 'setup' && (
        <WorkflowSetup
          orgId={orgId}
          workflow={workflow}
          draft={draft}
          options={options}
          replyAddresses={replyAddresses}
          editable={editable}
          dirty={dirty}
          canCreateTags={can(organization, 'contacts.edit')}
          canAddReply={canPublish}
          onChange={setDraft}
        />
      )}
      {tab === 'history' && history && (
        <RunsTable organization={organization} view={history} address={address} />
      )}
      {tab === 'settings' && (
        <div className="max-w-3xl min-w-0 space-y-10">
          <Details
            orgId={orgId}
            workflow={workflow}
            editable={editable}
            canReadForms={can(organization, 'forms.read')}
            onRename={() => setDialog('rename')}
          />
          <WorkflowVersions view={versions} tags={options.tags} replyAddresses={replyAddresses} />
        </div>
      )}

      {dialog === 'rename' && (
        <RenameWorkflowDialog orgId={orgId} workflow={workflow} onClose={() => setDialog(null)} />
      )}
      {dialog && dialog !== 'rename' && (
        <WorkflowStateDialog
          orgId={orgId}
          workflow={workflow}
          change={dialog}
          {...((dialog === 'publish' || dialog === 'changes' || dialog === 'resume') && {
            summary: (
              <Summary
                workflow={workflow}
                change={dialog}
                actions={actionTypes(dialog)}
                sender={sending.sender}
              />
            ),
          })}
          {...(dialog === 'delete' && { onDone: () => setDeleted(true) })}
          onClose={() => setDialog(null)}
        />
      )}
      <AlertDialog open={blocker.state === 'blocked'}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              Your changes to this workflow haven’t been saved and will be lost.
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

/** One workflow: setup, history and settings. */
export const WorkflowPage = () => {
  const loaded = useLoaderData<typeof loadWorkflow>();
  return <WorkflowView key={loaded.workflow.id} {...loaded} />;
};
