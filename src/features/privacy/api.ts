import type { z } from 'zod';
import { request } from '@/api/transport';
import {
  consentWithdrawal,
  personalData,
  personalDataDeleted,
  privacySettings,
  responseExport,
  type saveAnalyticsRetention,
  type savePrivacyDetails,
  type savePrivacyRetention,
} from '@/api/contracts/contracts';

/** The privacy endpoints. */
export const privacyApi = {
  privacy: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/privacy`, privacySettings, signal),
  savePrivacyDetails: (id: string, body: z.infer<typeof savePrivacyDetails>, signal: AbortSignal) =>
    request(`/organizations/${id}/privacy/details`, privacySettings, signal, body, 'PUT'),
  savePrivacyRetention: (
    id: string,
    body: z.infer<typeof savePrivacyRetention>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/privacy/retention`, privacySettings, signal, body, 'PUT'),
  saveAnalyticsRetention: (
    id: string,
    body: z.infer<typeof saveAnalyticsRetention>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/privacy/analytics-retention`,
      privacySettings,
      signal,
      body,
      'PUT',
    ),
  /** Personal data requests: the address always travels in a body. */
  findPersonalData: (id: string, email: string, signal: AbortSignal) =>
    request(`/organizations/${id}/personal-data/search`, personalData, signal, { email }),
  exportPersonalData: (id: string, email: string, signal: AbortSignal) =>
    request(`/organizations/${id}/personal-data/exports`, responseExport, signal, { email }),
  withdrawPersonalConsent: (id: string, email: string, signal: AbortSignal) =>
    request(`/organizations/${id}/personal-data/withdraw-consent`, consentWithdrawal, signal, {
      email,
    }),
  deletePersonalData: (id: string, email: string, confirm: string, signal: AbortSignal) =>
    request(`/organizations/${id}/personal-data/delete`, personalDataDeleted, signal, {
      email,
      confirm,
    }),
};
