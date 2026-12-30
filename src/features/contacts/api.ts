import type { z } from 'zod';
import { readable } from '@/api/compatible';
import { request } from '@/api/transport';
import {
  acknowledged,
  bulkResult,
  contactDetail,
  contactErased,
  contactImport,
  contactImports,
  contactOptions,
  contactPage,
  contactRef,
  contactTag,
  contactView,
  responseContact,
  responseExport,
  type assignContact,
  type bulkContacts,
  type contactExportRequest,
  type ContactProperty,
  type ContactSearch,
  type ContactViewInput,
  type createContact,
  type ImportOptions,
  type setContactMarketing,
  type updateContact,
} from '@/api/contracts/contracts';

const at = (orgId: string, contactId?: string) =>
  `/organizations/${orgId}/contacts${contactId ? `/${contactId}` : ''}`;
const importAt = (orgId: string, importId: string) =>
  `/organizations/${orgId}/contact-imports/${importId}`;

/** The contacts endpoints. Search text and addresses always travel in a body. */
export const contactsApi = {
  search: (orgId: string, body: ContactSearch, signal: AbortSignal) =>
    request(`${at(orgId)}/search`, contactPage, signal, body),
  options: (orgId: string, signal: AbortSignal) =>
    request(`${at(orgId)}/options`, contactOptions, signal),
  forResponse: (orgId: string, submissionId: string, signal: AbortSignal) =>
    request(`${at(orgId)}/for-response/${submissionId}`, responseContact, signal),
  create: (orgId: string, body: z.input<typeof createContact>, signal: AbortSignal) =>
    request(at(orgId), contactRef, signal, body),
  bulk: (orgId: string, body: z.infer<typeof bulkContacts>, signal: AbortSignal) =>
    request(`${at(orgId)}/bulk`, bulkResult, signal, body),
  contact: (orgId: string, contactId: string, signal: AbortSignal) =>
    request(at(orgId, contactId), contactDetail, signal),
  activity: (orgId: string, contactId: string, cursor: string | undefined, signal: AbortSignal) =>
    request(
      `${at(orgId, contactId)}/activity${cursor ? `?${new URLSearchParams({ cursor }).toString()}` : ''}`,
      readable.contactActivityPage,
      signal,
    ),
  update: (
    orgId: string,
    contactId: string,
    body: z.infer<typeof updateContact>,
    signal: AbortSignal,
  ) => request(at(orgId, contactId), contactDetail, signal, body, 'PATCH'),
  assign: (
    orgId: string,
    contactId: string,
    body: z.infer<typeof assignContact>,
    signal: AbortSignal,
  ) => request(`${at(orgId, contactId)}/owner`, contactDetail, signal, body, 'PUT'),
  resolveSuggestion: (
    orgId: string,
    contactId: string,
    property: ContactProperty,
    use: boolean,
    signal: AbortSignal,
  ) =>
    request(`${at(orgId, contactId)}/suggestions/${property}`, contactDetail, signal, {
      use,
    }),
  setMarketing: (
    orgId: string,
    contactId: string,
    body: z.infer<typeof setContactMarketing>,
    signal: AbortSignal,
  ) => request(`${at(orgId, contactId)}/marketing`, contactDetail, signal, body),
  restrict: (orgId: string, contactId: string, restricted: boolean, signal: AbortSignal) =>
    request(
      `${at(orgId, contactId)}/${restricted ? 'restrict' : 'unrestrict'}`,
      contactDetail,
      signal,
      {},
    ),
  delete: (orgId: string, contactId: string, signal: AbortSignal) =>
    request(at(orgId, contactId), acknowledged, signal, undefined, 'DELETE'),
  restore: (orgId: string, contactId: string, signal: AbortSignal) =>
    request(`${at(orgId, contactId)}/restore`, acknowledged, signal, {}),
  erase: (orgId: string, contactId: string, confirm: string, signal: AbortSignal) =>
    request(`${at(orgId, contactId)}/erase`, contactErased, signal, { confirm }),
  addNote: (orgId: string, contactId: string, text: string, signal: AbortSignal) =>
    request(`${at(orgId, contactId)}/notes`, contactRef, signal, { text }),
  editNote: (orgId: string, contactId: string, noteId: string, text: string, signal: AbortSignal) =>
    request(`${at(orgId, contactId)}/notes/${noteId}`, acknowledged, signal, { text }, 'PATCH'),
  deleteNote: (orgId: string, contactId: string, noteId: string, signal: AbortSignal) =>
    request(`${at(orgId, contactId)}/notes/${noteId}`, acknowledged, signal, undefined, 'DELETE'),

  createTag: (orgId: string, name: string, signal: AbortSignal) =>
    request(`/organizations/${orgId}/contact-tags`, contactTag, signal, { name }),
  renameTag: (orgId: string, tagId: string, name: string, signal: AbortSignal) =>
    request(`/organizations/${orgId}/contact-tags/${tagId}`, contactTag, signal, { name }, 'PATCH'),
  deleteTag: (orgId: string, tagId: string, signal: AbortSignal) =>
    request(
      `/organizations/${orgId}/contact-tags/${tagId}`,
      acknowledged,
      signal,
      undefined,
      'DELETE',
    ),
  createView: (orgId: string, body: ContactViewInput, signal: AbortSignal) =>
    request(`/organizations/${orgId}/contact-views`, contactView, signal, body),
  updateView: (orgId: string, viewId: string, body: ContactViewInput, signal: AbortSignal) =>
    request(`/organizations/${orgId}/contact-views/${viewId}`, contactView, signal, body, 'PUT'),
  deleteView: (orgId: string, viewId: string, signal: AbortSignal) =>
    request(
      `/organizations/${orgId}/contact-views/${viewId}`,
      acknowledged,
      signal,
      undefined,
      'DELETE',
    ),
  export: (orgId: string, body: z.infer<typeof contactExportRequest>, signal: AbortSignal) =>
    request(`/organizations/${orgId}/contact-exports`, responseExport, signal, body),

  imports: (orgId: string, signal: AbortSignal) =>
    request(`/organizations/${orgId}/contact-imports`, contactImports, signal),
  import: (orgId: string, importId: string, signal: AbortSignal) =>
    request(importAt(orgId, importId), contactImport, signal),
  upload: (orgId: string, file: Blob, signal: AbortSignal) =>
    request(
      `/organizations/${orgId}/contact-imports`,
      contactImport,
      signal,
      // Browsers name a CSV's type differently; the server accepts only this one.
      new Blob([file], { type: 'text/csv' }),
    ),
  checkImport: (orgId: string, importId: string, body: ImportOptions, signal: AbortSignal) =>
    request(`${importAt(orgId, importId)}/options`, contactImport, signal, body, 'PUT'),
  startImport: (orgId: string, importId: string, signal: AbortSignal) =>
    request(`${importAt(orgId, importId)}/start`, contactImport, signal, {}),
  discardImport: (orgId: string, importId: string, signal: AbortSignal) =>
    request(importAt(orgId, importId), acknowledged, signal, undefined, 'DELETE'),
  skippedRows: (orgId: string, importId: string) => `${importAt(orgId, importId)}/skipped`,
};
