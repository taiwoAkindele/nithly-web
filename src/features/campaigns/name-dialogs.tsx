// Bringing older results into a campaign by the names their links carried, and letting go of one.
import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import type { CampaignNamesPreview, UnclaimedNames } from '@/api/contracts/contracts';
import { FormDialog } from '@/features/contacts/contact-dialogs';
import { plural } from '@/features/contacts/contact-words';
import { periodText } from '@/features/reports/report-period';
import { useFeedback } from '@/hooks/use-feedback';
import { answeredFields } from './campaign-dialogs';
import { campaignRequest, type CampaignsResult } from './campaign-route';

type Seen = UnclaimedNames['items'][number];
type Preview = CampaignNamesPreview['items'][number];

const resultsText = ({ results, firstSeen, lastSeen }: Seen) =>
  firstSeen && lastSeen
    ? [
        plural(results.conversions, 'conversion'),
        plural(results.newContacts, 'new contact'),
        plural(results.visits, 'visit'),
        periodText(firstSeen, lastSeen),
      ].join(', ')
    : 'Nothing recorded with this name yet.';
const problemText = ({ problem, claimedBy }: Preview) => {
  if (problem === 'unusable') return 'Nithly doesn’t record names like this. Use words and dashes.';
  return claimedBy
    ? `${claimedBy.name} already has this name.`
    : 'Another campaign already has this name.';
};

export const AddNameDialog = ({
  orgId,
  campaignId,
  onClose,
}: {
  orgId: string;
  campaignId: string;
  onClose: () => void;
}) => {
  const finding = useFetcher<CampaignsResult>();
  const checking = useFetcher<CampaignsResult>();
  const adding = useFetcher<CampaignsResult>();
  const [text, setText] = useState('');
  const { submit } = finding;
  const asked = useRef(false);
  useFeedback(finding);
  useFeedback(checking);
  useFeedback(adding, { inlineErrors: true, onDone: onClose });
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void submit(...campaignRequest(orgId, { intent: 'find-names', q: '' }));
  }, [orgId, submit]);

  const name = text.trim();
  const check = (value: string) => {
    setText(value);
    if (value.trim()) {
      void checking.submit(...campaignRequest(orgId, { intent: 'check-name', name: value.trim() }));
    }
  };
  const answer = checking.state === 'idle' ? checking.data?.preview : undefined;
  const preview = answer?.given === name ? answer : undefined;
  const unclaimed = finding.data?.unclaimed;
  const usable = preview && preview.problem === null;
  return (
    <FormDialog
      title="Add older results"
      description="Links made elsewhere carry a campaign name (utm_campaign). Add that name, and everything recorded with it counts here."
      submit={usable ? 'Add name' : 'Check name'}
      busyText="Adding…"
      fetcher={adding}
      valid={Boolean(name) && checking.state === 'idle'}
      onClose={onClose}
      onSubmit={() => {
        if (!usable) return check(text);
        void adding.submit(...campaignRequest(orgId, { intent: 'claim-name', campaignId, name }));
      }}
    >
      <Field
        label="Campaign name in the links"
        hint="Spelling matters: dec-sale and dec_sale are different names. Capitals don’t matter."
        announceError
        error={
          preview?.problem ? problemText(preview) : (answeredFields(adding)['name'] ?? undefined)
        }
      >
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            autoCapitalize="none"
            maxLength={200}
            readOnly={adding.state !== 'idle'}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        )}
      </Field>
      <p role="status" className="text-sm empty:hidden">
        {checking.state !== 'idle' && 'Checking…'}
        {usable && (
          <>
            <strong className="font-medium">{preview.name}</strong>: {resultsText(preview)}
          </>
        )}
      </p>
      {unclaimed && unclaimed.items.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Seen, but in no campaign</legend>
          <ul className="max-h-60 divide-y divide-divider overflow-y-auto rounded-md border border-divider">
            {unclaimed.items.map((seen) => (
              <li
                key={seen.name}
                className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
              >
                <span className="min-w-0">
                  <span className="block font-medium wrap-anywhere">{seen.name}</span>
                  <span className="block text-xs text-muted-foreground">{resultsText(seen)}</span>
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Choose ${seen.name}`}
                  onClick={() => check(seen.name)}
                >
                  Choose
                </Button>
              </li>
            ))}
          </ul>
          {unclaimed.more && (
            <p className="text-sm text-muted-foreground">
              There are more. Type a name above to check it.
            </p>
          )}
        </fieldset>
      )}
    </FormDialog>
  );
};

export const RemoveNameDialog = ({
  orgId,
  campaignId,
  name,
  onClose,
}: {
  orgId: string;
  campaignId: string;
  name: { id: string; name: string };
  onClose: () => void;
}) => {
  const removing = useFetcher<CampaignsResult>();
  useFeedback(removing, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title={`Remove ${name.name}?`}
      description="Everything recorded with this name stops counting here. Nothing is deleted, and you can add the name again."
      submit="Remove name"
      busyText="Removing…"
      fetcher={removing}
      destructive
      onClose={onClose}
      onSubmit={() =>
        void removing.submit(
          ...campaignRequest(orgId, { intent: 'release-name', campaignId, nameId: name.id }),
        )
      }
    >
      {null}
    </FormDialog>
  );
};
