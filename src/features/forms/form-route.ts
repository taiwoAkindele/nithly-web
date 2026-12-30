// The form page's route: what it loads, and the changes its forms and buttons send.
import { type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import { formsApi } from './api';
import { responsesApi } from '@/features/responses/api';
import { contactsApi } from '@/features/contacts/api';
import { campaignsApi } from '@/features/campaigns/api';
import { currentCampaigns } from '@/features/campaigns/campaign-route';
import type { FormCampaignsView } from '@/features/campaigns/form-campaigns';
import { loadFormAutomation, loadRunsAbout } from '@/features/automation/automation-route';
import { loadFormAnalytics } from '@/features/reports/form-analytics-route';
import { workspacesApi } from '@/features/workspaces/api';
import {
  contactMappingInput,
  formDraftInput,
  formName,
  type ResponseFilter,
} from '@/api/contracts/contracts';
import {
  openedResponse,
  readResponsesQuery,
  responseFilterFor,
  type ResponsesResult,
  type ResponsesView,
} from '@/features/responses/form-responses';
import { can } from '@/lib/permissions';
import type { Workspace } from '@/api/compatible';
import { routeIds } from './forms';

export const tabs = [
  { key: 'build', label: 'Editor' },
  { key: 'share', label: 'Share' },
  { key: 'responses', label: 'Responses' },
  { key: 'automation', label: 'Automation' },
  { key: 'analytics', label: 'Analytics' },
  { key: 'settings', label: 'Settings' },
] as const;
type Tab = (typeof tabs)[number]['key'];
export const tabOf = (search: string): Tab => {
  const value = new URLSearchParams(search).get('tab');
  return tabs.find(({ key }) => key === value)?.key ?? 'build';
};

/** The tabs someone sees. The address of one they don't falls back to the editor. */
export const tabsFor = (organization: Workspace) =>
  tabs.filter(({ key }) => {
    if (key === 'responses') return can(organization, 'submissions.read');
    if (key === 'automation') return can(organization, 'automation.read');
    return key === 'analytics' ? can(organization, 'reports.read') : true;
  });

/** Answers the Responses tab needs, or null for anyone who may not read responses. */
const loadResponses = (orgId: string, formId: string, url: URL, signal: AbortSignal) => {
  const query = readResponsesQuery(url.searchParams);
  const list = responsesApi
    .responses(
      orgId,
      formId,
      { ...responseFilterFor(query), page: query.page, pageSize: query.pageSize },
      signal,
    )
    .then((result): ResponsesView => ({ query, result, error: null }))
    .catch((error: unknown): ResponsesView | null => {
      if (signal.aborted || !(error instanceof ApiFailure)) throw error;
      if (error.status === 403) return null;
      if (error.status === 422 || error.status >= 500) {
        return { query, result: null, error: error.message };
      }
      throw error;
    });
  const opened = openedResponse(url.searchParams);
  const detail = opened
    ? responsesApi.response(orgId, formId, opened, signal).catch((error: unknown) => {
        if (error instanceof ApiFailure && [403, 404].includes(error.status)) return null;
        throw error;
      })
    : Promise.resolve(null);
  return Promise.all([list, detail]);
};

const loadCampaignsOf = async (
  orgId: string,
  formId: string,
  canAdd: boolean,
  signal: AbortSignal,
): Promise<FormCampaignsView | null> => {
  try {
    const [{ items: used }, current] = await Promise.all([
      campaignsApi.forAsset(orgId, 'form', formId, signal),
      canAdd ? currentCampaigns(orgId, signal) : [],
    ]);
    const taken = new Set(used.map(({ campaign }) => campaign.id));
    return {
      used,
      choices: current.flatMap(({ id, name }) => (taken.has(id) ? [] : [{ id, name }])),
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
};

export const loadForm = async ({ params, request }: LoaderFunctionArgs) => {
  const { orgId, formId } = routeIds(params);
  if (!formId) throw new Response(null, { status: 404 });
  const { signal } = request;
  const url = new URL(request.url);
  const [organization, form, notifications, [responses, detail]] = await requireAuthentication(
    Promise.all([
      workspacesApi.organization(orgId, signal),
      formsApi.form(orgId, formId, signal),
      formsApi.formNotifications(orgId, formId, signal),
      tabOf(url.search) === 'responses'
        ? loadResponses(orgId, formId, url, signal)
        : Promise.resolve([null, null] as const),
    ]),
  );
  const tab = tabOf(url.search);
  // Optional: the Share tab still opens if its campaigns can't be read.
  const reachedBy =
    tab === 'share' && can(organization, 'campaigns.read')
      ? loadCampaignsOf(orgId, formId, can(organization, 'campaigns.manage'), signal)
      : null;
  // Optional: the response still opens if its contact can't be read.
  const sender =
    detail && can(organization, 'contacts.read')
      ? contactsApi.forResponse(orgId, detail.id, signal).then(
          (found) => found.contact,
          (error: unknown) => {
            if (signal.aborted) throw error;
            return undefined;
          },
        )
      : undefined;
  const [campaigns, contact, automation, analytics, runs] = await Promise.all([
    reachedBy,
    sender,
    tab === 'automation' && can(organization, 'automation.read')
      ? loadFormAutomation(orgId, formId, signal)
      : null,
    tab === 'analytics' && can(organization, 'reports.read')
      ? loadFormAnalytics(orgId, formId, url.searchParams, signal)
      : null,
    detail ? loadRunsAbout(organization, { submissionId: detail.id }, signal) : null,
  ]);
  return {
    organization,
    form,
    notifications,
    responses,
    detail,
    contact,
    campaigns,
    automation,
    analytics,
    runs,
  };
};

export type FormResult = ResponsesResult & {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  fields?: Record<string, string>;
};

type Intent =
  | { intent: 'save'; draftRevision: number; draft: string; contactMapping?: string }
  | { intent: 'publish'; draftRevision: number }
  | { intent: 'rename'; revision: number; name: unknown }
  | { intent: 'notifications'; revision: number; userIds: string[] }
  | { intent: 'close' | 'reopen' | 'archive' | 'restore' }
  | { intent: 'review'; submissionId: string; verdict: 'spam' | 'not-spam' }
  | { intent: 'correct'; submissionId: string; fieldId: string; value: string | string[] }
  | { intent: 'restrict'; submissionId: string; restricted: boolean }
  | { intent: 'withdraw' | 'delete'; submissionId: string }
  | ({ intent: 'export' } & ResponseFilter)
  | { intent: 'search'; email: string; status: ResponseFilter['status'] };

const notices = {
  close: 'Form closed. It no longer takes responses.',
  reopen: 'Form reopened.',
  archive: 'Form archived.',
  restore: 'Form restored.',
} as const;

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const isIntent = (value: unknown): value is Intent =>
  typeof value === 'object' && value !== null && 'intent' in value;

export const manageForm = async ({ params, request }: ActionFunctionArgs): Promise<FormResult> => {
  const { orgId, formId } = routeIds(params);
  if (!formId) throw new Response(null, { status: 404 });
  const body: unknown = await request.json();
  const { signal } = request;
  if (!isIntent(body)) {
    return { error: { message: 'That action is unavailable.', requestId: undefined } };
  }
  try {
    switch (body.intent) {
      case 'save': {
        const draft = formDraftInput.safeParse(parseJson(body.draft));
        const mapping = contactMappingInput
          .optional()
          .safeParse(
            body.contactMapping === undefined ? undefined : parseJson(body.contactMapping),
          );
        if (!draft.success || !mapping.success) {
          return { error: { message: 'Check the form and try again.', requestId: undefined } };
        }
        await requireAuthentication(
          formsApi.saveFormDraft(
            orgId,
            formId,
            {
              draftRevision: body.draftRevision,
              draft: draft.data,
              ...(mapping.data && { contactMapping: mapping.data }),
            },
            signal,
          ),
        );
        return { notice: 'Draft saved.' };
      }
      case 'publish': {
        const form = await requireAuthentication(
          formsApi.publishForm(orgId, formId, { draftRevision: body.draftRevision }, signal),
        );
        return { notice: `Version ${form.currentVersion ?? 1} published.` };
      }
      case 'rename': {
        const name = formName.safeParse(body.name);
        if (!name.success) return { fields: { name: 'Enter a form name of up to 80 characters.' } };
        await requireAuthentication(
          formsApi.renameForm(orgId, formId, { revision: body.revision, name: name.data }, signal),
        );
        return { notice: 'Form renamed.' };
      }
      case 'notifications': {
        await requireAuthentication(
          formsApi.setFormNotifications(
            orgId,
            formId,
            { revision: body.revision, userIds: body.userIds },
            signal,
          ),
        );
        return { notice: 'Notifications saved.' };
      }
      case 'review': {
        const reviewed = await requireAuthentication(
          responsesApi.reviewResponse(orgId, formId, body.submissionId, body.verdict, signal),
        );
        if (!reviewed.changed) return { notice: 'Nothing changed: it was already marked.' };
        return { notice: body.verdict === 'spam' ? 'Marked as spam.' : 'Marked as not spam.' };
      }
      case 'correct': {
        await requireAuthentication(
          responsesApi.correctResponse(
            orgId,
            formId,
            body.submissionId,
            { fieldId: body.fieldId, value: body.value },
            signal,
          ),
        );
        return { notice: 'Answer corrected.' };
      }
      case 'restrict': {
        const result = await requireAuthentication(
          responsesApi.restrictResponse(orgId, formId, body.submissionId, body.restricted, signal),
        );
        return { notice: result.restricted ? 'Processing restricted.' : 'Restriction lifted.' };
      }
      case 'withdraw': {
        const result = await requireAuthentication(
          responsesApi.withdrawResponseConsent(orgId, formId, body.submissionId, signal),
        );
        return {
          notice:
            result.withdrawn > 0
              ? 'Marketing consent withdrawn.'
              : 'Nothing changed: consent was already withdrawn.',
        };
      }
      case 'delete': {
        await requireAuthentication(
          responsesApi.deleteResponse(orgId, formId, body.submissionId, signal),
        );
        return { notice: 'Response deleted.' };
      }
      case 'export': {
        const { status, from, to } = body;
        const download = await requireAuthentication(
          responsesApi.createResponseExport(
            orgId,
            formId,
            { environment: 'production', status, ...(from && { from }), ...(to && { to }) },
            signal,
          ),
        );
        return { download };
      }
      case 'search': {
        const { email, status } = body;
        const result = await requireAuthentication(
          responsesApi.searchResponses(orgId, formId, { email, status }, signal),
        );
        return { search: { ...result, email } };
      }
      default:
        await requireAuthentication(formsApi.changeFormStatus(orgId, formId, body.intent, signal));
        return { notice: notices[body.intent] };
    }
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 422 && error.fields) {
      if (
        body.intent === 'rename' ||
        body.intent === 'notifications' ||
        body.intent === 'correct'
      ) {
        return { fields: error.fields };
      }
      return { error: { message: error.message, requestId: error.requestId } };
    }
    return { error: formFailure(error) };
  }
};
