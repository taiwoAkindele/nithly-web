import {
  ALEX_ACCOUNT_ID,
  CASEY_ACCOUNT_ID,
  directory,
  normaliseEmail,
  type AccountId,
} from '@/accounts/directory';
import { workspaces, type Workspace } from '@/accounts/workspaces';
import { recordKey, toRecordRef, type LifeRecord } from '@/records/model';
import {
  registerAccountSharingClosure,
  registerSharingAttention,
  registerSharingImpact,
  type SharingTarget,
} from './impact';
import {
  fail,
  ok,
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
import { atLimit, countsAgainstIssuer, receiptToEvict } from './safeguards';
import { createSnapshotReader, selectedFiles, selectionKey } from './snapshots';

/**
 * PLACEHOLDER sharing service: the server side of trusted people and selective
 * sharing, for independent accounts (decision of 2026-12-13).
 *
 * It is the only part of the app that reads across accounts, and only inside
 * these operations: each checks the actor's active sign-in, that the actor owns
 * the contact, invitation or share, and that a recipient reads only what was
 * granted to them. Nothing here exposes another account's workspace.
 *
 * Trust is directional. Accepting an invitation connects the two accounts and
 * makes the invitee eligible to receive from the inviter. It adds nothing to
 * the invitee's own trusted people and grants the inviter no access. The
 * invitee may later designate the inviter, and because the accounts are already
 * connected, no second invitation is needed. Eligibility needs:
 * - a contact the owner designated, linked to the recipient's account;
 * - an active connection between the two accounts (it ends only when either
 *   account closes);
 * - the recipient's readiness for this owner (simulated verification).
 * A declined, cancelled or expired invitation connects nothing. Removing a
 * contact ends that one designation, and optionally its shares; the connection
 * stays, so designating the person again needs no new invitation.
 */

const week = 7 * 86_400_000;
const maximumEntries = 50;
const maximumFiles = 200;

type Preview = {
  records: readonly SharedRecord[];
  recipient: Recipient['profile'];
  expiresAt?: number;
  previous?: readonly { id: string; title: string; files: readonly SharedFile[] }[];
};
type Receipt = { signature: string; id: string };
type Readiness = { ready: boolean; generation: number };
type Connection = { since: number; state: 'active' | 'ended' };
type Sources = {
  workspace: Workspace;
  observed: readonly LifeRecord[];
  byKey: ReadonlyMap<string, LifeRecord>;
};

/** One key per pair of accounts, the same whichever side asks. */
const pairKey = (a: AccountId, b: AccountId) => (a < b ? a + '|' + b : b + '|' + a);
/** One key per direction: the owner sharing with the recipient. */
const directedKey = (owner: AccountId, recipient: AccountId) => owner + '>' + recipient;

export const createSharingService = ({
  now = Date.now,
  observe = false,
  seed = false,
}: { now?: () => number; observe?: boolean; seed?: boolean } = {}) => {
  const contacts = new Map<string, Contact>();
  const invitations = new Map<string, Invitation>();
  const connections = new Map<string, Connection>();
  const readiness = new Map<string, Readiness>();
  const shares = new Map<string, Share>();
  const receipts = new Map<string, Receipt>();
  const reviews = new WeakMap<Preview, string>();
  const snapshots = createSnapshotReader();
  const listeners = new Set<() => void>();
  const sourceCache = new Map<AccountId, Sources>();
  const unobserve = new Map<Workspace, () => void>();
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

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

  /* -------------------------------------------------------------- */
  /* Actors and accounts                                             */
  /* -------------------------------------------------------------- */

  /** The actor's sign-in is still active: nothing else is trusted from the client. */
  const valid = (actor: Actor | undefined): actor is Actor =>
    Boolean(actor && !actor.signal.aborted && directory.sessionActive(actor.id, actor.sessionId));

  const connected = (a: AccountId, b: AccountId) =>
    a !== b &&
    connections.get(pairKey(a, b))?.state === 'active' &&
    directory.isActive(a) &&
    directory.isActive(b);

  const connect = (a: AccountId, b: AccountId) => {
    const key = pairKey(a, b);
    if (connections.get(key)?.state !== 'active') {
      connections.set(key, { since: now(), state: 'active' });
    }
  };

  const readinessFor = (owner: AccountId, recipient: AccountId) => {
    const key = directedKey(owner, recipient);
    let found = readiness.get(key);
    if (!found) {
      found = { ready: true, generation: 1 };
      readiness.set(key, found);
    }
    return found;
  };

  /** The account a contact may share with now, if any. */
  const linkedAccount = (contact: Contact) =>
    contact.accountId && connected(contact.ownerId, contact.accountId)
      ? contact.accountId
      : undefined;

  const recipientOf = (contact: Contact): Recipient | undefined => {
    const accountId = linkedAccount(contact);
    const profile = accountId && directory.profile(accountId);
    if (!accountId || !profile) return;
    return { id: accountId, profile, ...readinessFor(contact.ownerId, accountId) };
  };

  /** An address already connected to the owner links straight away, without a new invitation. */
  const accountToLink = (owner: AccountId, email: string) => {
    const accountId = directory.accountForEmail(email);
    return accountId && connected(owner, accountId) ? accountId : undefined;
  };

  /* -------------------------------------------------------------- */
  /* Sources: the issuing account's own workspace                    */
  /* -------------------------------------------------------------- */

  const recordMap = (records: readonly LifeRecord[]) =>
    new Map(records.map((record) => [recordKey(record), record]));

  const watch = (workspace: Workspace) => {
    if (unobserve.has(workspace)) return;
    const offRecords = workspace.records.subscribe(() => onRecordsChanged(workspace));
    const offFiles = workspace.attachments.subscribe(() => {
      if ([...shares.values()].some(({ issuerId }) => issuerId === workspace.accountId)) publish();
    });
    unobserve.set(workspace, () => {
      offRecords();
      offFiles();
    });
  };

  /** The issuer's current records, read only for its own shares. */
  const sourcesOf = (accountId: AccountId): Sources | undefined => {
    const workspace = workspaces.of(accountId);
    if (!workspace) {
      sourceCache.delete(accountId);
      return;
    }
    let cached = sourceCache.get(accountId);
    const { records } = workspace.records.snapshot();
    if (!cached || cached.workspace !== workspace || cached.observed !== records) {
      if (cached && cached.workspace !== workspace) {
        // The account's workspace was replaced (tests reset it): stop watching the old one.
        unobserve.get(cached.workspace)?.();
        unobserve.delete(cached.workspace);
      }
      watch(workspace);
      cached = { workspace, observed: records, byKey: recordMap(records) };
      sourceCache.set(accountId, cached);
    }
    return cached;
  };

  const invitationState = (invite: Invitation) =>
    invite.state === 'pending' && invite.expiresAt <= now() ? ('expired' as const) : invite.state;
  const validRecipient = (share: Share) => {
    if (!connected(share.issuerId, share.recipientId)) return false;
    const current = readinessFor(share.issuerId, share.recipientId);
    return current.ready && current.generation === share.recipientGeneration;
  };
  const unexpired = (share: Share) => share.expiresAt === undefined || share.expiresAt > now();
  const hasLiveSource = (share: Share, entry: Entry) => {
    if (entry.ended) return false;
    const sources = sourcesOf(share.issuerId);
    return Boolean(
      sources?.workspace.vaults.hasVault(entry.source.vaultId) &&
      sources.byKey.has(recordKey(entry.source)),
    );
  };
  const entryActive = (share: Share, entry: Entry) => {
    if (!unexpired(share) || !validRecipient(share) || !hasLiveSource(share, entry)) return false;
    const parent = entry.parentId && share.entries.find(({ id }) => id === entry.parentId);
    return !entry.parentId || Boolean(parent && hasLiveSource(share, parent));
  };
  const status = (share: Share): ShareStatus => {
    const active = share.entries.filter((entry) => entryActive(share, entry)).length;
    if (active) return active === share.entries.length ? 'active' : 'partial';
    if (!unexpired(share)) return 'expired';
    const remaining = share.entries.find((entry) => hasLiveSource(share, entry));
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
  const endShare = (share: Share) =>
    setEntryEnds(share, new Set(share.entries.map(({ id }) => id)), 'revoked');

  /** A record moved or deleted in the issuer's workspace ends the entries that came from it. */
  function onRecordsChanged(workspace: Workspace) {
    const accountId = workspace.accountId;
    const sources = sourcesOf(accountId);
    if (!sources || sources.workspace !== workspace) return;
    const existingIds = new Set(sources.observed.map(({ kind, id }) => kind + '/' + id));
    for (const share of shares.values()) {
      if (share.issuerId !== accountId) continue;
      const withdrawnParents = new Map<string, 'moved' | 'deleted'>();
      const ended = share.entries.map((entry): Entry => {
        if (entry.ended || sources.byKey.has(recordKey(entry.source))) return entry;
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
  }

  /* -------------------------------------------------------------- */
  /* Impact, attention and closure: scoped to one account            */
  /* -------------------------------------------------------------- */

  const versionsMatch = (target: SharingTarget, entry: Entry) =>
    !target.versions || entry.files.some(({ versionId }) => target.versions?.includes(versionId));
  /** The shares this account issued that a change to these targets would affect. */
  const impact = (accountId: AccountId, targets: readonly SharingTarget[]) => {
    const affected = [];
    const keys = new Map(targets.map((target) => [recordKey(target), target]));
    for (const share of shares.values()) {
      if (share.issuerId !== accountId) continue;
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

  const pendingInvitationsFor = (accountId: AccountId) => {
    const email = directory.profile(accountId)?.email;
    if (!email) return [];
    const address = normaliseEmail(email);
    return [...invitations.values()].filter(
      (invite) =>
        invite.email === address &&
        invite.ownerId !== accountId &&
        invitationState(invite) === 'pending',
    );
  };

  const attention = (accountId: AccountId) =>
    [...contacts.values()].some((contact) => {
      if (contact.ownerId !== accountId) return false;
      const recipient = recipientOf(contact);
      return Boolean(recipient && !recipient.ready);
    }) || pendingInvitationsFor(accountId).length > 0;

  /**
   * Closes one account's sharing: what it issued ends, what it received is
   * gone, its contacts and invitations are deleted, its connections end, and
   * other accounts' designations of it are unlinked.
   */
  const closeAccount = (accountId: AccountId) => {
    for (const share of [...shares.values()]) {
      if (share.recipientId === accountId) shares.delete(share.id);
      else if (share.issuerId === accountId) endShare(share);
    }
    for (const invite of invitations.values()) {
      if (invite.ownerId === accountId && invite.state === 'pending') {
        invitations.set(invite.id, { ...invite, state: 'cancelled' });
      }
    }
    for (const contact of [...contacts.values()]) {
      if (contact.ownerId === accountId) {
        contacts.delete(contact.id);
      } else if (contact.accountId === accountId) {
        const unlinked = { ...contact };
        delete unlinked.accountId;
        contacts.set(contact.id, unlinked);
      }
    }
    for (const [key, connection] of connections) {
      if (key.split('|').includes(accountId))
        connections.set(key, { ...connection, state: 'ended' });
    }
    for (const key of [...readiness.keys()]) {
      if (key.split('>').includes(accountId)) readiness.delete(key);
    }
    sourceCache.delete(accountId);
    publish();
  };

  const unregisterImpact = observe ? registerSharingImpact(impact) : undefined;
  if (observe) {
    registerSharingAttention(attention);
    registerAccountSharingClosure(closeAccount);
  }

  /* -------------------------------------------------------------- */
  /* Contacts and invitations                                        */
  /* -------------------------------------------------------------- */

  const ownedContact = (actor: Actor, id: string) => {
    const contact = contacts.get(id);
    return contact?.ownerId === actor.id ? contact : undefined;
  };
  const invitationFor = (contact: Contact) =>
    [...invitations.values()]
      .reverse()
      .find(
        (invite) =>
          invite.contactId === contact.id && invite.email === normaliseEmail(contact.email),
      );
  const managedContactShares = (contact: Contact) =>
    [...shares.values()].filter(
      (share) =>
        share.issuerId === contact.ownerId &&
        share.contactId === contact.id &&
        unexpired(share) &&
        share.entries.some((entry) => hasLiveSource(share, entry)),
    );
  const contactRemoval = (contact: Contact) => {
    const pending = [...invitations.values()].filter(
      (invite) => invite.contactId === contact.id && invitationState(invite) === 'pending',
    );
    const affected = managedContactShares(contact);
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
    accountId: AccountId,
    name: string,
    operation: string,
    signature: string,
    run: () => Result<T>,
    resolve: (id: string) => T | undefined,
  ): Result<T> => {
    // Receipts are per account: one account can never replay another's operation.
    const key = accountId + '/' + name + '/' + operation;
    const receipt = receipts.get(key);
    if (receipt) {
      if (receipt.signature !== signature) return fail('conflict');
      const result = resolve(receipt.id);
      return result ? ok(result) : fail('unavailable');
    }
    const result = run();
    if (result.ok) {
      const evict = receiptToEvict(receipts.keys(), accountId);
      if (evict) receipts.delete(evict);
      receipts.set(key, { signature, id: result.value.id });
    }
    return result;
  };

  const listContacts = (actor?: Actor): ContactView[] => {
    if (!valid(actor)) return [];
    return [...contacts.values()]
      .filter((contact) => contact.ownerId === actor.id)
      .map((contact) => {
        const invitation = invitationFor(contact);
        return {
          ...contact,
          ...(invitation
            ? { invitation: { ...invitation, state: invitationState(invitation) } }
            : {}),
          recipient: recipientOf(contact),
        };
      });
  };
  const saveContact = (
    actor: Actor | undefined,
    input: ContactInput,
    expected?: Pick<Contact, 'id' | 'revision'>,
  ): Result<Contact> => {
    if (!valid(actor)) return fail('unavailable');
    const previous = expected && ownedContact(actor, expected.id);
    if (expected && previous?.revision !== expected.revision) return fail('conflict');
    const name = input.name.trim();
    const email = normaliseEmail(input.email);
    const relationship = input.relationship.trim();
    const ownEmail = normaliseEmail(directory.profile(actor.id)?.email ?? '');
    if (
      !name ||
      name.length > 100 ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      relationship.length > 60 ||
      // You can't designate yourself.
      email === ownEmail
    )
      return fail('invalid');
    const owned = [...contacts.values()].filter((contact) => contact.ownerId === actor.id);
    if (owned.some((contact) => contact.email === email && contact.id !== previous?.id))
      return fail('duplicate');
    if (!previous && atLimit(owned, () => true)) return fail('capacity');
    const sameEmail = previous?.email === email;
    const accountId = sameEmail ? previous.accountId : accountToLink(actor.id, email);
    const contact: Contact = {
      id: previous?.id ?? crypto.randomUUID(),
      ownerId: actor.id,
      name,
      email,
      relationship,
      revision: (previous?.revision ?? 0) + 1,
      ...(accountId ? { accountId } : {}),
    };
    if (previous && !sameEmail) {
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
    const contact = valid(actor) ? ownedContact(actor, id) : undefined;
    if (!contact) return fail('unavailable');
    const { pending, affected, token: current } = contactRemoval(contact);
    if (current !== token) return fail('conflict');
    for (const invite of pending) invitations.set(invite.id, { ...invite, state: 'cancelled' });
    if (choice === 'revoke') {
      for (const share of affected) endShare(share);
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
    if (!valid(actor)) return fail('unavailable');
    const contact = ownedContact(actor, contactId);
    if (!contact) return fail('unavailable');
    if (expectedRevision !== undefined && contact.revision !== expectedRevision)
      return fail('conflict');
    return execute(
      actor.id,
      'invite',
      operation,
      contactId + '|' + (resend ?? ''),
      () => {
        const previous = invitationFor(contact);
        const pending = previous && invitationState(previous) === 'pending' ? previous : undefined;
        if (resend && pending?.id !== resend) return fail('conflict');
        if (!resend && (pending || recipientOf(contact))) return fail('duplicate');
        const outstanding = (invite: Invitation) =>
          invite.ownerId === actor.id &&
          invite.id !== pending?.id &&
          invitationState(invite) === 'pending';
        if (atLimit(invitations.values(), outstanding)) return fail('capacity');
        if (pending) invitations.set(pending.id, { ...pending, state: 'cancelled' });
        const value: Invitation = {
          id: crypto.randomUUID(),
          contactId,
          ownerId: actor.id,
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
    const found = valid(actor) ? invitations.get(id) : undefined;
    if (!found || found.ownerId !== actor?.id || invitationState(found) !== 'pending')
      return fail('unavailable');
    invitations.set(id, { ...found, state: 'cancelled' });
    publish();
    return ok(undefined);
  };
  /**
   * Whether this account may answer the invitation: its verified email is the
   * one invited. A wrong account learns nothing about who was invited.
   */
  const intendedFor = (actor: Actor, invite: Invitation) => {
    const email = directory.profile(actor.id)?.email;
    return (
      Boolean(email) && invite.ownerId !== actor.id && normaliseEmail(email ?? '') === invite.email
    );
  };
  const respond = (actor: Actor | undefined, id: string, accept: boolean): Result<undefined> => {
    const found = invitations.get(id);
    if (!valid(actor) || !found || !intendedFor(actor, found)) return fail('unavailable');
    if (accept && found.state === 'accepted') return ok(undefined);
    if (invitationState(found) !== 'pending') return fail('unavailable');
    const contact = contacts.get(found.contactId);
    if (
      !contact ||
      contact.ownerId !== found.ownerId ||
      contact.email !== found.email ||
      !directory.isActive(found.ownerId)
    )
      return fail('unavailable');
    if (accept) {
      connect(found.ownerId, actor.id);
      readinessFor(found.ownerId, actor.id);
      // Linking is not an edit by the owner: an edit already open stays valid.
      contacts.set(contact.id, { ...contact, accountId: actor.id });
    }
    invitations.set(id, { ...found, state: accept ? 'accepted' : 'declined' });
    // The invitee's own activity. It names nobody and carries no invitation ID.
    directory.record(actor.id, accept ? 'Invitation accepted' : 'Invitation declined');
    publish();
    return ok(undefined);
  };

  /* -------------------------------------------------------------- */
  /* Shares                                                          */
  /* -------------------------------------------------------------- */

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

  const previousScope = (issuerId: AccountId, draft: Draft, recipientId: AccountId) => {
    if (!draft.update) return;
    const previous = shares.get(draft.update.shareId);
    const entry = previous?.entries.find(
      ({ id, parentId }) => id === draft.update?.entryId && !parentId,
    );
    if (
      !previous ||
      !entry ||
      previous.issuerId !== issuerId ||
      previous.contactId !== draft.contactId ||
      previous.recipientId !== recipientId ||
      !unexpired(previous) ||
      !hasLiveSource(previous, entry)
    )
      return;
    const entries = [
      entry,
      ...previous.entries.filter(
        (candidate) => candidate.parentId === entry.id && hasLiveSource(previous, candidate),
      ),
    ];
    return { previous, entry, entries };
  };
  const resolveDraft = (actor: Actor | undefined, draft: Draft) => {
    if (!valid(actor)) return fail('unavailable');
    const sources = sourcesOf(actor.id);
    if (!sources) return fail('unavailable');
    const contact = ownedContact(actor, draft.contactId);
    const recipient = contact && recipientOf(contact);
    if (!recipient?.ready) return fail('verification');
    if (
      !draft.selections.length ||
      draft.selections.length > maximumEntries ||
      draft.selections.reduce((n, entry) => n + entry.files.length, 0) > maximumFiles ||
      (draft.expiresAt !== undefined &&
        (!Number.isFinite(draft.expiresAt) || draft.expiresAt <= now()))
    )
      return fail('invalid');
    const update = previousScope(actor.id, draft, recipient.id);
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
    const { workspace, byKey } = sources;
    const scope = workspace.attachments.open(AbortSignal.any([actor.signal]));
    const topPackets = new Map<string, Entry>();
    const keys = new Set<string>();
    const entries: Entry[] = [];
    const sorted = [...draft.selections].sort((a, b) => Number(!!a.packet) - Number(!!b.packet));
    for (const selection of sorted) {
      const record = byKey.get(recordKey(selection.source));
      const key = selectionKey(selection);
      if (!record || !workspace.vaults.hasVault(selection.source.vaultId) || keys.has(key))
        return fail('unavailable');
      if (
        (record.kind === 'instruction' || record.kind === 'emergency-packet') &&
        !selection.reviewed
      )
        return fail('review');
      const parent = selection.packet && topPackets.get(selection.packet);
      if (selection.packet) {
        if (!parent || record.kind === 'emergency-packet') return fail('invalid');
        const packet = byKey.get(recordKey(parent.source));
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
      issuerId: actor.id,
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

  const liveFile = (share: Share, entry: Entry, file: Entry['files'][number]) => {
    const source = entry.source;
    if (source.kind !== 'document') return false;
    const workspace = sourcesOf(share.issuerId)?.workspace;
    return Boolean(
      workspace?.attachments.hasVersion(
        { ...source, kind: 'document' },
        file.attachmentId,
        file.versionId,
      ),
    );
  };
  /** A recipient reads one entry, only from a share granted to their own account. */
  const resolveEntry = (actor: Actor | undefined, shareId: string, entryId: string) => {
    if (!valid(actor)) return;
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
      entry.files.filter((file) => liveFile(share, entry, file)).map(publicFile),
    );

  const preview = (actor: Actor | undefined, draft: Draft): Result<Preview> => {
    const result = resolveDraft(actor, draft);
    if (!result.ok) return result;
    const { entries, base, signature, update } = result.value;
    const value: Preview = {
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
    reviews.set(value, signature);
    return ok(value);
  };

  const issue = (
    actor: Actor | undefined,
    draft: Draft,
    reviewed: Preview,
    operation: string,
  ): Result<Share> => {
    if (!valid(actor)) return fail('unavailable');
    const expected = reviews.get(reviewed);
    if (!expected) return fail('conflict');
    return execute(
      actor.id,
      'share',
      operation,
      JSON.stringify([draft, expected]),
      () => {
        const checked = resolveDraft(actor, draft);
        if (!checked.ok) return checked;
        const { signature, base, entries, update } = checked.value;
        if (signature !== expected) return fail('conflict');
        const issued = (share: Share) =>
          share.issuerId === actor.id && countsAgainstIssuer(status(share));
        if (atLimit(shares.values(), issued)) return fail('capacity');
        const share: Share = {
          ...base,
          id: crypto.randomUUID(),
          issuedAt: now(),
          revision: 0,
          entries,
        };
        shares.set(share.id, share);
        if (draft.update?.mode === 'replace' && update) {
          setEntryEnds(update.previous, new Set(update.entries.map(({ id }) => id)), 'revoked');
        }
        publish();
        return ok(share);
      },
      (id) => {
        const share = shares.get(id);
        return share?.issuerId === actor.id ? share : undefined;
      },
    );
  };

  /* -------------------------------------------------------------- */
  /* Demo seed: Alex and Casey, each sharing with the other          */
  /* -------------------------------------------------------------- */

  const seedDemo = () => {
    const alexProfile = directory.profile(ALEX_ACCOUNT_ID);
    const caseyProfile = directory.profile(CASEY_ACCOUNT_ID);
    const alex = workspaces.of(ALEX_ACCOUNT_ID);
    const casey = workspaces.of(CASEY_ACCOUNT_ID);
    if (!alexProfile || !caseyProfile || !alex || !casey) return;

    // Alex designated Casey and sent an invitation, which Casey accepted.
    const alexContact: Contact = {
      id: crypto.randomUUID(),
      ownerId: ALEX_ACCOUNT_ID,
      name: caseyProfile.name,
      email: caseyProfile.email,
      relationship: 'Sibling',
      revision: 2,
      accountId: CASEY_ACCOUNT_ID,
    };
    contacts.set(alexContact.id, alexContact);
    const accepted: Invitation = {
      id: crypto.randomUUID(),
      contactId: alexContact.id,
      ownerId: ALEX_ACCOUNT_ID,
      email: caseyProfile.email,
      sender: alexProfile.name,
      expiresAt: now() - 1,
      state: 'accepted',
    };
    invitations.set(accepted.id, accepted);
    connect(ALEX_ACCOUNT_ID, CASEY_ACCOUNT_ID);

    // Later, Casey chose to designate Alex too. No second invitation was needed.
    const caseyContact: Contact = {
      id: crypto.randomUUID(),
      ownerId: CASEY_ACCOUNT_ID,
      name: alexProfile.name,
      email: alexProfile.email,
      relationship: 'Sibling',
      revision: 1,
      accountId: ALEX_ACCOUNT_ID,
    };
    contacts.set(caseyContact.id, caseyContact);

    const shareOne = (
      owner: Actor,
      contact: Contact,
      workspace: Workspace,
      name: string,
      extra: { location?: true } = {},
    ) => {
      const record = workspace.records.snapshot().records.find((item) => item.name === name);
      if (!record) return;
      const draft: Draft = {
        contactId: contact.id,
        selections: [{ source: toRecordRef(record), files: [], ...extra }],
      };
      const reviewed = preview(owner, draft);
      if (reviewed.ok) issue(owner, draft, reviewed.value, crypto.randomUUID());
    };

    // The seed acts through the same checked operations, with sign-ins that end afterwards.
    const signal = new AbortController().signal;
    const alexSession = directory.startSession(ALEX_ACCOUNT_ID);
    const caseySession = directory.startSession(CASEY_ACCOUNT_ID);
    if (alexSession && caseySession) {
      const alexActor = {
        id: ALEX_ACCOUNT_ID,
        sessionId: alexSession,
        profile: alexProfile,
        signal,
      };
      const caseyActor = {
        id: CASEY_ACCOUNT_ID,
        sessionId: caseySession,
        profile: caseyProfile,
        signal,
      };
      shareOne(alexActor, alexContact, alex, 'Household insurance schedule', { location: true });
      shareOne(caseyActor, caseyContact, casey, 'Driving licence');
    }
    if (alexSession) directory.endSession(ALEX_ACCOUNT_ID, alexSession);
    if (caseySession) directory.endSession(CASEY_ACCOUNT_ID, caseySession);
    receipts.clear();
  };

  const clear = () => {
    shares.clear();
    invitations.clear();
    contacts.clear();
    connections.clear();
    readiness.clear();
    receipts.clear();
    sourceCache.clear();
    for (const stop of unobserve.values()) stop();
    unobserve.clear();
  };

  if (seed) seedDemo();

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
      clear();
      unregisterImpact?.();
      listeners.clear();
      if (timer) clearTimeout(timer);
    },
    /** For tests only: forgets everything, and optionally loads the demo seed again. */
    reset: (options: { seed?: boolean } = {}) => {
      clear();
      if (options.seed) seedDemo();
      publish();
    },
    listContacts,
    saveContact,
    removeContact,
    previewRemoval: (actor: Actor | undefined, id: string) => {
      const contact = valid(actor) ? ownedContact(actor, id) : undefined;
      if (contact) return contactRemoval(contact);
    },
    invite,
    cancelInvitation,
    respond,
    /** What anyone holding the invitation link sees: who sent it and whether it is still open. */
    landing: (id: string) => {
      const found = invitations.get(id);
      if (found) return { sender: found.sender, status: invitationState(found) };
    },
    isIntendedRecipient: (actor: Actor | undefined, id: string) => {
      const found = invitations.get(id);
      return Boolean(valid(actor) && found && intendedFor(actor, found));
    },
    /** Invitations waiting for this account's answer. */
    incomingInvitations: (actor?: Actor) =>
      valid(actor)
        ? pendingInvitationsFor(actor.id).map(({ id, sender, expiresAt }) => ({
            id,
            sender,
            expiresAt,
          }))
        : [],
    /** Simulates the recipient's verification changing, for this owner's shares only. */
    setReadiness: (actor: Actor | undefined, recipientId: AccountId, ready: boolean) => {
      if (!valid(actor) || !connected(actor.id, recipientId)) return;
      const current = readinessFor(actor.id, recipientId);
      if (current.ready === ready) return;
      readiness.set(directedKey(actor.id, recipientId), {
        ready,
        generation: current.generation + 1,
      });
      publish();
    },
    preview,
    issue,
    outgoing: (actor?: Actor) =>
      valid(actor)
        ? [...shares.values()]
            .filter((share) => share.issuerId === actor.id)
            .reverse()
            .map((share) => {
              const sources = sourcesOf(share.issuerId);
              return {
                share,
                status: status(share),
                entries: share.entries.map((entry) => {
                  const current = sources?.byKey.get(recordKey(entry.source));
                  return {
                    entry,
                    active: entryActive(share, entry),
                    changed: Boolean(
                      current && snapshots.revisionOf(current) !== entry.snapshot.revision,
                    ),
                    availableFiles: entry.files.filter((file) => liveFile(share, entry, file))
                      .length,
                  };
                }),
              };
            })
        : [],
    revoke: (actor: Actor | undefined, id: string, expectedRevision: number): Result<undefined> => {
      const share = valid(actor) ? shares.get(id) : undefined;
      if (!share || share.issuerId !== actor?.id || !unexpired(share)) return fail('unavailable');
      if (share.revision !== expectedRevision) return fail('conflict');
      endShare(share);
      publish();
      return ok(undefined);
    },
    updateSelection: (actor: Actor | undefined, shareId: string, entryId: string) => {
      const share = valid(actor) ? shares.get(shareId) : undefined;
      if (!share || share.issuerId !== actor?.id) return;
      const update = { shareId, entryId, mode: 'replace' } as const;
      const draft = { contactId: share.contactId, selections: [], update };
      const scope = previousScope(actor.id, draft, share.recipientId);
      if (!scope || !ownedContact(actor, share.contactId)) return;
      return {
        ...draft,
        ...(share.expiresAt !== undefined ? { expiresAt: share.expiresAt } : {}),
        selections: scope.entries.map((entry) => {
          const selection = {
            ...entry.selection,
            files: entry.selection.files.filter(({ versionId }) =>
              entry.files.some(
                (file) => file.versionId === versionId && liveFile(share, entry, file),
              ),
            ),
          };
          delete selection.reviewed;
          return selection;
        }),
      };
    },
    received: (actor?: Actor) => {
      if (!valid(actor)) return { records: [], unavailable: [] };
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
      if (!valid(actor)) return [];
      return [...shares.values()]
        .filter(({ recipientId }) => recipientId === actor.id)
        .flatMap((share) =>
          share.entries
            .filter((entry) => entryActive(share, entry))
            .map(({ id, snapshot }) => ({
              id,
              shareId: share.id,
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
      if (found && file && liveFile(found.share, found.entry, file)) return publicFile(file);
    },
    impact,
  };
};

export type SharingService = ReturnType<typeof createSharingService>;

export const sharingService = createSharingService({ observe: true, seed: true });
