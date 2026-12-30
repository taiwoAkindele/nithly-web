// The execution history: of every workflow, or of one.
import { useState } from 'react';
import { CalendarRange, History, X } from 'lucide-react';
import { Link, useFetcher, useLocation, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import type { Workspace } from '@/api/compatible';
import {
  automationLimits,
  searchWorkflowRuns,
  type WorkflowOptions,
  type WorkflowRun,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { formatDateTime } from '@/components/dates';
import { DatesDialog } from '@/components/dates-dialog';
import { StatusBadge } from '@/components/status-badge';
import { datesText } from '@/features/campaigns/campaign-words';
import type { useListAddress } from '@/features/campaigns/use-list-address';
import { useFeedback } from '@/hooks/use-feedback';
import { can } from '@/lib/permissions';
import { automationRequest, type AutomationResult, type HistoryView } from './automation-route';
import { actionLabels, actionStatus, runBadge, triggerText } from './automation-words';
import { RunDetails } from './run-details';

const email = searchWorkflowRuns.shape.email.unwrap();

type Named = { id: string; name: string };
/** One that can't start a workflow any more still has its workflows and history. */
export const triggerChoices = (forms: readonly Named[], chosen: string | undefined) => [
  { value: '', label: 'Any trigger' },
  ...forms.map((form) => ({ value: form.id, label: triggerText(form) })),
  ...(chosen && !forms.some(({ id }) => id === chosen)
    ? [{ value: chosen, label: 'Response to one form' }]
    : []),
];
const workflowChoices = (workflows: readonly Named[], chosen: string | undefined) => [
  { value: '', label: 'Any workflow' },
  ...workflows.map(({ id, name }) => ({ value: id, label: name })),
  ...(chosen && !workflows.some(({ id }) => id === chosen)
    ? [{ value: chosen, label: 'One workflow' }]
    : []),
];

const columnsFor = (
  openLink: (run: WorkflowRun) => { pathname: string; search: string },
  oneWorkflow: boolean,
): DataTableColumn<WorkflowRun>[] => [
  {
    id: 'at',
    header: 'Response received',
    rowHeader: true,
    cell: (run) => (
      <Link to={openLink(run)} preventScrollReset className="font-medium whitespace-nowrap">
        {formatDateTime(run.occurredAt)}
      </Link>
    ),
  },
  ...(oneWorkflow
    ? []
    : [
        {
          id: 'workflow',
          header: 'Workflow',
          cell: ({ workflow }: WorkflowRun) => (
            <span className="block max-w-44 truncate" title={workflow?.name}>
              {workflow?.name ?? 'A deleted workflow'}
            </span>
          ),
        },
        {
          id: 'trigger',
          header: 'Trigger',
          cell: ({ form }: WorkflowRun) => (
            <span className="block max-w-44 truncate" title={triggerText(form)}>
              {triggerText(form)}
            </span>
          ),
        },
      ]),
  {
    id: 'status',
    header: 'Status',
    cell: ({ status }) => <StatusBadge status={runBadge[status]} />,
  },
  {
    id: 'actions',
    header: 'Actions',
    className: 'min-w-64',
    cell: ({ actions }) => (
      <ul className="space-y-1">
        {actions.map((action) => (
          <li key={action.id} className="flex flex-wrap items-center gap-2">
            {actionLabels[action.type]}
            <StatusBadge status={actionStatus(action)} />
          </li>
        ))}
      </ul>
    ),
  },
  ...(oneWorkflow
    ? [{ id: 'version', header: 'Version', cell: ({ version }: WorkflowRun) => version }]
    : []),
];

export const RunsTable = ({
  organization,
  view: { query, result, error, run },
  choices,
  address: { busy, update, retry },
}: {
  organization: Workspace;
  view: HistoryView;
  /** What to filter by; left out on one workflow's own page. */
  choices?: { forms: WorkflowOptions['forms']; workflows: readonly Named[] };
  address: ReturnType<typeof useListAddress>;
}) => {
  const orgId = organization.id;
  const { pathname } = useLocation();
  const [searchParams] = useSearchParams();
  const searching = useFetcher<AutomationResult>();
  const [person, setPerson] = useState('');
  const [choosingDates, setChoosingDates] = useState(false);
  useFeedback(searching, { inlineErrors: true });
  const oneWorkflow = !choices;
  const opened = searchParams.get('run');
  const openLink = ({ id }: WorkflowRun) => {
    const params = new URLSearchParams(searchParams);
    params.set('run', id);
    return { pathname, search: `?${params.toString()}` };
  };
  const looking = searching.state !== 'idle';
  const whole = email.safeParse(person).success;
  const found =
    person && !looking && searching.data?.found?.email === person
      ? searching.data.found.runs
      : null;
  const failed = person && !looking ? searching.data?.error : undefined;
  const shown = person ? found : result;
  /** Whoever responded, by their whole address. Sent in the body, so it is never in a URL. */
  const search = (value: string, page = 1) => {
    const next = value.trim().toLowerCase();
    setPerson(next);
    if (!email.safeParse(next).success) return;
    const { page: _page, ...filters } = query;
    void _page;
    void searching.submit(
      ...automationRequest(orgId, {
        intent: 'find-runs',
        input: { ...filters, email: next, page },
      }),
    );
  };
  /** Filters apply to the whole list; a search for one address starts again. */
  const filter = (changes: Record<string, string>) => {
    setPerson('');
    update(changes);
  };
  const dated = Boolean(query.from ?? query.to);
  const filtered = Boolean(
    person ||
    query.status ||
    query.action ||
    query.formId ||
    query.contactId ||
    (choices && query.workflowId) ||
    dated,
  );
  const openRun = run?.id === opened ? run : null;
  return (
    <>
      <div className="mb-3 space-y-3 empty:hidden">
        {failed && <RequestError {...failed} />}
        {person && !whole && (
          <p className="text-sm text-muted-foreground">
            Enter the whole address, such as name@example.com. Search finds exact matches only.
          </p>
        )}
      </div>
      <DataTable
        label="Execution history"
        columns={columnsFor(openLink, oneWorkflow)}
        rows={shown?.items ?? []}
        rowId={(row) => row.id}
        {...(can(organization, 'submissions.read') && {
          search: { label: 'Find an exact email', value: person, onChange: search },
        })}
        filters={[
          ...(choices
            ? [
                {
                  label: 'Filter by workflow',
                  value: query.workflowId ?? '',
                  choices: workflowChoices(choices.workflows, query.workflowId),
                  onChange: (workflowId: string) => filter({ workflowId }),
                },
                {
                  label: 'Filter by trigger',
                  value: query.formId ?? '',
                  choices: triggerChoices(choices.forms, query.formId),
                  onChange: (formId: string) => filter({ formId }),
                },
              ]
            : []),
          {
            label: 'Filter by status',
            value: query.status ?? '',
            choices: [
              { value: '', label: 'Any status' },
              { value: 'waiting', label: 'In progress' },
              { value: 'succeeded', label: 'Done' },
              { value: 'partial', label: 'Partly done' },
              { value: 'skipped', label: 'Nothing done' },
              { value: 'failed', label: 'Failed' },
              { value: 'cancelled', label: 'Stopped' },
            ],
            onChange: (status) => filter({ status }),
          },
          {
            label: 'Filter by action',
            value: query.action ?? '',
            choices: [
              { value: '', label: 'Any action' },
              { value: 'email.confirmation', label: actionLabels['email.confirmation'] },
              { value: 'contact.add_tags', label: actionLabels['contact.add_tags'] },
            ],
            onChange: (action) => filter({ action }),
          },
        ]}
        toolbar={
          <>
            <Button size="sm" variant="secondary" onClick={() => setChoosingDates(true)}>
              <CalendarRange aria-hidden />
              {dated ? datesText(query.from ?? null, query.to ?? null) : 'Dates'}
            </Button>
            {query.contactId && (
              <Button size="sm" variant="secondary" onClick={() => filter({ contactId: '' })}>
                One contact <X aria-hidden />
                <span className="sr-only">Show every contact</span>
              </Button>
            )}
          </>
        }
        pagination={{
          page: shown?.page ?? 1,
          pageSize: shown?.pageSize ?? query.pageSize,
          total: shown?.total ?? 0,
          ...(shown?.capped && { more: true }),
          onPageChange: (page) =>
            person ? search(person, page) : update({ page: String(page) }, false, false),
          onPageSizeChange: (pageSize) => filter({ pageSize: String(pageSize) }),
        }}
        busy={busy || looking}
        {...(error && !person && { error: { message: error, onRetry: retry } })}
        empty={
          <>
            <History aria-hidden className="size-5 text-muted-foreground" />
            <p className="font-medium">
              {oneWorkflow
                ? 'Nothing yet. Each new response shows here while the workflow is on.'
                : 'Nothing yet. What your workflows do shows here.'}
            </p>
          </>
        }
        {...(filtered && {
          noResults: {
            title: person && !whole ? 'Enter a whole email address' : 'No matching runs',
            onClear: () =>
              filter({
                status: '',
                action: '',
                workflowId: '',
                formId: '',
                contactId: '',
                from: '',
                to: '',
              }),
          },
        })}
      />
      <p className="mt-3 text-sm text-muted-foreground">
        Kept for {automationLimits.historyDays} days, or until the response is deleted.
      </p>
      {choosingDates && (
        <DatesDialog
          title="Dates"
          description="Shows what workflows did on these days."
          submit="Show runs"
          from={query.from ?? ''}
          to={query.to ?? ''}
          onApply={(from, to) => filter({ from, to })}
          onClose={() => setChoosingDates(false)}
        />
      )}
      <Sheet
        open={opened !== null}
        onOpenChange={(open) => {
          if (!open) update({ run: '' }, false, false);
        }}
      >
        <SheetContent side="right" closeLabel="Close run">
          {openRun ? (
            <RunDetails
              orgId={orgId}
              run={openRun}
              canReadForms={can(organization, 'forms.read')}
            />
          ) : (
            <>
              <SheetTitle>{busy ? 'Opening run…' : 'Run not found'}</SheetTitle>
              <SheetDescription>
                {busy
                  ? 'Loading what it did.'
                  : 'Its response may have been deleted, or it is too old to be kept.'}
              </SheetDescription>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
};
