// What the automation tests share: synthetic workflows, runs and the API's answers.
import type {
  EmailSending,
  ReplyAddress,
  WorkflowDetail,
  WorkflowOptions,
  WorkflowRow,
  WorkflowRun,
} from '@/api/contracts/contracts';
import { ada, api, at, formId, owner, submissionId, wholesale, type Handler } from './contacts';

export const workflowId = 'e12c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const runId = 'e22c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const emailActionId = 'e32c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const tagsActionId = 'e42c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const replyId = 'e52c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';

export const emailAction = {
  id: emailActionId,
  type: 'email.confirmation' as const,
  fromName: null,
  subject: 'We have your order',
  message: 'Thank you. We will call you today.',
  link: null,
  replyToId: null,
};
export const tagsAction = {
  id: tagsActionId,
  type: 'contact.add_tags' as const,
  tagIds: [wholesale],
};
export const workflowRow = (overrides: Partial<WorkflowRow> = {}): WorkflowRow => ({
  id: workflowId,
  name: 'Order confirmation',
  status: 'active',
  form: { id: formId, name: 'Order form', status: 'live' },
  actions: ['email.confirmation', 'contact.add_tags'],
  version: 2,
  unpublishedChanges: false,
  runs: 1_204,
  lastRunAt: at,
  recentProblems: 0,
  createdAt: at,
  updatedAt: at,
  ...overrides,
});
export const workflow = (overrides: Partial<WorkflowDetail> = {}): WorkflowDetail => ({
  ...workflowRow(),
  revision: 5,
  draft: {
    trigger: { type: 'form.response_accepted', formId },
    actions: [emailAction, tagsAction],
  },
  published: {
    version: 2,
    publishedAt: at,
    publishedBy: ada,
    actions: [emailAction, tagsAction],
  },
  activeSince: at,
  issues: [],
  createdBy: ada,
  updatedBy: ada,
  ...overrides,
});
export const neverOn: Partial<WorkflowDetail> = {
  status: 'draft',
  version: null,
  published: null,
  activeSince: null,
  runs: 0,
  lastRunAt: null,
};
export const workflowOptions = (overrides: Partial<WorkflowOptions> = {}): WorkflowOptions => ({
  forms: [{ id: formId, name: 'Order form', status: 'live', asksForEmail: true }],
  tags: [{ id: wholesale, name: 'Wholesale' }],
  hostnames: ['shop.example.com'],
  ...overrides,
});
export const run = (overrides: Partial<WorkflowRun> = {}): WorkflowRun => ({
  id: runId,
  workflow: { id: workflowId, name: 'Order confirmation' },
  version: 2,
  form: { id: formId, name: 'Order form' },
  submissionId,
  source: 'api',
  occurredAt: at,
  createdAt: at,
  finishedAt: at,
  status: 'partial',
  actions: [
    {
      id: emailActionId,
      type: 'email.confirmation',
      status: 'done',
      reason: null,
      attempts: 1,
      startedAt: at,
      finishedAt: at,
      nextAttemptAt: null,
      delivery: { status: 'delivered', sentAt: at, deliveredAt: at, problemAt: null },
    },
    {
      id: tagsActionId,
      type: 'contact.add_tags',
      status: 'skipped',
      reason: 'contact_restricted',
      attempts: 1,
      startedAt: at,
      finishedAt: at,
      nextAttemptAt: null,
      delivery: null,
    },
  ],
  ...overrides,
});
/** What was published of the workflow, newest first. */
export const versionsPage = (page = 1, total = 2) =>
  Response.json({
    items:
      page === 1
        ? [
            {
              version: total,
              publishedAt: at,
              publishedBy: ada,
              current: true,
              actions: [emailAction, tagsAction],
            },
            {
              version: 1,
              publishedAt: at,
              publishedBy: null,
              current: false,
              actions: [
                { ...emailAction, fromName: 'Ada from Riverbend', subject: 'First words' },
                { ...tagsAction, tagIds: [wholesale, runId] },
              ],
            },
          ]
        : [],
    total,
    page,
    pageSize: 10,
  });
export const runsPage = (items: WorkflowRun[], total = items.length) =>
  Response.json({ items, total, page: 1, pageSize: 20, capped: false });
export const sending = (overrides: Partial<EmailSending> = {}): EmailSending => ({
  state: 'ready',
  reason: null,
  sender: 'confirmations@mail.example.com',
  today: { used: 12, limit: 100 },
  ...overrides,
});
export const replyAddress = (overrides: Partial<ReplyAddress> = {}): ReplyAddress => ({
  id: replyId,
  email: 'orders@shop.example.com',
  status: 'verified',
  account: false,
  inUse: false,
  createdAt: at,
  verifiedAt: at,
  ...overrides,
});

/** The signed-in shell with one workflow; `handle` answers first. */
export const automationServer = (handle: Handler = () => undefined, workspace = owner) =>
  api((path, init, url) => {
    const answer = handle(path, init, url);
    if (answer) return answer;
    switch (path) {
      case '~/workflows':
        return Response.json({ items: [workflowRow()], total: 1, page: 1, pageSize: 20 });
      case '~/workflows/options':
        return Response.json(workflowOptions());
      case `~/workflows/${workflowId}`:
        return Response.json(workflow());
      case `~/workflows/${workflowId}/versions`:
        return versionsPage(Number(url.searchParams.get('page')));
      case '~/workflow-runs/search':
        return runsPage([run()]);
      case `~/workflow-runs/${runId}`:
        return Response.json(run());
      case '~/workflow-email':
        return Response.json(sending());
      case '~/workflow-email/reply-addresses':
        return Response.json([replyAddress()]);
      default:
        return undefined;
    }
  }, workspace);
