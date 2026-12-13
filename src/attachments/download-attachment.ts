import type { DocumentRef } from '@/records/model';
import type { AttachmentScope } from './attachment-service';
import { documentNameForFile, type FileFormat } from './model';

export const downloadAttachment = async (
  scope: AttachmentScope,
  documentRef: DocumentRef,
  attachmentId: string,
  versionId: string,
  displayName: string,
) =>
  downloadSample(
    () => scope.readVersion(documentRef, attachmentId, versionId),
    displayName,
    scope.signal,
  );

export const downloadSample = (
  readVersion: () => { format: FileFormat } | undefined,
  displayName: string,
  signal: AbortSignal,
) => {
  if (signal.aborted || !readVersion()) return Promise.resolve(false);
  return prepareDownload(readVersion, displayName, signal);
};

const prepareDownload = async (
  readVersion: () => { format: FileFormat } | undefined,
  displayName: string,
  signal: AbortSignal,
) => {
  const { sampleDownload } = await import('./fixtures');
  const version = readVersion();
  if (!version || signal.aborted) return false;
  const url = URL.createObjectURL(sampleDownload(version.format));
  const link = document.createElement('a');
  link.href = url;
  const basename = documentNameForFile(displayName).replace(/[^\p{L}\p{N} ._-]/gu, '_');
  link.download = `Sample - ${basename}.${version.format}`;
  const release = () => {
    clearTimeout(timer);
    URL.revokeObjectURL(url);
    signal.removeEventListener('abort', release);
  };
  const timer = setTimeout(release, 1000);
  signal.addEventListener('abort', release, { once: true });
  link.click();
  return true;
};
