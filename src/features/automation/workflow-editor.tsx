// A workflow's Setup tab: what starts it, and what it does.
import { useState, type ReactNode } from 'react';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { useFetcher } from 'react-router';
import { Alert } from '@/components/ui/alert';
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
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  automationLimits,
  type EmailContent,
  type EmailPreview,
  type ReplyAddress,
  type WorkflowAction,
  type WorkflowDetail,
  type WorkflowOptions,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { SettingsRow } from '@/app/settings-layout';
import { ChoiceField, TagPicker } from '@/features/contacts/contact-controls';
import { CheckField, panel } from '@/features/forms/builder-controls';
import { useFeedback } from '@/hooks/use-feedback';
import { automationRequest, type AutomationResult } from './automation-route';
import { actionLabels, issueText } from './automation-words';
import { AddReplyAddressDialog } from './reply-addresses';
import { newAction } from './workflow-dialogs';

type Email = Extract<WorkflowAction, { type: 'email.confirmation' }>;
type Tags = Extract<WorkflowAction, { type: 'contact.add_tags' }>;
export type WorkflowDraft = WorkflowDetail['draft'];

const contentOf = ({ fromName, subject, message, link, replyToId }: Email): EmailContent => ({
  fromName,
  subject,
  message,
  link,
  replyToId,
});

const PreviewDialog = ({
  pending,
  preview,
  error,
  onClose,
}: {
  pending: boolean;
  preview: EmailPreview | undefined;
  error: AutomationResult['error'];
  onClose: () => void;
}) => (
  <Dialog open onOpenChange={(open) => !open && onClose()}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Email preview</DialogTitle>
        <DialogDescription>
          Nithly adds the last lines, so people know who it is from and can stop these emails.
        </DialogDescription>
      </DialogHeader>
      {pending && <p role="status">Putting the email together…</p>}
      {!pending && error && <RequestError {...error} />}
      {!pending && preview && (
        <>
          <dl className="divide-y divide-divider border-y border-divider">
            <SettingsRow label="From">
              <span className="wrap-anywhere">{preview.from}</span>
            </SettingsRow>
            <SettingsRow label="Replies go to">
              <span className="wrap-anywhere">
                {preview.replyTo ?? 'Nobody: it can’t be replied to'}
              </span>
            </SettingsRow>
            <SettingsRow label="Subject">
              <span className="font-medium wrap-anywhere">
                {preview.subject || 'No subject yet'}
              </span>
            </SettingsRow>
          </dl>
          {/* Plain text, exactly as it is sent. */}
          <p className="text-sm whitespace-pre-wrap wrap-anywhere">{preview.text}</p>
        </>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Close</Button>
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

const ActionCard = ({
  title,
  editable,
  onRemove,
  children,
}: {
  title: string;
  editable: boolean;
  onRemove: () => void;
  children: ReactNode;
}) => (
  <li className={panel}>
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-semibold">{title}</h3>
      {editable && (
        <Button
          size="sm"
          variant="ghost"
          className="size-9 px-0"
          aria-label={`Remove ${title.toLowerCase()}`}
          onClick={onRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      )}
    </div>
    {children}
  </li>
);

const EmailAction = ({
  orgId,
  action,
  hostnames,
  replyAddresses,
  editable,
  canAddReply,
  onChange,
}: {
  orgId: string;
  action: Email;
  hostnames: readonly string[];
  replyAddresses: readonly ReplyAddress[];
  editable: boolean;
  canAddReply: boolean;
  onChange: (action: Email) => void;
}) => {
  const previewing = useFetcher<AutomationResult>();
  const testing = useFetcher<AutomationResult>();
  const [open, setOpen] = useState<'preview' | 'reply' | null>(null);
  useFeedback(testing);
  const { link, replyToId } = action;
  const usable = replyAddresses.filter(({ status }) => status === 'verified');
  const lost = replyToId !== null && !usable.some(({ id }) => id === replyToId);
  const pages =
    hostnames.length === 0
      ? 'Verify a website of yours first. The link can only lead to one.'
      : `A page of ${hostnames.slice(0, 3).join(', ')}${hostnames.length > 3 ? ' or another verified website' : ''}, starting with https://.`;
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Sent once to the email address in the response, if the person ticks “Receive an email
        confirming your submission” on the form. Not for promotions: they didn’t agree to marketing.
      </p>
      <Field
        label="Sender name"
        hint="Leave it empty to use your workspace’s name. “via Nithly” is always added after it."
      >
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            maxLength={automationLimits.fromName}
            disabled={!editable}
            value={action.fromName ?? ''}
            onChange={(event) => onChange({ ...action, fromName: event.target.value || null })}
          />
        )}
      </Field>
      <Field label="Subject">
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            maxLength={automationLimits.subject}
            disabled={!editable}
            value={action.subject}
            onChange={(event) => onChange({ ...action, subject: event.target.value })}
          />
        )}
      </Field>
      <Field
        label="Message"
        hint="Plain text. Leave web addresses out of it, and use the link instead."
      >
        {(control) => (
          <Textarea
            {...control}
            rows={6}
            maxLength={automationLimits.message}
            disabled={!editable}
            value={action.message}
            onChange={(event) => onChange({ ...action, message: event.target.value })}
          />
        )}
      </Field>
      <CheckField
        label="Add a link to your website"
        checked={link !== null}
        disabled={!editable}
        onChange={(checked) =>
          onChange({ ...action, link: checked ? { label: '', url: '' } : null })
        }
      />
      {link && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Link text">
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                maxLength={automationLimits.linkLabel}
                disabled={!editable}
                value={link.label}
                onChange={(event) =>
                  onChange({ ...action, link: { ...link, label: event.target.value } })
                }
              />
            )}
          </Field>
          <Field label="Link address" hint={pages}>
            {(control) => (
              <Input
                {...control}
                type="url"
                autoComplete="off"
                maxLength={automationLimits.url}
                disabled={!editable}
                value={link.url}
                onChange={(event) =>
                  onChange({ ...action, link: { ...link, url: event.target.value } })
                }
              />
            )}
          </Field>
        </div>
      )}
      <div className="space-y-3">
        <ChoiceField
          label="Replies go to"
          value={replyToId ?? ''}
          disabled={!editable}
          choices={[
            { value: '', label: 'Nobody: people can’t reply' },
            ...usable.map(({ id, email }) => ({ value: id, label: email })),
            ...(lost ? [{ value: replyToId, label: 'An address that can’t be used' }] : []),
          ]}
          onChange={(value) => onChange({ ...action, replyToId: value || null })}
        />
        {editable && canAddReply && (
          <Button size="sm" variant="secondary" onClick={() => setOpen('reply')}>
            <Plus aria-hidden /> Add a reply address
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2 border-t border-divider pt-4">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setOpen('preview');
            void previewing.submit(
              ...automationRequest(orgId, { intent: 'preview', input: contentOf(action) }),
            );
          }}
        >
          <Eye aria-hidden /> Preview
        </Button>
        {editable && (
          <Button
            size="sm"
            variant="secondary"
            disabled={testing.state !== 'idle'}
            onClick={() =>
              void testing.submit(
                ...automationRequest(orgId, { intent: 'test', input: contentOf(action) }),
              )
            }
          >
            {testing.state !== 'idle' ? 'Sending…' : 'Send me a test'}
          </Button>
        )}
      </div>
      {open === 'preview' && (
        <PreviewDialog
          pending={previewing.state !== 'idle'}
          preview={previewing.data?.preview}
          error={previewing.data?.error}
          onClose={() => setOpen(null)}
        />
      )}
      {open === 'reply' && <AddReplyAddressDialog orgId={orgId} onClose={() => setOpen(null)} />}
    </>
  );
};

const TagsAction = ({
  orgId,
  action,
  tags,
  editable,
  canCreateTags,
  onChange,
}: {
  orgId: string;
  action: Tags;
  tags: WorkflowOptions['tags'];
  editable: boolean;
  canCreateTags: boolean;
  onChange: (action: Tags) => void;
}) => {
  if (!tags) {
    return (
      <p className="text-sm text-muted-foreground">
        Adds {action.tagIds.length.toLocaleString()} {action.tagIds.length === 1 ? 'tag' : 'tags'}.
        You need access to contacts to see or choose them.
      </p>
    );
  }
  // Ones deleted since are dropped with the next change.
  const known = action.tagIds.filter((id) => tags.some((tag) => tag.id === id));
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Added to the contact that the response creates or updates.
      </p>
      <TagPicker
        orgId={orgId}
        tags={tags}
        selected={known}
        max={automationLimits.tags}
        canCreate={editable && canCreateTags}
        disabled={!editable}
        onChange={(tagIds) => onChange({ ...action, tagIds })}
      />
    </>
  );
};

/** What is in the way, and what is worth knowing, each beside the action it is about. */
const Issues = ({ workflow, dirty }: { workflow: WorkflowDetail; dirty: boolean }) => {
  const line = ({ code, actionId }: WorkflowDetail['issues'][number]) => {
    const action = workflow.draft.actions.find(({ id }) => id === actionId);
    return (
      <li key={`${actionId ?? 'workflow'}:${code}`}>
        {action && `${actionLabels[action.type]}: `}
        {issueText(code)}
      </li>
    );
  };
  const blocking = workflow.issues.filter((issue) => issue.blocking);
  const others = workflow.issues.filter((issue) => !issue.blocking);
  return (
    <>
      {blocking.length > 0 && (
        <Alert
          variant="warning"
          title={
            workflow.status === 'active'
              ? 'Before you can publish changes'
              : 'Before you can turn it on'
          }
        >
          <ul className="list-disc space-y-1 pl-5">{blocking.map(line)}</ul>
          {dirty && <p className="mt-2">Save the draft to check it again.</p>}
        </Alert>
      )}
      {others.length > 0 && (
        <Alert variant="info" title="Worth knowing">
          <ul className="list-disc space-y-1 pl-5">{others.map(line)}</ul>
        </Alert>
      )}
    </>
  );
};

export const WorkflowSetup = ({
  orgId,
  workflow,
  draft,
  options,
  replyAddresses,
  editable,
  dirty,
  canCreateTags,
  canAddReply,
  onChange,
}: {
  orgId: string;
  workflow: WorkflowDetail;
  draft: WorkflowDraft;
  options: WorkflowOptions;
  replyAddresses: readonly ReplyAddress[];
  editable: boolean;
  dirty: boolean;
  canCreateTags: boolean;
  canAddReply: boolean;
  onChange: (draft: WorkflowDraft) => void;
}) => {
  const { formId } = draft.trigger;
  const { actions } = draft;
  const change = (next: WorkflowAction) =>
    onChange({ ...draft, actions: actions.map((item) => (item.id === next.id ? next : item)) });
  const published = workflow.version !== null;
  const missing = (['email.confirmation', 'contact.add_tags'] as const).filter(
    (type) => !actions.some((action) => action.type === type),
  );
  return (
    <div className="max-w-3xl space-y-8">
      {workflow.status !== 'archived' && workflow.issues.length > 0 && (
        <div className="space-y-4">
          <Issues workflow={workflow} dirty={dirty} />
        </div>
      )}
      <section aria-labelledby="workflow-trigger" className="space-y-3">
        <h2 id="workflow-trigger" className="text-lg font-semibold">
          Trigger
        </h2>
        <div className={panel}>
          <ChoiceField
            label="When someone responds to"
            value={formId}
            disabled={!editable || published}
            choices={[
              ...options.forms.map(({ id, name }) => ({ value: id, label: name })),
              ...(options.forms.some(({ id }) => id === formId)
                ? []
                : [{ value: formId, label: workflow.form?.name ?? 'A deleted form' }]),
            ]}
            hint={
              published
                ? 'Set when it was first published. For another form, create another workflow.'
                : 'From its page, your website or the API. Spam never counts.'
            }
            onChange={(value) =>
              onChange({ ...draft, trigger: { ...draft.trigger, formId: value } })
            }
          />
        </div>
      </section>
      <section aria-labelledby="workflow-actions" className="space-y-3">
        <h2 id="workflow-actions" className="text-lg font-semibold">
          Actions
        </h2>
        {actions.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet.</p>
        ) : (
          <ul className="space-y-4">
            {actions.map((action) => (
              <ActionCard
                key={action.id}
                title={actionLabels[action.type]}
                editable={editable}
                onRemove={() =>
                  onChange({ ...draft, actions: actions.filter(({ id }) => id !== action.id) })
                }
              >
                {action.type === 'email.confirmation' ? (
                  <EmailAction
                    orgId={orgId}
                    action={action}
                    hostnames={options.hostnames}
                    replyAddresses={replyAddresses}
                    editable={editable}
                    canAddReply={canAddReply}
                    onChange={change}
                  />
                ) : (
                  <TagsAction
                    orgId={orgId}
                    action={action}
                    tags={options.tags}
                    editable={editable}
                    canCreateTags={canCreateTags}
                    onChange={change}
                  />
                )}
              </ActionCard>
            ))}
          </ul>
        )}
        {editable && missing.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {missing.map((type) => (
              <Button
                key={type}
                size="sm"
                variant="secondary"
                onClick={() => onChange({ ...draft, actions: [...actions, newAction(type)] })}
              >
                <Plus aria-hidden />
                {type === 'email.confirmation' ? 'Send a confirmation email' : 'Add tags'}
              </Button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
