import { ALEX_ACCOUNT_ID, CASEY_ACCOUNT_ID, directory } from '@/accounts/directory';
import { workspaces } from '@/accounts/workspaces';
import { toRecordRef, type LifeRecord } from '@/records/model';
import { sharingService } from '@/sharing/sharing-service';
import type { Actor } from '@/sharing/model';
import { dataset, ownedRecords, receivedSources } from './step-3h-data';

const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: string }): T => {
  if (!result.ok) throw new Error(`Audit fixture: ${result.error}`);
  return result.value;
};

const actorFor = (accountId: string, signal: AbortSignal): Actor => {
  const profile = directory.profile(accountId);
  const sessionId = directory.startSession(accountId);
  if (!profile || !sessionId) throw new Error('Audit fixture account is missing');
  return { id: accountId, sessionId, profile, signal };
};

/** Seed fixed synthetic collections using normal domain operations before rendering. */
export const prepareAudit = async () => {
  const workspace = workspaces.of(ALEX_ACCOUNT_ID);
  if (!workspace) throw new Error('Audit workspace is missing');
  const seeding = new AbortController();
  const alex = actorFor(ALEX_ACCOUNT_ID, seeding.signal);
  const casey = actorFor(CASEY_ACCOUNT_ID, seeding.signal);

  try {
    for (const [index, reminder] of dataset.reminders.entries()) {
      const history =
        index < 150
          ? Array.from({ length: 20 }, (_, day) => {
              const date = new Date(Date.UTC(2026, 10, day + 1)).toISOString().slice(0, 10);
              return {
                key: `audit-${index}-${day}`,
                dueOn: date,
                actedOn: date,
                outcome: 'completed' as const,
              };
            })
          : reminder.history;
      unwrap(
        workspace.records.replaceReminder(undefined, {
          ...reminder,
          ...(history ? { history } : {}),
        }),
      );
    }

    for (let index = 0; index < 1_000; index += 1) {
      unwrap(
        sharingService.saveContact(alex, {
          name: `Audit contact ${index}`,
          email: `audit-contact-${index}@example.com`,
          relationship: '',
        }),
      );
    }

    const documents = ownedRecords.filter((record) => record.kind === 'document');
    const attachments = workspace.attachments.open(seeding.signal);
    await Promise.all(
      documents.slice(0, 120).map(async (document, index) => {
        const file = {
          name: `audit-file-${index}.pdf`,
          size: 4096,
          type: 'application/pdf',
          lastModified: 0,
        };
        unwrap(
          await attachments.transfer(
            { id: `audit-file-${index}`, file, target: { kind: 'attach', document } },
            seeding.signal,
            () => undefined,
          ),
        );
      }),
    );

    const issue = (issuer: Actor, recipient: Actor, records: readonly LifeRecord[], id: string) => {
      const contact = sharingService
        .listContacts(issuer)
        .find(({ recipient: view }) => view?.id === recipient.id);
      if (!contact) throw new Error('Audit fixture trusted connection is missing');
      const draft = {
        contactId: contact.id,
        selections: records.map((record) => ({ source: toRecordRef(record), files: [] })),
      };
      return unwrap(
        sharingService.issue(issuer, draft, unwrap(sharingService.preview(issuer, draft)), id),
      );
    };
    const beacon = issue(casey, alex, receivedSources.slice(0, 1), 'audit-beacon');
    for (let offset = 1; offset < receivedSources.length; offset += 50)
      issue(
        casey,
        alex,
        receivedSources.slice(offset, offset + 50),
        `audit-received-batch-${offset}`,
      );
    for (let index = 0; index < 250; index += 1)
      issue(alex, casey, documents.slice(index, index + 1), `audit-outgoing-${index}`);

    document.documentElement.dataset.step3hAudit = JSON.stringify({
      owned: dataset.items.length + dataset.records.length,
      received: sharingService.receivedIndex(alex).length,
      reminders: workspace.records.snapshot().reminders.length,
      historyEntries: workspace.records
        .snapshot()
        .reminders.reduce((count, entry) => count + (entry.history?.length ?? 0), 0),
      contacts: sharingService.listContacts(alex).length,
      outgoing: sharingService.outgoing(alex).length,
      files: 120,
    });

    // Only this isolated build listens for a benchmark invalidation action. It
    // targets the single synthetic beacon created above and uses the ordinary grant service.
    window.addEventListener(
      'nithly:step3h-revoke-fixture',
      () => {
        const controller = new AbortController();
        const issuer = actorFor(CASEY_ACCOUNT_ID, controller.signal);
        try {
          unwrap(sharingService.revoke(issuer, beacon.id, beacon.revision));
        } finally {
          directory.endSession(issuer.id, issuer.sessionId);
          controller.abort();
        }
      },
      { once: true },
    );
  } finally {
    directory.endSession(alex.id, alex.sessionId);
    directory.endSession(casey.id, casey.sessionId);
    seeding.abort();
  }
};
