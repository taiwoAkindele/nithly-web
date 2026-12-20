import { redirect } from 'react-router';
import type { z } from 'zod';
import {
  accountProfile,
  acknowledged,
  apiBase,
  apiError,
  completedPasswordReset,
  completedRegistration,
  createdInvitation,
  invitationPreview,
  invitationPage,
  invitationResponsePreview,
  memberPage,
  organization,
  organizations,
  seatUsage,
  session,
  verificationCheck,
  website,
  websitePage,
  workspacePreference,
  type renameOrganization,
  type passwordSignIn,
  type requestPasswordReset,
  type confirmPasswordReset,
  type confirmRegistrationLink,
  type requestRegistrationLink,
  type createOrganization,
  type inviteMember,
  type invitationProof,
  type joinInvitedOrganization,
  type updateAccountProfile,
  type InvitationPageQuery,
  type MemberPageQuery,
  type changeAccountPassword,
  type createWebsite,
  type releaseDomain,
  type renameWebsite,
  type setWebsiteDomain,
  type WebsitePageQuery,
} from './contracts';

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly requestId?: string,
    /** Messages for individual fields, where the server named them. */
    readonly fields?: Record<string, string>,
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
      throw new ApiFailure(
        response.status,
        parsed.data.message,
        parsed.data.requestId,
        parsed.data.fields,
      );
    }
    throw new ApiFailure(response.status, 'Nithly could not complete the request. Try again.');
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiFailure(502, 'Nithly received an unexpected response. Try again.');
  }

  return parsed.data;
};

const directoryParams = (query: MemberPageQuery | InvitationPageQuery | WebsitePageQuery) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)]],
    ),
  ).toString();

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
  accountProfile: (signal: AbortSignal) => request('/account/profile', accountProfile, signal),
  updateAccountProfile: (body: z.infer<typeof updateAccountProfile>, signal: AbortSignal) =>
    request('/account/profile', accountProfile, signal, body, 'PATCH'),
  changeAccountPassword: (body: z.infer<typeof changeAccountPassword>, signal: AbortSignal) =>
    request('/account/password', acknowledged, signal, body),
  signOut: (signal: AbortSignal) => request('/session/logout', acknowledged, signal, {}),
  listOrganizations: (signal: AbortSignal) => request('/organizations', organizations, signal),
  createOrganization: (body: z.infer<typeof createOrganization>, signal: AbortSignal) =>
    request('/organizations', organization, signal, body),
  organization: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}`, organization, signal),
  renameOrganization: (id: string, body: z.infer<typeof renameOrganization>, signal: AbortSignal) =>
    request(`/organizations/${id}`, organization, signal, body, 'PATCH'),
  workspacePreference: (signal: AbortSignal) =>
    request('/account/workspace-preference', workspacePreference, signal),
  setWorkspacePreference: (organizationId: string, signal: AbortSignal) =>
    request(
      '/account/workspace-preference',
      workspacePreference,
      signal,
      { organizationId },
      'PUT',
    ),
  membersPage: (id: string, query: MemberPageQuery, signal: AbortSignal) =>
    request(`/organizations/${id}/members/page?${directoryParams(query)}`, memberPage, signal),
  seats: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/seats`, seatUsage, signal),
  invitationsPage: (id: string, query: InvitationPageQuery, signal: AbortSignal) =>
    request(
      `/organizations/${id}/invitations/page?${directoryParams(query)}`,
      invitationPage,
      signal,
    ),
  invite: (id: string, body: z.infer<typeof inviteMember>, signal: AbortSignal) =>
    request(`/organizations/${id}/invitations`, createdInvitation, signal, body),
  resendInvitation: (id: string, inviteId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/invitations/${inviteId}/resend`, createdInvitation, signal, {}),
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
  invitation: (id: string, signal: AbortSignal) =>
    request(`/invitations/${id}`, invitationPreview, signal),
  acceptInvitation: (id: string, signal: AbortSignal) =>
    request(`/invitations/${id}/accept`, organization, signal, {}),
  previewInvitationResponse: (
    id: string,
    body: z.infer<typeof invitationProof>,
    signal: AbortSignal,
  ) => request(`/invitations/${id}/preview`, invitationResponsePreview, signal, body),
  rejectInvitation: (id: string, body: z.infer<typeof invitationProof>, signal: AbortSignal) =>
    request(`/invitations/${id}/reject`, acknowledged, signal, body),
  joinInvitedOrganization: (
    id: string,
    body: z.infer<typeof joinInvitedOrganization>,
    signal: AbortSignal,
  ) => request(`/invitations/${id}/join`, organization, signal, body),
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
