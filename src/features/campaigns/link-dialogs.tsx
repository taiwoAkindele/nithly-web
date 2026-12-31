// Creating a tracking link, renaming one, and sharing it by address or QR code.
import { lazy, Suspense, useState } from 'react';
import { useFetcher } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CopyField } from '@/components/copy-field';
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
import {
  campaignChannel,
  campaignLimits,
  type CampaignChannel,
  type CampaignOptions,
  type TrackingLink,
} from '@/api/contracts/contracts';
import { ChoiceField } from '@/features/contacts/contact-controls';
import { FormDialog } from '@/features/contacts/contact-dialogs';
import { CheckField } from '@/features/forms/builder-controls';
import { useFeedback } from '@/hooks/use-feedback';
import { answeredFields } from './campaign-dialogs';
import { campaignRequest, type CampaignsResult } from './campaign-route';
import { channelChoices, channelOf } from './campaign-words';

const QrCode = lazy(() => import('./qr-code'));

type Draft = {
  name: string;
  campaignId: string;
  channel: CampaignChannel;
  paid: boolean;
  type: 'form' | 'page';
  formId: string;
  websiteId: string;
  url: string;
  source: string;
  medium: string;
  campaign: string;
  content: string;
  term: string;
};
/** The source and medium a channel suggests. "Other" suggests nothing, so what's typed stays. */
const suggested = (key: CampaignChannel, paid: boolean) => {
  const channel = channelOf(key);
  return { source: channel?.source ?? '', medium: (paid ? channel?.paid : channel?.organic) ?? '' };
};

type Website = CampaignOptions['websites'][number];
/** Where a website's pages start, or nothing while it has no verified domain. */
const homeOf = (website?: Website) =>
  website?.hostnames[0] ? `https://${website.hostnames[0]}/` : '';

const pageProblems = (draft: Draft, website?: Website): Record<string, string> => {
  if (!website) return { websiteId: 'Choose a website.' };
  if (website.hostnames.length === 0) return { websiteId: 'Verify this website’s domain first.' };
  const address = draft.url.trim();
  if (!URL.canParse(address)) {
    return { destination: 'Enter a whole address, starting with https://.' };
  }
  return website.hostnames.includes(new URL(address).hostname)
    ? {}
    : { destination: `Enter a page on ${website.name}, or choose another website.` };
};

/** What must be filled in before the server is asked. The rest of the rules are the server's. */
const problemsOf = (draft: Draft, website?: Website) => {
  const problems: Record<string, string> = {};
  if (!draft.campaignId) problems['campaignId'] = 'Choose a campaign.';
  if (!draft.name.trim()) problems['name'] = 'Enter a name.';
  if (draft.type === 'form' && !draft.formId) problems['destination'] = 'Choose a form.';
  if (draft.type === 'page') Object.assign(problems, pageProblems(draft, website));
  for (const key of ['source', 'medium'] as const) {
    if (!draft[key].trim()) problems[`tags.${key}`] = 'Enter a word, such as newsletter.';
  }
  return problems;
};
const tagProblem = (problems: Record<string, string>) =>
  Object.keys(problems).some((key) => key.startsWith('tags.'));

export const CreateLinkDialog = ({
  orgId,
  campaign,
  campaigns = [],
  options,
  onClose,
}: {
  orgId: string;
  /** The campaign it is for, when that is settled. */
  campaign?: { id: string; name: string };
  campaigns?: readonly { id: string; name: string }[];
  options: CampaignOptions;
  onClose: () => void;
}) => {
  const creating = useFetcher<CampaignsResult>();
  const verified = options.websites.filter(({ hostnames }) => hostnames.length > 0);
  const only = verified.length === 1 ? verified[0] : undefined;
  const [draft, setDraft] = useState<Draft>({
    name: '',
    campaignId: campaign?.id ?? '',
    channel: 'whatsapp',
    paid: false,
    type: options.forms.length > 0 ? 'form' : 'page',
    formId: options.forms.length === 1 ? (options.forms[0]?.id ?? '') : '',
    websiteId: only?.id ?? '',
    url: homeOf(only),
    ...suggested('whatsapp', false),
    campaign: '',
    content: '',
    term: '',
  });
  const [operationId, setOperationId] = useState(() => crypto.randomUUID());
  const [local, setLocal] = useState<Record<string, string> | null>(null);
  const [showTags, setShowTags] = useState(false);
  useFeedback(creating, { inlineErrors: true });
  const pending = creating.state !== 'idle';
  const website = options.websites.find(({ id }) => id === draft.websiteId);
  const hosts = website?.hostnames ?? [];
  const problems = local ?? answeredFields(creating);
  const change = (next: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setLocal({});
    setOperationId(crypto.randomUUID());
  };
  const made = creating.data?.link;
  if (made) return <ShareLinkDialog link={made} title="Your link is ready" onClose={onClose} />;

  const text = (key: 'source' | 'medium' | 'campaign' | 'content' | 'term', label: string) => (
    <Field label={label} error={problems[`tags.${key}`]}>
      {(control) => (
        <Input
          {...control}
          autoComplete="off"
          autoCapitalize="none"
          maxLength={campaignLimits.tag}
          readOnly={pending}
          value={draft[key]}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      )}
    </Field>
  );
  return (
    <FormDialog
      title="Create a tracking link"
      description="Share a different link in each place, and Nithly shows what each one brings."
      submit="Create link"
      busyText="Creating…"
      fetcher={creating}
      onClose={onClose}
      onSubmit={() => {
        const found = problemsOf(draft, website);
        setLocal(found);
        if (tagProblem(found)) setShowTags(true);
        if (Object.keys(found).length > 0) return;
        setLocal(null);
        const optional = (value: string) => value.trim() || null;
        void creating.submit(
          ...campaignRequest(orgId, {
            intent: 'create-link',
            input: {
              campaignId: draft.campaignId,
              name: draft.name.trim(),
              destination:
                draft.type === 'form'
                  ? { type: 'form', formId: draft.formId }
                  : { type: 'page', url: draft.url.trim() },
              channel: draft.channel,
              paid: draft.paid,
              tags: {
                source: draft.source,
                medium: draft.medium,
                ...(draft.campaign.trim() && { campaign: draft.campaign }),
                content: optional(draft.content),
                term: optional(draft.term),
              },
              operationId,
            },
          }),
        );
      }}
    >
      {!campaign && (
        <ChoiceField
          label="Campaign"
          value={draft.campaignId}
          disabled={pending}
          choices={[
            { value: '', label: 'Choose a campaign' },
            ...campaigns.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          error={problems['campaignId']}
          onChange={(campaignId) => change({ campaignId })}
        />
      )}
      <Field
        label="Name"
        hint="Only your team sees it. Such as Shop window."
        error={problems['name']}
      >
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            maxLength={campaignLimits.linkName}
            readOnly={pending}
            value={draft.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        )}
      </Field>
      <ChoiceField
        label="Where you’ll share it"
        value={draft.channel}
        disabled={pending}
        choices={channelChoices}
        onChange={(value) => {
          const channel = campaignChannel.parse(value);
          if (channel === 'other') setShowTags(true);
          change({ channel, ...suggested(channel, draft.paid) });
        }}
      />
      <CheckField
        label="This is a paid advert"
        checked={draft.paid}
        disabled={pending}
        onChange={(paid) => change({ paid, ...suggested(draft.channel, paid) })}
      />
      <ChoiceField
        label="Where it leads"
        value={draft.type}
        disabled={pending}
        choices={[
          { value: 'form', label: 'A form’s own page' },
          { value: 'page', label: 'A page on your website' },
        ]}
        onChange={(type) => change({ type: type === 'form' ? 'form' : 'page' })}
      />
      {draft.type === 'form' ? (
        <ChoiceField
          label="Form"
          value={draft.formId}
          disabled={pending}
          choices={[
            { value: '', label: 'Choose a published form' },
            ...options.forms.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          hint={
            options.forms.length === 0
              ? 'No form is published yet.'
              : 'Responses arrive as usual, but aren’t credited to the campaign. To credit them, link to a page on your website that has your form.'
          }
          error={problems['destination']}
          onChange={(formId) => change({ formId })}
        />
      ) : (
        <>
          <ChoiceField
            label="Website"
            value={draft.websiteId}
            disabled={pending}
            choices={[
              {
                value: '',
                label: options.websites.length > 0 ? 'Choose a website' : 'No websites yet',
              },
              ...options.websites.map(({ id, name }) => ({ value: id, label: name })),
            ]}
            {...(website &&
              hosts.length === 0 && {
                hint: 'Its domain isn’t verified yet. Verify it first, then create the link.',
              })}
            error={problems['websiteId']}
            onChange={(websiteId) =>
              change({
                websiteId,
                url: homeOf(options.websites.find(({ id }) => id === websiteId)),
              })
            }
          />
          {hosts.length > 0 && (
            <Field
              label="Page address"
              hint={`On ${hosts.slice(0, 3).join(', ')}${hosts.length > 3 ? ' or another verified domain' : ''}.`}
              error={problems['destination']}
            >
              {(control) => (
                <Input
                  {...control}
                  type="url"
                  autoComplete="off"
                  maxLength={campaignLimits.url}
                  readOnly={pending}
                  value={draft.url}
                  onChange={(event) => change({ url: event.target.value })}
                />
              )}
            </Field>
          )}
        </>
      )}
      <details
        open={showTags || tagProblem(problems)}
        onToggle={(event) => setShowTags(event.currentTarget.open)}
      >
        <summary className="cursor-pointer text-sm font-medium">Tags in the link</summary>
        <div className="mt-3 space-y-4">
          <p className="text-sm text-muted-foreground">
            These identify the link and can’t change once it’s created. Leave out personal details:
            anyone with the link can read them.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {text('source', 'Source')}
            {text('medium', 'Medium')}
            {text('content', 'Content (optional)')}
            {text('term', 'Term (optional)')}
          </div>
          <Field
            label="Campaign name in the link (optional)"
            hint="Leave empty to use the campaign’s usual one."
            error={problems['tags.campaign']}
          >
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                autoCapitalize="none"
                maxLength={campaignLimits.tag}
                readOnly={pending}
                value={draft.campaign}
                onChange={(event) => change({ campaign: event.target.value })}
              />
            )}
          </Field>
        </div>
      </details>
    </FormDialog>
  );
};

export const ShareLinkDialog = ({
  link,
  title = link.name,
  onClose,
}: {
  link: TrackingLink;
  title?: string;
  onClose: () => void;
}) => (
  <Dialog open onOpenChange={(open) => !open && onClose()}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
        <DialogDescription>
          Share the link, or print its QR code. Nithly counts the visits and responses they bring,
          not scans.
        </DialogDescription>
      </DialogHeader>
      {link.url ? (
        <>
          <CopyField label="Tracking link" value={link.url} />
          <Suspense
            fallback={
              <p role="status" className="text-sm text-muted-foreground">
                Drawing the QR code…
              </p>
            }
          >
            <QrCode name={link.name} url={link.url} />
          </Suspense>
        </>
      ) : (
        <Alert variant="warning" title="This link has no address yet">
          This server has no public address for forms. Ask whoever runs Nithly for your team to set
          one up.
        </Alert>
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Done</Button>
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  </Dialog>
);

export const RenameLinkDialog = ({
  orgId,
  link,
  onClose,
}: {
  orgId: string;
  link: TrackingLink;
  onClose: () => void;
}) => {
  const saving = useFetcher<CampaignsResult>();
  const [name, setName] = useState(link.name);
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title="Rename link"
      description="Only your team sees the name. The link itself stays the same."
      submit="Save name"
      fetcher={saving}
      valid={Boolean(name.trim())}
      onClose={onClose}
      onSubmit={() =>
        void saving.submit(
          ...campaignRequest(orgId, {
            intent: 'update-link',
            linkId: link.id,
            input: { name: name.trim() },
          }),
        )
      }
    >
      <Field label="Name">
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            autoFocus
            maxLength={campaignLimits.linkName}
            readOnly={saving.state !== 'idle'}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
      </Field>
    </FormDialog>
  );
};
