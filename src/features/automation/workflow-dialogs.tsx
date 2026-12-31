// The dialogs that create, rename, turn on, pause, archive and delete workflows.
import { useState } from 'react';
import { useFetcher, useNavigate } from 'react-router';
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
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  automationLimits,
  type WorkflowAction,
  type WorkflowOptions,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { ChoiceField } from '@/features/contacts/contact-controls';
import { FormDialog } from '@/features/contacts/contact-dialogs';
import { CheckField } from '@/features/forms/builder-controls';
import { useFeedback } from '@/hooks/use-feedback';
import {
  automationRequest,
  type AutomationIntent,
  type AutomationResult,
} from './automation-route';
import { workflowPath } from './automation-words';

const NameField = ({
  value,
  error,
  pending,
  onChange,
}: {
  value: string;
  error: string | undefined;
  pending: boolean;
  onChange: (value: string) => void;
}) => (
  <Field label="Name" hint="Only your team sees it." error={error}>
    {(control) => (
      <Input
        {...control}
        autoComplete="off"
        maxLength={automationLimits.name}
        readOnly={pending}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    )}
  </Field>
);

/** A new action of each type, ready to fill in. */
export const newAction = (type: WorkflowAction['type']): WorkflowAction =>
  type === 'contact.add_tags'
    ? { id: crypto.randomUUID(), type, tagIds: [] }
    : {
        id: crypto.randomUUID(),
        type,
        fromName: null,
        subject: 'We have your message',
        message: 'Thank you for getting in touch. We have your message and will reply soon.',
        link: null,
        replyToId: null,
      };

export const CreateWorkflowDialog = ({
  orgId,
  forms,
  formId: fixedForm,
  onClose,
}: {
  orgId: string;
  forms: WorkflowOptions['forms'];
  /** Opened from a form's own page: the workflow is for that form. */
  formId?: string;
  onClose: () => void;
}) => {
  const creating = useFetcher<AutomationResult>();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [formId, setFormId] = useState(fixedForm ?? (forms.length === 1 ? forms[0]?.id : '') ?? '');
  const [does, setDoes] = useState({ email: true, tags: false });
  const [checked, setChecked] = useState(false);
  // Pressing Create twice, or trying again after a lost connection, creates it once.
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  useFeedback(creating, {
    inlineErrors: true,
    onDone: () => {
      const created = creating.data?.created;
      if (created) void navigate(workflowPath(orgId, created));
    },
  });
  const pending = creating.state !== 'idle';
  const changed = () => setOperationId(crypto.randomUUID());
  return (
    <FormDialog
      title="Create a workflow"
      description="It stays off until you turn it on."
      submit="Create workflow"
      busyText="Creating…"
      fetcher={creating}
      onClose={onClose}
      onSubmit={() => {
        setChecked(true);
        if (!name.trim() || !formId) return;
        void creating.submit(
          ...automationRequest(orgId, {
            intent: 'create',
            input: {
              name,
              trigger: { type: 'form.response_accepted', formId },
              actions: [
                ...(does.email ? [newAction('email.confirmation')] : []),
                ...(does.tags ? [newAction('contact.add_tags')] : []),
              ],
              operationId,
            },
          }),
        );
      }}
    >
      <NameField
        value={name}
        pending={pending}
        error={
          checked && !name.trim() ? 'Enter a name.' : (creating.data?.fields?.['name'] ?? undefined)
        }
        onChange={(value) => {
          setName(value);
          changed();
        }}
      />
      {!fixedForm && (
        <ChoiceField
          label="Starts when someone responds to"
          value={formId}
          disabled={pending}
          choices={[
            { value: '', label: 'Choose a form' },
            ...forms.map(({ id, name: form }) => ({ value: id, label: form })),
          ]}
          error={
            checked && !formId
              ? 'Choose a form.'
              : (creating.data?.fields?.['trigger'] ?? undefined)
          }
          onChange={(value) => {
            setFormId(value);
            changed();
          }}
        />
      )}
      <fieldset className="space-y-2.5">
        <legend className="mb-1 text-sm font-medium">What it does</legend>
        <CheckField
          label="Sends them a confirmation email"
          checked={does.email}
          disabled={pending}
          onChange={(email) => {
            setDoes({ ...does, email });
            changed();
          }}
        />
        <CheckField
          label="Adds tags to their contact"
          checked={does.tags}
          disabled={pending}
          onChange={(tags) => {
            setDoes({ ...does, tags });
            changed();
          }}
        />
      </fieldset>
    </FormDialog>
  );
};

export const RenameWorkflowDialog = ({
  orgId,
  workflow,
  onClose,
}: {
  orgId: string;
  workflow: { id: string; name: string; revision: number };
  onClose: () => void;
}) => {
  const saving = useFetcher<AutomationResult>();
  const [name, setName] = useState(workflow.name);
  // The revision the name was read at: someone else's change since then is refused.
  const [revision] = useState(workflow.revision);
  const [checked, setChecked] = useState(false);
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title="Rename workflow"
      submit="Save name"
      fetcher={saving}
      onClose={onClose}
      onSubmit={() => {
        setChecked(true);
        if (!name.trim()) return;
        void saving.submit(
          ...automationRequest(orgId, {
            intent: 'rename',
            workflowId: workflow.id,
            input: { revision, name },
          }),
        );
      }}
    >
      <NameField
        value={name}
        pending={saving.state !== 'idle'}
        error={checked && !name.trim() ? 'Enter a name.' : undefined}
        onChange={setName}
      />
    </FormDialog>
  );
};

/* ------------------------------------------------------------------ state */

const words = {
  publish: {
    title: (name: string) => `Turn on ${name}?`,
    submit: 'Turn on',
    busy: 'Turning on…',
  },
  changes: {
    title: (name: string) => `Publish changes to ${name}?`,
    submit: 'Publish changes',
    busy: 'Publishing…',
  },
  resume: {
    title: (name: string) => `Turn on ${name}?`,
    submit: 'Turn on',
    busy: 'Turning on…',
  },
  pause: {
    title: (name: string) => `Pause ${name}?`,
    text: 'New responses won’t start it, and anything it hasn’t done yet is stopped for good. You can turn it on again later.',
    submit: 'Pause workflow',
    busy: 'Pausing…',
  },
  archive: {
    title: (name: string) => `Archive ${name}?`,
    text: 'It turns off, leaves your list, and anything it hasn’t done yet is stopped for good. Its history is kept.',
    submit: 'Archive workflow',
    busy: 'Archiving…',
  },
  delete: {
    title: (name: string) => `Delete ${name}?`,
    text: 'It has never been on, so there is no history to keep. This can’t be undone.',
    submit: 'Delete workflow',
    busy: 'Deleting…',
  },
} as const;
export type StateChange = keyof typeof words;

/** Confirms a change to what a workflow does, and says what follows from it. */
export const WorkflowStateDialog = ({
  orgId,
  workflow,
  change,
  summary,
  onDone,
  onClose,
}: {
  orgId: string;
  workflow: { id: string; name: string; revision?: number };
  change: StateChange;
  /** What it will do from now on, for changes that turn something on. */
  summary?: React.ReactNode;
  onDone?: () => void;
  onClose: () => void;
}) => {
  const changing = useFetcher<AutomationResult>();
  const pending = changing.state !== 'idle';
  useFeedback(changing, {
    inlineErrors: true,
    onDone: () => {
      onClose();
      onDone?.();
    },
  });
  const said = words[change];
  const starts = change === 'publish' || change === 'changes' || change === 'resume';
  const intent = (): AutomationIntent => {
    const workflowId = workflow.id;
    if (change === 'publish' || change === 'changes') {
      const input = { revision: workflow.revision ?? 0, activate: change === 'publish' };
      return { intent: 'publish', workflowId, input };
    }
    return { intent: change, workflowId };
  };
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">{said.title(workflow.name)}</AlertDialogTitle>
          <AlertDialogDescription asChild={Boolean(summary)}>
            {summary ? <div className="space-y-2">{summary}</div> : 'text' in said ? said.text : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!pending && changing.data?.error && <RequestError {...changing.data.error} />}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            {...(!starts && { variant: 'destructive' as const })}
            disabled={pending}
            onClick={() => void changing.submit(...automationRequest(orgId, intent()))}
          >
            {pending ? said.busy : said.submit}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
