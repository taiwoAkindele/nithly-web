import type { z } from 'zod';
import { request } from '@/api/transport';
import {
  acknowledged,
  emailPreview,
  emailSending,
  replyAddress,
  replyAddresses,
  replyAddressRequest,
  testEmailSent,
  workflowDetail,
  workflowOptions,
  workflowPage,
  workflowRef,
  workflowRun,
  workflowRunPage,
  workflowVersionPage,
  type answerReplyAddress,
  type createWorkflow,
  type EmailContent,
  type publishWorkflow,
  type searchWorkflowRuns,
  type updateWorkflow,
  type WorkflowPageQuery,
} from '@/api/contracts/contracts';

const at = (orgId: string, path = '') => `/organizations/${orgId}/workflows${path}`;
const runs = (orgId: string, path: string) => `/organizations/${orgId}/workflow-runs${path}`;
const email = (orgId: string, path = '') => `/organizations/${orgId}/workflow-email${path}`;
const params = (query: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined || value === '' ? [] : [[key, String(value)]],
    ),
  ).toString();
  return search && `?${search}`;
};
export type Lifecycle = 'resume' | 'pause' | 'archive' | 'restore';

/** The automation endpoints. */
export const automationApi = {
  page: (orgId: string, query: WorkflowPageQuery, signal: AbortSignal) =>
    request(at(orgId, params(query)), workflowPage, signal),
  options: (orgId: string, signal: AbortSignal) =>
    request(at(orgId, '/options'), workflowOptions, signal),
  workflow: (orgId: string, workflowId: string, signal: AbortSignal) =>
    request(at(orgId, `/${workflowId}`), workflowDetail, signal),
  versions: (
    orgId: string,
    workflowId: string,
    query: { page: number; pageSize: number },
    signal: AbortSignal,
  ) => request(at(orgId, `/${workflowId}/versions${params(query)}`), workflowVersionPage, signal),
  create: (orgId: string, body: z.input<typeof createWorkflow>, signal: AbortSignal) =>
    request(at(orgId), workflowRef, signal, body),
  update: (
    orgId: string,
    workflowId: string,
    body: z.input<typeof updateWorkflow>,
    signal: AbortSignal,
  ) => request(at(orgId, `/${workflowId}`), workflowDetail, signal, body, 'PATCH'),
  publish: (
    orgId: string,
    workflowId: string,
    body: z.input<typeof publishWorkflow>,
    signal: AbortSignal,
  ) => request(at(orgId, `/${workflowId}/publish`), workflowDetail, signal, body),
  lifecycle: (orgId: string, workflowId: string, action: Lifecycle, signal: AbortSignal) =>
    request(at(orgId, `/${workflowId}/${action}`), workflowDetail, signal, {}),
  remove: (orgId: string, workflowId: string, signal: AbortSignal) =>
    request(at(orgId, `/${workflowId}`), acknowledged, signal, undefined, 'DELETE'),
  /** Posted, so an address is never part of a web address. */
  runs: (orgId: string, body: z.input<typeof searchWorkflowRuns>, signal: AbortSignal) =>
    request(runs(orgId, '/search'), workflowRunPage, signal, body),
  run: (orgId: string, runId: string, signal: AbortSignal) =>
    request(runs(orgId, `/${runId}`), workflowRun, signal),
  sending: (orgId: string, signal: AbortSignal) => request(email(orgId), emailSending, signal),
  preview: (orgId: string, body: EmailContent, signal: AbortSignal) =>
    request(email(orgId, '/preview'), emailPreview, signal, body),
  test: (orgId: string, body: EmailContent, signal: AbortSignal) =>
    request(email(orgId, '/test'), testEmailSent, signal, body),
  replyAddresses: (orgId: string, signal: AbortSignal) =>
    request(email(orgId, '/reply-addresses'), replyAddresses, signal),
  addReplyAddress: (orgId: string, address: string, signal: AbortSignal) =>
    request(email(orgId, '/reply-addresses'), replyAddress, signal, { email: address }),
  removeReplyAddress: (orgId: string, addressId: string, signal: AbortSignal) =>
    request(
      email(orgId, `/reply-addresses/${addressId}`),
      acknowledged,
      signal,
      undefined,
      'DELETE',
    ),
};

/** What someone who got a reply address's link sees and answers, without signing in. */
export const replyAddressApi = {
  read: (token: string, signal: AbortSignal) =>
    request('/reply-address/read', replyAddressRequest, signal, { token }),
  answer: (body: z.infer<typeof answerReplyAddress>, signal: AbortSignal) =>
    request('/reply-address/answer', acknowledged, signal, body),
};
