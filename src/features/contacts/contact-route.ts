// What the contacts list and a contact's page load, and the changes they send.
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type Params,
  type ShouldRevalidateFunctionArgs,
} from 'react-router';
import { z } from 'zod';
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import {
  bulkContacts,
  contactExportRequest,
  contactNoteInput,
  contactProperty,
  contactTagInput,
  contactViewInput,
  createContact,
  id,
  setContactMarketing,
  updateContact,
  type ResponseExport,
} from '@/api/contracts/contracts';
import type { ContactActivityPage } from '@/api/compatible';
import { campaignsApi } from '@/features/campaigns/api';
import { loadRunsAbout } from '@/features/automation/automation-route';
import { workspacesApi } from '@/features/workspaces/api';
import { can } from '@/lib/permissions';
import { pageMemory } from '@/lib/page-memory';
import { contactsApi } from './api';
import { readContactsQuery } from './contact-query';
import { plural, statusLabels } from './contact-words';

export const orgIdOf = (params: Params) => {
  const orgId = id.safeParse(params.orgId);
  if (!orgId.success) throw new Response(null, { status: 404 });
  return orgId.data;
};
const contactIdOf = (params: Params) => {
  const contactId = id.safeParse(params.contactId);
  if (!contactId.success) throw new Response(null, { status: 404 });
  return contactId.data;
};

export type ContactsResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  /** Field messages, from the page or the server. */
  fields?: Record<string, string>;
  download?: ResponseExport;
  /** The contact just added, a tag just made, a view just saved. */
  created?: string;
  tag?: { id: string; name: string };
  view?: string;
  activity?: ContactActivityPage;
};

const unavailable: ContactsResult = {
  error: { message: 'That action is unavailable.', requestId: undefined },
};

/** Fields a dialog shows its own message beside. */
const shown = new Set(['email', 'phone', 'name', 'note', 'confirm', 'text']);
/** The server's message for a field where one is shown, or else for the whole request. */
const failed = (error: unknown): ContactsResult => {
  const failure = formFailure(error);
  const fields = error instanceof ApiFailure ? error.fields : undefined;
  if (failure.code === 'contact_exists') {
    return {
      error: failure,
      ...(fields?.['contactId'] && { fields: { contactId: fields['contactId'] } }),
    };
  }
  return fields && Object.keys(fields).some((key) => shown.has(key))
    ? { fields }
    : { error: failure };
};

/** Where the list's search text is remembered while the dashboard stays open. */
export const searchMemory = (orgId: string) => `contacts-search:${orgId}`;

/* ------------------------------------------------------------------ list */

export const loadContacts = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = orgIdOf(params);
  const { signal } = request;
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  if (!can(organization, 'contacts.read')) return { organization, list: null };
  const query = readContactsQuery(
    new URL(request.url).searchParams,
    pageMemory.read(searchMemory(orgId)),
  );
  // Someone who can't see campaigns gets every contact: the server would refuse the rest.
  if (!can(organization, 'campaigns.read')) delete query.campaign;
  const options = requireAuthentication(contactsApi.options(orgId, signal));
  // Optional: only its name is shown.
  const campaign = query.campaign
    ? campaignsApi.campaign(orgId, query.campaign.id, signal).catch(() => null)
    : Promise.resolve(null);
  // Optional: the list still opens if the imports can't be read.
  const imports = can(organization, 'contacts.import')
    ? contactsApi.imports(orgId, signal).catch(() => [])
    : Promise.resolve([]);
  const page = requireAuthentication(contactsApi.search(orgId, query, signal)).then(
    (result) => ({ result, error: null }),
    (error: unknown) => {
      if (signal.aborted || !(error instanceof ApiFailure) || error.status < 500) throw error;
      return { result: null, error: error.message };
    },
  );
  const [found, choices, recent, from] = await Promise.all([page, options, imports, campaign]);
  return {
    organization,
    list: {
      query,
      ...found,
      options: choices,
      campaignName: from?.name ?? null,
      running: recent.find(({ state }) => state === 'running') ?? null,
    },
  };
};

const listIntent = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('create'), input: createContact }),
  z.object({ intent: z.literal('bulk'), input: bulkContacts }),
  z.object({ intent: z.literal('export'), input: contactExportRequest }),
  z.object({ intent: z.literal('create-tag'), input: contactTagInput }),
  z.object({ intent: z.literal('rename-tag'), tagId: id, input: contactTagInput }),
  z.object({ intent: z.literal('delete-tag'), tagId: id }),
  z.object({ intent: z.literal('save-view'), viewId: id.nullable(), input: contactViewInput }),
  z.object({ intent: z.literal('delete-view'), viewId: id }),
]);
export type ListIntent = z.input<typeof listIntent>;

const bulkNotice = (action: z.infer<typeof bulkContacts>['action'], changed: number) =>
  ({
    tag: `Tags added to ${plural(changed, 'contact')}.`,
    untag: `Tags removed from ${plural(changed, 'contact')}.`,
    status: `Status changed for ${plural(changed, 'contact')}.`,
    assign: `Owner changed for ${plural(changed, 'contact')}.`,
    delete: `${plural(changed, 'contact')} moved to Recently deleted.`,
    restore: `${plural(changed, 'contact')} restored.`,
  })[action];

export const manageContacts = async ({
  params,
  request,
}: ActionFunctionArgs): Promise<ContactsResult> => {
  const orgId = orgIdOf(params);
  const { signal } = request;
  const parsed = listIntent.safeParse(await request.json());
  if (!parsed.success) return unavailable;
  const body = parsed.data;
  try {
    switch (body.intent) {
      case 'create': {
        const { id: created } = await requireAuthentication(
          contactsApi.create(orgId, body.input, signal),
        );
        return { notice: 'Contact added.', created };
      }
      case 'bulk': {
        const { changed, skipped } = await requireAuthentication(
          contactsApi.bulk(orgId, body.input, signal),
        );
        const left = skipped > 0 ? ` ${plural(skipped, 'contact')} left as they were.` : '';
        return {
          notice: `${changed > 0 ? bulkNotice(body.input.action, changed) : 'Nothing changed.'}${left}`,
        };
      }
      case 'export':
        return {
          download: await requireAuthentication(contactsApi.export(orgId, body.input, signal)),
        };
      case 'create-tag':
        return {
          tag: await requireAuthentication(contactsApi.createTag(orgId, body.input.name, signal)),
        };
      case 'rename-tag':
        await requireAuthentication(
          contactsApi.renameTag(orgId, body.tagId, body.input.name, signal),
        );
        return { notice: 'Tag renamed.' };
      case 'delete-tag':
        await requireAuthentication(contactsApi.deleteTag(orgId, body.tagId, signal));
        return { notice: 'Tag deleted.' };
      case 'save-view': {
        const saved = await requireAuthentication(
          body.viewId
            ? contactsApi.updateView(orgId, body.viewId, body.input, signal)
            : contactsApi.createView(orgId, body.input, signal),
        );
        return { notice: 'View saved.', view: saved.id };
      }
      case 'delete-view':
        await requireAuthentication(contactsApi.deleteView(orgId, body.viewId, signal));
        return { notice: 'View deleted.' };
    }
  } catch (error) {
    return failed(error);
  }
};

/* ------------------------------------------------------------------ one contact */

export const loadContact = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = orgIdOf(params);
  const contactId = contactIdOf(params);
  const { signal } = request;
  const [organization, contact, activity, options] = await requireAuthentication(
    Promise.all([
      workspacesApi.organization(orgId, signal),
      contactsApi.contact(orgId, contactId, signal),
      contactsApi.activity(orgId, contactId, undefined, signal),
      contactsApi.options(orgId, signal),
    ]),
  );
  const runs = await loadRunsAbout(organization, { contactId }, signal);
  return { organization, contact, activity, options, runs };
};

const text = contactNoteInput.shape.text;
const contactIntent = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('activity'), cursor: z.string() }),
  z.object({ intent: z.literal('update'), input: updateContact }),
  z.object({ intent: z.literal('assign'), ownerId: id.nullable() }),
  z.object({ intent: z.literal('suggestion'), property: contactProperty, use: z.boolean() }),
  z.object({ intent: z.literal('marketing'), input: setContactMarketing }),
  z.object({ intent: z.literal('restrict'), restricted: z.boolean() }),
  z.object({ intent: z.enum(['delete', 'restore']) }),
  z.object({ intent: z.literal('erase'), confirm: z.string() }),
  z.object({ intent: z.literal('add-note'), text }),
  z.object({ intent: z.literal('edit-note'), noteId: id, text }),
  z.object({ intent: z.literal('delete-note'), noteId: id }),
]);
export type ContactIntent = z.input<typeof contactIntent>;

const updateNotice = ({ status, tagIds }: z.infer<typeof updateContact>) => {
  if (status) return `Status changed to ${statusLabels[status]}.`;
  return tagIds ? 'Tags saved.' : 'Contact saved.';
};

export const manageContact = async ({
  params,
  request,
}: ActionFunctionArgs): Promise<ContactsResult> => {
  const orgId = orgIdOf(params);
  const contactId = contactIdOf(params);
  const { signal } = request;
  const parsed = contactIntent.safeParse(await request.json());
  if (!parsed.success) return unavailable;
  const body = parsed.data;
  try {
    switch (body.intent) {
      case 'activity':
        return {
          activity: await requireAuthentication(
            contactsApi.activity(orgId, contactId, body.cursor, signal),
          ),
        };
      case 'update':
        await requireAuthentication(contactsApi.update(orgId, contactId, body.input, signal));
        return { notice: updateNotice(body.input) };
      case 'assign':
        await requireAuthentication(
          contactsApi.assign(orgId, contactId, { ownerId: body.ownerId }, signal),
        );
        return { notice: body.ownerId ? 'Owner changed.' : 'Owner removed.' };
      case 'suggestion':
        await requireAuthentication(
          contactsApi.resolveSuggestion(orgId, contactId, body.property, body.use, signal),
        );
        return { notice: body.use ? 'Contact updated.' : 'Suggestion dismissed.' };
      case 'marketing':
        await requireAuthentication(contactsApi.setMarketing(orgId, contactId, body.input, signal));
        return {
          notice: body.input.status === 'subscribed' ? 'Subscribed.' : 'Unsubscribed.',
        };
      case 'restrict':
        await requireAuthentication(
          contactsApi.restrict(orgId, contactId, body.restricted, signal),
        );
        return { notice: body.restricted ? 'Processing restricted.' : 'Restriction lifted.' };
      case 'delete':
        await requireAuthentication(contactsApi.delete(orgId, contactId, signal));
        return { notice: 'Contact moved to Recently deleted.' };
      case 'restore':
        await requireAuthentication(contactsApi.restore(orgId, contactId, signal));
        return { notice: 'Contact restored.' };
      case 'erase': {
        const { responses } = await requireAuthentication(
          contactsApi.erase(orgId, contactId, body.confirm, signal),
        );
        return { notice: `Erased, with ${plural(responses, 'response')}.` };
      }
      case 'add-note':
        await requireAuthentication(contactsApi.addNote(orgId, contactId, body.text, signal));
        return { notice: 'Note added.' };
      case 'edit-note':
        await requireAuthentication(
          contactsApi.editNote(orgId, contactId, body.noteId, body.text, signal),
        );
        return { notice: 'Note saved.' };
      case 'delete-note':
        await requireAuthentication(contactsApi.deleteNote(orgId, contactId, body.noteId, signal));
        return { notice: 'Note deleted.' };
    }
  } catch (error) {
    return failed(error);
  }
};

const readsOnly = z.object({ intent: z.literal('activity') });
/** Reading more activity changes nothing. After erasing there is no contact to read again. */
export const keepsContact = ({
  json,
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) => {
  if (readsOnly.safeParse(json).success) return false;
  const erased =
    z.object({ intent: z.literal('erase') }).safeParse(json).success &&
    z.object({ notice: z.string() }).safeParse(actionResult).success;
  return erased ? false : defaultShouldRevalidate;
};
