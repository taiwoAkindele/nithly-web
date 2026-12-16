import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountServiceFor } from '@/account/account-service';
import { directory, syntheticKey } from '@/accounts/directory';
import type { UploadTarget } from '@/attachments/model';
import { recordKey, type DocumentRecord, type LifeRecord } from '@/records/model';
import { sampleVaults } from '@/sample/workspace';
import { actorFor, alex, ALEX_ACCOUNT_ID, CASEY_ACCOUNT_ID, workspaceOf } from '@/test/accounts';
import type { Actor, Draft, Result, Selection, SharedRecord } from './model';
import { SHARING_LIMIT } from './safeguards';
import { createSharingService } from './sharing-service';

const value = <T>(result: Result<T>): T => {
  if (!result.ok) throw new Error(result.error);
  return result.value;
};
const recordNamed = (name: string): LifeRecord => {
  const record = alex.records.snapshot().records.find((candidate) => candidate.name === name);
  if (!record) throw new Error('Missing ' + name);
  return record;
};
const passport = (): DocumentRecord => {
  const record = recordNamed('Travel passport');
  if (record.kind !== 'document') throw new Error('Expected document');
  return record;
};
const fixedNow = Date.parse('2026-12-12T12:00:00Z');
let now: number;
let owner: Actor;
let service: ReturnType<typeof createSharingService>;

const person = (email = 'casey@example.com') =>
  value(
    service.saveContact(owner, {
      name: 'Private directory label',
      email,
      relationship: 'Private relationship',
    }),
  );
/** The account registered with this email; a synthetic one is created if there is none. */
const accountFor = (email: string) =>
  directory.accountForEmail(email) ??
  directory.register({
    profile: { name: 'Sam Morgan', email },
    masterPassword: 'sample test password',
    recoveryKey: syntheticKey(7),
    passkeyName: 'Test device',
  });
/** The invited person signs in to their own account and accepts. */
const accept = (contactId: string, email = 'casey@example.com') => {
  const invitation = value(service.invite(owner, contactId, crypto.randomUUID()));
  const actor = actorFor(accountFor(email));
  value(service.respond(actor, invitation.id, true));
  return actor;
};
const selected = (source: LifeRecord): Selection => ({ source, files: [] });
const issue = (draft: Draft) =>
  value(service.issue(owner, draft, value(service.preview(owner, draft)), crypto.randomUUID()));
const transfer = async (target: UploadTarget, name: string) => {
  const progress = alex.attachments.open(owner.signal).transfer(
    {
      id: crypto.randomUUID(),
      file: { name, size: 10, type: 'application/pdf', lastModified: 0 },
      target,
    },
    owner.signal,
    () => undefined,
  );
  await vi.runAllTimersAsync();
  return progress;
};

beforeEach(() => {
  now = fixedNow;
  owner = actorFor(ALEX_ACCOUNT_ID);
  service = createSharingService({ now: () => now, observe: true });
});
afterEach(() => {
  service.dispose();
  vi.useRealTimers();
});

describe('synthetic sharing contracts', () => {
  it('keeps contacts and invitations independent of access and guards state transitions', () => {
    const contact = person();
    expect(service.listContacts(owner)[0]).toMatchObject({ id: contact.id, recipient: undefined });
    const first = value(service.invite(owner, contact.id, 'operation'));
    expect(value(service.invite(owner, contact.id, 'operation')).id).toBe(first.id);
    expect(service.invite(owner, contact.id, 'other')).toEqual({ ok: false, error: 'duplicate' });
    const second = value(service.invite(owner, contact.id, 'resend', first.id));
    expect(service.landing(first.id)?.status).toBe('cancelled');
    const actor = actorFor(CASEY_ACCOUNT_ID);
    expect(actor.profile.name).not.toContain('Private');
    expect(service.respond(actor, first.id, true).ok).toBe(false);
    expect(service.respond(owner, second.id, true).ok).toBe(false);
    expect(value(service.respond(actor, second.id, true))).toBeUndefined();
    expect(service.respond(actor, second.id, true).ok).toBe(true);
    expect(service.respond(actor, second.id, false).ok).toBe(false);
    expect(service.received(actor).records).toEqual([]);

    const another = person('sam@example.com');
    const expired = value(service.invite(owner, another.id, 'expired'));
    const wrong = actorFor(accountFor(another.email));
    expect(service.respond({ ...wrong, signal: actor.signal }, second.id, true).ok).toBe(false);
    now += 7 * 86_400_000;
    expect(service.landing(expired.id)?.status).toBe('expired');
    expect(service.respond({ ...wrong, signal: actor.signal }, expired.id, true).ok).toBe(false);
    const declined = value(service.invite(owner, another.id, 'declined'));
    expect(service.respond({ ...wrong, signal: actor.signal }, declined.id, false).ok).toBe(true);
    expect(service.respond({ ...wrong, signal: actor.signal }, declined.id, true).ok).toBe(false);
    const cancelled = value(service.invite(owner, another.id, 'cancelled'));
    expect(service.cancelInvitation(owner, cancelled.id).ok).toBe(true);
    expect(service.respond({ ...wrong, signal: actor.signal }, cancelled.id, true).ok).toBe(false);
  });

  it('only projects selected records and sensitive fields, with opaque reads scoped to the intended recipient', async () => {
    const contact = person();
    const recipient = accept(contact.id);
    const unrelated = person('sam@example.com');
    const other = accept(unrelated.id, unrelated.email);
    const asset = recordNamed('Silver hatchback');
    const doc = passport();
    await alex.records.saveRecord(
      {
        ...doc,
        notes: 'PRIVATE NOTE',
        tags: ['PRIVATE TAG'],
        referenceNumber: 'SELECTED REF',
        location: 'PRIVATE LOCATION',
      },
      doc.id,
    );
    const share = issue({
      contactId: contact.id,
      selections: [selected(asset), { ...selected(passport()), reference: true }],
    });
    const [assetEntry, docEntry] = share.entries;
    if (!assetEntry || !docEntry) throw new Error('Entries missing');
    expect(service.resolveRecord(recipient, share.id, asset.id)).toBeUndefined();
    expect(service.resolveRecord(other, share.id, docEntry.id)).toBeUndefined();
    expect(service.receivedIndex(other)).toEqual([]);
    const serialized = JSON.stringify(service.received(recipient));
    expect(serialized).toContain('SELECTED REF');
    for (const canary of [
      'PRIVATE NOTE',
      'PRIVATE TAG',
      'PRIVATE LOCATION',
      'Vehicle registration',
      asset.vaultId,
      'originalName',
    ])
      expect(serialized).not.toContain(canary);
    expect(service.receivedIndex(recipient).map(({ title }) => title)).toEqual([
      asset.name,
      doc.name,
    ]);
    expect(service.resolveRecord(recipient, share.id, assetEntry.id)?.members).toEqual([]);
  });

  it('requires packet members to be explicitly eligible and keeps membership and access independent', async () => {
    const contact = person();
    const recipient = accept(contact.id);
    const doc = passport();
    const asset = recordNamed('Silver hatchback');
    const result = await alex.records.saveRecord({
      kind: 'emergency-packet',
      name: 'Travel pack',
      purpose: 'Reviewed purpose',
      vaultId: doc.vaultId,
      members: [
        { id: 'doc', ref: doc },
        { id: 'asset', ref: asset },
      ],
    });
    if (!result.ok) throw new Error('Packet missing');
    const packet = result.value;
    const draft: Draft = {
      contactId: contact.id,
      selections: [selected(packet), { ...selected(doc), packet: recordKey(packet) }],
    };
    expect(service.preview(owner, draft)).toEqual({ ok: false, error: 'review' });
    const share = issue({
      ...draft,
      selections: [
        { ...selected(packet), reviewed: true },
        { ...selected(doc), packet: recordKey(packet) },
      ],
    });
    const parent = share.entries[0];
    if (!parent) throw new Error('Missing packet grant');
    expect(
      service.resolveRecord(recipient, share.id, parent.id)?.members.map(({ title }) => title),
    ).toEqual([doc.name]);
    const sibling = issue({ contactId: contact.id, selections: [selected(doc)] });
    if (packet.kind !== 'emergency-packet') throw new Error('Invalid packet');
    await alex.records.saveRecord({ ...packet, members: [{ id: 'asset', ref: asset }] }, packet.id);
    expect(
      service.resolveRecord(recipient, share.id, parent.id)?.members.map(({ title }) => title),
    ).toEqual([doc.name]);
    const password = { kind: 'credential', id: 'credential', vaultId: doc.vaultId } as const;
    expect(
      service.preview(owner, {
        contactId: contact.id,
        selections: [{ source: password, files: [] }],
      }).ok,
    ).toBe(false);
    expect(await alex.records.deleteRecord(packet)).toEqual({
      ok: false,
      error: 'sharing_changed',
    });
    expect(
      (await alex.records.deleteRecord(packet, service.impact(ALEX_ACCOUNT_ID, [packet]).token)).ok,
    ).toBe(true);
    expect(service.resolveRecord(recipient, share.id, parent.id)).toBeUndefined();
    expect(
      service.resolveRecord(recipient, sibling.id, sibling.entries[0]!.id)?.snapshot.title,
    ).toBe(doc.name);
  });

  it('preserves selected retained attachment versions and requires confirmation for changes affecting grants', async () => {
    vi.useFakeTimers();
    const contact = person();
    const recipient = accept(contact.id);
    const doc = passport();
    const original = await transfer({ kind: 'attach', document: doc }, 'private-original.pdf');
    const second = await transfer({ kind: 'attach', document: doc }, 'other-unselected.pdf');
    if (!original.ok || !second.ok) throw new Error('Upload failed');
    const scope = alex.attachments.open(owner.signal);
    const originalVersion = scope.replacement(doc, original.value.attachmentId)!.expectedVersionId;
    const share = issue({
      contactId: contact.id,
      selections: [
        {
          ...selected(doc),
          files: [
            {
              attachmentId: original.value.attachmentId,
              versionId: originalVersion,
            },
          ],
        },
      ],
    });
    const entry = share.entries[0]!;
    const file = service.resolveRecord(recipient, share.id, entry.id)?.files[0];
    if (!file) throw new Error('File missing');
    expect(file).toMatchObject({ label: 'Attachment 1', number: 1 });
    expect(JSON.stringify(file)).not.toContain('private-original');
    expect(
      service.readAttachment(recipient, share.id, entry.id, second.value.attachmentId),
    ).toBeUndefined();

    const replace = (confirmed?: string) => {
      const info = scope.replacement(doc, original.value.attachmentId)!;
      return transfer(
        {
          kind: 'replace',
          document: doc,
          attachmentId: info.attachmentId,
          expectedVersionId: info.expectedVersionId,
          ...(confirmed ? { confirmedSharing: confirmed } : {}),
          ...(info.removeVersion ? { confirmedRemoval: info.removeVersion.id } : {}),
        },
        'replacement.pdf',
      );
    };
    expect((await replace()).ok).toBe(false);
    const firstImpact = service.impact(ALEX_ACCOUNT_ID, [{ ...doc, versions: [originalVersion] }]);
    const delayed = scope.transfer(
      {
        id: 'replace-during-another-grant',
        file: { name: 'replacement.pdf', size: 10, type: 'application/pdf', lastModified: 0 },
        target: {
          kind: 'replace',
          document: doc,
          attachmentId: original.value.attachmentId,
          expectedVersionId: originalVersion,
          confirmedSharing: firstImpact.token,
        },
      },
      owner.signal,
      () => undefined,
    );
    const another = person('sam@example.com');
    accept(another.id, another.email);
    issue({
      contactId: another.id,
      selections: [
        {
          ...selected(doc),
          files: [{ attachmentId: original.value.attachmentId, versionId: originalVersion }],
        },
      ],
    });
    await vi.runAllTimersAsync();
    expect(await delayed).toEqual({ ok: false, error: 'conflict' });
    expect(scope.replacement(doc, original.value.attachmentId)?.expectedVersionId).toBe(
      originalVersion,
    );
    const impact = service.impact(ALEX_ACCOUNT_ID, [{ ...doc, versions: [originalVersion] }]);
    expect((await replace(impact.token)).ok).toBe(true);
    expect(service.readAttachment(recipient, share.id, entry.id, file.id)?.number).toBe(1);
    // The new version starts private: the recipient still sees only the authorized one.
    expect(
      service.resolveRecord(recipient, share.id, entry.id)?.files.map(({ number }) => number),
    ).toEqual([1]);
    expect((await replace(impact.token)).ok).toBe(true);
    expect((await replace(impact.token)).ok).toBe(true);
    expect(service.readAttachment(recipient, share.id, entry.id, file.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, share.id, entry.id)?.snapshot.title).toBe(doc.name);
  });

  it('shows the owner the same disclosure the recipient later retrieves', async () => {
    vi.useFakeTimers();
    const contact = person();
    const recipient = accept(contact.id);
    const doc = passport();
    await alex.records.saveRecord(
      { ...doc, referenceNumber: 'SELECTED REF', location: 'SELECTED SHELF', notes: 'PRIVATE' },
      doc.id,
    );
    await alex.records.saveRecord({
      kind: 'instruction',
      name: 'Pet care',
      content: 'Reviewed instruction text',
      vaultId: doc.vaultId,
    });
    const upload = await transfer({ kind: 'attach', document: doc }, 'private-name.pdf');
    if (!upload.ok) throw new Error('Upload failed');
    const versionId = alex.attachments
      .open(owner.signal)
      .replacement(doc, upload.value.attachmentId)!.expectedVersionId;
    const draft: Draft = {
      contactId: contact.id,
      expiresAt: now + 86_400_000,
      selections: [
        {
          ...selected(passport()),
          reference: true,
          location: true,
          files: [{ attachmentId: upload.value.attachmentId, versionId }],
        },
        selected(recordNamed('Silver hatchback')),
        { ...selected(recordNamed('Pet care')), reviewed: true },
      ],
    };
    const preview = value(service.preview(owner, draft));
    const share = value(service.issue(owner, draft, preview, 'compare'));
    // Entry and file IDs are opaque per issue; everything the recipient reads must match.
    const comparable = (records: readonly SharedRecord[]) =>
      records.map(({ snapshot, files, members, sender, expiresAt }) => ({
        snapshot,
        files: files.map(({ label, number, format, size }) => ({ label, number, format, size })),
        members,
        sender,
        expiresAt,
      }));
    const retrieved = share.entries.map(({ id }) =>
      service.resolveRecord(recipient, share.id, id)!,
    );
    expect(comparable(retrieved)).toEqual(comparable(preview.records));
    expect(comparable(service.received(recipient).records)).toEqual(comparable(preview.records));
    expect(JSON.stringify(retrieved)).not.toMatch(/PRIVATE|private-name/);
  });

  it('validates updates before replacing prior scope and preserves unrelated entries and expiry', async () => {
    const contact = person();
    const recipient = accept(contact.id);
    const doc = passport();
    const other = recordNamed('Silver hatchback');
    const oldShare = issue({
      contactId: contact.id,
      selections: [selected(doc), selected(other)],
      expiresAt: now + 100_000,
    });
    const first = oldShare.entries[0]!;
    const unrelated = oldShare.entries[1]!;
    const draft = service.updateSelection(owner, oldShare.id, first.id)!;
    const preview = value(service.preview(owner, draft));
    await alex.records.saveRecord({ ...doc, name: 'Renewed passport' }, doc.id);
    expect(service.issue(owner, draft, preview, 'failed')).toEqual({
      ok: false,
      error: 'conflict',
    });
    expect(service.resolveRecord(recipient, oldShare.id, first.id)?.snapshot.title).toBe(doc.name);
    expect(service.preview(owner, { ...draft, expiresAt: now + 200_000 }).ok).toBe(false);
    const keep = issue({ ...draft, update: { ...draft.update, mode: 'keep' } });
    expect(service.resolveRecord(recipient, oldShare.id, first.id)?.snapshot.title).toBe(doc.name);
    expect(service.resolveRecord(recipient, keep.id, keep.entries[0]!.id)?.snapshot.title).toBe(
      'Renewed passport',
    );
    const approved = value(service.preview(owner, draft));
    const updated = value(service.issue(owner, draft, approved, 'successful'));
    expect(value(service.issue(owner, draft, approved, 'successful')).id).toBe(updated.id);
    expect(service.resolveRecord(recipient, oldShare.id, first.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, oldShare.id, unrelated.id)?.snapshot.title).toBe(
      other.name,
    );
  });

  it('keeps original recipient identity after contact changes and offers both removal outcomes', () => {
    const contact = person();
    const recipient = accept(contact.id);
    const draft = { contactId: contact.id, selections: [selected(passport())] };
    const retained = issue(draft);
    const edited = value(
      service.saveContact(owner, { ...contact, email: 'sam@example.com' }, contact),
    );
    expect(service.preview(owner, draft).ok).toBe(false);
    expect(service.outgoing(owner)[0]?.share.recipient.email).toBe(contact.email);
    const pending = value(service.invite(owner, edited.id, 'new address'));
    const impacts = service.previewRemoval(owner, edited.id)!;
    expect(impacts.affected.map(({ id }) => id)).toEqual([retained.id]);
    expect(service.removeContact(owner, edited.id, impacts.token, 'retain').ok).toBe(true);
    expect(service.landing(pending.id)?.status).toBe('cancelled');
    expect(service.resolveRecord(recipient, retained.id, retained.entries[0]!.id)).toBeDefined();

    // Designating Casey again needs no new invitation: the accounts are still connected.
    const fresh = person();
    expect(service.listContacts(owner).find(({ id }) => id === fresh.id)?.recipient?.id).toBe(
      CASEY_ACCOUNT_ID,
    );
    expect(service.invite(owner, fresh.id, 'again')).toEqual({ ok: false, error: 'duplicate' });
    const revoked = issue({ ...draft, contactId: fresh.id });
    const current = service.previewRemoval(owner, fresh.id)!;
    expect(service.removeContact(owner, fresh.id, current.token, 'revoke').ok).toBe(true);
    expect(service.resolveRecord(recipient, revoked.id, revoked.entries[0]!.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, retained.id, retained.entries[0]!.id)).toBeDefined();
  });

  it('rejects a stale removal confirmation and keeps retained grants manageable', () => {
    const contact = person();
    const recipient = accept(contact.id);
    const first = issue({ contactId: contact.id, selections: [selected(passport())] });
    const confirmed = service.previewRemoval(owner, contact.id)!;
    const later = issue({
      contactId: contact.id,
      selections: [selected(recordNamed('Silver hatchback'))],
    });

    expect(service.removeContact(owner, contact.id, confirmed.token, 'revoke')).toEqual({
      ok: false,
      error: 'conflict',
    });
    expect(service.listContacts(owner).map(({ id }) => id)).toEqual([contact.id]);
    expect(service.resolveRecord(recipient, first.id, first.entries[0]!.id)).toBeDefined();

    const current = service.previewRemoval(owner, contact.id)!;
    expect(current.affected.map(({ id }) => id).sort()).toEqual([first.id, later.id].sort());
    expect(service.removeContact(owner, contact.id, current.token, 'retain').ok).toBe(true);
    expect(service.listContacts(owner)).toEqual([]);
    const kept = service.outgoing(owner).find(({ share }) => share.id === later.id)!;
    expect(kept.status).toBe('active');
    expect(service.updateSelection(owner, later.id, later.entries[0]!.id)).toBeUndefined();
    expect(service.revoke(owner, later.id, kept.share.revision).ok).toBe(true);
    expect(service.resolveRecord(recipient, later.id, later.entries[0]!.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, first.id, first.entries[0]!.id)).toBeDefined();
  });

  it('invalidates open projections at expiry, after moves, on readiness changes, and when locked', async () => {
    vi.useFakeTimers();
    const contact = person();
    const recipient = accept(contact.id);
    const doc = passport();
    const expiring = issue({
      contactId: contact.id,
      selections: [selected(doc)],
      expiresAt: now + 1000,
    });
    const notify = vi.fn();
    const unsubscribe = service.subscribe(notify);
    now += 1000;
    await vi.advanceTimersByTimeAsync(1000);
    expect(notify).toHaveBeenCalled();
    expect(service.resolveRecord(recipient, expiring.id, expiring.entries[0]!.id)).toBeUndefined();
    expect(service.receivedIndex(recipient)).toEqual([]);
    const moved = issue({ contactId: contact.id, selections: [selected(doc)] });
    const vault = sampleVaults.find(({ id }) => id !== doc.vaultId)!;
    expect((await alex.records.moveRecord(doc, vault.id)).ok).toBe(false);
    expect(
      (await alex.records.moveRecord(doc, vault.id, service.impact(ALEX_ACCOUNT_ID, [doc]).token))
        .ok,
    ).toBe(true);
    expect(service.resolveRecord(recipient, moved.id, moved.entries[0]!.id)).toBeUndefined();
    expect(service.outgoing(owner).find(({ share }) => share.id === moved.id)?.status).toBe(
      'moved',
    );
    const ready = issue({ contactId: contact.id, selections: [selected(passport())] });
    service.setReadiness(owner, recipient.id, false);
    expect(service.receivedIndex(recipient)).toEqual([]);
    service.setReadiness(owner, recipient.id, true);
    expect(service.resolveRecord(recipient, ready.id, ready.entries[0]!.id)).toBeUndefined();
    const newlyIssued = issue({ contactId: contact.id, selections: [selected(passport())] });
    const controller = new AbortController();
    const activeActor = { ...recipient, signal: controller.signal };
    expect(
      service.resolveRecord(activeActor, newlyIssued.id, newlyIssued.entries[0]!.id),
    ).toBeDefined();
    controller.abort();
    expect(
      service.resolveRecord(activeActor, newlyIssued.id, newlyIssued.entries[0]!.id),
    ).toBeUndefined();
    expect(service.receivedIndex(activeActor)).toEqual([]);
    unsubscribe();
  });
});

describe('sharing acceptance scenarios', () => {
  it('keeps the issued snapshot after source and link edits and flags the change to the owner', async () => {
    const contact = person();
    const recipient = accept(contact.id);
    const doc = passport();
    const asset = recordNamed('Silver hatchback');
    const share = issue({ contactId: contact.id, selections: [selected(doc)] });
    const entry = share.entries[0]!;
    const before = service.resolveRecord(recipient, share.id, entry.id);

    await alex.records.saveRecord({ ...doc, name: 'Edited passport', category: 'Edited' }, doc.id);
    await alex.records.saveRecord({
      kind: 'emergency-packet',
      name: 'Later packet',
      purpose: 'Added after sharing',
      vaultId: doc.vaultId,
      members: [
        { id: 'doc', ref: doc },
        { id: 'asset', ref: asset },
      ],
    });

    expect(service.resolveRecord(recipient, share.id, entry.id)).toEqual(before);
    expect(service.receivedIndex(recipient).map(({ title }) => title)).toEqual([doc.name]);
    const [outgoing] = service.outgoing(owner);
    expect(outgoing?.status).toBe('active');
    expect(outgoing?.entries[0]?.changed).toBe(true);
  });

  it('shows instruction text only after review and excludes credentials', async () => {
    const contact = person();
    const recipient = accept(contact.id);
    const created = await alex.records.saveRecord({
      kind: 'instruction',
      name: 'Pet care',
      content: 'Reviewed synthetic instructions',
      reviewOn: '2027-01-15',
      vaultId: passport().vaultId,
    });
    if (!created.ok) throw new Error('Instruction missing');
    const draft = { contactId: contact.id, selections: [selected(created.value)] };
    expect(service.preview(owner, draft)).toEqual({ ok: false, error: 'review' });
    const share = issue({ ...draft, selections: [{ ...selected(created.value), reviewed: true }] });
    const fields = service.resolveRecord(recipient, share.id, share.entries[0]!.id)?.snapshot
      .fields;
    expect(fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ value: 'Reviewed synthetic instructions' }),
        expect.objectContaining({ label: 'Review date' }),
      ]),
    );
  });

  it('rejects stale revocation, leaves the source in place and keeps archived state minimal', () => {
    const contact = person();
    const recipient = accept(contact.id);
    const doc = passport();
    const share = issue({ contactId: contact.id, selections: [selected(doc)] });

    expect(service.revoke(owner, share.id, share.revision + 1)).toEqual({
      ok: false,
      error: 'conflict',
    });
    expect(service.revoke(recipient, share.id, share.revision).ok).toBe(false);
    expect(service.revoke(owner, share.id, share.revision).ok).toBe(true);
    expect(service.revoke(owner, share.id, share.revision).ok).toBe(false);

    expect(service.resolveRecord(recipient, share.id, share.entries[0]!.id)).toBeUndefined();
    const { records, unavailable } = service.received(recipient);
    expect(records).toEqual([]);
    expect(unavailable).toEqual([{ id: share.id, sender: owner.profile.name, status: 'revoked' }]);
    expect(JSON.stringify(unavailable)).not.toContain(doc.name);
    expect(service.outgoing(owner)[0]?.status).toBe('revoked');
    expect(alex.records.snapshot().records.some(({ id }) => id === doc.id)).toBe(true);
  });

  it('rejects owner, cross-recipient and guessed references without falling back to private IDs', () => {
    const casey = person();
    const recipient = accept(casey.id);
    const sam = person('sam@example.com');
    const other = accept(sam.id, sam.email);
    const doc = passport();
    const forCasey = issue({ contactId: casey.id, selections: [selected(doc)] });
    const forSam = issue({ contactId: sam.id, selections: [selected(doc)] });
    const caseyEntry = forCasey.entries[0]!;
    const samEntry = forSam.entries[0]!;

    expect(service.resolveRecord(owner, forCasey.id, caseyEntry.id)).toBeUndefined();
    expect(service.received(owner).records).toEqual([]);
    expect(service.resolveRecord(other, forCasey.id, caseyEntry.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, forCasey.id, samEntry.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, forSam.id, samEntry.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, forCasey.id, doc.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, doc.vaultId, doc.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, crypto.randomUUID(), caseyEntry.id)).toBeUndefined();
    expect(service.outgoing(recipient)).toEqual([]);
    expect(service.listContacts(recipient)).toEqual([]);
    expect(service.resolveRecord(recipient, forCasey.id, caseyEntry.id)?.snapshot.title).toBe(
      doc.name,
    );
  });

  it('treats reused operation IDs with different input as conflicts and validates expiry', () => {
    const contact = person();
    accept(contact.id);
    const doc = passport();
    const asset = recordNamed('Silver hatchback');
    const first = { contactId: contact.id, selections: [selected(doc)] };
    const issued = value(service.issue(owner, first, value(service.preview(owner, first)), 'op'));
    expect(value(service.issue(owner, first, value(service.preview(owner, first)), 'op')).id).toBe(
      issued.id,
    );
    const second = { contactId: contact.id, selections: [selected(asset)] };
    expect(service.issue(owner, second, value(service.preview(owner, second)), 'op')).toEqual({
      ok: false,
      error: 'conflict',
    });
    expect(service.preview(owner, { ...first, expiresAt: now })).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(service.preview(owner, { ...first, expiresAt: Number.NaN }).ok).toBe(false);
    expect(
      service.issue(owner, first, { recipient: owner.profile, records: [] }, 'forged'),
    ).toEqual({ ok: false, error: 'conflict' });
  });

  it('reports verification required, blocks new shares and requires explicit reissue', () => {
    const contact = person();
    const recipient = accept(contact.id);
    const draft = { contactId: contact.id, selections: [selected(passport())] };
    const share = issue(draft);

    service.setReadiness(owner, recipient.id, false);
    expect(service.outgoing(owner)[0]?.status).toBe('verification required');
    expect(service.preview(owner, draft)).toEqual({ ok: false, error: 'verification' });
    expect(service.received(recipient).unavailable[0]?.status).toBe('verification required');

    service.setReadiness(owner, recipient.id, true);
    expect(service.resolveRecord(recipient, share.id, share.entries[0]!.id)).toBeUndefined();
    const reissued = issue(draft);
    expect(service.resolveRecord(recipient, reissued.id, reissued.entries[0]!.id)).toBeDefined();
  });

  it('withdraws access to a deleted vault and preserves grants from other vaults', async () => {
    const contact = person();
    const recipient = accept(contact.id);
    const family = sampleVaults.find(({ name }) => name === 'Family')!;
    const moved = await alex.records.moveRecord(recordNamed('Silver hatchback'), family.id);
    if (!moved.ok) throw new Error('Move failed');
    const familyAsset = recordNamed('Silver hatchback');
    const doc = passport();
    const share = issue({
      contactId: contact.id,
      selections: [selected(familyAsset), selected(doc)],
    });
    const [assetEntry, docEntry] = share.entries;

    expect(service.impact(ALEX_ACCOUNT_ID, [familyAsset]).shares.map(({ id }) => id)).toEqual([
      share.id,
    ]);
    expect((await alex.vaults.deleteVault(family.id)).ok).toBe(true);
    alex.records.discardVault(family.id);

    expect(service.resolveRecord(recipient, share.id, assetEntry!.id)).toBeUndefined();
    expect(service.resolveRecord(recipient, share.id, docEntry!.id)?.snapshot.title).toBe(doc.name);
    expect(service.outgoing(owner)[0]?.status).toBe('partial');
  });

  it('removing a selected attachment needs confirmation and keeps the other shared fields', async () => {
    vi.useFakeTimers();
    const contact = person();
    const recipient = accept(contact.id);
    const doc = passport();
    const upload = await transfer({ kind: 'attach', document: doc }, 'private-scan.pdf');
    if (!upload.ok) throw new Error('Upload failed');
    const scope = alex.attachments.open(owner.signal);
    const versionId = scope.replacement(doc, upload.value.attachmentId)!.expectedVersionId;
    const share = issue({
      contactId: contact.id,
      selections: [
        { ...selected(doc), files: [{ attachmentId: upload.value.attachmentId, versionId }] },
      ],
    });
    const entry = share.entries[0]!;
    const fileId = service.resolveRecord(recipient, share.id, entry.id)!.files[0]!.id;

    expect(scope.remove(doc, upload.value.attachmentId)).toBe(false);
    expect(service.readAttachment(recipient, share.id, entry.id, fileId)).toBeDefined();
    const { token } = service.impact(ALEX_ACCOUNT_ID, [{ ...doc, versions: [versionId] }]);
    expect(scope.remove(doc, upload.value.attachmentId, token)).toBe(true);

    expect(service.readAttachment(recipient, share.id, entry.id, fileId)).toBeUndefined();
    const record = service.resolveRecord(recipient, share.id, entry.id);
    expect(record?.files).toEqual([]);
    expect(record?.snapshot.title).toBe(doc.name);
    expect(service.outgoing(owner)[0]?.entries[0]?.availableFiles).toBe(0);
  });
});

describe('independent accounts and directional trust', () => {
  const caseyRecord = (name: string) => {
    const record = workspaceOf(CASEY_ACCOUNT_ID)
      .records.snapshot()
      .records.find((candidate) => candidate.name === name);
    if (!record) throw new Error('Missing ' + name);
    return record;
  };

  it('accepting adds nothing to the invitee and grants the inviter no access', () => {
    const contact = person();
    const casey = accept(contact.id);
    expect(service.listContacts(casey)).toEqual([]);
    expect(service.received(owner).records).toEqual([]);
    expect(service.preview(casey, { contactId: contact.id, selections: [] })).toEqual({
      ok: false,
      error: 'verification',
    });
  });

  it('lets an existing account accept a second sender and preserves its earlier share', async () => {
    const alexContact = person();
    const casey = accept(alexContact.id);
    issue({ contactId: alexContact.id, selections: [selected(passport())] });
    const privateRecords = workspaceOf(CASEY_ACCOUNT_ID).records.snapshot();

    const sam = actorFor(accountFor('sam@example.com'));
    const samWorkspace = workspaceOf(sam.id);
    const vaults = await samWorkspace.vaults.listVaults();
    const personal = vaults.ok ? vaults.value[0] : undefined;
    if (!personal) throw new Error('Missing Sam’s Personal vault');
    const record = await samWorkspace.records.saveRecord({
      kind: 'asset',
      name: 'Camping lantern',
      vaultId: personal.id,
    });
    if (!record.ok) throw new Error(record.error);
    const samContact = value(
      service.saveContact(sam, { name: 'Casey', email: 'casey@example.com', relationship: '' }),
    );
    const invitation = value(service.invite(sam, samContact.id, 'second-invitation'));
    value(service.respond(casey, invitation.id, true));
    expect(service.receivedIndex(casey).map(({ title }) => title)).toEqual(['Travel passport']);

    const draft = { contactId: samContact.id, selections: [selected(record.value)] };
    value(service.issue(sam, draft, value(service.preview(sam, draft)), 'second-share'));
    expect(
      service
        .receivedIndex(casey)
        .map(({ title }) => title)
        .sort(),
    ).toEqual(['Camping lantern', 'Travel passport']);
    expect(workspaceOf(CASEY_ACCOUNT_ID).records.snapshot()).toEqual(privateRecords);
  });

  it('lets the invitee designate the inviter without a second invitation, and share from their own workspace', () => {
    const contact = person();
    const casey = accept(contact.id);
    const designation = value(
      service.saveContact(casey, { name: 'Alex', email: 'ALEX@example.com', relationship: '' }),
    );
    const view = service.listContacts(casey)[0];
    expect(view?.recipient).toMatchObject({ id: ALEX_ACCOUNT_ID, ready: true });
    expect(view?.invitation).toBeUndefined();

    const licence = caseyRecord('Driving licence');
    const draft: Draft = { contactId: designation.id, selections: [selected(licence)] };
    const share = value(service.issue(casey, draft, value(service.preview(casey, draft)), 'c1'));
    expect(share.issuerId).toBe(CASEY_ACCOUNT_ID);
    expect(service.receivedIndex(owner).map(({ title }) => title)).toEqual(['Driving licence']);
    expect(service.resolveRecord(owner, share.id, share.entries[0]!.id)?.sender).toBe(
      'Casey Rivera',
    );
    // Neither side's records or shares leak into the other's views.
    expect(service.outgoing(owner)).toEqual([]);
    expect(service.received(casey).records).toEqual([]);
    expect(JSON.stringify(service.received(owner))).not.toContain('Wallet, left pocket');
    // Alex cannot select Casey's records, even by guessing their references.
    const forged: Draft = { contactId: contact.id, selections: [selected(licence)] };
    expect(service.preview(owner, forged)).toEqual({ ok: false, error: 'unavailable' });
    // Each account sees only the impact of its own shares.
    expect(service.impact(CASEY_ACCOUNT_ID, [licence]).shares).toHaveLength(1);
    expect(service.impact(ALEX_ACCOUNT_ID, [licence]).shares).toEqual([]);
  });

  it('connects nothing when an invitation is declined, cancelled or expired', () => {
    const contact = person();
    const casey = actorFor(CASEY_ACCOUNT_ID);
    const declined = value(service.invite(owner, contact.id, 'declined'));
    value(service.respond(casey, declined.id, false));
    expect(service.listContacts(owner)[0]?.recipient).toBeUndefined();
    const designation = value(
      service.saveContact(casey, { name: 'Alex', email: 'alex@example.com', relationship: '' }),
    );
    expect(service.listContacts(casey)[0]?.recipient).toBeUndefined();
    expect(
      service.preview(casey, {
        contactId: designation.id,
        selections: [selected(caseyRecord('Road bike'))],
      }),
    ).toEqual({ ok: false, error: 'verification' });

    const expiring = value(service.invite(owner, contact.id, 'expiring'));
    now += 7 * 86_400_000;
    expect(service.respond(casey, expiring.id, true).ok).toBe(false);
    expect(service.listContacts(owner)[0]?.recipient).toBeUndefined();
  });

  it('refuses self-designation, ended sign-ins and another account’s operation receipts', () => {
    expect(
      service.saveContact(owner, { name: 'Me', email: 'alex@example.com', relationship: '' }),
    ).toEqual({ ok: false, error: 'invalid' });

    const contact = person();
    const casey = accept(contact.id);
    const draft: Draft = { contactId: contact.id, selections: [selected(passport())] };
    const share = value(service.issue(owner, draft, value(service.preview(owner, draft)), 'same'));
    // The same operation ID from another account never returns this account's share.
    const mine = value(
      service.saveContact(casey, { name: 'Alex', email: 'alex@example.com', relationship: '' }),
    );
    const theirs: Draft = { contactId: mine.id, selections: [selected(caseyRecord('Road bike'))] };
    const other = value(
      service.issue(casey, theirs, value(service.preview(casey, theirs)), 'same'),
    );
    expect(other.id).not.toBe(share.id);

    directory.endSession(CASEY_ACCOUNT_ID, casey.sessionId);
    expect(service.resolveRecord(casey, share.id, share.entries[0]!.id)).toBeUndefined();
    expect(service.listContacts(casey)).toEqual([]);
    expect(service.respond(casey, 'anything', true).ok).toBe(false);
  });

  it('closing one account ends its sharing in both directions and leaves the other account intact', async () => {
    const contact = person();
    const casey = accept(contact.id);
    const toCasey = issue({ contactId: contact.id, selections: [selected(passport())] });
    const designation = value(
      service.saveContact(casey, { name: 'Alex', email: 'alex@example.com', relationship: '' }),
    );
    const fromCaseyDraft: Draft = {
      contactId: designation.id,
      selections: [selected(caseyRecord('Road bike'))],
    };
    const fromCasey = value(
      service.issue(casey, fromCaseyDraft, value(service.preview(casey, fromCaseyDraft)), 'c'),
    );
    const pending = value(service.invite(owner, person('sam@example.com').id, 'sam'));

    // Casey closes the account through the account service, after a passkey check.
    const scope = { accountId: CASEY_ACCOUNT_ID, sessionId: casey.sessionId };
    const proof = await accountServiceFor(scope).confirmWithPasskey('pk-casey-1');
    if (!proof.ok) throw new Error(proof.error);
    expect((await accountServiceFor(scope, proof.value).closeAccount()).ok).toBe(true);
    expect(directory.isActive(CASEY_ACCOUNT_ID)).toBe(false);
    expect(directory.isActive(ALEX_ACCOUNT_ID)).toBe(true);

    expect(service.resolveRecord(owner, fromCasey.id, fromCasey.entries[0]!.id)).toBeUndefined();
    expect(service.received(owner).unavailable).toEqual([
      { id: fromCasey.id, sender: 'Casey Rivera', status: 'revoked' },
    ]);
    expect(
      service.listContacts(owner).find(({ id }) => id === contact.id)?.recipient,
    ).toBeUndefined();
    expect(service.outgoing(owner).some(({ share }) => share.id === toCasey.id)).toBe(false);
    // Alex's own records, other contacts and invitations are untouched.
    expect(alex.records.snapshot().records.some(({ name }) => name === 'Travel passport')).toBe(
      true,
    );
    expect(service.landing(pending.id)?.status).toBe('pending');
  });
});

describe('per-account sharing safeguards', () => {
  const caseyLicence = () => {
    const record = workspaceOf(CASEY_ACCOUNT_ID)
      .records.snapshot()
      .records.find((candidate) => candidate.name === 'Driving licence');
    if (!record) throw new Error('Missing Driving licence');
    return record;
  };

  it('counts shares in effect per issuer, keeps history, and never blocks another account', () => {
    const contact = person();
    const casey = accept(contact.id);
    const alexDesignation = value(
      service.saveContact(casey, { name: 'Alex', email: 'alex@example.com', relationship: '' }),
    );
    const caseyDraft: Draft = {
      contactId: alexDesignation.id,
      selections: [selected(caseyLicence())],
    };
    const caseyReview = value(service.preview(casey, caseyDraft));
    const caseyShare = value(service.issue(casey, caseyDraft, caseyReview, 'casey-share-1'));

    // Alex fills every remaining designation with a pending invitation, then the share cap.
    for (let index = 1; index < SHARING_LIMIT; index += 1) {
      const other = value(
        service.saveContact(owner, {
          name: `Contact ${index}`,
          email: `contact-${index}@example.com`,
          relationship: '',
        }),
      );
      value(service.invite(owner, other.id, `invite-${index}`));
    }
    const draft: Draft = { contactId: contact.id, selections: [selected(passport())] };
    const issued = Array.from({ length: SHARING_LIMIT }, () => issue(draft));
    expect(
      service.saveContact(owner, { name: 'One more', email: 'more@example.com', relationship: '' }),
    ).toEqual({ ok: false, error: 'capacity' });
    expect(
      service.issue(owner, draft, value(service.preview(owner, draft)), crypto.randomUUID()),
    ).toEqual({ ok: false, error: 'capacity' });

    // Casey's room and earlier operation are untouched by Alex's activity.
    expect(service.issue(casey, caseyDraft, caseyReview, 'casey-share-1')).toEqual({
      ok: true,
      value: caseyShare,
    });
    const sam = actorFor(accountFor('sam@example.com'));
    const samContact = value(
      service.saveContact(sam, { name: 'Casey', email: 'casey@example.com', relationship: '' }),
    );
    expect(service.invite(sam, samContact.id, 'sam-invite').ok).toBe(true);
    // Receiving 200 shares consumes none of Casey's own allowance.
    expect(service.receivedIndex(casey)).toHaveLength(SHARING_LIMIT);
    const secondDraft: Draft = { ...caseyDraft };
    expect(
      service.issue(casey, secondDraft, value(service.preview(casey, secondDraft)), 'casey-2').ok,
    ).toBe(true);

    // Revoking frees room without deleting the share from Alex's history.
    const first = issued[0]!;
    value(service.revoke(owner, first.id, first.revision));
    expect(
      service.issue(owner, draft, value(service.preview(owner, draft)), crypto.randomUUID()).ok,
    ).toBe(true);
    expect(service.outgoing(owner)).toHaveLength(SHARING_LIMIT + 1);
  }, 30_000);
});
