import type { AttachmentScope } from '@/attachments/attachment-service';
import { recordKey, type LifeRecord, type RecordRef } from '@/records/model';
import {
  fail,
  ok,
  type Entry,
  type FieldValue,
  type Result,
  type Selection,
  type SharedFile,
  type Snapshot,
} from './model';

export const eligibleRecord = (ref: RecordRef) => ref.kind !== 'credential';

export const createSnapshotReader = () => {
  const revisions = new WeakMap<LifeRecord, string>();
  const cache = new WeakMap<LifeRecord, Map<number, Snapshot>>();
  const revisionOf = (record: LifeRecord) => {
    let revision = revisions.get(record);
    if (!revision) {
      revision = crypto.randomUUID();
      revisions.set(record, revision);
    }
    return revision;
  };
  const read = (record: LifeRecord, selection: Selection): Snapshot => {
    const mask = Number(Boolean(selection.location)) + 2 * Number(Boolean(selection.reference));
    const variants = cache.get(record) ?? new Map<number, Snapshot>();
    const existing = variants.get(mask);
    if (existing) return existing;
    const fields: FieldValue[] = [];
    const add = (label: string, value: string | undefined, sensitive?: true) => {
      if (value) fields.push({ label, value, ...(sensitive ? { sensitive } : {}) });
    };
    switch (record.kind) {
      case 'document':
        add('Issuer', record.organization);
        add('Issued', record.issuedOn);
        add('Expires', record.expiresOn);
        if (selection.location) add('Physical location', record.location, true);
        if (selection.reference) add('Reference number', record.referenceNumber, true);
        break;
      case 'asset':
        add('Organization', record.organization);
        add('Review date', record.reviewOn);
        break;
      case 'instruction':
        add('Instructions', record.content);
        add('Review date', record.reviewOn);
        break;
      case 'emergency-packet':
        add('Purpose', record.purpose);
        break;
    }
    const snapshot: Snapshot = Object.freeze({
      revision: revisionOf(record),
      kind: record.kind,
      title: record.name,
      ...(record.category ? { category: record.category } : {}),
      fields: Object.freeze(fields.map((field) => Object.freeze(field))),
    });
    variants.set(mask, snapshot);
    cache.set(record, variants);
    return snapshot;
  };
  return { read, revisionOf };
};

export const selectedFiles = (
  record: LifeRecord,
  selection: Selection,
  scope: AttachmentScope,
): Result<Entry['files']> => {
  if (!selection.files.length) return ok([]);
  if (record.kind !== 'document') return fail('invalid');
  const source = { kind: record.kind, id: record.id, vaultId: record.vaultId } as const;
  const group = scope.list(source);
  if (!group) return fail('unavailable');
  const identities = new Set<string>();
  const files: (SharedFile & Selection['files'][number])[] = [];
  for (const choice of selection.files) {
    const index = group.attachments.findIndex(({ id }) => id === choice.attachmentId);
    const version = scope.readVersion(source, choice.attachmentId, choice.versionId);
    if (!version || index < 0 || identities.has(version.id)) return fail('unavailable');
    identities.add(version.id);
    files.push({
      ...choice,
      id: crypto.randomUUID(),
      label: 'Attachment ' + (index + 1),
      number: version.number,
      format: version.format,
      size: version.size,
    });
  }
  return ok(files);
};
export const selectionKey = ({ source, packet }: Selection) =>
  (packet ?? '') + '|' + recordKey(source);
