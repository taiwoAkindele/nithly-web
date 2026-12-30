// A form's Automation tab: the workflows its responses start.
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { FormDetail, Workspace } from '@/api/compatible';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { can } from '@/lib/permissions';
import type { FormAutomationView } from './automation-route';
import { actionsText, automationPath, statusBadge, workflowPath } from './automation-words';
import { Problems } from './automation';
import { CreateWorkflowDialog } from './workflow-dialogs';

export const FormAutomation = ({
  organization,
  form,
  view,
}: {
  organization: Workspace;
  form: FormDetail;
  view: FormAutomationView;
}) => {
  const orgId = organization.id;
  const [creating, setCreating] = useState(false);
  if (!view) {
    return (
      <Alert variant="info" title="Automation can’t be shown right now">
        Reload the page to try again.
      </Alert>
    );
  }
  const { workflows, options } = view;
  const canCreate = can(organization, 'automation.manage') && form.status !== 'archived';
  return (
    <section aria-labelledby="form-automation" className="max-w-3xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="form-automation" className="text-lg font-semibold">
          Workflows
        </h2>
        {canCreate && (
          <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Create workflow
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        What Nithly does each time this form accepts a response, wherever it was sent from.
      </p>
      {workflows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing yet. A workflow can send each person a confirmation email, or tag their contact.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-divider rounded-md border border-divider bg-surface text-sm">
            {workflows.map((workflow) => (
              <li key={workflow.id} className="space-y-1 px-4 py-3">
                <p className="flex flex-wrap items-center gap-2">
                  <Link to={workflowPath(orgId, workflow.id)} className="font-medium wrap-anywhere">
                    {workflow.name}
                  </Link>
                  <StatusBadge status={statusBadge[workflow.status]} />
                  {workflow.unpublishedChanges && (
                    <Badge variant="outline">Unpublished changes</Badge>
                  )}
                </p>
                <p className="text-muted-foreground">
                  {actionsText(workflow.actions)}
                  {' · '}
                  {workflow.lastRunAt
                    ? `Last run ${formatDateTime(workflow.lastRunAt)}`
                    : 'Not run yet'}
                  {workflow.recentProblems > 0 && (
                    <>
                      {' · '}
                      <Problems orgId={orgId} workflow={workflow} /> in the last 7 days
                    </>
                  )}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-sm">
            <Link to={`${automationPath(orgId)}?tab=history&formId=${form.id}`}>
              See what they did
            </Link>
          </p>
        </>
      )}
      {creating && (
        <CreateWorkflowDialog
          orgId={orgId}
          forms={options.forms}
          formId={form.id}
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  );
};
