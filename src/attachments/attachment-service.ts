import type { DocumentRecord, DocumentRef } from '@/records/model';
import type { RecordService } from '@/records/record-service';
import type { SharingTarget } from '@/sharing/impact';
import type { VaultService } from '@/vault/vault-service';
import {
  demoAttachmentLimits,
  fileFormat,
  validateFile,
  type Attachment,
  type AttachmentError,
  type AttachmentGroup,
  type AttachmentResult,
  type AttachmentVersion,
  type Replacement,
  type UploadProgress,
  type UploadReceipt,
  type UploadRequest,
  type UploadTarget,
} from './model';
import { fitsStorage, storageQuota } from './storage-quota';

const emptyGroup: AttachmentGroup = { primaryId: undefined, attachments: [] };
const ok = <T>(value: T): AttachmentResult<T> => ({ ok: true, value });
const fail = (error: AttachmentError): AttachmentResult<never> => ({ ok: false, error });

type Job = {
  request: UploadRequest;
  attempt: number;
  signal: AbortSignal;
  progress: (progress: UploadProgress) => void;
  resolve: (result: AttachmentResult<UploadReceipt>) => void;
  timer?: ReturnType<typeof setTimeout>;
  reserved: number;
  abort: () => void;
};

type AttachmentDependencies = {
  records: Pick<
    RecordService,
    'hasRecord' | 'createDocumentWithAttachment' | 'snapshot' | 'subscribe'
  >;
  vaults: Pick<VaultService, 'hasVault'>;
  matchesImpact: (targets: readonly SharingTarget[], expected?: string) => boolean;
  storage?: { allowance: () => number; subscribe: (listener: () => void) => () => void };
};

/**
 * One account's in-memory demo attachments. An unlocked route supplies a revocable
 * signal to open a scope.
 */
export const createAttachmentService = (
  { records: recordService, vaults: vaultService, matchesImpact, storage }: AttachmentDependencies,
  limits: Readonly<typeof demoAttachmentLimits> = demoAttachmentLimits,
) => {
  const groups = new Map<string, AttachmentGroup>();
  const waiting = new Set<Job>();
  const active = new Set<Job>();
  const listeners = new Set<() => void>();
  let reserved = 0;
  let currentBytes = 0;
  let previousBytes = 0;
  let stopped = false;
  let pumping = false;

  const publish = () => {
    for (const listener of listeners) listener();
  };

  const unsubscribeStorage = storage?.subscribe(publish);
  const allowance = () => storage?.allowance() ?? limits.workspaceBytes;
  const tallyGroup = (group: AttachmentGroup, sign: 1 | -1) => {
    for (const { currentVersionId, versions } of group.attachments) {
      for (const version of versions) {
        if (version.id === currentVersionId) currentBytes += sign * version.size;
        else previousBytes += sign * version.size;
      }
    }
  };
  const setGroup = (id: string, next: AttachmentGroup) => {
    tallyGroup(groupFor(id), -1);
    tallyGroup(next, 1);
    if (next.attachments.length) groups.set(id, next);
    else groups.delete(id);
  };

  const ownsDocument = (document: DocumentRef) =>
    document.kind === 'document' && recordService.hasRecord(document);
  const targetExists = (target: UploadTarget) =>
    target.kind === 'create'
      ? vaultService.hasVault(target.draft.vaultId)
      : ownsDocument(target.document);
  const groupFor = (id: string) => groups.get(id) ?? emptyGroup;
  const findAttachment = (document: DocumentRef, id: string) =>
    groupFor(document.id).attachments.find((entry) => entry.id === id);

  const replacementInfo = (attachment: Attachment): Replacement => {
    const removeVersion = attachment.versions[limits.retainedVersions - 1];
    return {
      attachmentId: attachment.id,
      expectedVersionId: attachment.currentVersionId,
      ...(removeVersion ? { removeVersion } : {}),
    };
  };

  const validateTarget = (target: UploadTarget): AttachmentError | undefined => {
    if (!targetExists(target)) return 'unavailable';
    if (target.kind === 'create' && !target.draft.name.trim()) return 'invalid';
    if (target.kind !== 'replace') return;
    const attachment = findAttachment(target.document, target.attachmentId);
    if (!attachment) return 'unavailable';
    const info = replacementInfo(attachment);
    if (info.expectedVersionId !== target.expectedVersionId) return 'conflict';
    if (info.removeVersion && info.removeVersion.id !== target.confirmedRemoval) return 'retention';
    if (
      !matchesImpact(
        [{ ...target.document, versions: attachment.versions.map(({ id }) => id) }],
        target.confirmedSharing,
      )
    )
      return 'conflict';
  };

  const canStore = ({ file, target }: UploadRequest, jobReservation = 0) => {
    const attachment =
      target.kind === 'replace' ? findAttachment(target.document, target.attachmentId) : undefined;
    const evicted = attachment ? (replacementInfo(attachment).removeVersion?.size ?? 0) : 0;
    return fitsStorage(
      currentBytes + previousBytes,
      reserved - jobReservation,
      file.size,
      allowance(),
      evicted,
      jobReservation > 0,
    );
  };

  const append = (document: DocumentRef, version: AttachmentVersion, attachment?: Attachment) => {
    const group = groupFor(document.id);
    const next: Attachment = attachment
      ? {
          ...attachment,
          currentVersionId: version.id,
          versions: [version, ...attachment.versions].slice(0, limits.retainedVersions),
        }
      : {
          id: crypto.randomUUID(),
          displayName: version.originalName,
          currentVersionId: version.id,
          versions: [version],
        };
    setGroup(document.id, {
      primaryId: group.primaryId ?? next.id,
      attachments: attachment
        ? group.attachments.map((entry) => (entry.id === next.id ? next : entry))
        : [...group.attachments, next],
    });
    return { document, attachmentId: next.id };
  };

  const commit = (
    request: UploadRequest,
    jobReservation: number,
  ): AttachmentResult<UploadReceipt> => {
    const { target, file } = request;
    const error = validateTarget(target);
    if (error) return fail(error);
    if (!canStore(request, jobReservation)) return fail('quota');
    const format = fileFormat(file);
    if (!format) return fail('unsupported');
    const previous =
      target.kind === 'replace' ? findAttachment(target.document, target.attachmentId) : undefined;
    const version: AttachmentVersion = {
      id: crypto.randomUUID(),
      number: (previous?.versions[0]?.number ?? 0) + 1,
      originalName: file.name,
      format,
      size: file.size,
      addedAt: new Date().toISOString(),
    };
    if (target.kind !== 'create') return ok(append(target.document, version, previous));

    let receipt: UploadReceipt | undefined;
    const created = recordService.createDocumentWithAttachment(target.draft, (record) => {
      receipt = append(documentRef(record), version);
    });
    return created.ok && receipt
      ? ok(receipt)
      : fail(created.ok ? 'unavailable' : created.error === 'invalid' ? 'invalid' : 'unavailable');
  };

  const finish = (job: Job, result: AttachmentResult<UploadReceipt>) => {
    if (!waiting.delete(job) && !active.delete(job)) return;
    clearTimeout(job.timer);
    job.signal.removeEventListener('abort', job.abort);
    reserved -= job.reserved;
    job.resolve(result);
    publish();
    pump();
  };

  const run = (job: Job) => {
    const { file, target } = job.request;
    const error = validateFile(file, limits.fileBytes) ?? validateTarget(target);
    if (job.signal.aborted || error || !canStore(job.request)) {
      finish(job, fail(job.signal.aborted ? 'cancelled' : (error ?? 'quota')));
      return;
    }
    job.reserved = file.size;
    reserved += file.size;
    publish();

    const advance = (percent: number) => {
      if (!active.has(job)) return;
      if (job.signal.aborted) {
        finish(job, fail('cancelled'));
        return;
      }
      const targetError = validateTarget(target);
      if (targetError) {
        finish(job, fail(targetError));
        return;
      }
      if (percent === 50 && file.failFirstAttempt && job.attempt === 1) {
        finish(job, fail('transfer'));
        return;
      }
      job.progress({ phase: percent === 100 ? 'finalizing' : 'uploading', percent });
      if (!active.has(job)) return;
      job.timer = setTimeout(() => {
        if (!active.has(job)) return;
        if (percent < 100) advance(percent + 25);
        else
          finish(job, job.signal.aborted ? fail('cancelled') : commit(job.request, job.reserved));
      }, limits.stepMs);
    };
    advance(0);
  };

  const pump = () => {
    if (stopped || pumping) return;
    pumping = true;
    try {
      for (const job of waiting) {
        if (active.size >= limits.concurrent) break;
        waiting.delete(job);
        active.add(job);
        run(job);
      }
    } finally {
      pumping = false;
    }
  };

  let previousRecords = recordService.snapshot().records;
  const unsubscribe = recordService.subscribe(() => {
    const { records } = recordService.snapshot();
    if (records === previousRecords) return;
    previousRecords = records;
    const remaining = new Set(
      records.filter((record) => record.kind === 'document').map(({ id }) => id),
    );
    let changed = false;
    for (const id of groups.keys()) {
      if (!remaining.has(id)) {
        setGroup(id, emptyGroup);
        changed = true;
      }
    }
    for (const job of [...active, ...waiting]) {
      if (!targetExists(job.request.target)) finish(job, fail('unavailable'));
    }
    if (changed) publish();
  });

  const open = (scope: AbortSignal) => {
    const pending = new Map<string, Promise<AttachmentResult<UploadReceipt>>>();
    const attempts = new Map<string, number>();
    const receipts = new Map<string, UploadReceipt>();
    const authorized = (document: DocumentRef) =>
      !stopped && !scope.aborted && ownsDocument(document);
    scope.addEventListener(
      'abort',
      () => {
        attempts.clear();
        receipts.clear();
      },
      { once: true },
    );

    return {
      signal: scope,
      limits,
      list: (document: DocumentRef) => (authorized(document) ? groupFor(document.id) : undefined),
      quota: () => {
        if (scope.aborted || stopped) return;
        return storageQuota(currentBytes, previousBytes, reserved, allowance());
      },
      readVersion: (document: DocumentRef, attachmentId: string, versionId: string) =>
        authorized(document)
          ? findAttachment(document, attachmentId)?.versions.find(({ id }) => id === versionId)
          : undefined,
      replacement: (document: DocumentRef, attachmentId: string) => {
        const attachment = authorized(document) && findAttachment(document, attachmentId);
        return attachment ? replacementInfo(attachment) : undefined;
      },
      rename: (document: DocumentRef, attachmentId: string, name: string) => {
        if (!authorized(document) || !findAttachment(document, attachmentId) || !name.trim())
          return false;
        const group = groupFor(document.id);
        groups.set(document.id, {
          ...group,
          attachments: group.attachments.map((entry) =>
            entry.id === attachmentId ? { ...entry, displayName: name.trim() } : entry,
          ),
        });
        publish();
        return true;
      },
      makePrimary: (document: DocumentRef, attachmentId: string) => {
        if (!authorized(document) || !findAttachment(document, attachmentId)) return false;
        groups.set(document.id, { ...groupFor(document.id), primaryId: attachmentId });
        publish();
        return true;
      },
      remove: (document: DocumentRef, attachmentId: string, confirmedSharing?: string) => {
        const attachment = findAttachment(document, attachmentId);
        if (
          !authorized(document) ||
          !attachment ||
          !matchesImpact(
            [{ ...document, versions: attachment.versions.map(({ id }) => id) }],
            confirmedSharing,
          )
        )
          return false;
        const group = groupFor(document.id);
        const attachments = group.attachments.filter(({ id }) => id !== attachmentId);
        setGroup(document.id, {
          primaryId: group.primaryId === attachmentId ? attachments[0]?.id : group.primaryId,
          attachments,
        });
        publish();
        return true;
      },
      transfer: (
        request: UploadRequest,
        attemptSignal: AbortSignal,
        progress: Job['progress'],
      ): Promise<AttachmentResult<UploadReceipt>> => {
        if (scope.aborted || attemptSignal.aborted || stopped)
          return Promise.resolve(fail('cancelled'));
        const receipt = receipts.get(request.id);
        if (receipt)
          return Promise.resolve(
            authorized(receipt.document) && findAttachment(receipt.document, receipt.attachmentId)
              ? ok(receipt)
              : fail('unavailable'),
          );
        const existing = pending.get(request.id);
        if (existing) return existing;

        const signal = AbortSignal.any([scope, attemptSignal]);
        const attempt = (attempts.get(request.id) ?? 0) + 1;
        attempts.set(request.id, attempt);
        const promise = new Promise<AttachmentResult<UploadReceipt>>((resolve) => {
          const job: Job = {
            request,
            attempt,
            signal,
            progress,
            reserved: 0,
            abort: () => finish(job, fail('cancelled')),
            resolve: (result) => {
              pending.delete(request.id);
              if (result.ok && !scope.aborted) receipts.set(request.id, result.value);
              resolve(result);
            },
          };
          waiting.add(job);
          signal.addEventListener('abort', job.abort, { once: true });
        });
        pending.set(request.id, promise);
        progress({ phase: 'queued', percent: 0 });
        pump();
        return promise;
      },
    };
  };

  return {
    open,
    hasVersion: (document: DocumentRef, attachmentId: string, versionId: string) =>
      !stopped &&
      ownsDocument(document) &&
      Boolean(findAttachment(document, attachmentId)?.versions.some(({ id }) => id === versionId)),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      stopped = true;
      unsubscribe();
      unsubscribeStorage?.();
      for (const job of [...active, ...waiting]) finish(job, fail('cancelled'));
      groups.clear();
      listeners.clear();
    },
  };
};

const documentRef = ({ id, vaultId }: DocumentRecord): DocumentRef => ({
  kind: 'document',
  id,
  vaultId,
});

export type AttachmentService = ReturnType<typeof createAttachmentService>;
export type AttachmentScope = ReturnType<AttachmentService['open']>;
