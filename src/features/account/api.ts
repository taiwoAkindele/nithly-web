import type { z } from 'zod';
import { request } from '@/api/transport';
import {
  accountProfile,
  acknowledged,
  type updateAccountProfile,
  type changeAccountPassword,
} from '@/api/contracts/contracts';

/** The account endpoints. */
export const accountApi = {
  accountProfile: (signal: AbortSignal) => request('/account/profile', accountProfile, signal),
  updateAccountProfile: (body: z.infer<typeof updateAccountProfile>, signal: AbortSignal) =>
    request('/account/profile', accountProfile, signal, body, 'PATCH'),
  changeAccountPassword: (body: z.infer<typeof changeAccountPassword>, signal: AbortSignal) =>
    request('/account/password', acknowledged, signal, body),
};
