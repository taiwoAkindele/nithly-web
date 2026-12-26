import type { z } from 'zod';
import { request } from '@/api/transport';
import {
  organization,
  organizations,
  reportingSettings,
  seatUsage,
  workspacePreference,
  type renameOrganization,
  type saveReportingSettings,
  type createOrganization,
} from '@/api/contracts/contracts';

/** The workspaces endpoints. */
export const workspacesApi = {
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
  seats: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/seats`, seatUsage, signal),
  reportingSettings: (id: string, signal: AbortSignal) =>
    request(`/organizations/${id}/reporting-settings`, reportingSettings, signal),
  saveReportingSettings: (
    id: string,
    body: z.infer<typeof saveReportingSettings>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/reporting-settings`, reportingSettings, signal, body, 'PUT'),
};
