// One contact: who they are, where they came from, what they agreed to and what happened.
import { useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { Link, useFetcher, useLoaderData } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  contactPropertyKeys,
  contactStatus,
  type ContactDetail,
  type ContactOptions,
  type ContactProperty,
  type ContactSource,
} from '@/api/contracts/contracts';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { useFeedback } from '@/hooks/use-feedback';
import { PageHeader } from '@/layouts/page-header';
import { channelText } from '@/lib/channels';
import { can } from '@/lib/permissions';
import { ActivitySection } from './contact-activity';
import { automationPath } from '@/features/automation/automation-words';
import { RunsAbout } from '@/features/automation/run-details';
import { asJson, sendJson, TagPicker } from './contact-controls';
import {
  AssignDialog,
  DeleteContactDialog,
  EditContactDialog,
  EraseContactDialog,
  FormDialog,
  MarketingDialog,
  statusChoices,
} from './contact-dialogs';
import type { ContactIntent, ContactsResult, loadContact } from './contact-route';
import {
  daysLeft,
  marketingLabels,
  originLabels,
  personName,
  plural,
  propertyLabel,
  sourceName,
} from './contact-words';

type Send = (intent: ContactIntent) => void;
type ValueView = NonNullable<ContactDetail['values']['phone']>;

/** Who or what gave a value, and when. */
const Provenance = ({ value: { provenance } }: { value: ValueView }) => {
  const { by, form, person, at, responseDeleted } = provenance;
  return (
    <p className="text-xs text-muted-foreground wrap-anywhere">
      {by === 'response' && `From ${form?.name ?? 'a form'}`}
      {by === 'member' && `Set by ${personName(person)}`}
      {by === 'import' && `Imported by ${personName(person)}`}, {formatDateTime(at)}
      {responseDeleted && ' (response deleted)'}
    </p>
  );
};

const Suggestion = ({
  property,
  value,
  busy,
  onAnswer,
}: {
  property: ContactProperty;
  value: ValueView;
  busy: boolean;
  onAnswer: (use: boolean) => void;
}) => {
  const label = propertyLabel(property).toLowerCase();
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-divider bg-raised p-3">
      <p className="min-w-0 flex-1 basis-48 wrap-anywhere">
        A response gave a different {label}: <strong className="font-medium">{value.value}</strong>
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          aria-label={`Use the new ${label}`}
          onClick={() => onAnswer(true)}
        >
          Use
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          aria-label={`Dismiss the new ${label}`}
          onClick={() => onAnswer(false)}
        >
          Dismiss
        </Button>
      </div>
    </div>
  );
};

const TagsDialog = ({
  orgId,
  contact,
  tags,
  onClose,
}: {
  orgId: string;
  contact: ContactDetail;
  tags: ContactOptions['tags'];
  onClose: () => void;
}) => {
  const saving = useFetcher<ContactsResult>();
  const [tagIds, setTagIds] = useState(() => contact.tags.map(({ id }) => id));
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title={`Tags for ${contact.name}`}
      submit="Save tags"
      fetcher={saving}
      onClose={onClose}
      onSubmit={() => void saving.submit(asJson({ intent: 'update', input: { tagIds } }), sendJson)}
    >
      <TagPicker
        orgId={orgId}
        tags={tags}
        selected={tagIds}
        onChange={setTagIds}
        canCreate
        disabled={saving.state !== 'idle'}
      />
    </FormDialog>
  );
};

const SourceValue = ({ source }: { source: ContactSource | null }) =>
  source ? (
    <>
      <p className="wrap-anywhere">
        {sourceName(source)}
        <span className="text-muted-foreground"> · {channelText[source.channel]}</span>
      </p>
      {source.campaign && (
        <p className="text-muted-foreground wrap-anywhere">Campaign: {source.campaign}</p>
      )}
      <p className="text-xs text-muted-foreground">{formatDateTime(source.at)}</p>
    </>
  ) : (
    <span className="text-muted-foreground">No source</span>
  );

const MarketingSection = ({
  contact: { marketing },
  canChange,
  onChange,
}: {
  contact: ContactDetail;
  canChange: boolean;
  onChange: (status: 'subscribed' | 'unsubscribed') => void;
}) => (
  <SettingsSection id="contact-marketing" title="Marketing">
    <SettingsRow
      label="Preference"
      action={
        canChange && (
          <div className="flex flex-wrap gap-2">
            {marketing.status !== 'subscribed' && (
              <Button size="sm" variant="secondary" onClick={() => onChange('subscribed')}>
                Mark as subscribed
              </Button>
            )}
            {marketing.status !== 'unsubscribed' && (
              <Button size="sm" variant="secondary" onClick={() => onChange('unsubscribed')}>
                Unsubscribe
              </Button>
            )}
          </div>
        )
      }
    >
      <p>{marketingLabels[marketing.status]}</p>
      {marketing.evidence && (
        <p className="text-muted-foreground whitespace-pre-line wrap-anywhere">
          “{marketing.evidence}”
        </p>
      )}
      {marketing.at && (
        <p className="text-xs text-muted-foreground wrap-anywhere">
          {marketing.by === 'form' && `On ${marketing.form?.name ?? 'a form'}, `}
          {marketing.by === 'member' && 'Recorded by the team, '}
          {marketing.by === 'import' && 'From an import, '}
          {formatDateTime(marketing.at)}
        </p>
      )}
      {marketing.reviewNeeded && (
        <p className="mt-2">
          They unsubscribed before, then agreed again on a form. They stay unsubscribed until
          someone confirms it with them.
        </p>
      )}
    </SettingsRow>
  </SettingsSection>
);

type OpenDialog =
  'edit' | 'tags' | 'assign' | 'delete' | 'erase' | 'subscribed' | 'unsubscribed' | null;

export const ContactPage = () => {
  const { organization, contact, activity, options, runs } = useLoaderData<typeof loadContact>();
  const changing = useFetcher<ContactsResult>();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  useFeedback(changing);
  const orgId = organization.id;
  const busy = changing.state !== 'idle';
  const send: Send = (intent) => void changing.submit(asJson(intent), sendJson);
  const close = () => setDialog(null);

  const live = !contact.deleted && !contact.restricted;
  const canEdit = can(organization, 'contacts.edit') && live;
  const canAssign = can(organization, 'contacts.assign') && live;
  const canDelete = can(organization, 'contacts.delete');
  const canRestrict = can(organization, 'contacts.edit') && !contact.deleted;
  const canErase = can(organization, 'submissions.delete');
  const properties = contactPropertyKeys.filter(
    (key) => contact.values[key] ?? contact.suggestions[key],
  );
  const reach = [contact.email, contact.owner ? `Owner: ${personName(contact.owner)}` : 'No owner'];
  const hasMenu = canAssign || canRestrict || (canDelete && live) || canErase;

  return (
    <div className="min-w-0">
      <p className="mb-3 text-sm">
        <Link to={`/organizations/${orgId}/contacts`} className="text-muted-foreground">
          ← All contacts
        </Link>
      </p>
      <PageHeader
        title={contact.name}
        badge={contact.restricted && <StatusBadge status="restricted" />}
        description={reach.filter(Boolean).join(' · ')}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={contact.status}
              disabled={!canEdit || busy}
              onValueChange={(value) =>
                send({ intent: 'update', input: { status: contactStatus.parse(value) } })
              }
            >
              <SelectTrigger aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusChoices.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canEdit && (
              <Button size="sm" onClick={() => setDialog('edit')}>
                Edit
              </Button>
            )}
            {hasMenu && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="size-9 px-0"
                    aria-label={`More actions for ${contact.name}`}
                    disabled={busy}
                  >
                    <Ellipsis aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canAssign && (
                    <DropdownMenuItem onSelect={() => setDialog('assign')}>Assign</DropdownMenuItem>
                  )}
                  {canRestrict && (
                    <DropdownMenuItem
                      onSelect={() => send({ intent: 'restrict', restricted: !contact.restricted })}
                    >
                      {contact.restricted ? 'Lift the restriction' : 'Restrict processing'}
                    </DropdownMenuItem>
                  )}
                  {((canDelete && live) || canErase) && (canAssign || canRestrict) && (
                    <DropdownMenuSeparator />
                  )}
                  {canDelete && live && (
                    <DropdownMenuItem onSelect={() => setDialog('delete')}>
                      Delete contact
                    </DropdownMenuItem>
                  )}
                  {canErase && (
                    <DropdownMenuItem variant="destructive" onSelect={() => setDialog('erase')}>
                      Erase personal data
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        }
      />
      <div className="space-y-6">
        {contact.deleted && (
          <Alert variant="warning" title="This contact was deleted">
            <p>
              {contact.purgeAt
                ? `It goes for good in ${plural(daysLeft(contact.purgeAt), 'day')}.`
                : 'It goes for good soon.'}
            </p>
            {canDelete && (
              <Button
                size="sm"
                className="mt-3"
                disabled={busy}
                onClick={() => send({ intent: 'restore' })}
              >
                {busy ? 'Restoring…' : 'Restore contact'}
              </Button>
            )}
          </Alert>
        )}
        {contact.restricted && (
          <Alert variant="info" title="Processing is restricted">
            It’s kept and readable here, but left out of exports, and nothing about it can change
            until the restriction is lifted.
          </Alert>
        )}
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <div className="min-w-0 space-y-10">
            <SettingsSection id="contact-details" title="Details">
              {properties.map((key) => {
                const value = contact.values[key];
                const suggestion = contact.suggestions[key];
                return (
                  <SettingsRow key={key} label={propertyLabel(key)}>
                    {value ? (
                      <>
                        <p className="wrap-anywhere">{value.value}</p>
                        <Provenance value={value} />
                      </>
                    ) : (
                      <span className="text-muted-foreground">Empty</span>
                    )}
                    {suggestion && canEdit && (
                      <Suggestion
                        property={key}
                        value={suggestion}
                        busy={busy}
                        onAnswer={(use) => send({ intent: 'suggestion', property: key, use })}
                      />
                    )}
                  </SettingsRow>
                );
              })}
              <SettingsRow
                label="Tags"
                action={
                  canEdit && (
                    <Button size="sm" variant="secondary" onClick={() => setDialog('tags')}>
                      Change tags
                    </Button>
                  )
                }
              >
                {contact.tags.length === 0 ? (
                  <span className="text-muted-foreground">None</span>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {contact.tags.map((tag) => (
                      <li key={tag.id} className="max-w-full">
                        <Badge variant="outline" className="max-w-full shrink">
                          <span className="truncate">{tag.name}</span>
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </SettingsRow>
              <SettingsRow label="Added">
                {formatDateTime(contact.createdAt)}
                <p className="text-xs text-muted-foreground wrap-anywhere">
                  {originLabels[contact.origin]}
                  {contact.createdForm && `: ${contact.createdForm.name}`}
                  {!contact.createdForm &&
                    contact.createdBy &&
                    `: ${personName(contact.createdBy)}`}
                </p>
              </SettingsRow>
            </SettingsSection>
            <SettingsSection id="contact-sources" title="Where they came from">
              <SettingsRow label="Original">
                <SourceValue source={contact.originalSource} />
              </SettingsRow>
              <SettingsRow label="Latest">
                <SourceValue source={contact.latestSource} />
              </SettingsRow>
            </SettingsSection>
            <MarketingSection contact={contact} canChange={canEdit} onChange={setDialog} />
            {runs && (
              <section aria-labelledby="contact-automation" className="space-y-3">
                <h2 id="contact-automation" className="text-lg font-semibold">
                  Automation
                </h2>
                <RunsAbout
                  orgId={orgId}
                  runs={runs}
                  empty="No workflow has run for this contact."
                />
                {runs.total > runs.items.length && (
                  <p className="text-sm">
                    <Link to={`${automationPath(orgId)}?tab=history&contactId=${contact.id}`}>
                      See all {runs.total.toLocaleString()} runs
                    </Link>
                  </p>
                )}
              </section>
            )}
          </div>
          <ActivitySection
            key={contact.id}
            orgId={orgId}
            activity={activity}
            canWrite={canEdit}
            canDeleteAny={canDelete}
          />
        </div>
      </div>
      {dialog === 'edit' && <EditContactDialog orgId={orgId} contact={contact} onClose={close} />}
      {dialog === 'tags' && (
        <TagsDialog orgId={orgId} contact={contact} tags={options.tags} onClose={close} />
      )}
      {dialog === 'assign' && (
        <AssignDialog orgId={orgId} contact={contact} people={options.people} onClose={close} />
      )}
      {dialog === 'delete' && (
        <DeleteContactDialog orgId={orgId} contact={contact} onClose={close} />
      )}
      {dialog === 'erase' && <EraseContactDialog orgId={orgId} contact={contact} onClose={close} />}
      {(dialog === 'subscribed' || dialog === 'unsubscribed') && (
        <MarketingDialog orgId={orgId} contact={contact} status={dialog} onClose={close} />
      )}
    </div>
  );
};
