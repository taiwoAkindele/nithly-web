// A contact's timeline: responses, notes, and what the team changed.
import { useState, type ReactNode } from 'react';
import { Ellipsis } from 'lucide-react';
import { Link, useFetcher } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import {
  contactLimits,
  contactProperty,
  contactStatus,
  type ContactStatus,
} from '@/api/contracts/contracts';
import type { ContactActivity, ContactActivityPage } from '@/api/compatible';
import { RequestError } from '@/app/layout';
import { formatDateTime } from '@/components/dates';
import { useFeedback } from '@/hooks/use-feedback';
import { sendJson } from './contact-controls';
import type { ContactIntent, ContactsResult } from './contact-route';
import {
  marketingLabels,
  personName,
  propertyLabel,
  sourceName,
  statusLabels,
} from './contact-words';

const responsePath = (orgId: string, formId: string, submissionId: string) =>
  `/organizations/${orgId}/forms/${formId}?${new URLSearchParams({ tab: 'responses', response: submissionId }).toString()}`;

const statusName = (value: string | undefined) => {
  const parsed = contactStatus.safeParse(value);
  return parsed.success ? statusLabels[parsed.data satisfies ContactStatus] : 'another status';
};
const marketingName = (value: string | undefined) =>
  value === 'subscribed' || value === 'unsubscribed' || value === 'not_set'
    ? marketingLabels[value].toLowerCase()
    : 'changed';
const changedNames = (changes: readonly string[]) =>
  changes
    .map((key) => {
      const property = contactProperty.safeParse(key);
      return property.success ? propertyLabel(property.data).toLowerCase() : key;
    })
    .join(', ');

/** One entry as a sentence. Notes and responses have their own layout. */
const sentence = ({ type, actor, form, changes, assignee }: ContactActivity) => {
  const who = actor ? personName(actor) : null;
  const by = (done: string, passive: string) => (who ? `${who} ${done}` : passive);
  switch (type) {
    case 'created':
      return form ? `Contact created from ${form.name}` : by('added this contact', 'Contact added');
    case 'imported':
      return by('imported this contact', 'Contact imported');
    case 'edited':
      return by(`changed ${changedNames(changes)}`, `Changed ${changedNames(changes)}`);
    case 'status_changed':
      return by(
        `changed status to ${statusName(changes[0])}`,
        `Status changed to ${statusName(changes[0])}`,
      );
    case 'assigned': {
      if (!assignee) return by('removed the owner', 'Owner removed');
      return by(`assigned ${personName(assignee)}`, `Assigned to ${personName(assignee)}`);
    }
    case 'tags_changed':
      return by(`changed tags: ${changes.join(', ')}`, `Tags changed: ${changes.join(', ')}`);
    case 'marketing_changed':
      return `Marketing: ${marketingName(changes[0])}${who ? `, by ${who}` : ''}${form ? `, on ${form.name}` : ''}`;
    case 'restricted':
      return by('restricted processing', 'Processing restricted');
    case 'unrestricted':
      return by('lifted the restriction', 'Restriction lifted');
    case 'deleted':
      return by('deleted this contact', 'Contact deleted');
    case 'restored':
      return by('restored this contact', 'Contact restored');
    case 'response':
    case 'note':
      return '';
  }
};

const Entry = ({ at, children }: { at: string; children: ReactNode }) => (
  <li className="space-y-1 py-3 text-sm">
    {children}
    <p className="text-xs text-muted-foreground">{formatDateTime(at)}</p>
  </li>
);

const NoteEntry = ({
  item,
  note,
  canEdit,
  canDelete,
}: {
  item: ContactActivity;
  note: NonNullable<ContactActivity['note']>;
  canEdit: boolean;
  canDelete: boolean;
}) => {
  const saving = useFetcher<ContactsResult>();
  const [text, setText] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const pending = saving.state !== 'idle';
  useFeedback(saving, {
    onDone: () => {
      setText(null);
      setDeleting(false);
    },
  });
  const author = personName(item.actor);
  const send = (intent: Extract<ContactIntent, { noteId: string }>) =>
    void saving.submit(intent, sendJson);
  if (text !== null) {
    return (
      <li className="py-3">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            send({ intent: 'edit-note', noteId: note.id, text });
          }}
        >
          <Field label="Edit note">
            {(control) => (
              <Textarea
                {...control}
                value={text}
                maxLength={contactLimits.note}
                readOnly={pending}
                autoFocus
                onChange={(event) => setText(event.target.value)}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setText(null)}>
              Cancel
            </Button>
            <Button size="sm" type="submit" disabled={pending || !text.trim()}>
              {pending ? 'Saving…' : 'Save note'}
            </Button>
          </div>
        </form>
      </li>
    );
  }
  return (
    <Entry at={item.at}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="text-muted-foreground">
            {author} wrote a note{note.editedAt && ' (edited)'}
          </p>
          <p className="whitespace-pre-line wrap-anywhere">{note.text}</p>
        </div>
        {(canEdit || canDelete) && !deleting && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="size-9 px-0"
                aria-label={`Actions for the note by ${author}`}
              >
                <Ellipsis aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit && (
                <DropdownMenuItem onSelect={() => setText(note.text)}>Edit</DropdownMenuItem>
              )}
              {canDelete && (
                <DropdownMenuItem onSelect={() => setDeleting(true)}>Delete</DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {deleting && (
        <div className="flex flex-wrap items-center gap-2">
          <span>Delete this note for good?</span>
          <Button size="sm" variant="secondary" onClick={() => setDeleting(false)}>
            Keep it
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={pending}
            autoFocus
            onClick={() => send({ intent: 'delete-note', noteId: note.id })}
          >
            {pending ? 'Deleting…' : 'Delete note'}
          </Button>
        </div>
      )}
    </Entry>
  );
};

const ResponseEntry = ({ orgId, item }: { orgId: string; item: ContactActivity }) => {
  const source = sourceName(item.source);
  return (
    <Entry at={item.at}>
      <p className="wrap-anywhere">
        Submitted <span className="font-medium">{item.form?.name ?? 'a form'}</span>
        {item.form && item.submissionId && !item.responseDeleted && (
          <>
            {' '}
            <Link
              to={responsePath(orgId, item.form.id, item.submissionId)}
              className="underline underline-offset-4"
            >
              View response
            </Link>
          </>
        )}
        {item.responseDeleted && <span className="text-muted-foreground"> (response deleted)</span>}
      </p>
      {source && (
        <p className="text-muted-foreground wrap-anywhere">
          {source}
          {item.source?.campaign && ` · ${item.source.campaign}`}
        </p>
      )}
      {item.campaign && (
        <p className="text-muted-foreground wrap-anywhere">
          Campaign:{' '}
          <Link
            to={`/organizations/${orgId}/campaigns/${item.campaign.id}`}
            className="underline underline-offset-4"
          >
            {item.campaign.name}
          </Link>
        </p>
      )}
    </Entry>
  );
};

const AddNote = () => {
  const adding = useFetcher<ContactsResult>();
  const [text, setText] = useState('');
  const pending = adding.state !== 'idle';
  useFeedback(adding, { inlineErrors: true, onDone: () => setText('') });
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void adding.submit({ intent: 'add-note', text } satisfies ContactIntent, sendJson);
      }}
    >
      {!pending && adding.data?.error && <RequestError {...adding.data.error} />}
      <Field label="Write a note">
        {(control) => (
          <Textarea
            {...control}
            value={text}
            maxLength={contactLimits.note}
            readOnly={pending}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      <div className="flex justify-end">
        <Button size="sm" type="submit" disabled={pending || !text.trim()}>
          {pending ? 'Adding…' : 'Add note'}
        </Button>
      </div>
    </form>
  );
};

export const ActivitySection = ({
  orgId,
  activity,
  canWrite,
  canDeleteAny,
}: {
  orgId: string;
  activity: ContactActivityPage;
  canWrite: boolean;
  canDeleteAny: boolean;
}) => {
  const more = useFetcher<ContactsResult>();
  // Pages read after the first belong to it: once anything changes, the timeline starts over.
  const [later, setLater] = useState<{ first: ContactActivityPage; pages: ContactActivityPage[] }>({
    first: activity,
    pages: [],
  });
  const pages = later.first === activity ? later.pages : [];
  const pending = more.state !== 'idle';
  const [taken, setTaken] = useState<ContactActivityPage | undefined>(undefined);
  const arrived = more.data?.activity;
  if (arrived && !pending && taken !== arrived) {
    setTaken(arrived);
    setLater({ first: activity, pages: [...pages, arrived] });
  }
  useFeedback(more);
  const items = [activity, ...pages].flatMap((page) => page.items);
  const next = (pages.at(-1) ?? activity).next;
  return (
    <section aria-labelledby="contact-activity" className="space-y-4">
      <h2 id="contact-activity" className="text-lg font-semibold">
        Activity
      </h2>
      {canWrite && <AddNote />}
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ol className="divide-y divide-divider border-y border-divider">
          {items.map((item) => {
            if (item.type === 'response') {
              return <ResponseEntry key={item.id} orgId={orgId} item={item} />;
            }
            if (item.note) {
              return (
                <NoteEntry
                  key={item.id}
                  item={item}
                  note={item.note}
                  canEdit={canWrite && item.note.mine}
                  canDelete={canWrite && (item.note.mine || canDeleteAny)}
                />
              );
            }
            return (
              <Entry key={item.id} at={item.at}>
                <p className="wrap-anywhere">{sentence(item)}</p>
              </Entry>
            );
          })}
        </ol>
      )}
      {next && (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            void more.submit({ intent: 'activity', cursor: next } satisfies ContactIntent, sendJson)
          }
        >
          {pending ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </section>
  );
};
