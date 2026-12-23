import type { z } from 'zod';
import { directoryParams, request } from '@/api/transport';
import {
  acknowledged,
  consentWithdrawal,
  responseDetail,
  restrictionResult,
  responseExport,
  responsePage,
  responseSearchResult,
  reviewResult,
  type ResponseFilter,
  type ResponsePageQuery,
  type responseSearch,
  type correctAnswer,
} from '@/api/contracts/contracts';

/** The responses endpoints. */
export const responsesApi = {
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
};
