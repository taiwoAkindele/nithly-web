// The Automation module: the workspace's workflows, and what they did.
import { useState } from 'react';
import { Ellipsis, Plus, Workflow } from 'lucide-react';
import { Link, useFetcher, useLoaderData, useLocation } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { WorkflowRow } from '@/api/contracts/contracts';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { useListAddress } from '@/features/campaigns/use-list-address';
import { useFeedback } from '@/hooks/use-feedback';
import { PageHeader } from '@/layouts/page-header';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { automationRequest, type AutomationResult, type loadAutomation } from './automation-route';
import { actionsText, statusBadge, workflowPath } from './automation-words';
import { RunsTable } from './runs-table';
import { CreateWorkflowDialog, WorkflowStateDialog } from './workflow-dialogs';

type Loaded = Awaited<ReturnType<typeof loadAutomation>>;
type Organization = Loaded['organization'];
type View<Tab> = Extract<NonNullable<Loaded['view']>, { tab: Tab }>;

const none = <span className="text-muted-foreground">—</span>;

/** How many runs failed lately, leading to them. */
export const Problems = ({ orgId, workflow }: { orgId: string; workflow: WorkflowRow }) =>
  workflow.recentProblems === 0 ? (
    none
  ) : (
    <Link to={`${workflowPath(orgId, workflow.id)}?tab=history&status=failed`}>
      {workflow.recentProblems.toLocaleString()} failed
    </Link>
  );

const columnsFor = (orgId: string): DataTableColumn<WorkflowRow>[] => [
  {
    id: 'name',
    header: 'Name',
    sortKey: 'name',
    rowHeader: true,
    cell: ({ id, name }) => (
      <Link
        to={workflowPath(orgId, id)}
        className="block max-w-48 truncate font-medium sm:max-w-68"
        title={name}
      >
        {name}
      </Link>
    ),
  },
  {
    id: 'status',
    header: 'State',
    cell: ({ status, unpublishedChanges }) => (
      <span className="flex flex-wrap gap-2">
        <StatusBadge status={statusBadge[status]} />
        {unpublishedChanges && <Badge variant="outline">Unpublished changes</Badge>}
      </span>
    ),
  },
  {
    id: 'form',
    header: 'Form',
    cell: ({ form }) => (
      <span className="block max-w-48 truncate" title={form?.name}>
        {form?.name ?? 'A deleted form'}
      </span>
    ),
  },
  { id: 'actions', header: 'What it does', cell: ({ actions }) => actionsText(actions) },
  {
    id: 'lastRunAt',
    header: 'Last run',
    className: 'whitespace-nowrap',
    cell: ({ lastRunAt }) => (lastRunAt ? formatDateTime(lastRunAt) : none),
  },
  {
    id: 'problems',
    header: 'Problems, last 7 days',
    cell: (row) => <Problems orgId={orgId} workflow={row} />,
  },
  {
    id: 'updatedAt',
    header: 'Last changed',
    sortKey: 'updatedAt',
    className: 'whitespace-nowrap',
    cell: ({ updatedAt }) => formatDateTime(updatedAt),
  },
];

type OpenDialog = { change: 'pause' | 'archive' | 'delete'; workflow: WorkflowRow };

const WorkflowsList = ({
  organization,
  view: { query, result, error, options },
  creating,
  setCreating,
}: {
  organization: Organization;
  view: View<'workflows'>;
  creating: boolean;
  setCreating: (open: boolean) => void;
}) => {
  const orgId = organization.id;
  const canManage = can(organization, 'automation.manage');
  const { busy, update, retry } = useListAddress();
  const restoring = useFetcher<AutomationResult>();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  useFeedback(restoring);
  const filtered = Boolean(query.q || query.formId || query.status !== 'current');
  return (
    <>
      <DataTable
        label="Workflows"
        columns={columnsFor(orgId)}
        rows={result?.items ?? []}
        rowId={(row) => row.id}
        search={{ label: 'Search workflows', value: query.q, onChange: (q) => update({ q }, true) }}
        filters={[
          {
            label: 'Filter by state',
            value: query.status,
            choices: [
              { value: 'current', label: 'All but archived' },
              { value: 'active', label: 'On' },
              { value: 'paused', label: 'Paused' },
              { value: 'draft', label: 'Draft' },
              { value: 'archived', label: 'Archived' },
              { value: 'all', label: 'Every state' },
            ],
            onChange: (status) => update({ status: status === 'current' ? '' : status }),
          },
          {
            label: 'Filter by form',
            value: query.formId ?? '',
            choices: [
              { value: '', label: 'Any form' },
              ...options.forms.map(({ id, name }) => ({ value: id, label: name })),
              ...(query.formId && !options.forms.some(({ id }) => id === query.formId)
                ? [{ value: query.formId, label: 'One form' }]
                : []),
            ],
            onChange: (formId) => update({ formId }),
          },
        ]}
        sorting={{
          value: { key: query.sort, direction: query.direction },
          onChange: ({ key, direction }) => update({ sort: key, direction }),
        }}
        pagination={{
          page: result?.page ?? 1,
          pageSize: result?.pageSize ?? query.pageSize,
          total: result?.total ?? 0,
          onPageChange: (page) => update({ page: String(page) }, false, false),
          onPageSizeChange: (pageSize) => update({ pageSize: String(pageSize) }),
        }}
        busy={busy}
        {...(error && { error: { message: error, onRetry: retry } })}
        actions={(row) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="size-9 px-0"
                aria-label={`Actions for ${row.name}`}
                disabled={restoring.state !== 'idle'}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link to={workflowPath(orgId, row.id)}>Open</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to={`${workflowPath(orgId, row.id)}?tab=history`}>See history</Link>
              </DropdownMenuItem>
              {canManage && row.status === 'active' && (
                <DropdownMenuItem onSelect={() => setDialog({ change: 'pause', workflow: row })}>
                  Pause
                </DropdownMenuItem>
              )}
              {canManage && row.version === null && (
                <DropdownMenuItem onSelect={() => setDialog({ change: 'delete', workflow: row })}>
                  Delete
                </DropdownMenuItem>
              )}
              {canManage &&
                (row.status === 'archived' ? (
                  <DropdownMenuItem
                    onSelect={() =>
                      void restoring.submit(
                        ...automationRequest(orgId, { intent: 'restore', workflowId: row.id }),
                      )
                    }
                  >
                    Restore
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onSelect={() => setDialog({ change: 'archive', workflow: row })}
                  >
                    Archive
                  </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        empty={
          <>
            <Workflow aria-hidden className="size-5 text-muted-foreground" />
            <p className="font-medium">
              Confirm each response by email, or tag the people who send them.
            </p>
            {canManage && (
              <Button size="sm" className="mt-2" onClick={() => setCreating(true)}>
                <Plus aria-hidden /> Create workflow
              </Button>
            )}
          </>
        }
        {...(filtered && {
          noResults: {
            title: 'No matching workflows',
            onClear: () => update({ q: '', status: '', formId: '' }),
          },
        })}
      />
      {creating && (
        <CreateWorkflowDialog
          orgId={orgId}
          forms={options.forms}
          onClose={() => setCreating(false)}
        />
      )}
      {dialog && (
        <WorkflowStateDialog
          orgId={orgId}
          workflow={dialog.workflow}
          change={dialog.change}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
};

/* ------------------------------------------------------------------ page */

const views = [
  { key: 'workflows', label: 'Workflows', search: '' },
  { key: 'history', label: 'Execution history', search: '?tab=history' },
] as const;

export const AutomationPage = () => {
  const { organization, view } = useLoaderData<typeof loadAutomation>();
  const { pathname } = useLocation();
  const address = useListAddress();
  const [creating, setCreating] = useState(false);
  if (!view) {
    return (
      <>
        <PageHeader title="Automation" />
        <Alert variant="info" title="You can’t see automation in this workspace">
          Ask an owner or administrator of {organization.name} to give you access, under Team.
        </Alert>
      </>
    );
  }
  return (
    <div className="min-w-0">
      <PageHeader
        title="Automation"
        description="What Nithly does for you each time someone responds to a form."
        action={
          view.tab === 'workflows' &&
          can(organization, 'automation.manage') && (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus aria-hidden /> Create workflow
            </Button>
          )
        }
      />
      <nav aria-label="Automation views" className="mb-4 flex gap-5 border-b border-divider">
        {views.map(({ key, label, search }) => (
          <Link
            key={key}
            to={{ pathname, search }}
            aria-current={key === view.tab ? 'page' : false}
            preventScrollReset
            className={cn(
              'relative -mb-px border-b-2 border-transparent px-1 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground',
              key === view.tab && 'border-link text-foreground',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {view.tab === 'workflows' ? (
        <WorkflowsList
          organization={organization}
          view={view}
          creating={creating}
          setCreating={setCreating}
        />
      ) : (
        <RunsTable
          organization={organization}
          view={view.history}
          forms={view.options.forms}
          address={address}
        />
      )}
    </div>
  );
};
