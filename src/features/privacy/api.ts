import type { z } from 'zod';
import { readable } from '@/api/compatible';
import { request } from '@/api/transport';
import {
  consentWithdrawal,
  responseExport,
  type saveAnalyticsRetention,
  type saveContactRetention,
  type savePrivacyDetails,
  type savePrivacyRetention,
} from '@/api/contracts/contracts';

/** The privacy endpoints. */
export const privacyApi = {
  privacy: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/privacy`, readable.privacySettings, signal),
  savePrivacyDetails: (id: string, body: z.infer<typeof savePrivacyDetails>, signal: AbortSignal) =>
    request(`/organizations/${id}/privacy/details`, readable.privacySettings, signal, body, 'PUT'),
  savePrivacyRetention: (
    id: string,
    body: z.infer<typeof savePrivacyRetention>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/privacy/retention`,
      readable.privacySettings,
      signal,
      body,
      'PUT',
    ),
  saveAnalyticsRetention: (
    id: string,
    body: z.infer<typeof saveAnalyticsRetention>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/privacy/analytics-retention`,
      readable.privacySettings,
      signal,
      body,
      'PUT',
    ),
  saveContactRetention: (
    id: string,
    body: z.infer<typeof saveContactRetention>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/privacy/contact-retention`,
      readable.privacySettings,
      signal,
      body,
      'PUT',
    ),
  /** Personal data requests: the address always travels in a body. */
  findPersonalData: (id: string, email: string, signal: AbortSignal) =>
    request(`/organizations/${id}/personal-data/search`, readable.personalData, signal, { email }),
  exportPersonalData: (id: string, email: string, signal: AbortSignal) =>
    request(`/organizations/${id}/personal-data/exports`, responseExport, signal, { email }),
  withdrawPersonalConsent: (id: string, email: string, signal: AbortSignal) =>
    request(`/organizations/${id}/personal-data/withdraw-consent`, consentWithdrawal, signal, {
      email,
    }),
  deletePersonalData: (id: string, email: string, confirm: string, signal: AbortSignal) =>
    request(`/organizations/${id}/personal-data/delete`, readable.personalDataDeleted, signal, {
      email,
      confirm,
    }),
};
