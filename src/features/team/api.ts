import type { z } from 'zod';
import { readable } from '@/api/compatible';
import { directoryParams, request } from '@/api/transport';
import {
  acknowledged,
  createdInvitation,
  invitationPreview,
  invitationResponsePreview,
  type inviteMember,
  type invitationProof,
  type joinInvitedOrganization,
  type InvitationPageQuery,
  type MemberPageQuery,
  type setMemberAccess,
} from '@/api/contracts/contracts';

/** The team endpoints. */
export const teamApi = {
  membersPage: (id: string, query: MemberPageQuery, signal: AbortSignal) =>
    request(
      `/organizations/${id}/members/page?${directoryParams(query)}`,
      readable.memberPage,
      signal,
    ),
  invitationsPage: (id: string, query: InvitationPageQuery, signal: AbortSignal) =>
    request(
      `/organizations/${id}/invitations/page?${directoryParams(query)}`,
      readable.invitationPage,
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
  setAccess: (
    id: string,
    memberId: string,
    body: z.infer<typeof setMemberAccess>,
    signal: AbortSignal,
  ) =>
    request(
      `/organizations/${id}/members/${memberId}/access`,
      readable.memberAccess,
      signal,
      body,
      'PUT',
    ),
  invitation: (id: string, signal: AbortSignal) =>
    request(`/invitations/${id}`, invitationPreview, signal),
  acceptInvitation: (id: string, signal: AbortSignal) =>
    request(`/invitations/${id}/accept`, readable.organization, signal, {}),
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
  ) => request(`/invitations/${id}/join`, readable.organization, signal, body),
};
