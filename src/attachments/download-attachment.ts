import type { DocumentRef } from '@/records/model';
import type { AttachmentScope } from './attachment-service';
import { documentNameForFile } from './model';

export const downloadAttachment = async (
  scope: AttachmentScope,
  documentRef: DocumentRef,
  attachmentId: string,
  versionId: string,
  displayName: string,
) => {
  if (!scope.readVersion(documentRef, attachmentId, versionId)) return false;
  const { sampleDownload } = await import('./fixtures');
  const version = scope.readVersion(documentRef, attachmentId, versionId);
  if (!version) return false;
  const url = URL.createObjectURL(sampleDownload(version.format));
  const link = document.createElement('a');
  link.href = url;
  const basename = documentNameForFile(displayName).replace(/[^\p{L}\p{N} ._-]/gu, '_');
  link.download = `Sample - ${basename}.${version.format}`;
  const release = () => {
    clearTimeout(timer);
    URL.revokeObjectURL(url);
    scope.signal.removeEventListener('abort', release);
  };
  const timer = setTimeout(release, 1000);
  scope.signal.addEventListener('abort', release, { once: true });
  link.click();
  return true;
};
