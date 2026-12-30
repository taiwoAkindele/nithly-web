import type { z } from 'zod';
import { readable } from '@/api/compatible';
import { request } from '@/api/transport';
import {
  acknowledged,
  assetCampaigns,
  campaignDetail,
  campaignExpenses,
  campaignNamesPreview,
  campaignOptions,
  campaignRef,
  responseExport,
  trackingLink,
  unclaimedNames,
  type addCampaignAsset,
  type CampaignAssetType,
  type campaignBudgetInput,
  type campaignExpenseInput,
  type CampaignExportRequest,
  type CampaignPageQuery,
  type CampaignPerformanceQuery,
  type createCampaign,
  type createTrackingLink,
  type TrackingLinkPageQuery,
  type updateCampaign,
  type updateCampaignExpense,
  type updateTrackingLink,
} from '@/api/contracts/contracts';

const at = (orgId: string, path = '') => `/organizations/${orgId}/campaigns${path}`;
const links = (orgId: string, path = '') => `/organizations/${orgId}/campaign-links${path}`;
const names = (orgId: string, path: string) => `/organizations/${orgId}/campaign-names${path}`;
const params = (query: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined || value === '' ? [] : [[key, String(value)]],
    ),
  ).toString();
  return search && `?${search}`;
};
export type Lifecycle = 'start' | 'end' | 'archive' | 'restore';

/** The campaigns endpoints. */
export const campaignsApi = {
  page: (orgId: string, query: CampaignPageQuery, signal: AbortSignal) =>
    request(at(orgId, params(query)), readable.campaignPage, signal),
  options: (orgId: string, signal: AbortSignal) =>
    request(at(orgId, '/options'), campaignOptions, signal),
  campaign: (orgId: string, campaignId: string, signal: AbortSignal) =>
    request(at(orgId, `/${campaignId}`), campaignDetail, signal),
  create: (orgId: string, body: z.input<typeof createCampaign>, signal: AbortSignal) =>
    request(at(orgId), campaignRef, signal, body),
  update: (
    orgId: string,
    campaignId: string,
    body: z.input<typeof updateCampaign>,
    signal: AbortSignal,
  ) => request(at(orgId, `/${campaignId}`), campaignDetail, signal, body, 'PATCH'),
  lifecycle: (orgId: string, campaignId: string, action: Lifecycle, signal: AbortSignal) =>
    request(at(orgId, `/${campaignId}/${action}`), campaignDetail, signal, {}),
  performance: (
    orgId: string,
    campaignId: string,
    query: CampaignPerformanceQuery,
    signal: AbortSignal,
  ) =>
    request(
      at(orgId, `/${campaignId}/performance${params(query)}`),
      readable.campaignPerformance,
      signal,
    ),
  export: (orgId: string, body: CampaignExportRequest, signal: AbortSignal) =>
    request(`/organizations/${orgId}/campaign-exports`, responseExport, signal, body),

  assets: (
    orgId: string,
    campaignId: string,
    query: CampaignPerformanceQuery,
    signal: AbortSignal,
  ) => request(at(orgId, `/${campaignId}/assets${params(query)}`), readable.campaignAssets, signal),
  forAsset: (orgId: string, type: CampaignAssetType, ref: string, signal: AbortSignal) =>
    request(at(orgId, `/for-asset${params({ type, ref })}`), assetCampaigns, signal),
  addAsset: (
    orgId: string,
    campaignId: string,
    body: z.input<typeof addCampaignAsset>,
    signal: AbortSignal,
  ) => request(at(orgId, `/${campaignId}/assets`), campaignRef, signal, body),
  removeAsset: (orgId: string, campaignId: string, assetId: string, signal: AbortSignal) =>
    request(
      at(orgId, `/${campaignId}/assets/${assetId}`),
      acknowledged,
      signal,
      undefined,
      'DELETE',
    ),

  links: (orgId: string, query: TrackingLinkPageQuery, signal: AbortSignal) =>
    request(links(orgId, params(query)), readable.trackingLinkPage, signal),
  createLink: (orgId: string, body: z.input<typeof createTrackingLink>, signal: AbortSignal) =>
    request(links(orgId), trackingLink, signal, body),
  updateLink: (
    orgId: string,
    linkId: string,
    body: z.input<typeof updateTrackingLink>,
    signal: AbortSignal,
  ) => request(links(orgId, `/${linkId}`), trackingLink, signal, body, 'PATCH'),

  unclaimed: (orgId: string, q: string, signal: AbortSignal) =>
    request(names(orgId, `/unclaimed${params({ q })}`), unclaimedNames, signal),
  previewNames: (orgId: string, list: string[], signal: AbortSignal) =>
    request(names(orgId, '/preview'), campaignNamesPreview, signal, { names: list }),
  claimName: (orgId: string, campaignId: string, name: string, signal: AbortSignal) =>
    request(at(orgId, `/${campaignId}/names`), campaignDetail, signal, { name }),
  releaseName: (orgId: string, campaignId: string, nameId: string, signal: AbortSignal) =>
    request(
      at(orgId, `/${campaignId}/names/${nameId}`),
      campaignDetail,
      signal,
      undefined,
      'DELETE',
    ),

  saveBudget: (
    orgId: string,
    campaignId: string,
    body: z.input<typeof campaignBudgetInput> & { revision: number },
    signal: AbortSignal,
  ) => request(at(orgId, `/${campaignId}/budget`), campaignDetail, signal, body, 'PUT'),
  expenses: (
    orgId: string,
    campaignId: string,
    query: { page: number; pageSize: number },
    signal: AbortSignal,
  ) => request(at(orgId, `/${campaignId}/expenses${params(query)}`), campaignExpenses, signal),
  addExpense: (
    orgId: string,
    campaignId: string,
    body: z.input<typeof campaignExpenseInput>,
    signal: AbortSignal,
  ) => request(at(orgId, `/${campaignId}/expenses`), campaignRef, signal, body),
  updateExpense: (
    orgId: string,
    campaignId: string,
    expenseId: string,
    body: z.input<typeof updateCampaignExpense>,
    signal: AbortSignal,
  ) =>
    request(at(orgId, `/${campaignId}/expenses/${expenseId}`), acknowledged, signal, body, 'PATCH'),
  deleteExpense: (orgId: string, campaignId: string, expenseId: string, signal: AbortSignal) =>
    request(
      at(orgId, `/${campaignId}/expenses/${expenseId}`),
      acknowledged,
      signal,
      undefined,
      'DELETE',
    ),
};
