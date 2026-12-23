import type { z } from 'zod';
import { directoryParams, request } from '@/api/transport';
import {
  formDetail,
  formNotifications,
  formPage,
  testSubmissionResult,
  type createForm,
  type FormPageQuery,
  type publishForm,
  type renameForm,
  type saveFormDraft,
  type setFormNotifications,
  type testSubmission,
} from '@/api/contracts/contracts';

/** The forms endpoints. */
export const formsApi = {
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
};
