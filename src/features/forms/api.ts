import type { z } from 'zod';
import { readable } from '@/api/compatible';
import { directoryParams, request } from '@/api/transport';
import {
  formNotifications,
  formPage,
  type createForm,
  type FormPageQuery,
  type publishForm,
  type renameForm,
  type saveFormDraft,
  type setFormNotifications,
} from '@/api/contracts/contracts';

/** The forms endpoints. */
export const formsApi = {
  formsPage: (id: string, query: FormPageQuery, signal: AbortSignal) =>
    request(`/organizations/${id}/forms?${directoryParams(query)}`, formPage, signal),
  createForm: (id: string, body: z.infer<typeof createForm>, signal: AbortSignal) =>
    request(`/organizations/${id}/forms`, readable.formDetail, signal, body),
  form: (id: string, formId: string, signal: AbortSignal) =>
    request(`/organizations/${id}/forms/${formId}`, readable.formDetail, signal),
  renameForm: (id: string, formId: string, body: z.infer<typeof renameForm>, signal: AbortSignal) =>
    request(`/organizations/${id}/forms/${formId}`, readable.formDetail, signal, body, 'PATCH'),
  saveFormDraft: (
    id: string,
    formId: string,
    body: z.infer<typeof saveFormDraft>,
    signal: AbortSignal,
  ) =>
    request(`/organizations/${id}/forms/${formId}/draft`, readable.formDetail, signal, body, 'PUT'),
  publishForm: (
    id: string,
    formId: string,
    body: z.infer<typeof publishForm>,
    signal: AbortSignal,
  ) => request(`/organizations/${id}/forms/${formId}/publish`, readable.formDetail, signal, body),
  changeFormStatus: (
    id: string,
    formId: string,
    action: 'close' | 'reopen' | 'archive' | 'restore',
    signal: AbortSignal,
  ) => request(`/organizations/${id}/forms/${formId}/${action}`, readable.formDetail, signal, {}),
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
};
