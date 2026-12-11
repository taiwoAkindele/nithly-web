import { itemService } from '@/vault/item-service';
import { vaultService } from '@/vault/vault-service';
import {
  isCalendarDate,
  linkIncludes,
  sameRecord,
  toRecordRef,
  type LifeRecord,
  type RecordDraft,
  type RecordLink,
  type RecordRef,
  type Reminder,
} from './model';
import { sampleConnectedRecords } from './record-fixtures';

type RecordState = {
  records: readonly LifeRecord[];
  links: readonly RecordLink[];
  reminders: readonly Reminder[];
  pinned: readonly RecordRef[];
  recent: readonly RecordRef[];
};

type RecordError = 'unavailable' | 'different_vault' | 'invalid' | 'duplicate_reminder';
type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: RecordError };

export const recordErrorMessages = {
  unavailable: 'This record or vault is no longer available.',
  different_vault: 'Choose a different record from the same vault.',
  invalid: 'Check the name and dates before saving.',
  duplicate_reminder: 'This record already has a reminder for that date.',
} satisfies Record<RecordError, string>;

const initialState = (): RecordState => ({
  ...sampleConnectedRecords(),
  reminders: [],
  pinned: [],
  recent: [],
});

let state = initialState();
const listeners = new Set<() => void>();

const publish = (next: RecordState) => {
  state = next;
  for (const listener of listeners) listener();
};

const success = <T>(value: T): Result<T> => ({ ok: true, value });
const failure = (error: RecordError): Result<never> => ({ ok: false, error });

const hasRecord = (ref: RecordRef) =>
  vaultService.hasVault(ref.vaultId) &&
  (ref.kind === 'credential'
    ? itemService.vaultForItem(ref.id) === ref.vaultId
    : state.records.some((record) => sameRecord(record, ref)));

const removeReferences = (remove: (ref: RecordRef) => boolean) => {
  const records = state.records.filter((record) => !remove(record));
  const links = state.links.filter(({ from, to }) => !remove(from) && !remove(to));
  const reminders = state.reminders.filter(({ record }) => !remove(record));
  const pinned = state.pinned.filter((record) => !remove(record));
  const recent = state.recent.filter((record) => !remove(record));
  if (
    records.length !== state.records.length ||
    links.length !== state.links.length ||
    reminders.length !== state.reminders.length ||
    pinned.length !== state.pinned.length ||
    recent.length !== state.recent.length
  ) {
    publish({ records, links, reminders, pinned, recent });
  }
};

const relocate = (ref: RecordRef, vaultId: string) => {
  if (ref.vaultId === vaultId) return;
  const moveRef = (entry: RecordRef): RecordRef =>
    sameRecord(entry, ref) ? { ...entry, vaultId } : entry;
  publish({
    records: state.records.map((entry) => (sameRecord(entry, ref) ? { ...entry, vaultId } : entry)),
    links: state.links
      .map(({ from, to }) => ({ from: moveRef(from), to: moveRef(to) }))
      .filter(({ from, to }) => from.vaultId === to.vaultId),
    reminders: state.reminders.map((entry) => ({ ...entry, record: moveRef(entry.record) })),
    pinned: state.pinned.map(moveRef),
    recent: state.recent.map(moveRef),
  });
};

/**
 * Synthetic frontend adapter. Record and preference state lasts for this page load only.
 * The unlocked provider builds and owns the search projection. No browser persistence or API.
 */
export const recordService = {
  snapshot: () => state,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  hasRecord,
  moveRecord: async (ref: RecordRef, vaultId: string): Promise<Result> => {
    if (ref.kind === 'credential' || !hasRecord(ref) || !vaultService.hasVault(vaultId)) {
      return failure('unavailable');
    }
    relocate(ref, vaultId);
    return success(undefined);
  },
  relocateCredential: (id: string, from: string, to: string) =>
    relocate({ kind: 'credential', id, vaultId: from }, to),
  saveRecord: async (
    draft: RecordDraft,
    id?: string,
    linkTo?: RecordRef,
  ): Promise<Result<LifeRecord>> => {
    if (!vaultService.hasVault(draft.vaultId)) return failure('unavailable');
    if (id && !hasRecord({ ...draft, id })) return failure('unavailable');
    if (linkTo && !hasRecord(linkTo)) return failure('unavailable');
    if (linkTo && (id || linkTo.vaultId !== draft.vaultId)) return failure('different_vault');
    const name = draft.name.trim();
    if (!name || (draft.expiresOn && !isCalendarDate(draft.expiresOn))) return failure('invalid');

    const record: LifeRecord = { ...draft, name, id: id ?? crypto.randomUUID() };
    const records = id
      ? state.records.map((entry) => (sameRecord(entry, record) ? record : entry))
      : [record, ...state.records];
    const links = linkTo
      ? [...state.links, { from: toRecordRef(linkTo), to: toRecordRef(record) }]
      : state.links;
    publish({ ...state, records, links });
    return success(record);
  },
  deleteRecord: async (ref: RecordRef): Promise<Result> => {
    if (ref.kind === 'credential' || !hasRecord(ref)) return failure('unavailable');
    removeReferences((candidate) => sameRecord(candidate, ref));
    return success(undefined);
  },
  link: async (from: RecordRef, to: RecordRef): Promise<Result> => {
    if (!hasRecord(from) || !hasRecord(to)) return failure('unavailable');
    if (from.vaultId !== to.vaultId || sameRecord(from, to)) return failure('different_vault');
    const exists = state.links.some((link) => linkIncludes(link, from) && linkIncludes(link, to));
    if (!exists) {
      publish({
        ...state,
        links: [...state.links, { from: toRecordRef(from), to: toRecordRef(to) }],
      });
    }
    return success(undefined);
  },
  unlink: async (from: RecordRef, to: RecordRef): Promise<Result> => {
    if (!hasRecord(from)) return failure('unavailable');
    const links = state.links.filter(
      (link) => !(linkIncludes(link, from) && linkIncludes(link, to)),
    );
    if (links.length !== state.links.length) publish({ ...state, links });
    return success(undefined);
  },
  saveReminder: async (
    ref: RecordRef,
    dueOn: string,
    note: string,
    id?: string,
  ): Promise<Result> => {
    if (!hasRecord(ref)) return failure('unavailable');
    if (!isCalendarDate(dueOn)) return failure('invalid');
    if (id && !state.reminders.some((entry) => entry.id === id && sameRecord(entry.record, ref))) {
      return failure('unavailable');
    }
    const duplicate = state.reminders.some(
      (entry) =>
        entry.id !== id &&
        !entry.completed &&
        entry.dueOn === dueOn &&
        sameRecord(entry.record, ref),
    );
    if (duplicate) return failure('duplicate_reminder');
    const reminder: Reminder = {
      id: id ?? crypto.randomUUID(),
      record: toRecordRef(ref),
      dueOn,
      note: note.trim(),
      completed: false,
    };
    const reminders = id
      ? state.reminders.map((entry) => (entry.id === id ? reminder : entry))
      : [...state.reminders, reminder];
    publish({ ...state, reminders });
    return success(undefined);
  },
  completeReminder: async (id: string): Promise<Result> => {
    const reminder = state.reminders.find((entry) => entry.id === id);
    if (!reminder || !hasRecord(reminder.record)) return failure('unavailable');
    const reminders = state.reminders.map((entry) =>
      entry.id === id ? { ...entry, completed: true } : entry,
    );
    publish({ ...state, reminders });
    return success(undefined);
  },
  deleteReminder: async (id: string): Promise<Result> => {
    const reminder = state.reminders.find((entry) => entry.id === id);
    if (!reminder || !hasRecord(reminder.record)) return failure('unavailable');
    publish({ ...state, reminders: state.reminders.filter((entry) => entry.id !== id) });
    return success(undefined);
  },
  togglePin: (ref: RecordRef) => {
    if (!hasRecord(ref)) return;
    const others = state.pinned.filter((entry) => !sameRecord(entry, ref));
    publish({
      ...state,
      pinned: others.length === state.pinned.length ? [toRecordRef(ref), ...others] : others,
    });
  },
  visit: (ref: RecordRef) => {
    const [latest] = state.recent;
    if ((latest && sameRecord(latest, ref)) || !hasRecord(ref)) return;
    const others = state.recent.filter((entry) => !sameRecord(entry, ref));
    publish({ ...state, recent: [toRecordRef(ref), ...others].slice(0, 8) });
  },
  discardCredential: (id: string, vaultId: string) =>
    removeReferences(
      (ref) => ref.kind === 'credential' && ref.id === id && ref.vaultId === vaultId,
    ),
  discardVault: (id: string) => removeReferences((ref) => ref.vaultId === id),
};

export const resetRecordsPlaceholder = () => publish(initialState());
