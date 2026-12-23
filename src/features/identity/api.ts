import type { z } from 'zod';
import { request } from '@/api/transport';
import {
  acknowledged,
  completedPasswordReset,
  completedRegistration,
  publishedAgreements,
  session,
  type passwordSignIn,
  type requestPasswordReset,
  type confirmPasswordReset,
  type confirmRegistrationLink,
  type requestRegistrationLink,
} from '@/api/contracts/contracts';

/** The identity endpoints. */
export const identityApi = {
  signIn: (body: z.infer<typeof passwordSignIn>, signal: AbortSignal) =>
    request('/auth/password/sign-in', acknowledged, signal, body),
  requestRegistrationLink: (body: z.infer<typeof requestRegistrationLink>, signal: AbortSignal) =>
    request('/auth/password/registration', acknowledged, signal, body),
  confirmRegistrationLink: (body: z.infer<typeof confirmRegistrationLink>, signal: AbortSignal) =>
    request('/auth/password/registration/confirm', completedRegistration, signal, body),
  requestPasswordReset: (body: z.infer<typeof requestPasswordReset>, signal: AbortSignal) =>
    request('/auth/password/reset', acknowledged, signal, body),
  confirmPasswordReset: (body: z.infer<typeof confirmPasswordReset>, signal: AbortSignal) =>
    request('/auth/password/reset/confirm', completedPasswordReset, signal, body),
  session: (signal: AbortSignal) => request('/session', session, signal),
  /** The Terms, Privacy Policy and processing agreement Nithly has published: no session needed. */
  publishedAgreements: (signal: AbortSignal) => request('/agreements', publishedAgreements, signal),
  signOut: (signal: AbortSignal) => request('/session/logout', acknowledged, signal, {}),
};
