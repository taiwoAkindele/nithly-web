import type { DocumentDraft, DocumentRef } from '@/records/model';
import { demoPlans } from '@/billing/catalogue';

const MiB = 1024 * 1024;
export const demoAttachmentLimits = {
  fileBytes: 10 * MiB,
  batchFiles: 20,
  concurrent: 2,
  workspaceBytes: demoPlans.free.storageBytes,
  retainedVersions: 3,
  stepMs: 220,
};

const formats = {
  pdf: ['application/pdf'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  txt: ['text/plain'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
} as const;

export type FileFormat = keyof typeof formats;
export type FileSelection = Pick<File, 'name' | 'size' | 'type' | 'lastModified'> & {
  failFirstAttempt?: true;
};

export const attachmentAccept = [
  '.jpg',
  ...Object.keys(formats).map((format) => `.${format}`),
].join(',');

export const fileFormat = (file: FileSelection): FileFormat | undefined => {
  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase();
  const format = extension === 'jpg' ? 'jpeg' : extension;
  if (!format || !Object.hasOwn(formats, format)) return;
  const allowed = formats[format as FileFormat] as readonly string[];
  if (!file.type || file.type === 'application/octet-stream' || allowed.includes(file.type)) {
    return format as FileFormat;
  }
};

export const documentNameForFile = (name: string) =>
  name.replace(/\.[^.]+$/, '').trim() || 'Untitled document';

export const formatBytes = (bytes: number) => {
  if (bytes >= MiB)
    return `${(bytes / MiB).toLocaleString(undefined, { maximumFractionDigits: 1 })} MiB`;
  if (bytes >= 1024)
    return `${(bytes / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KiB`;
  return `${bytes} B`;
};

export type AttachmentVersion = {
  id: string;
  number: number;
  originalName: string;
  format: FileFormat;
  size: number;
  addedAt: string;
};

export type Attachment = {
  id: string;
  displayName: string;
  currentVersionId: string;
  versions: readonly AttachmentVersion[];
};

export type AttachmentGroup = {
  primaryId: string | undefined;
  attachments: readonly Attachment[];
};

export type Replacement = {
  attachmentId: string;
  expectedVersionId: string;
  removeVersion?: AttachmentVersion;
};

export type UploadTarget =
  | { kind: 'create'; draft: DocumentDraft }
  | { kind: 'attach'; document: DocumentRef }
  | ({
      kind: 'replace';
      document: DocumentRef;
      confirmedRemoval?: string;
      confirmedSharing?: string;
    } & Omit<Replacement, 'removeVersion'>);

export type UploadRequest = { id: string; file: FileSelection; target: UploadTarget };
export type UploadProgress = { phase: 'queued' | 'uploading' | 'finalizing'; percent: number };
export type UploadReceipt = { document: DocumentRef; attachmentId: string };

const errors = {
  unavailable: 'This document or attachment is no longer available.',
  cancelled: 'Transfer cancelled.',
  unsupported: 'This file type isn’t supported. Choose a PDF, JPEG, PNG, TXT or DOCX file.',
  too_large: 'This file exceeds the demo file-size limit.',
  empty: 'Choose a file that contains data.',
  quota: 'There isn’t enough demo storage. Remove a file or choose a smaller one.',
  transfer: 'The simulated transfer was interrupted. You can retry this file.',
  conflict: 'The attachment changed. Reopen Replace to review the current version.',
  retention: 'Confirm which older version will be removed before replacing this attachment.',
  invalid: 'Enter a name and choose an available vault.',
};

export const attachmentErrors = errors;
export type AttachmentError = keyof typeof errors;
export type AttachmentResult<T> = { ok: true; value: T } | { ok: false; error: AttachmentError };

export const validateFile = (file: FileSelection, limit: number): AttachmentError | undefined => {
  if (!fileFormat(file)) return 'unsupported';
  if (!Number.isSafeInteger(file.size) || file.size <= 0) return 'empty';
  if (file.size > limit) return 'too_large';
};
