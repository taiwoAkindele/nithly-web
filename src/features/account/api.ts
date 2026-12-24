import type { z } from 'zod';
import { request } from '@/api/transport';
import {
  accountProfile,
  acknowledged,
  type confirmEmailVerification,
  type updateAccountProfile,
  type changeAccountPassword,
} from '@/api/contracts/contracts';

/** The account endpoints. */
export const accountApi = {
  requestVerification: (signal: AbortSignal) =>
    request('/account/email-verification', acknowledged, signal, {}),
  confirmVerification: (body: z.infer<typeof confirmEmailVerification>, signal: AbortSignal) =>
    request('/account/email-verification/confirm', acknowledged, signal, body),
  accountProfile: (signal: AbortSignal) => request('/account/profile', accountProfile, signal),
  updateAccountProfile: (body: z.infer<typeof updateAccountProfile>, signal: AbortSignal) =>
    request('/account/profile', accountProfile, signal, body, 'PATCH'),
  changeAccountPassword: (body: z.infer<typeof changeAccountPassword>, signal: AbortSignal) =>
    request('/account/password', acknowledged, signal, body),
};
