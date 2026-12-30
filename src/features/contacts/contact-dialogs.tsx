// The dialogs that add, change, move and erase contacts, from the list, a contact or a response.
import { useState, type ReactNode } from 'react';
import { Link, useFetcher, useNavigate } from 'react-router';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  contactLimits,
  contactPropertyKeys,
  contactStatus,
  contactStatuses,
  createContact,
  isPhone,
  type ContactDetail,
  type ContactProperty,
  type ContactValues,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { useFeedback } from '@/hooks/use-feedback';
import { asJson, ChoiceField, sendJson } from './contact-controls';
import type { ContactIntent, ContactsResult, ListIntent } from './contact-route';
import { contactPath, personName, propertyLabel, statusLabels } from './contact-words';

export const statusChoices = contactStatuses.map((value) => ({
  value,
  label: statusLabels[value],
}));
type Person = { id: string; name: string | null; email: string };
export const ownerChoices = (people: readonly Person[]) => [
  { value: '', label: 'Nobody' },
  ...people.map((person) => ({ value: person.id, label: personName(person) })),
];

/** A dialog with a form in it: title, fields, and one button that sends it. */
export const FormDialog = ({
  title,
  description,
  submit,
  busyText = 'Saving…',
  fetcher,
  valid = true,
  destructive = false,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  submit: string;
  busyText?: string;
  fetcher: {
    state: string;
    data?: { error?: { message: string; requestId: string | undefined } } | undefined;
  };
  valid?: boolean;
  destructive?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) => {
  const pending = fetcher.state !== 'idle';
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent {...(!description && { 'aria-describedby': undefined })}>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
          {description && (
            <DialogDescription className="wrap-anywhere">{description}</DialogDescription>
          )}
        </DialogHeader>
        <form
          className="space-y-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            // Dialogs open inside other forms' trees, and React bubbles through portals.
            event.stopPropagation();
            onSubmit();
          }}
        >
          {!pending && fetcher.data?.error && <RequestError {...fetcher.data.error} />}
          {children}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={pending || !valid}
              {...(destructive && { variant: 'destructive' as const })}
            >
              {pending ? busyText : submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/* ------------------------------------------------------------------ add and edit */

type Draft = { email: string; values: Record<ContactProperty, string> };
const draftOf = (contact?: ContactDetail): Draft => ({
  email: contact?.email ?? '',
  values: {
    fullName: contact?.values.fullName?.value ?? '',
    firstName: contact?.values.firstName?.value ?? '',
    lastName: contact?.values.lastName?.value ?? '',
    phone: contact?.values.phone?.value ?? '',
    company: contact?.values.company?.value ?? '',
    jobTitle: contact?.values.jobTitle?.value ?? '',
  },
});

const problemsOf = ({ email, values }: Draft): Record<string, string> => {
  const problems: Record<string, string> = {};
  const address = createContact.shape.email.safeParse(email.trim() || null);
  if (!address.success) problems['email'] = 'Enter an email address, such as name@example.com.';
  if (values.phone.trim() && !isPhone(values.phone.trim())) {
    problems['phone'] = 'Enter a phone number, such as +234 801 234 5678.';
  }
  const named = [email, values.fullName, values.firstName, values.lastName, values.phone];
  if (named.every((text) => !text.trim())) {
    problems['email'] = 'Enter a name, an email or a phone number.';
  }
  return problems;
};

const DetailFields = ({
  draft,
  onChange,
  problems,
  pending,
  emailHint,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  problems: Record<string, string>;
  pending: boolean;
  emailHint?: string;
}) => (
  <>
    <Field label="Email" error={problems['email']} {...(emailHint && { hint: emailHint })}>
      {(control) => (
        <Input
          {...control}
          type="email"
          autoComplete="off"
          maxLength={254}
          readOnly={pending}
          value={draft.email}
          onChange={(event) => onChange({ ...draft, email: event.target.value })}
        />
      )}
    </Field>
    <div className="grid gap-4 sm:grid-cols-2">
      {contactPropertyKeys.map((key) => (
        <Field key={key} label={propertyLabel(key)} error={problems[key]}>
          {(control) => (
            <Input
              {...control}
              type={key === 'phone' ? 'tel' : 'text'}
              autoComplete="off"
              maxLength={contactLimits.value}
              readOnly={pending}
              value={draft.values[key]}
              onChange={(event) =>
                onChange({ ...draft, values: { ...draft.values, [key]: event.target.value } })
              }
            />
          )}
        </Field>
      ))}
    </div>
  </>
);

/** Someone already has the address: a way to them instead of a dead end. */
const ExistingContact = ({
  orgId,
  result,
}: {
  orgId: string;
  result: ContactsResult | undefined;
}) => {
  const existing = result?.fields?.['contactId'];
  return existing ? (
    <p className="text-sm">
      <Link to={contactPath(orgId, existing)} className="font-medium">
        Open that contact
      </Link>
    </p>
  ) : null;
};

/** The parts of a request's answer that belong beside a field. */
const useProblems = (fetcher: { state: string; data?: ContactsResult | undefined }) => {
  const [local, setLocal] = useState<Record<string, string> | null>(null);
  const answered = fetcher.state === 'idle' ? (fetcher.data?.fields ?? {}) : {};
  return { problems: local ?? answered, setLocal };
};

export const AddContactDialog = ({
  orgId,
  submissionId,
  onClose,
}: {
  orgId: string;
  /** A response nobody is linked to: it then belongs to the new contact. */
  submissionId?: string;
  onClose: () => void;
}) => {
  const adding = useFetcher<ContactsResult>();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(draftOf);
  const [status, setStatus] = useState('new');
  // Pressing Add twice, or trying again after a lost connection, adds the person once.
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const { problems, setLocal } = useProblems(adding);
  useFeedback(adding, {
    inlineErrors: true,
    onDone: () => {
      const created = adding.data?.created;
      onClose();
      if (created) void navigate(contactPath(orgId, created));
    },
  });
  const change = (next: Draft) => {
    setDraft(next);
    setOperationId(crypto.randomUUID());
  };
  const submit = () => {
    const found = problemsOf(draft);
    setLocal(Object.keys(found).length > 0 ? found : null);
    if (Object.keys(found).length > 0) return;
    void adding.submit(
      {
        intent: 'create',
        input: {
          email: draft.email.trim() || null,
          values: draft.values,
          status: contactStatus.parse(status),
          tagIds: [],
          ...(submissionId && { submissionId }),
          operationId,
        },
      } satisfies ListIntent,
      { ...sendJson, action: `/organizations/${orgId}/contacts` },
    );
  };
  return (
    <FormDialog
      title={submissionId ? 'Create contact' : 'Add contact'}
      description={
        submissionId
          ? 'Say who sent this response. It’s then kept with their contact.'
          : 'Enter a name, an email or a phone number. The rest can wait.'
      }
      submit={submissionId ? 'Create contact' : 'Add contact'}
      busyText="Adding…"
      fetcher={adding}
      onSubmit={submit}
      onClose={onClose}
    >
      <ExistingContact orgId={orgId} result={adding.data} />
      <DetailFields
        draft={draft}
        onChange={change}
        problems={problems}
        pending={adding.state !== 'idle'}
        emailHint="Marketing stays “Not asked” until you record a choice."
      />
      <ChoiceField
        label="Status"
        value={status}
        choices={statusChoices}
        onChange={(next) => {
          setStatus(next);
          setOperationId(crypto.randomUUID());
        }}
      />
    </FormDialog>
  );
};

export const EditContactDialog = ({
  orgId,
  contact,
  onClose,
}: {
  orgId: string;
  contact: ContactDetail;
  onClose: () => void;
}) => {
  const saving = useFetcher<ContactsResult>();
  const [opened] = useState(() => draftOf(contact));
  const [draft, setDraft] = useState(opened);
  const { problems, setLocal } = useProblems(saving);
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  const submit = () => {
    const found = problemsOf(draft);
    setLocal(Object.keys(found).length > 0 ? found : null);
    if (Object.keys(found).length > 0) return;
    // Only what was changed here, so nothing else is claimed as this person's edit.
    const values: ContactValues = Object.fromEntries(
      contactPropertyKeys
        .filter((key) => draft.values[key].trim() !== opened.values[key])
        .map((key) => [key, draft.values[key]]),
    );
    const email = draft.email.trim().toLowerCase();
    if (Object.keys(values).length === 0 && email === opened.email) return onClose();
    void saving.submit(
      asJson({
        intent: 'update',
        input: {
          revision: contact.revision,
          ...(Object.keys(values).length > 0 && { values }),
          ...(email !== opened.email && { email: email || null }),
        },
      }),
      { ...sendJson, action: contactPath(orgId, contact.id) },
    );
  };
  return (
    <FormDialog
      title="Edit contact"
      submit="Save contact"
      fetcher={saving}
      onSubmit={submit}
      onClose={onClose}
    >
      <ExistingContact orgId={orgId} result={saving.data} />
      <DetailFields
        draft={draft}
        onChange={setDraft}
        problems={problems}
        pending={saving.state !== 'idle'}
      />
    </FormDialog>
  );
};

/* ------------------------------------------------------------------ one contact */

export const AssignDialog = ({
  orgId,
  contact,
  people,
  onClose,
}: {
  orgId: string;
  contact: ContactDetail;
  people: readonly Person[];
  onClose: () => void;
}) => {
  const assigning = useFetcher<ContactsResult>();
  const [owner, setOwner] = useState(contact.owner?.id ?? '');
  useFeedback(assigning, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title={`Assign ${contact.name}`}
      submit="Save owner"
      fetcher={assigning}
      onClose={onClose}
      onSubmit={() =>
        void assigning.submit(
          { intent: 'assign', ownerId: owner || null } satisfies ContactIntent,
          {
            ...sendJson,
            action: contactPath(orgId, contact.id),
          },
        )
      }
    >
      <ChoiceField
        label="Owner"
        value={people.some(({ id }) => id === owner) ? owner : ''}
        choices={ownerChoices(people)}
        onChange={setOwner}
        hint="Only people who can see contacts are listed."
        disabled={assigning.state !== 'idle'}
      />
    </FormDialog>
  );
};

export const MarketingDialog = ({
  orgId,
  contact,
  status,
  onClose,
}: {
  orgId: string;
  contact: ContactDetail;
  status: 'subscribed' | 'unsubscribed';
  onClose: () => void;
}) => {
  const saving = useFetcher<ContactsResult>();
  const [note, setNote] = useState('');
  const { problems, setLocal } = useProblems(saving);
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  const subscribing = status === 'subscribed';
  return (
    <FormDialog
      title={subscribing ? 'Record that they agreed?' : `Unsubscribe ${contact.name}?`}
      description={
        subscribing
          ? 'Only do this if the person told you they want marketing messages.'
          : 'They’re left out of marketing from now on, even if this contact or their responses are deleted.'
      }
      submit={subscribing ? 'Mark as subscribed' : 'Unsubscribe'}
      fetcher={saving}
      onClose={onClose}
      onSubmit={() => {
        if (subscribing && !note.trim()) {
          return setLocal({ note: 'Say how they agreed.' });
        }
        setLocal(null);
        return void saving.submit(
          { intent: 'marketing', input: { status, note } } satisfies ContactIntent,
          { ...sendJson, action: contactPath(orgId, contact.id) },
        );
      }}
    >
      {subscribing && (
        <Field
          label="How did they agree?"
          hint="Such as: asked for the newsletter by phone on 3 December."
          error={problems['note']}
        >
          {(control) => (
            <Textarea
              {...control}
              value={note}
              maxLength={contactLimits.consentNote}
              readOnly={saving.state !== 'idle'}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      )}
    </FormDialog>
  );
};

export const DeleteContactDialog = ({
  orgId,
  contact,
  onClose,
}: {
  orgId: string;
  contact: { id: string; name: string };
  onClose: () => void;
}) => {
  const deleting = useFetcher<ContactsResult>();
  const pending = deleting.state !== 'idle';
  useFeedback(deleting, { inlineErrors: true, onDone: onClose });
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="wrap-anywhere">Delete {contact.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Moves to Recently deleted for {contactLimits.recoveryDays} days. Form responses are
            kept.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!pending && deleting.data?.error && <RequestError {...deleting.data.error} />}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              void deleting.submit({ intent: 'delete' } satisfies ContactIntent, {
                ...sendJson,
                action: contactPath(orgId, contact.id),
              })
            }
          >
            {pending ? 'Deleting…' : 'Delete contact'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export const EraseContactDialog = ({
  orgId,
  contact,
  onClose,
}: {
  orgId: string;
  contact: ContactDetail;
  onClose: () => void;
}) => {
  const erasing = useFetcher<ContactsResult>();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState('');
  const pending = erasing.state !== 'idle';
  const expected = contact.email ?? 'ERASE';
  const typed = contact.email ? confirm.trim().toLowerCase() : confirm.trim();
  useFeedback(erasing, {
    inlineErrors: true,
    onDone: () => void navigate(`/organizations/${orgId}/contacts`, { replace: true }),
  });
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Erase personal data?</AlertDialogTitle>
          <AlertDialogDescription>
            Permanently removes this person’s contact, notes, responses and consent records. This
            can’t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form
          id="erase-contact"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void erasing.submit({ intent: 'erase', confirm: typed } satisfies ContactIntent, {
              ...sendJson,
              action: contactPath(orgId, contact.id),
            });
          }}
        >
          {!pending && erasing.data?.error && <RequestError {...erasing.data.error} />}
          <Field
            label={contact.email ? 'Type the email address to confirm' : 'Type ERASE to confirm'}
            {...(contact.email && { hint: contact.email })}
            error={pending ? undefined : erasing.data?.fields?.['confirm']}
          >
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={confirm}
                readOnly={pending}
                onChange={(event) => setConfirm(event.target.value)}
              />
            )}
          </Field>
        </form>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            type="submit"
            form="erase-contact"
            variant="destructive"
            disabled={pending || typed !== expected}
          >
            {pending ? 'Erasing…' : 'Erase personal data'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
