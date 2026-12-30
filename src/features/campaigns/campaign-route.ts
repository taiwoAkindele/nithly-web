// What the campaign screens load, and the changes they send.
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
  addCampaignAsset,
  campaignExpenseInput,
  campaignExportRequest,
  campaignPageQuery,
  createCampaign,
  createTrackingLink,
  id,
  saveCampaignBudget,
  trackingLinkPageQuery,
  updateCampaign,
  updateCampaignExpense,
  updateTrackingLink,
  type AttributionModel,
  type CampaignNamesPreview,
  type CampaignPerformanceQuery,
  type ResponseExport,
  type TrackingLink,
  type UnclaimedNames,
} from '@/api/contracts/contracts';
import { contactsApi } from '@/features/contacts/api';
import {
  periodQueryFor,
  readPeriod,
  type Period,
  type PeriodView,
} from '@/features/reports/report-period';
import { workspacesApi } from '@/features/workspaces/api';
import { can } from '@/lib/permissions';
import { campaignsApi } from './api';

const idOf = (params: Params, name: 'orgId' | 'campaignId') => {
  const parsed = id.safeParse(params[name]);
  if (!parsed.success) throw new Response(null, { status: 404 });
  return parsed.data;
};

/* ------------------------------------------------------------------ requests */

export type CampaignsResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  /** Field messages from the server. */
  fields?: Record<string, string>;
  download?: ResponseExport;
  /** The campaign just created. */
  created?: string;
  link?: TrackingLink;
  unclaimed?: UnclaimedNames;
  preview?: CampaignNamesPreview['items'][number];
};

const lifecycle = z.enum(['start', 'end', 'archive', 'restore']);
const intents = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('create'), input: createCampaign }),
  z.object({ intent: z.literal('export'), input: campaignExportRequest }),
  z.object({ intent: lifecycle, campaignId: id }),
  z.object({ intent: z.literal('update'), campaignId: id, input: updateCampaign }),
  z.object({ intent: z.literal('create-link'), input: createTrackingLink }),
  z.object({ intent: z.literal('update-link'), linkId: id, input: updateTrackingLink }),
  z.object({ intent: z.literal('find-names'), q: z.string().max(100) }),
  z.object({ intent: z.literal('check-name'), name: z.string().trim().min(1).max(200) }),
  z.object({ intent: z.literal('claim-name'), campaignId: id, name: z.string() }),
  z.object({ intent: z.literal('release-name'), campaignId: id, nameId: id }),
  z.object({ intent: z.literal('add-asset'), campaignId: id, input: addCampaignAsset }),
  z.object({ intent: z.literal('remove-asset'), campaignId: id, assetId: id }),
  z.object({ intent: z.literal('budget'), campaignId: id, input: saveCampaignBudget }),
  z.object({ intent: z.literal('add-expense'), campaignId: id, input: campaignExpenseInput }),
  z.object({
    intent: z.literal('update-expense'),
    campaignId: id,
    expenseId: id,
    input: updateCampaignExpense,
  }),
  z.object({ intent: z.literal('delete-expense'), campaignId: id, expenseId: id }),
]);
export type CampaignIntent = z.input<typeof intents>;
type ParsedIntent = z.output<typeof intents>;

/** Every campaign screen sends its changes here, so any page can add to a campaign. */
export const campaignsAction = (orgId: string) => `/organizations/${orgId}/campaigns`;
/** Requests travel as JSON. As text, because React Router's own JSON type allows no absent parts. */
export const campaignRequest = (orgId: string, intent: CampaignIntent) =>
  [
    JSON.stringify(intent),
    { method: 'post', encType: 'application/json', action: campaignsAction(orgId) },
  ] as const;

const lifecycleNotices = {
  start: 'Campaign started.',
  end: 'Campaign ended.',
  archive: 'Campaign archived.',
  restore: 'Campaign restored.',
} as const;

const linkNotice = ({ archived }: z.infer<typeof updateTrackingLink>) => {
  if (archived === undefined) return 'Link renamed.';
  return archived ? 'Link archived.' : 'Link restored.';
};

const perform = async (
  orgId: string,
  body: ParsedIntent,
  signal: AbortSignal,
): Promise<CampaignsResult> => {
  switch (body.intent) {
    case 'create': {
      const { id: created } = await campaignsApi.create(orgId, body.input, signal);
      return { notice: 'Campaign created.', created };
    }
    case 'export':
      return { download: await campaignsApi.export(orgId, body.input, signal) };
    case 'start':
    case 'end':
    case 'archive':
    case 'restore':
      await campaignsApi.lifecycle(orgId, body.campaignId, body.intent, signal);
      return { notice: lifecycleNotices[body.intent] };
    case 'update':
      await campaignsApi.update(orgId, body.campaignId, body.input, signal);
      return { notice: 'Campaign saved.' };
    case 'create-link':
      return {
        notice: 'Link created.',
        link: await campaignsApi.createLink(orgId, body.input, signal),
      };
    case 'update-link':
      await campaignsApi.updateLink(orgId, body.linkId, body.input, signal);
      return { notice: linkNotice(body.input) };
    case 'find-names':
      return { unclaimed: await campaignsApi.unclaimed(orgId, body.q, signal) };
    case 'check-name': {
      const { items } = await campaignsApi.previewNames(orgId, [body.name], signal);
      return items[0] ? { preview: items[0] } : {};
    }
    case 'claim-name':
      await campaignsApi.claimName(orgId, body.campaignId, body.name, signal);
      return { notice: 'Name added. Its past results now count here.' };
    case 'release-name':
      await campaignsApi.releaseName(orgId, body.campaignId, body.nameId, signal);
      return { notice: 'Name removed.' };
    case 'add-asset':
      await campaignsApi.addAsset(orgId, body.campaignId, body.input, signal);
      return { notice: 'Added to the campaign.' };
    case 'remove-asset':
      await campaignsApi.removeAsset(orgId, body.campaignId, body.assetId, signal);
      return { notice: 'Removed from the campaign.' };
    case 'budget':
      await campaignsApi.saveBudget(orgId, body.campaignId, body.input, signal);
      return { notice: 'Budget saved.' };
    case 'add-expense':
      await campaignsApi.addExpense(orgId, body.campaignId, body.input, signal);
      return { notice: 'Spending recorded.' };
    case 'update-expense':
      await campaignsApi.updateExpense(orgId, body.campaignId, body.expenseId, body.input, signal);
      return { notice: 'Spending saved.' };
    case 'delete-expense':
      await campaignsApi.deleteExpense(orgId, body.campaignId, body.expenseId, signal);
      return { notice: 'Spending deleted.' };
  }
};

export const manageCampaigns = async ({
  params,
  request,
}: ActionFunctionArgs): Promise<CampaignsResult> => {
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

const readsOnly = z.object({ intent: z.enum(['find-names', 'check-name', 'export']) });
/** Looking names up changes nothing, so the page isn't read again. */
export const keepsCampaigns = ({ json, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) =>
  readsOnly.safeParse(json).success ? false : defaultShouldRevalidate;

/** A list's page, or why it couldn't be read, so the screen around it still opens. */
const listed = async <T>(operation: Promise<T>, signal: AbortSignal) => {
  try {
    return { result: await requireAuthentication(operation), error: null };
  } catch (error) {
    if (signal.aborted || !(error instanceof ApiFailure) || error.status < 500) throw error;
    return { result: null, error: error.message };
  }
};

/* ------------------------------------------------------------------ lists */

const pageSizes = [20, 50, 100] as const;
const pageOf = (params: URLSearchParams) => ({
  page: campaignPageQuery.shape.page.catch(1).parse(params.get('page') ?? 1),
  pageSize: pageSizes.find((size) => String(size) === params.get('pageSize')) ?? 20,
});

/** The list's query, from its address. Anything unexpected falls back to the default. */
export const readCampaignQuery = (params: URLSearchParams): z.infer<typeof campaignPageQuery> => {
  const { q, state, owner, from, to, sort, direction } = campaignPageQuery.shape;
  const read = (name: string) => params.get(name) || undefined;
  const chosen = {
    owner: owner.catch(undefined).parse(read('owner')),
    from: from.catch(undefined).parse(read('from')),
    to: to.catch(undefined).parse(read('to')),
  };
  return {
    q: q.catch('').parse(read('q')),
    state: state.catch('current').parse(read('state')),
    ...(chosen.owner && { owner: chosen.owner }),
    ...(chosen.from && { from: chosen.from }),
    ...(chosen.to && { to: chosen.to }),
    sort: sort.catch('createdAt').parse(read('sort')),
    direction: direction.catch('desc').parse(read('direction')),
    ...pageOf(params),
  };
};

export const readLinkQuery = (
  params: URLSearchParams,
  campaignId?: string,
): z.infer<typeof trackingLinkPageQuery> => {
  const { q, channel, state, sort, direction } = trackingLinkPageQuery.shape;
  const read = (name: string) => params.get(name) || undefined;
  const chosen = channel.catch(undefined).parse(read('channel'));
  return {
    q: q.catch('').parse(read('q')),
    ...(campaignId && { campaignId }),
    ...(chosen && { channel: chosen }),
    state: state.catch('active').parse(read('state')),
    sort: sort.catch('createdAt').parse(read('sort')),
    direction: direction.catch('desc').parse(read('direction')),
    ...pageOf(params),
  };
};

/** Campaigns something can still be added to, newest first, for a list to choose from. */
export const currentCampaigns = async (orgId: string, signal: AbortSignal) =>
  (await campaignsApi.page(orgId, campaignPageQuery.parse({ pageSize: 100 }), signal)).items;

export const loadCampaigns = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = idOf(params, 'orgId');
  const { signal } = request;
  const search = new URL(request.url).searchParams;
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  if (!can(organization, 'campaigns.read')) return { organization, view: null };
  const options = requireAuthentication(campaignsApi.options(orgId, signal));
  if (search.get('tab') === 'links') {
    const query = readLinkQuery(search);
    const [found, choices, campaigns] = await Promise.all([
      listed(campaignsApi.links(orgId, query, signal), signal),
      options,
      requireAuthentication(currentCampaigns(orgId, signal)),
    ]);
    return {
      organization,
      view: { tab: 'links' as const, query, ...found, options: choices, campaigns },
    };
  }
  const query = readCampaignQuery(search);
  const [found, choices] = await Promise.all([
    listed(campaignsApi.page(orgId, query, signal), signal),
    options,
  ]);
  return { organization, view: { tab: 'campaigns' as const, query, ...found, options: choices } };
};

/* ------------------------------------------------------------------ one campaign */

export const campaignTabs = [
  { key: 'overview', label: 'Overview' },
  { key: 'assets', label: 'Assets' },
  { key: 'links', label: 'Tracking links' },
  { key: 'contacts', label: 'Contacts' },
  { key: 'budget', label: 'Budget' },
  { key: 'settings', label: 'Settings' },
] as const;
type Tab = (typeof campaignTabs)[number]['key'];

/** Contacts and money have permissions of their own. */
export const tabsFor = (organization: Workspace) =>
  campaignTabs.filter(({ key }) => {
    if (key === 'contacts') return can(organization, 'contacts.read');
    return key !== 'budget' || can(organization, 'campaigns.budget.read');
  });

export type CampaignPeriod = Omit<PeriodView, 'period'> & { period: Period | 'all' };
export type CampaignView = CampaignPeriod & {
  model: AttributionModel;
  contact: '' | 'new' | 'existing';
};
/** What a campaign's numbers cover: everything recorded, unless a period is chosen. */
export const readCampaignView = (params: URLSearchParams): CampaignView => {
  const chosen = readPeriod(params);
  const contact = params.get('contact');
  return {
    ...chosen,
    period: params.get('period') === chosen.period ? chosen.period : 'all',
    model: params.get('model') === 'first' ? 'first' : 'converting',
    contact: contact === 'new' || contact === 'existing' ? contact : '',
  };
};
const periodOf = ({ period, from, to }: CampaignPeriod) =>
  period === 'all' ? null : periodQueryFor({ period, from, to });
/** Custom dates are asked for before anything is counted. */
export const needsDates = ({ period, from, to }: CampaignPeriod) =>
  period === 'custom' && (!from || !to);
export const performanceQueryFor = (view: CampaignView): CampaignPerformanceQuery => ({
  model: view.model,
  ...(periodOf(view) ?? { all: 'true' as const }),
});

/** The same people in the Contacts list, by its address. */
export const contactsAddress = (orgId: string, campaignId: string, view: CampaignView) => {
  const params = new URLSearchParams({ campaignId });
  for (const [key, value] of Object.entries(periodOf(view) ?? {})) params.set(key, String(value));
  if (view.model === 'first') params.set('model', 'first');
  if (view.contact) params.set('responded', view.contact);
  return `/organizations/${orgId}/contacts?${params.toString()}`;
};

const loadTab = async (
  orgId: string,
  campaignId: string,
  tab: Tab,
  view: CampaignView,
  search: URLSearchParams,
  signal: AbortSignal,
) => {
  const query = performanceQueryFor(view);
  switch (tab) {
    case 'overview':
      return {
        tab,
        ...(needsDates(view)
          ? { result: null, error: null }
          : await listed(campaignsApi.performance(orgId, campaignId, query, signal), signal)),
      };
    case 'assets':
      return {
        tab,
        ...(needsDates(view)
          ? { result: null, error: null }
          : await listed(campaignsApi.assets(orgId, campaignId, query, signal), signal)),
      };
    case 'links': {
      const linkQuery = readLinkQuery(search, campaignId);
      return {
        tab,
        query: linkQuery,
        ...(await listed(campaignsApi.links(orgId, linkQuery, signal), signal)),
      };
    }
    case 'contacts': {
      const paging = pageOf(search);
      return {
        tab,
        paging,
        ...(needsDates(view)
          ? { result: null, error: null }
          : await listed(
              contactsApi.search(
                orgId,
                {
                  q: '',
                  filters: {},
                  campaign: {
                    id: campaignId,
                    model: view.model,
                    ...periodOf(view),
                    ...(view.contact && { contact: view.contact }),
                  },
                  deleted: false,
                  sort: 'lastActivityAt',
                  direction: 'desc',
                  ...paging,
                },
                signal,
              ),
              signal,
            )),
      };
    }
    case 'budget': {
      const paging = pageOf(search);
      return {
        tab,
        paging,
        ...(await listed(campaignsApi.expenses(orgId, campaignId, paging, signal), signal)),
      };
    }
    case 'settings':
      return { tab };
  }
};
export type CampaignTab = Awaited<ReturnType<typeof loadTab>>;
export type TabOf<Key extends Tab> = Extract<CampaignTab, { tab: Key }>;

export const loadCampaign = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = idOf(params, 'orgId');
  const campaignId = idOf(params, 'campaignId');
  const { signal } = request;
  const search = new URL(request.url).searchParams;
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  const tab = tabsFor(organization).find(({ key }) => key === search.get('tab'))?.key ?? 'overview';
  const view = readCampaignView(search);
  const [campaign, options, content] = await requireAuthentication(
    Promise.all([
      campaignsApi.campaign(orgId, campaignId, signal),
      campaignsApi.options(orgId, signal),
      loadTab(orgId, campaignId, tab, view, search, signal),
    ]),
  );
  return { organization, campaign, options, view, content };
};
