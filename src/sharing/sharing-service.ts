import { attachmentService } from '@/attachments/attachment-service';
import { recordKey, toRecordRef } from '@/records/model';
import { recordService } from '@/records/record-service';
import { vaultService } from '@/vault/vault-service';
import {
  registerOwnerSharingClosure,
  registerSharingAttention,
  registerSharingImpact,
  type SharingTarget,
} from './impact';
import {
  fail,
  ok,
  ownerId,
  type Actor,
  type Contact,
  type ContactInput,
  type ContactView,
  type Draft,
  type Entry,
  type Invitation,
  type Recipient,
  type Result,
  type Share,
  type SharedFile,
  type SharedRecord,
  type ShareStatus,
} from './model';
import { createSnapshotReader, selectedFiles, selectionKey } from './snapshots';

const week = 7 * 86_400_000;
const limit = 200;
const maximumEntries = 50;
const maximumFiles = 200;
const sampleNames = new Map([
  ['casey@example.com', 'Casey Rivera'],
  ['sam@example.com', 'Sam Morgan'],
  ['jordan@example.com', 'Jordan Lee'],
]);
const emailKey = (email: string) => email.trim().toLowerCase();
const scopeIsOwner = (actor?: Actor) => actor?.id === ownerId && !actor.signal.aborted;

type Preview = {
  records: readonly SharedRecord[];
  recipient: Recipient['profile'];
  expiresAt?: number;
  previous?: readonly { id: string; title: string; files: readonly SharedFile[] }[];
};
type Receipt = { signature: string; id: string };

export const createSharingService = ({
  now = Date.now,
  observe = false,
}: { now?: () => number; observe?: boolean } = {}) => {
  const contacts = new Map<string, Contact>();
  const invitations = new Map<string, Invitation>();
  const recipients = new Map<string, Recipient>();
  const recipientByEmail = new Map<string, string>();
  const shares = new Map<string, Share>();
  const receipts = new Map<string, Receipt>();
  const reviews = new WeakMap<Preview, string>();
  const snapshots = createSnapshotReader();
  const listeners = new Set<() => void>();
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let observedRecords = recordService.snapshot().records;
  const recordByKey = () => new Map(observedRecords.map((record) => [recordKey(record), record]));
  let sources = recordByKey();

  const scheduleExpiry = () => {
    if (timer) clearTimeout(timer);
    if (!listeners.size) return;
    const time = now();
    let next = Infinity;
    for (const invitation of invitations.values()) {
      if (invitation.state === 'pending' && invitation.expiresAt > time)
        next = Math.min(next, invitation.expiresAt);
    }
    for (const share of shares.values()) {
      if (share.expiresAt && share.expiresAt > time) next = Math.min(next, share.expiresAt);
    }
    if (Number.isFinite(next)) timer = setTimeout(publish, Math.min(next - time, 2_147_483_647));
  };

  function publish() {
    revision++;
    scheduleExpiry();
    for (const listener of listeners) listener();
  }

  const invitationState = (invite: Invitation) =>
    invite.state === 'pending' && invite.expiresAt <= now() ? ('expired' as const) : invite.state;
  const validRecipient = (share: Share) => {
    const recipient = recipients.get(share.recipientId);
    return recipient?.ready && recipient.generation === share.recipientGeneration;
  };
  const unexpired = (share: Share) => share.expiresAt === undefined || share.expiresAt > now();
  const hasLiveSource = (entry: Entry) =>
    !entry.ended &&
    vaultService.hasVault(entry.source.vaultId) &&
    sources.has(recordKey(entry.source));
  const entryActive = (share: Share, entry: Entry) => {
    if (!unexpired(share) || !validRecipient(share) || !hasLiveSource(entry)) return false;
    const parent = entry.parentId && share.entries.find(({ id }) => id === entry.parentId);
    return !entry.parentId || Boolean(parent && hasLiveSource(parent));
  };
  const status = (share: Share): ShareStatus => {
    const active = share.entries.filter((entry) => entryActive(share, entry)).length;
    if (active) return active === share.entries.length ? 'active' : 'partial';
    if (!unexpired(share)) return 'expired';
    const remaining = share.entries.find(hasLiveSource);
    if (remaining && !validRecipient(share)) return 'verification required';
    return (
      share.entries.find(({ ended }) => ended === 'moved' || ended === 'deleted')?.ended ??
      'revoked'
    );
  };
  const setEntryEnds = (
    share: Share,
    ids: ReadonlySet<string>,
    reason: NonNullable<Entry['ended']>,
  ) => {
    shares.set(share.id, {
      ...share,
      revision: share.revision + 1,
      entries: share.entries.map((entry) =>
        !entry.ended && (ids.has(entry.id) || (entry.parentId && ids.has(entry.parentId)))
          ? { ...entry, ended: reason }
          : entry,
      ),
    });
  };
  const onRecordsChanged = () => {
    const { records } = recordService.snapshot();
    if (records === observedRecords) return;
    observedRecords = records;
    sources = recordByKey();
    const existingIds = new Set(records.map(({ kind, id }) => kind + '/' + id));
    for (const share of shares.values()) {
      const withdrawnParents = new Map<string, 'moved' | 'deleted'>();
      const ended = share.entries.map((entry): Entry => {
        if (entry.ended || sources.has(recordKey(entry.source))) return entry;
        const reason = existingIds.has(entry.source.kind + '/' + entry.source.id)
          ? 'moved'
          : 'deleted';
        if (!entry.parentId) withdrawnParents.set(entry.id, reason);
        return { ...entry, ended: reason };
      });
      if (ended.some((entry, index) => entry !== share.entries[index])) {
        shares.set(share.id, {
          ...share,
          revision: share.revision + 1,
          entries: ended.map((entry) => {
            const reason = entry.parentId && withdrawnParents.get(entry.parentId);
            return reason && !entry.ended ? { ...entry, ended: reason } : entry;
          }),
        });
      }
    }
    publish();
  };

  const versionsMatch = (target: SharingTarget, entry: Entry) =>
    !target.versions || entry.files.some(({ versionId }) => target.versions?.includes(versionId));
  const impact = (targets: readonly SharingTarget[]) => {
    const affected = [];
    const keys = new Map(targets.map((target) => [recordKey(target), target]));
    for (const share of shares.values()) {
      if (
        share.entries.some((entry) => {
          const target = keys.get(recordKey(entry.source));
          return target && entryActive(share, entry) && versionsMatch(target, entry);
        })
      )
        affected.push({ id: share.id, recipient: share.recipient.name });
    }
    return {
      token: affected
        .map(({ id }) => id)
        .sort()
        .join(','),
      shares: affected,
    };
  };
  const unobserveRecords = recordService.subscribe(onRecordsChanged);
  const unobserveFiles = attachmentService.subscribe(() => {
    if (shares.size) publish();
  });
  const unregisterImpact = observe ? registerSharingImpact(impact) : undefined;
  if (observe) {
    registerSharingAttention(() => [...recipients.values()].some(({ ready }) => !ready));
    registerOwnerSharingClosure(() => {
      shares.clear();
      invitations.clear();
      contacts.clear();
      recipients.clear();
      recipientByEmail.clear();
      receipts.clear();
      publish();
    });
  }

  const acceptedRecipient = (contact: Contact) => {
    for (const invitation of invitations.values()) {
      if (
        invitation.contactId === contact.id &&
        invitation.email === emailKey(contact.email) &&
        invitation.state === 'accepted'
      )
        return recipients.get(invitation.recipientId);
    }
  };
  const invitationFor = (contact: Contact) =>
    [...invitations.values()]
      .reverse()
      .find(
        (invite) => invite.contactId === contact.id && invite.email === emailKey(contact.email),
      );
  const managedContactShares = (id: string) =>
    [...shares.values()].filter(
      (share) => share.contactId === id && unexpired(share) && share.entries.some(hasLiveSource),
    );
  const contactRemoval = (contact: Contact) => {
    const pending = [...invitations.values()].filter(
      (invite) => invite.contactId === contact.id && invitationState(invite) === 'pending',
    );
    const affected = managedContactShares(contact.id);
    return {
      pending,
      affected,
      token: [
        contact.revision,
        ...pending.map(({ id }) => id),
        ...affected.map(({ id, revision }) => id + '/' + revision),
      ].join('|'),
    };
  };

  const execute = <T extends { id: string }>(
    name: string,
    operation: string,
    signature: string,
    run: () => Result<T>,
    resolve: (id: string) => T | undefined,
  ): Result<T> => {
    const key = name + '/' + operation;
    const receipt = receipts.get(key);
    if (receipt) {
      if (receipt.signature !== signature) return fail('conflict');
      const result = resolve(receipt.id);
      return result ? ok(result) : fail('unavailable');
    }
    const result = run();
    if (result.ok) {
      if (receipts.size >= limit * 2) {
        const first = receipts.keys().next().value;
        if (first) receipts.delete(first);
      }
      receipts.set(key, { signature, id: result.value.id });
    }
    return result;
  };

  const listContacts = (actor?: Actor): ContactView[] => {
    if (!scopeIsOwner(actor)) return [];
    return [...contacts.values()].map((contact) => {
      const invitation = invitationFor(contact);
      return {
        ...contact,
        ...(invitation
          ? { invitation: { ...invitation, state: invitationState(invitation) } }
          : {}),
        recipient: acceptedRecipient(contact),
      };
    });
  };
  const saveContact = (
    actor: Actor | undefined,
    input: ContactInput,
    expected?: Pick<Contact, 'id' | 'revision'>,
  ): Result<Contact> => {
    if (!scopeIsOwner(actor)) return fail('unavailable');
    const previous = expected && contacts.get(expected.id);
    if (expected && previous?.revision !== expected.revision) return fail('conflict');
    const name = input.name.trim();
    const email = emailKey(input.email);
    const relationship = input.relationship.trim();
    if (
      !name ||
      name.length > 100 ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      relationship.length > 60
    )
      return fail('invalid');
    if (
      [...contacts.values()].some(
        (contact) => contact.email === email && contact.id !== previous?.id,
      )
    )
      return fail('duplicate');
    if (!previous && contacts.size >= limit) return fail('capacity');
    const contact = {
      id: previous?.id ?? crypto.randomUUID(),
      name,
      email,
      relationship,
      revision: (previous?.revision ?? 0) + 1,
    };
    if (previous && previous.email !== email) {
      for (const invite of invitations.values()) {
        if (invite.contactId === previous.id && invitationState(invite) === 'pending')
          invitations.set(invite.id, { ...invite, state: 'cancelled' });
      }
    }
    contacts.set(contact.id, contact);
    publish();
    return ok(contact);
  };
  const removeContact = (
    actor: Actor | undefined,
    id: string,
    token: string,
    choice: 'revoke' | 'retain',
  ): Result<undefined> => {
    const contact = scopeIsOwner(actor) && contacts.get(id);
    if (!contact) return fail('unavailable');
    const { pending, affected, token: current } = contactRemoval(contact);
    if (current !== token) return fail('conflict');
    for (const invite of pending) invitations.set(invite.id, { ...invite, state: 'cancelled' });
    if (choice === 'revoke') {
      for (const share of affected)
        setEntryEnds(share, new Set(share.entries.map(({ id }) => id)), 'revoked');
    }
    contacts.delete(id);
    publish();
    return ok(undefined);
  };
  const invite = (
    actor: Actor | undefined,
    contactId: string,
    operation: string,
    resend?: string,
    expectedRevision?: number,
  ): Result<Invitation> => {
    if (!scopeIsOwner(actor) || !actor) return fail('unavailable');
    const contact = contacts.get(contactId);
    if (!contact) return fail('unavailable');
    if (expectedRevision !== undefined && contact.revision !== expectedRevision)
      return fail('conflict');
    return execute(
      'invite',
      operation,
      contactId + '|' + (resend ?? ''),
      () => {
        const previous = invitationFor(contact);
        const pending = previous && invitationState(previous) === 'pending' ? previous : undefined;
        if (resend && pending?.id !== resend) return fail('conflict');
        if (!resend && (pending || acceptedRecipient(contact))) return fail('duplicate');
        if (invitations.size >= limit) return fail('capacity');
        if (pending) invitations.set(pending.id, { ...pending, state: 'cancelled' });
        const recipientId = recipientByEmail.get(contact.email) ?? crypto.randomUUID();
        recipientByEmail.set(contact.email, recipientId);
        const value: Invitation = {
          id: crypto.randomUUID(),
          contactId,
          recipientId,
          email: contact.email,
          sender: actor.profile.name,
          expiresAt: now() + week,
          state: 'pending',
        };
        invitations.set(value.id, value);
        publish();
        return ok(value);
      },
      (id) => invitations.get(id),
    );
  };
  const cancelInvitation = (actor: Actor | undefined, id: string): Result<undefined> => {
    const found = scopeIsOwner(actor) && invitations.get(id);
    if (!found || invitationState(found) !== 'pending') return fail('unavailable');
    invitations.set(id, { ...found, state: 'cancelled' });
    publish();
    return ok(undefined);
  };
  const respond = (actor: Actor | undefined, id: string, accept: boolean): Result<undefined> => {
    const invite = invitations.get(id);
    if (!actor || actor.signal.aborted || !invite || actor.id !== invite.recipientId)
      return fail('unavailable');
    if (accept && invite.state === 'accepted') return ok(undefined);
    if (invitationState(invite) !== 'pending') return fail('unavailable');
    const contact = contacts.get(invite.contactId);
    if (!contact || contact.email !== invite.email) return fail('unavailable');
    if (accept && !recipients.has(actor.id))
      recipients.set(actor.id, {
        id: actor.id,
        profile: { ...actor.profile },
        ready: true,
        generation: 1,
      });
    invitations.set(id, { ...invite, state: accept ? 'accepted' : 'declined' });
    publish();
    return ok(undefined);
  };

  const toPublic = (
    share: Pick<Share, 'id' | 'sender' | 'expiresAt'>,
    entry: Entry,
    members: readonly Entry[],
    files: readonly SharedFile[],
  ): SharedRecord => {
    const { kind, title, category, fields } = entry.snapshot;
    return {
      id: entry.id,
      shareId: share.id,
      sender: share.sender,
      ...(share.expiresAt !== undefined ? { expiresAt: share.expiresAt } : {}),
      snapshot: { kind, title, ...(category ? { category } : {}), fields },
      files,
      members: members.map(({ id, snapshot }) => ({
        id,
        title: snapshot.title,
        kind: snapshot.kind,
      })),
    };
  };
  const publicFile = ({ id, label, number, format, size }: SharedFile): SharedFile => ({
    id,
    label,
    number,
    format,
    size,
  });

  const previousScope = (draft: Draft, recipientId: string) => {
    if (!draft.update) return;
    const previous = shares.get(draft.update.shareId);
    const entry = previous?.entries.find(
      ({ id, parentId }) => id === draft.update?.entryId && !parentId,
    );
    if (
      !previous ||
      !entry ||
      previous.contactId !== draft.contactId ||
      previous.recipientId !== recipientId ||
      !unexpired(previous) ||
      !hasLiveSource(entry)
    )
      return;
    const entries = [
      entry,
      ...previous.entries.filter(
        (candidate) => candidate.parentId === entry.id && hasLiveSource(candidate),
      ),
    ];
    return { previous, entry, entries };
  };
  const resolveDraft = (actor: Actor | undefined, draft: Draft) => {
    if (!actor || !scopeIsOwner(actor)) return fail('unavailable');
    const contact = contacts.get(draft.contactId);
    const recipient = contact && acceptedRecipient(contact);
    if (!recipient?.ready) return fail('verification');
    if (
      !draft.selections.length ||
      draft.selections.length > maximumEntries ||
      draft.selections.reduce((n, entry) => n + entry.files.length, 0) > maximumFiles ||
      (draft.expiresAt !== undefined &&
        (!Number.isFinite(draft.expiresAt) || draft.expiresAt <= now()))
    )
      return fail('invalid');
    const update = previousScope(draft, recipient.id);
    if (draft.update) {
      if (
        !update ||
        (update.previous.expiresAt !== undefined &&
          (draft.expiresAt === undefined || draft.expiresAt > update.previous.expiresAt))
      )
        return fail('conflict');
      const allowed = new Set(update.entries.map(({ selection }) => selectionKey(selection)));
      if (draft.selections.some((selection) => !allowed.has(selectionKey(selection))))
        return fail('invalid');
    }
    const scope = attachmentService.open(AbortSignal.any([actor.signal]));
    const topPackets = new Map<string, Entry>();
    const keys = new Set<string>();
    const entries: Entry[] = [];
    const sorted = [...draft.selections].sort((a, b) => Number(!!a.packet) - Number(!!b.packet));
    for (const selection of sorted) {
      const record = sources.get(recordKey(selection.source));
      const key = selectionKey(selection);
      if (!record || !vaultService.hasVault(selection.source.vaultId) || keys.has(key))
        return fail('unavailable');
      if (
        (record.kind === 'instruction' || record.kind === 'emergency-packet') &&
        !selection.reviewed
      )
        return fail('review');
      const parent = selection.packet && topPackets.get(selection.packet);
      if (selection.packet) {
        if (!parent || record.kind === 'emergency-packet') return fail('invalid');
        const packet = sources.get(recordKey(parent.source));
        if (
          packet?.kind !== 'emergency-packet' ||
          !packet.members.some(
            (member) => !member.unavailable && recordKey(member.ref) === recordKey(record),
          )
        )
          return fail('unavailable');
      }
      const files = selectedFiles(record, selection, scope);
      if (!files.ok) return files;
      const entry: Entry = {
        id: crypto.randomUUID(),
        source: toRecordRef(selection.source),
        snapshot: snapshots.read(record, selection),
        selection: {
          ...selection,
          source: toRecordRef(selection.source),
          files: selection.files.map(({ attachmentId, versionId }) => ({
            attachmentId,
            versionId,
          })),
        },
        files: files.value,
        ...(parent ? { parentId: parent.id } : {}),
      };
      if (record.kind === 'emergency-packet') topPackets.set(recordKey(record), entry);
      keys.add(key);
      entries.push(entry);
    }
    if (
      topPackets.size &&
      [...topPackets.values()].some(({ id }) => !entries.some(({ parentId }) => parentId === id))
    )
      return fail('invalid');
    const base = {
      contactId: draft.contactId,
      recipientId: recipient.id,
      recipient: recipient.profile,
      sender: actor.profile.name,
      recipientGeneration: recipient.generation,
      ...(draft.expiresAt !== undefined ? { expiresAt: draft.expiresAt } : {}),
    };
    const signature = JSON.stringify([
      base,
      update?.previous.id,
      update?.previous.revision,
      draft.update,
      entries.map((entry) => [
        selectionKey(entry.selection),
        entry.snapshot,
        entry.files.map(({ attachmentId, versionId, label, number, format, size }) => [
          attachmentId,
          versionId,
          label,
          number,
          format,
          size,
        ]),
      ]),
    ]);
    return ok({ entries, base, signature, update });
  };

  const liveFile = (entry: Entry, file: Entry['files'][number]) => {
    const source = entry.source;
    return (
      source.kind === 'document' &&
      attachmentService.hasVersion(
        { ...source, kind: 'document' },
        file.attachmentId,
        file.versionId,
      )
    );
  };
  const resolveEntry = (actor: Actor | undefined, shareId: string, entryId: string) => {
    if (!actor || actor.signal.aborted || actor.id === ownerId) return;
    const share = shares.get(shareId);
    if (!share || share.recipientId !== actor.id) return;
    const entry = share.entries.find(({ id }) => id === entryId);
    if (!entry || !entryActive(share, entry)) return;
    return { share, entry };
  };
  const views = (share: Share, entry: Entry) =>
    toPublic(
      share,
      entry,
      share.entries.filter((member) => member.parentId === entry.id && entryActive(share, member)),
      entry.files.filter((file) => liveFile(entry, file)).map(publicFile),
    );

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      scheduleExpiry();
      return () => {
        listeners.delete(listener);
        if (!listeners.size && timer) clearTimeout(timer);
      };
    },
    snapshot: () => revision,
    refresh: publish,
    dispose: () => {
      unobserveRecords();
      unobserveFiles();
      unregisterImpact?.();
      listeners.clear();
      if (timer) clearTimeout(timer);
    },
    listContacts,
    saveContact,
    removeContact,
    previewRemoval: (actor: Actor | undefined, id: string) => {
      const contact = scopeIsOwner(actor) && contacts.get(id);
      if (contact) return contactRemoval(contact);
    },
    invite,
    cancelInvitation,
    respond,
    landing: (id: string) => {
      const invite = invitations.get(id);
      if (invite) return { sender: invite.sender, status: invitationState(invite) };
    },
    isIntendedRecipient: (actor: Actor | undefined, id: string) =>
      Boolean(actor && !actor.signal.aborted && invitations.get(id)?.recipientId === actor.id),
    demoAccount: (email: string) => {
      const address = emailKey(email);
      const id = recipientByEmail.get(address);
      if (!id) return;
      const recipient = recipients.get(id);
      if (recipient) return { id, profile: { ...recipient.profile } };
      const invite = [...invitations.values()].find(
        (entry) => entry.recipientId === id && invitationState(entry) === 'pending',
      );
      if (invite)
        return {
          id,
          profile: { name: sampleNames.get(address) ?? 'Demo recipient', email: address },
        };
    },
    setReadiness: (actor: Actor | undefined, id: string, ready: boolean) => {
      const recipient = scopeIsOwner(actor) && recipients.get(id);
      if (!recipient || recipient.ready === ready) return;
      recipients.set(id, { ...recipient, ready, generation: recipient.generation + 1 });
      publish();
    },
    preview: (actor: Actor | undefined, draft: Draft): Result<Preview> => {
      const result = resolveDraft(actor, draft);
      if (!result.ok) return result;
      const { entries, base, signature, update } = result.value;
      const preview: Preview = {
        recipient: base.recipient,
        ...(base.expiresAt !== undefined ? { expiresAt: base.expiresAt } : {}),
        records: entries.map((entry) =>
          toPublic(
            { ...base, id: '' },
            entry,
            entries.filter(({ parentId }) => parentId === entry.id),
            entry.files.map(publicFile),
          ),
        ),
        ...(update
          ? {
              previous: update.entries.map((entry) => ({
                id: entry.id,
                title: entry.snapshot.title,
                files: entry.files.map(publicFile),
              })),
            }
          : {}),
      };
      reviews.set(preview, signature);
      return ok(preview);
    },
    issue: (
      actor: Actor | undefined,
      draft: Draft,
      preview: Preview,
      operation: string,
    ): Result<Share> => {
      if (!scopeIsOwner(actor)) return fail('unavailable');
      const expected = reviews.get(preview);
      if (!expected) return fail('conflict');
      return execute(
        'share',
        operation,
        JSON.stringify([draft, expected]),
        () => {
          const checked = resolveDraft(actor, draft);
          if (!checked.ok) return checked;
          const { signature, base, entries, update } = checked.value;
          if (signature !== expected) return fail('conflict');
          if (shares.size >= limit) return fail('capacity');
          const share: Share = {
            ...base,
            id: crypto.randomUUID(),
            issuedAt: now(),
            revision: 0,
            entries,
          };
          shares.set(share.id, share);
          if (draft.update?.mode === 'replace' && update)
            setEntryEnds(update.previous, new Set(update.entries.map(({ id }) => id)), 'revoked');
          publish();
          return ok(share);
        },
        (id) => shares.get(id),
      );
    },
    outgoing: (actor?: Actor) =>
      scopeIsOwner(actor)
        ? [...shares.values()].reverse().map((share) => ({
            share,
            status: status(share),
            entries: share.entries.map((entry) => {
              const current = sources.get(recordKey(entry.source));
              return {
                entry,
                active: entryActive(share, entry),
                changed: Boolean(
                  current && snapshots.revisionOf(current) !== entry.snapshot.revision,
                ),
                availableFiles: entry.files.filter((file) => liveFile(entry, file)).length,
              };
            }),
          }))
        : [],
    revoke: (actor: Actor | undefined, id: string, expectedRevision: number): Result<undefined> => {
      const share = scopeIsOwner(actor) && shares.get(id);
      if (!share || !unexpired(share)) return fail('unavailable');
      if (share.revision !== expectedRevision) return fail('conflict');
      setEntryEnds(share, new Set(share.entries.map(({ id }) => id)), 'revoked');
      publish();
      return ok(undefined);
    },
    updateSelection: (actor: Actor | undefined, shareId: string, entryId: string) => {
      const share = scopeIsOwner(actor) && shares.get(shareId);
      if (!share) return;
      const update = { shareId, entryId, mode: 'replace' } as const;
      const draft = { contactId: share.contactId, selections: [], update };
      const scope = previousScope(draft, share.recipientId);
      if (!scope || !contacts.has(share.contactId)) return;
      return {
        ...draft,
        ...(share.expiresAt !== undefined ? { expiresAt: share.expiresAt } : {}),
        selections: scope.entries.map((entry) => {
          const selection = {
            ...entry.selection,
            files: entry.selection.files.filter(({ versionId }) =>
              entry.files.some((file) => file.versionId === versionId && liveFile(entry, file)),
            ),
          };
          delete selection.reviewed;
          return selection;
        }),
      };
    },
    received: (actor?: Actor) => {
      if (!actor || actor.signal.aborted || actor.id === ownerId)
        return { records: [], unavailable: [] };
      const records: SharedRecord[] = [];
      const unavailable: { id: string; sender: string; status: ShareStatus }[] = [];
      for (const share of [...shares.values()].reverse()) {
        if (share.recipientId !== actor.id) continue;
        const available = share.entries.filter(
          (entry) => !entry.parentId && entryActive(share, entry),
        );
        for (const entry of available) records.push(views(share, entry));
        if (!available.length)
          unavailable.push({ id: share.id, sender: share.sender, status: status(share) });
      }
      return { records, unavailable };
    },
    receivedIndex: (actor?: Actor) => {
      if (!actor || actor.signal.aborted || actor.id === ownerId) return [];
      return [...shares.values()]
        .filter(({ recipientId }) => recipientId === actor.id)
        .flatMap((share) =>
          share.entries
            .filter((entry) => entryActive(share, entry))
            .map(({ id, snapshot }) => ({
              id,
              shareId: share.id,
              sender: share.sender,
              title: snapshot.title,
              kind: snapshot.kind,
              category: snapshot.category ?? '',
            })),
        );
    },
    resolveRecord: (actor: Actor | undefined, shareId: string, entryId: string) => {
      const found = resolveEntry(actor, shareId, entryId);
      if (found) return views(found.share, found.entry);
    },
    readAttachment: (
      actor: Actor | undefined,
      shareId: string,
      entryId: string,
      fileId: string,
    ) => {
      const found = resolveEntry(actor, shareId, entryId);
      const file = found?.entry.files.find(({ id }) => id === fileId);
      if (found && file && liveFile(found.entry, file)) return publicFile(file);
    },
    impact,
  };
};

export const sharingService = createSharingService({ observe: true });
