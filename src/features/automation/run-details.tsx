// One run: what started it, and what became of each action.
import { Link } from 'react-router';
import type { RunAction, WorkflowRun, WorkflowRunPage } from '@/api/contracts/contracts';
import { SettingsRow } from '@/app/settings-layout';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { SheetDescription, SheetTitle } from '@/components/ui/sheet';
import {
  actionLabels,
  actionNote,
  actionStatus,
  automationPath,
  runBadge,
  runSourceText,
  workflowPath,
} from './automation-words';

/** When the thing that matters most about an action happened. */
const actionTime = ({ delivery, finishedAt }: RunAction) =>
  delivery?.problemAt ?? delivery?.deliveredAt ?? delivery?.sentAt ?? finishedAt;

const ActionResult = ({ action }: { action: RunAction }) => {
  const note = actionNote(action);
  const time = actionTime(action);
  return (
    <>
      <StatusBadge status={actionStatus(action)} />
      {note && <p className="mt-1 wrap-anywhere">{note}</p>}
      {action.nextAttemptAt ? (
        <p className="text-xs text-muted-foreground">
          Next try {formatDateTime(action.nextAttemptAt)}
        </p>
      ) : (
        time && <p className="text-xs text-muted-foreground">{formatDateTime(time)}</p>
      )}
    </>
  );
};

const Actions = ({ run }: { run: WorkflowRun }) => (
  <dl className="divide-y divide-divider border-y border-divider">
    {run.actions.map((action) => (
      <SettingsRow key={action.id} label={actionLabels[action.type]}>
        <ActionResult action={action} />
      </SettingsRow>
    ))}
  </dl>
);

export const RunDetails = ({
  orgId,
  run,
  canReadForms,
}: {
  orgId: string;
  run: WorkflowRun;
  canReadForms: boolean;
}) => {
  const { workflow, form, submissionId } = run;
  const formPath = form && `/organizations/${orgId}/forms/${form.id}`;
  return (
    <>
      <div className="space-y-1 pr-10">
        <SheetTitle className="wrap-anywhere">{workflow?.name ?? 'A deleted workflow'}</SheetTitle>
        <SheetDescription>
          {formatDateTime(run.occurredAt)} · Version {run.version.toLocaleString()}
        </SheetDescription>
      </div>
      <div>
        <StatusBadge status={runBadge[run.status]} />
      </div>
      <section aria-labelledby="run-actions" className="space-y-3">
        <h3 id="run-actions" className="text-sm font-medium">
          What it did
        </h3>
        <Actions run={run} />
      </section>
      <section aria-labelledby="run-start" className="space-y-3">
        <h3 id="run-start" className="text-sm font-medium">
          What started it
        </h3>
        <dl className="divide-y divide-divider border-y border-divider">
          <SettingsRow label="Response">
            {submissionId && formPath && canReadForms ? (
              <Link
                to={`${formPath}?tab=responses&response=${submissionId}`}
                className="font-medium"
              >
                Open the response
              </Link>
            ) : (
              <span className="text-muted-foreground">
                You need access to responses to open it.
              </span>
            )}
          </SettingsRow>
          <SettingsRow label="Form">
            {form && formPath && canReadForms ? (
              <Link to={formPath} className="font-medium wrap-anywhere">
                {form.name}
              </Link>
            ) : (
              <span className="wrap-anywhere">{form?.name ?? 'A deleted form'}</span>
            )}
          </SettingsRow>
          <SettingsRow label="Sent through">{runSourceText[run.source]}</SettingsRow>
          {workflow && (
            <SettingsRow label="Workflow">
              <Link to={workflowPath(orgId, workflow.id)} className="font-medium wrap-anywhere">
                {workflow.name}
              </Link>
            </SettingsRow>
          )}
        </dl>
      </section>
    </>
  );
};

/** What workflows did about one response or contact, on its own page. */
export const RunsAbout = ({
  orgId,
  runs,
  empty,
}: {
  orgId: string;
  runs: WorkflowRunPage;
  empty: string;
}) =>
  runs.items.length === 0 ? (
    <p className="text-sm text-muted-foreground">{empty}</p>
  ) : (
    <ul className="divide-y divide-divider border-y border-divider text-sm">
      {runs.items.map((run) => (
        <li key={run.id} className="space-y-3 py-4">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <Link
              to={`${automationPath(orgId)}?tab=history&run=${run.id}`}
              className="min-w-0 font-medium wrap-anywhere"
            >
              {run.workflow?.name ?? 'A deleted workflow'}
            </Link>
            <span className="text-xs text-muted-foreground">{formatDateTime(run.occurredAt)}</span>
          </p>
          <ul className="space-y-2">
            {run.actions.map((action) => {
              const note = actionNote(action);
              return (
                <li key={action.id}>
                  <span className="flex flex-wrap items-center gap-2">
                    {actionLabels[action.type]}
                    <StatusBadge status={actionStatus(action)} />
                  </span>
                  {note && <p className="mt-0.5 text-muted-foreground wrap-anywhere">{note}</p>}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
