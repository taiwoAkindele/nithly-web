import type { z } from 'zod';
import { directoryParams, request } from '@/api/transport';
import {
  apiKeyList,
  apiKeyView,
  createdApiKey,
  type createApiKey,
  verificationCheck,
  website,
  websiteAnalytics,
  websitePage,
  type createWebsite,
  type releaseDomain,
  type renameWebsite,
  type setWebsiteDomain,
  type WebsiteAnalyticsSettings,
  type WebsitePageQuery,
} from '@/api/contracts/contracts';

/** The websites endpoints. */
export const websitesApi = {
  analytics: (id: string, websiteId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/websites/${websiteId}/analytics`, websiteAnalytics, signal),
  saveAnalytics: (
    id: string,
    websiteId: string,
    body: WebsiteAnalyticsSettings,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/websites/${websiteId}/analytics`,
      websiteAnalytics,
      signal,
      body,
      'PUT',
    ),
  listApiKeys: (id: string, websiteId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/websites/${websiteId}/api-keys`, apiKeyList, signal),
  createApiKey: (
    id: string,
    websiteId: string,
    body: z.infer<typeof createApiKey>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/websites/${websiteId}/api-keys`, createdApiKey, signal, body),
  revokeApiKey: (id: string, websiteId: string, keyId: string, signal: AbortSignal) =>
    request(
      `/organizations/${id}/websites/${websiteId}/api-keys/${keyId}/revoke`,
      apiKeyView,
      signal,
      {},
    ),
  websitesPage: (id: string, query: WebsitePageQuery, signal: AbortSignal) =>
    request(`/organizations/${id}/websites?${directoryParams(query)}`, websitePage, signal),
  createWebsite: (id: string, body: z.infer<typeof createWebsite>, signal: AbortSignal) =>
    request(`/organizations/${id}/websites`, website, signal, body),
  website: (id: string, websiteId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/websites/${websiteId}`, website, signal),
  renameWebsite: (
    id: string,
    websiteId: string,
    body: z.infer<typeof renameWebsite>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/websites/${websiteId}`, website, signal, body, 'PATCH'),
  setWebsiteDomain: (
    id: string,
    websiteId: string,
    body: z.infer<typeof setWebsiteDomain>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/websites/${websiteId}/domain`, website, signal, body, 'PUT'),
  issueVerificationCode: (id: string, websiteId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/websites/${websiteId}/verification`, website, signal, {}),
  checkVerification: (id: string, websiteId: string, signal: AbortSignal) =>
    request(
      `/organizations/${id}/websites/${websiteId}/verification/check`,
      verificationCheck,
      signal,
      {},
    ),
  archiveWebsite: (id: string, websiteId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/websites/${websiteId}/archive`, website, signal, {}),
  restoreWebsite: (id: string, websiteId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/websites/${websiteId}/restore`, website, signal, {}),
  releaseDomain: (
    id: string,
    websiteId: string,
    domainId: string,
    body: z.infer<typeof releaseDomain>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/websites/${websiteId}/domains/${domainId}/release`,
      website,
      signal,
      body,
    ),
};
