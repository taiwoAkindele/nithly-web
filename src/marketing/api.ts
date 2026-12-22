import { redirect } from 'react-router';
import type { z } from 'zod';
import type { saveAgreementDecision, savePrivacyDetails, savePrivacyRetention } from './contracts';
import {
  accountProfile,
  acknowledged,
  apiBase,
  apiError,
  exportDownload,
  completedPasswordReset,
  completedRegistration,
  formDetail,
  formNotifications,
  formPage,
  consentWithdrawal,
  personalData,
  personalDataDeleted,
  privacySettings,
  responseDetail,
  restrictionResult,
  responseExport,
  responsePage,
  responseSearchResult,
  reviewResult,
  testSubmissionResult,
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
  type createForm,
  type FormPageQuery,
  type publishForm,
  type renameForm,
  type saveFormDraft,
  type setFormNotifications,
  type testSubmission,
  type ResponseFilter,
  type ResponsePageQuery,
  type responseSearch,
  type correctAnswer,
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

/** The file name the server gave, from Content-Disposition, or a safe default. */
const fileNameOf = (header: string | null) =>
  /filename="([^"\\/]+)"/.exec(header ?? '')?.[1] ?? 'nithly-export';

/** Fetches a single-use download. The code travels in the body, never in an address. */
const downloadExport = async (ticket: string, signal: AbortSignal) => {
  let response: Response;
  try {
    response = await fetch(`${apiBase}/exports/download`, {
      signal,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exportDownload.parse({ ticket })),
    });
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    throw new ApiFailure(503, 'Nithly could not reach the server. Try again.');
  }
  if (!response.ok) {
    const parsed = apiError.safeParse(await response.json().catch(() => undefined));
    throw parsed.success
      ? new ApiFailure(response.status, parsed.data.message, parsed.data.requestId)
      : new ApiFailure(response.status, 'The download didn’t start. Try again.');
  }
  return {
    blob: await response.blob(),
    fileName: fileNameOf(response.headers.get('Content-Disposition')),
  };
};

const directoryParams = (
  query:
    MemberPageQuery | InvitationPageQuery | WebsitePageQuery | FormPageQuery | ResponsePageQuery,
) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)]],
    ),
  ).toString();

export const marketingApi = {
  downloadExport,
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
  formsPage: (id: string, query: FormPageQuery, signal: AbortSignal) =>
    request(`/organizations/${id}/forms?${directoryParams(query)}`, formPage, signal),
  createForm: (id: string, body: z.infer<typeof createForm>, signal: AbortSignal) =>
    request(`/organizations/${id}/forms`, formDetail, signal, body),
  form: (id: string, formId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/forms/${formId}`, formDetail, signal),
  renameForm: (id: string, formId: string, body: z.infer<typeof renameForm>, signal: AbortSignal) =>
    request(`/organizations/${id}/forms/${formId}`, formDetail, signal, body, 'PATCH'),
  saveFormDraft: (
    id: string,
    formId: string,
    body: z.infer<typeof saveFormDraft>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/forms/${formId}/draft`, formDetail, signal, body, 'PUT'),
  publishForm: (
    id: string,
    formId: string,
    body: z.infer<typeof publishForm>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/forms/${formId}/publish`, formDetail, signal, body),
  changeFormStatus: (
    id: string,
    formId: string,
    action: 'close' | 'reopen' | 'archive' | 'restore',
    signal: AbortSignal,
  ) => request(`/organizations/${id}/forms/${formId}/${action}`, formDetail, signal, {}),
  formNotifications: (id: string, formId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/forms/${formId}/notifications`, formNotifications, signal),
  setFormNotifications: (
    id: string,
    formId: string,
    body: z.infer<typeof setFormNotifications>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/forms/${formId}/notifications`,
      formNotifications,
      signal,
      body,
      'PUT',
    ),
  sendTestSubmission: (
    id: string,
    formId: string,
    body: z.infer<typeof testSubmission>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/forms/${formId}/test-submissions`,
      testSubmissionResult,
      signal,
      body,
    ),
  responses: (id: string, formId: string, query: ResponsePageQuery, signal: AbortSignal) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions?${directoryParams(query)}`,
      responsePage,
      signal,
    ),
  /** The address travels in the body, never in the URL. */
  searchResponses: (
    id: string,
    formId: string,
    body: z.input<typeof responseSearch>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions/search`,
      responseSearchResult,
      signal,
      body,
    ),
  response: (id: string, formId: string, submissionId: string, signal: AbortSignal) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions/${submissionId}`,
      responseDetail,
      signal,
    ),
  reviewResponse: (
    id: string,
    formId: string,
    submissionId: string,
    verdict: 'spam' | 'not-spam',
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions/${submissionId}/${verdict}`,
      reviewResult,
      signal,
      {},
    ),
  createResponseExport: (id: string, formId: string, body: ResponseFilter, signal: AbortSignal) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions/exports`,
      responseExport,
      signal,
      body,
    ),
  correctResponse: (
    id: string,
    formId: string,
    submissionId: string,
    body: z.infer<typeof correctAnswer>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions/${submissionId}/answers`,
      responseDetail,
      signal,
      body,
      'PATCH',
    ),
  restrictResponse: (
    id: string,
    formId: string,
    submissionId: string,
    restricted: boolean,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions/${submissionId}/${restricted ? 'restrict' : 'unrestrict'}`,
      restrictionResult,
      signal,
      {},
    ),
  withdrawResponseConsent: (
    id: string,
    formId: string,
    submissionId: string,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions/${submissionId}/withdraw-consent`,
      consentWithdrawal,
      signal,
      {},
    ),
  deleteResponse: (id: string, formId: string, submissionId: string, signal: AbortSignal) =>
    request(
      `/organizations/${id}/forms/${formId}/submissions/${submissionId}`,
      acknowledged,
      signal,
      undefined,
      'DELETE',
    ),
  privacy: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/privacy`, privacySettings, signal),
  savePrivacyDetails: (id: string, body: z.infer<typeof savePrivacyDetails>, signal: AbortSignal) =>
    request(`/organizations/${id}/privacy/details`, privacySettings, signal, body, 'PUT'),
  savePrivacyRetention: (
    id: string,
    body: z.infer<typeof savePrivacyRetention>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/privacy/retention`, privacySettings, signal, body, 'PUT'),
  decideAgreements: (
    id: string,
    body: z.infer<typeof saveAgreementDecision>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/privacy/agreements`, privacySettings, signal, body, 'PUT'),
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
