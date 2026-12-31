// How workflows, runs and emails read, the same on every screen.
import {
  automationLimits,
  type DeliveryStatus,
  type EmailSending,
  type ReplyAddress,
  type RunAction,
  type RunActionStatus,
  type RunStatus,
  type WorkflowActionType,
  type WorkflowRow,
  type WorkflowRun,
  type WorkflowStatus,
} from '@/api/contracts/contracts';
import type { Status } from '@/components/status-badge';

export const automationPath = (orgId: string) => `/organizations/${orgId}/automation`;
export const workflowPath = (orgId: string, workflowId: string) =>
  `${automationPath(orgId)}/${workflowId}`;

export const statusBadge: Record<WorkflowStatus, Status> = {
  draft: 'draft',
  active: 'on',
  paused: 'paused',
  archived: 'archived',
};
export const runBadge: Record<RunStatus, Status> = {
  waiting: 'in_progress',
  succeeded: 'done',
  partial: 'partly_done',
  skipped: 'nothing_done',
  failed: 'failed',
  cancelled: 'stopped',
};
const actionBadge: Record<RunActionStatus, Status> = {
  waiting: 'in_progress',
  running: 'in_progress',
  done: 'done',
  skipped: 'not_done',
  failed: 'failed',
  cancelled: 'stopped',
  unconfirmed: 'unconfirmed',
};
const deliveryBadge: Record<DeliveryStatus, Status> = {
  sending: 'in_progress',
  sent: 'sent',
  delivered: 'delivered',
  delayed: 'delayed',
  bounced: 'bounced',
  complained: 'reported_spam',
  blocked: 'not_sent',
  failed: 'failed',
  unconfirmed: 'unconfirmed',
  not_sent: 'not_sent',
};
/** What became of one action. For an email that was handed over, that is where the email is. */
export const actionStatus = ({ status, delivery }: RunAction): Status =>
  delivery && status === 'done' ? deliveryBadge[delivery.status] : actionBadge[status];

export const actionLabels: Record<WorkflowActionType, string> = {
  'contact.add_tags': 'Add tags',
  'email.confirmation': 'Confirmation email',
};
/** "Confirmation email, add tags". */
export const actionsText = (types: WorkflowRow['actions']) => {
  const names = [...new Set(types)].map((type) => actionLabels[type]);
  return names.length === 0
    ? 'Nothing yet'
    : names.map((name, index) => (index === 0 ? name : name.toLowerCase())).join(', ');
};
/** What starts a workflow. */
export const triggerText = (form: { name: string } | null) =>
  `Response to ${form?.name ?? 'a deleted form'}`;
/** Counting stops at the limit, so the most it can say is "10,000+". */
export const runsText = (runs: number) =>
  `${runs.toLocaleString()}${runs >= automationLimits.runsCounted ? '+' : ''}`;
export const runSourceText: Record<WorkflowRun['source'], string> = {
  hosted: 'Hosted page',
  embed: 'Embedded form',
  api: 'API',
};

/* ------------------------------------------------------------------ reasons */

/** Why an action did what it did, and what to do where something can be done. */
const reasons: Record<string, string> = {
  // About the response or its contact.
  no_email: 'The response has no email address.',
  contact_not_created: 'No contact was created for this response within a week.',
  contact_deleted: 'The contact was deleted.',
  contact_restricted: 'The contact’s processing is restricted.',
  contact_tags_full: 'The contact already has the most tags it can have.',
  tag_deleted: 'One of the tags was deleted. The others were added.',
  tags_deleted: 'Its tags were deleted. Choose other tags in the workflow.',
  response_withdrawn: 'The response was marked as spam or restricted.',
  response_deleted: 'The response was deleted.',
  // About the workflow.
  workflow_paused: 'The workflow was paused before this was done.',
  workflow_archived: 'The workflow was archived before this was done.',
  workspace_suspended: 'This workspace was suspended.',
  version_unreadable: 'Nithly couldn’t read this version of the workflow. Publish it again.',
  attempts_exhausted: 'It didn’t work after several tries.',
  // About the email.
  confirmation_not_requested: 'The person didn’t ask for a confirmation email.',
  recipient_changed:
    'The email address was corrected after sending began, so it wasn’t sent again.',
  recipient_stopped: 'This person asked not to get these emails from you.',
  address_blocked: 'This address can’t receive these emails.',
  recipient_recent: 'This person already got this confirmation in the last 24 hours.',
  recipient_limit: 'This person already got several confirmations in the last 24 hours.',
  workspace_limit: 'Your workspace reached its daily limit for these emails.',
  email_capacity: 'There was no room to send more emails in time.',
  email_pace: 'Too many emails were being sent for it to go in time.',
  email_burst: 'Too many responses came at once for it to go in time.',
  email_service: 'The email service didn’t take it in time.',
  email_refused: 'The email service refused this email.',
  no_answer: 'The email service didn’t answer, so it may or may not have been sent.',
  database_restored:
    'Nithly recovered its records after this was due, so it may or may not have been sent.',
  too_late: 'It couldn’t be sent soon enough after the response.',
  api_key_revoked: 'The API key that sent the response was revoked.',
  email_off: 'Confirmation emails weren’t being sent yet when this response arrived.',
  email_not_enabled: 'Confirmation emails are turned off for this workspace.',
  email_held: 'Nithly has stopped this workspace’s confirmation emails.',
  email_workflow_held: 'Nithly stopped this workflow’s emails, and it was too late afterwards.',
  email_paused: 'Nithly paused confirmation emails for everyone, and it was too late afterwards.',
  reply_address_unavailable: 'Its reply address can’t be used any more. Choose another one.',
};
/** The same while it can still happen. */
const waitingReasons: Record<string, string> = {
  contact_pending: 'Waiting for the contact to be created.',
  email_capacity: 'There is no room to send more emails now. Nithly tries again for a few hours.',
  email_pace: 'Many emails are being sent. This one is waiting its turn.',
  email_burst: 'Many responses came at once. This email is waiting its turn.',
  email_service: 'The email service isn’t answering. Nithly keeps trying for a few hours.',
  email_held: 'Nithly has stopped this workspace’s confirmation emails for now.',
  email_workflow_held: 'Nithly has stopped this workflow’s emails for now. Contact support.',
  email_paused: 'Nithly has paused confirmation emails for everyone for now.',
};
const deliveryText: Partial<Record<DeliveryStatus, string>> = {
  sent: 'The email service accepted it. Nothing more is known yet.',
  delivered: 'Their mail server accepted it. That doesn’t say whether it was read.',
  delayed: 'Their mail server isn’t accepting it yet. The email service keeps trying.',
  bounced: 'Their mail server refused it. Check the address with them.',
  complained: 'They reported it as spam, so they won’t get these emails again.',
  blocked: 'This address can’t receive these emails.',
  failed: 'The email service couldn’t deliver it.',
};
/** One sentence about an action, or nothing when its status says it all. */
export const actionNote = ({ status, reason, delivery }: RunAction) => {
  if (delivery && status === 'done') return deliveryText[delivery.status] ?? null;
  if (status === 'waiting' || status === 'running') {
    return reason ? (waitingReasons[reason] ?? 'Nithly will try again soon.') : null;
  }
  if (reason) return reasons[reason] ?? 'Nithly couldn’t do this. Contact support if it goes on.';
  return null;
};

const issues: Record<string, string> = {
  no_actions: 'Add something for it to do.',
  action_unavailable: 'This action isn’t available any more. Remove it.',
  action_repeated: 'A workflow can send one confirmation email. Remove the other.',
  form_deleted: 'Its form was deleted.',
  form_archived: 'Its form is archived. Restore the form first.',
  form_closed: 'Its form is closed, so nothing will start it until the form is reopened.',
  form_unpublished: 'Its form isn’t published yet, so nothing will start it until then.',
  no_email_question:
    'Its form doesn’t ask for an email address. Add an email question, choose it as the person’s email, and publish the form.',
  tags_missing: 'Choose at least one tag.',
  tags_deleted: 'The tags it used were deleted. Choose other tags.',
  tag_deleted: 'One of its tags was deleted. The others are still added.',
  subject_missing: 'Write a subject.',
  message_missing: 'Write a message.',
  sender_misleading:
    'Use your business’s own name as the sender name: not Nithly’s, another company’s, a web or email address, or only a word like “Support”.',
  link_in_text: 'Leave web addresses out of the subject and message. Use the link instead.',
  link_label_missing: 'Give the link its text.',
  link_not_yours:
    'The link must be a page of one of your verified websites, starting with https://.',
  reply_address_unavailable: 'Choose a confirmed reply address, or none.',
  email_off:
    'Confirmation emails aren’t being sent yet. You can turn this on now: they start with responses that arrive once sending begins.',
  email_not_enabled: 'Confirmation emails are turned off for this workspace. Contact support.',
  email_held: 'Nithly has stopped this workspace’s confirmation emails. Contact support.',
  email_workflow_held: 'Nithly has stopped this workflow’s emails. Contact support.',
  email_paused: 'Nithly has paused confirmation emails for everyone. They wait for a few hours.',
};
export const issueText = (code: string) => issues[code] ?? 'This part needs to be set up again.';

/* ------------------------------------------------------------------ email */

export const sendingText: Record<EmailSending['state'], { label: string; note: string }> = {
  ready: { label: 'On', note: 'Workflows can email people who respond to your forms.' },
  off: {
    label: 'Not sending yet',
    note: 'You can write workflows and turn them on now. Emails start with responses that arrive once sending begins.',
  },
  not_enabled: {
    label: 'Turned off',
    note: 'They are turned off for this workspace. Everything else in your workflows goes on. Contact support.',
  },
  held: {
    label: 'Stopped',
    note: 'Nithly has stopped them for this workspace while it checks something. Contact support.',
  },
  paused: {
    label: 'Paused for everyone',
    note: 'Emails wait for a few hours after a response, in case sending starts again.',
  },
};
export const replyBadge: Record<ReplyAddress['status'], Status> = {
  verified: 'confirmed',
  pending: 'awaiting_answer',
  expired: 'expired',
  unavailable: 'unavailable',
};
