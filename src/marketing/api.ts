import { redirect } from 'react-router';
import type { z } from 'zod';
import {
  acknowledged,
  apiBase,
  apiError,
  completedPasswordReset,
  completedRegistration,
  createdInvitation,
  invitationPreview,
  invitations,
  members,
  organization,
  organizations,
  seatUsage,
  session,
  type passwordSignIn,
  type requestPasswordReset,
  type confirmPasswordReset,
  type confirmRegistrationLink,
  type requestRegistrationLink,
  type createOrganization,
  type inviteMember,
} from './contracts';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

const request = async <Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  signal: AbortSignal,
  body?: object,
  method = body ? 'POST' : 'GET',
): Promise<z.output<Schema>> => {
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      signal,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      method,
      ...(body && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    throw new ApiFailure(503, 'Nithly could not reach the server. Try again.');
  }

  const payload: unknown = await response.json().catch((error: unknown) => {
    if (signal.aborted) {
      throw error;
    }
    return undefined;
  });

  if (!response.ok) {
    const parsed = apiError.safeParse(payload);
    if (parsed.success) {
      throw new ApiFailure(response.status, parsed.data.message, parsed.data.requestId);
    }
    throw new ApiFailure(response.status, 'Nithly could not complete the request. Try again.');
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiFailure(502, 'Nithly received an unexpected response. Try again.');
  }

  return parsed.data;
};

export const marketingApi = {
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
  signOut: (signal: AbortSignal) => request('/session/logout', acknowledged, signal, {}),
  listOrganizations: (signal: AbortSignal) => request('/organizations', organizations, signal),
  createOrganization: (body: z.infer<typeof createOrganization>, signal: AbortSignal) =>
    request('/organizations', organization, signal, body),
  organization: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}`, organization, signal),
  members: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/members`, members, signal),
  seats: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/seats`, seatUsage, signal),
  invitations: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/invitations`, invitations, signal),
  invite: (id: string, body: z.infer<typeof inviteMember>, signal: AbortSignal) =>
    request(`/organizations/${id}/invitations`, createdInvitation, signal, body),
  cancelInvitation: (id: string, inviteId: string, signal: AbortSignal) =>
    request(
      `/organizations/${id}/invitations/${inviteId}`,
      acknowledged,
      signal,
      undefined,
      'DELETE',
    ),
  removeMember: (id: string, memberId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/members/${memberId}`, acknowledged, signal, undefined, 'DELETE'),
  invitation: (id: string, signal: AbortSignal) =>
    request(`/invitations/${id}`, invitationPreview, signal),
  acceptInvitation: (id: string, signal: AbortSignal) =>
    request(`/invitations/${id}/accept`, organization, signal, {}),
};

export const requireAuthentication = async <T>(operation: Promise<T>): Promise<T> => {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 401) {
      throw redirect('/sign-in');
    }
    throw error;
  }
};

export const formFailure = (error: unknown) => {
  if (!(error instanceof ApiFailure)) {
    throw error;
  }
  return { message: error.message, requestId: error.requestId };
};
