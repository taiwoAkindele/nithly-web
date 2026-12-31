// What the automation screens load, and the changes they send.
import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  Params,
  ShouldRevalidateFunctionArgs,
} from 'react-router';
import { z } from 'zod';
import type { Workspace } from '@/api/compatible';
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import {
  addReplyAddress,
  createWorkflow,
  id,
  previewEmail,
  publishWorkflow,
  runStatus,
  searchWorkflowRuns,
  updateWorkflow,
  workflowActionType,
  workflowPageQuery,
  type EmailPreview,
  type WorkflowRunPage,
} from '@/api/contracts/contracts';
import { workspacesApi } from '@/features/workspaces/api';
import { can } from '@/lib/permissions';
import { automationApi } from './api';

const idOf = (params: Params, name: 'orgId' | 'workflowId') => {
  const parsed = id.safeParse(params[name]);
  if (!parsed.success) throw new Response(null, { status: 404 });
  return parsed.data;
};

/* ------------------------------------------------------------------ requests */

export type AutomationResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  /** Field messages from the server. */
  fields?: Record<string, string>;
  /** The workflow just created. */
  created?: string;
  deleted?: true;
  preview?: EmailPreview;
  /** Runs found for one address, and the address asked about. */
  found?: { email: string; runs: WorkflowRunPage };
};

const lifecycle = z.enum(['resume', 'pause', 'archive', 'restore']);
const intents = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('create'), input: createWorkflow }),
  z.object({ intent: z.literal('save'), workflowId: id, input: updateWorkflow }),
  z.object({ intent: z.literal('rename'), workflowId: id, input: updateWorkflow }),
  z.object({ intent: z.literal('publish'), workflowId: id, input: publishWorkflow }),
  z.object({ intent: lifecycle, workflowId: id }),
  z.object({ intent: z.literal('delete'), workflowId: id }),
  z.object({ intent: z.literal('preview'), input: previewEmail }),
  z.object({ intent: z.literal('test'), input: previewEmail }),
  z.object({ intent: z.literal('find-runs'), input: searchWorkflowRuns }),
  z.object({ intent: z.literal('add-reply'), input: addReplyAddress }),
  z.object({ intent: z.literal('remove-reply'), addressId: id }),
]);
export type AutomationIntent = z.input<typeof intents>;
type ParsedIntent = z.output<typeof intents>;

/** Every automation screen sends its changes here, so a form's page can too. */
export const automationAction = (orgId: string) => `/organizations/${orgId}/automation`;
/** Requests travel as JSON, so an address or a message is never in a URL. */
export const automationRequest = (orgId: string, intent: AutomationIntent) =>
  [
    JSON.stringify(intent),
    { method: 'post', encType: 'application/json', action: automationAction(orgId) },
  ] as const;

const lifecycleNotices = {
  resume: 'Workflow turned on.',
  pause: 'Workflow paused.',
  archive: 'Workflow archived.',
  restore: 'Workflow restored. It stays off until you turn it on.',
} as const;

const perform = async (
  orgId: string,
  body: ParsedIntent,
  signal: AbortSignal,
): Promise<AutomationResult> => {
  switch (body.intent) {
    case 'create': {
      const { id: created } = await automationApi.create(orgId, body.input, signal);
      return { notice: 'Workflow created. It’s off until you turn it on.', created };
    }
    case 'save':
      await automationApi.update(orgId, body.workflowId, body.input, signal);
      return { notice: 'Draft saved.' };
    case 'rename':
      await automationApi.update(orgId, body.workflowId, body.input, signal);
      return { notice: 'Workflow renamed.' };
    case 'publish':
      await automationApi.publish(orgId, body.workflowId, body.input, signal);
      return { notice: body.input.activate ? 'Workflow turned on.' : 'Changes published.' };
    case 'resume':
    case 'pause':
    case 'archive':
    case 'restore':
      await automationApi.lifecycle(orgId, body.workflowId, body.intent, signal);
      return { notice: lifecycleNotices[body.intent] };
    case 'delete':
      await automationApi.remove(orgId, body.workflowId, signal);
      return { notice: 'Workflow deleted.', deleted: true };
    case 'preview':
      return { preview: await automationApi.preview(orgId, body.input, signal) };
    case 'test': {
      const { sentTo } = await automationApi.test(orgId, body.input, signal);
      return { notice: `Test sent to ${sentTo}.` };
    }
    case 'find-runs':
      return {
        found: {
          email: body.input.email ?? '',
          runs: await automationApi.runs(orgId, body.input, signal),
        },
      };
    case 'add-reply': {
      const { status, email } = await automationApi.addReplyAddress(
        orgId,
        body.input.email,
        signal,
      );
      return {
        notice:
          status === 'verified'
            ? 'Reply address added.'
            : `Email sent to ${email}. Someone who reads it must confirm.`,
      };
    }
    case 'remove-reply':
      await automationApi.removeReplyAddress(orgId, body.addressId, signal);
      return { notice: 'Reply address removed.' };
  }
};

export const manageAutomation = async ({
  params,
  request,
}: ActionFunctionArgs): Promise<AutomationResult> => {
  const orgId = idOf(params, 'orgId');
  const parsed = intents.safeParse(await request.json());
  if (!parsed.success) {
    return { error: { message: 'That action is unavailable.', requestId: undefined } };
  }
  try {
    return await requireAuthentication(perform(orgId, parsed.data, request.signal));
  } catch (error) {
    const failure = formFailure(error);
    const fields = error instanceof ApiFailure ? error.fields : undefined;
    return { error: failure, ...(fields && { fields }) };
  }
};

const readsOnly = z.object({ intent: z.enum(['preview', 'test', 'find-runs']) });
/** Looking and testing change nothing here, so the page isn't read again. */
export const keepsAutomation = ({ json, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) =>
  readsOnly.safeParse(json).success ? false : defaultShouldRevalidate;

const deletes = z.object({ intent: z.literal('delete') });
/** One workflow's page: once it is deleted there is nothing to read, and the page leaves. */
export const keepsWorkflow = (change: ShouldRevalidateFunctionArgs) =>
  deletes.safeParse(change.json).success ? false : keepsAutomation(change);

/** A list's page, or why it couldn't be read, so the screen around it still opens. */
const listed = async <T>(operation: Promise<T>, signal: AbortSignal) => {
  try {
    return { result: await requireAuthentication(operation), error: null };
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiFailure) || error.status < 500) throw error;
    return { result: null, error: error.message };
  }
};
/** Something the page opens without. */
const optional = async <T>(operation: Promise<T>, signal: AbortSignal) => {
  try {
    return await requireAuthentication(operation);
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiFailure)) throw error;
    return null;
  }
};

/* ------------------------------------------------------------------ queries */

const pageSizes = [20, 50, 100] as const;
const pageOf = (params: URLSearchParams) => ({
  page: workflowPageQuery.shape.page.catch(1).parse(params.get('page') ?? 1),
  pageSize: pageSizes.find((size) => String(size) === params.get('pageSize')) ?? 20,
});
const idIn = (params: URLSearchParams, name: string) => {
  const parsed = id.safeParse(params.get(name));
  return parsed.success ? parsed.data : undefined;
};

/** The list's query, from its address. Anything unexpected falls back to the default. */
export const readWorkflowQuery = (params: URLSearchParams): z.infer<typeof workflowPageQuery> => {
  const { q, status, sort, direction } = workflowPageQuery.shape;
  const read = (name: string) => params.get(name) || undefined;
  const formId = idIn(params, 'formId');
  return {
    q: q.catch('').parse(read('q')),
    status: status.catch('current').parse(read('status')),
    ...(formId && { formId }),
    sort: sort.catch('updatedAt').parse(read('sort')),
    direction: direction.catch('desc').parse(read('direction')),
    ...pageOf(params),
  };
};

export type RunQuery = z.infer<typeof searchWorkflowRuns>;
/** Which runs to show, from the address. An email address is never part of it. */
export const readRunQuery = (params: URLSearchParams, workflowId?: string): RunQuery => {
  const status = runStatus.safeParse(params.get('status'));
  const action = workflowActionType.safeParse(params.get('action'));
  const day = z.iso.date().optional().catch(undefined);
  const [from, to] = [day.parse(params.get('from')), day.parse(params.get('to'))];
  const chosen = workflowId ?? idIn(params, 'workflowId');
  const formId = workflowId ? undefined : idIn(params, 'formId');
  const contactId = workflowId ? undefined : idIn(params, 'contactId');
  return {
    ...(chosen && { workflowId: chosen }),
    ...(formId && { formId }),
    ...(contactId && { contactId }),
    ...(status.success && { status: status.data }),
    ...(action.success && { action: action.data }),
    ...(from && (!to || from <= to) && { from }),
    ...(to && (!from || from <= to) && { to }),
    ...pageOf(params),
  };
};

/** Every workflow, by name: a workspace has no more than fit on one page. */
const everyWorkflow = workflowPageQuery.parse({
  status: 'all',
  sort: 'name',
  direction: 'asc',
  pageSize: 100,
});

/** The runs a history shows, and the one opened from it. */
const loadHistory = async (
  orgId: string,
  search: URLSearchParams,
  signal: AbortSignal,
  workflowId?: string,
) => {
  const query = readRunQuery(search, workflowId);
  const opened = idIn(search, 'run');
  const [found, run] = await Promise.all([
    listed(automationApi.runs(orgId, query, signal), signal),
    opened ? optional(automationApi.run(orgId, opened, signal), signal) : null,
  ]);
  return { query, ...found, run };
};
export type HistoryView = Awaited<ReturnType<typeof loadHistory>>;

const versionsShown = 10;
/** One page of what was published. Null: it can't be read now, or this server is an older one. */
const loadVersions = (
  orgId: string,
  workflowId: string,
  search: URLSearchParams,
  signal: AbortSignal,
) => {
  const page = workflowPageQuery.shape.page.catch(1).parse(search.get('versions') ?? 1);
  return optional(
    automationApi.versions(orgId, workflowId, { page, pageSize: versionsShown }, signal),
    signal,
  );
};
export type VersionsView = Awaited<ReturnType<typeof loadVersions>>;

/* ------------------------------------------------------------------ pages */

export const loadAutomation = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = idOf(params, 'orgId');
  const { signal } = request;
  const search = new URL(request.url).searchParams;
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  if (!can(organization, 'automation.read')) return { organization, view: null };
  const options = requireAuthentication(automationApi.options(orgId, signal));
  if (search.get('tab') === 'history') {
    const [history, choices, workflows] = await Promise.all([
      loadHistory(orgId, search, signal),
      options,
      optional(automationApi.page(orgId, everyWorkflow, signal), signal),
    ]);
    return {
      organization,
      view: {
        tab: 'history' as const,
        history,
        options: choices,
        workflows: (workflows?.items ?? []).map(({ id, name }) => ({ id, name })),
      },
    };
  }
  const query = readWorkflowQuery(search);
  const [found, choices] = await Promise.all([
    listed(automationApi.page(orgId, query, signal), signal),
    options,
  ]);
  return { organization, view: { tab: 'workflows' as const, query, ...found, options: choices } };
};

export const workflowTabs = [
  { key: 'setup', label: 'Setup' },
  { key: 'history', label: 'History' },
  { key: 'settings', label: 'Settings' },
] as const;

export const loadWorkflow = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = idOf(params, 'orgId');
  const workflowId = idOf(params, 'workflowId');
  const { signal } = request;
  const search = new URL(request.url).searchParams;
  const tab = workflowTabs.find(({ key }) => key === search.get('tab'))?.key ?? 'setup';
  const [organization, workflow, options, replyAddresses, sending, history, versions] =
    await requireAuthentication(
      Promise.all([
        workspacesApi.organization(orgId, signal),
        automationApi.workflow(orgId, workflowId, signal),
        automationApi.options(orgId, signal),
        automationApi.replyAddresses(orgId, signal),
        automationApi.sending(orgId, signal),
        tab === 'history' ? loadHistory(orgId, search, signal, workflowId) : null,
        tab === 'settings' ? loadVersions(orgId, workflowId, search, signal) : null,
      ]),
    );
  return { organization, workflow, options, replyAddresses, sending, tab, history, versions };
};

export const loadEmailSettings = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = idOf(params, 'orgId');
  const { signal } = request;
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  if (!can(organization, 'automation.read')) return { organization, email: null };
  const [sending, replyAddresses] = await requireAuthentication(
    Promise.all([
      automationApi.sending(orgId, signal),
      automationApi.replyAddresses(orgId, signal),
    ]),
  );
  return { organization, email: { sending, replyAddresses } };
};

/* ------------------------------------------------------------------ elsewhere */

/** The workflows of one form, for its own page. Null if they can't be read now. */
export const loadFormAutomation = async (orgId: string, formId: string, signal: AbortSignal) => {
  const query = workflowPageQuery.parse({ formId, status: 'current', pageSize: 100 });
  const [workflows, options] = await Promise.all([
    optional(automationApi.page(orgId, query, signal), signal),
    optional(automationApi.options(orgId, signal), signal),
  ]);
  return workflows && options ? { workflows: workflows.items, options } : null;
};
export type FormAutomationView = Awaited<ReturnType<typeof loadFormAutomation>>;

const latestRuns = 5;
/** The latest runs about one response or contact. Null: they can't be read, or not by this person. */
export const loadRunsAbout = async (
  organization: Workspace,
  about: { submissionId: string } | { contactId: string },
  signal: AbortSignal,
) =>
  can(organization, 'automation.read')
    ? optional(
        automationApi.runs(organization.id, { ...about, pageSize: latestRuns }, signal),
        signal,
      )
    : null;
