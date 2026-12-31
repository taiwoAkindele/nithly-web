// The campaigns a form is part of, on the form's own page.
import { useState } from 'react';
import { Link, useFetcher } from 'react-router';
import { Button } from '@/components/ui/button';
import type { AssetCampaigns } from '@/api/contracts/contracts';
import { StatusBadge } from '@/components/status-badge';
import { ChoiceField } from '@/features/contacts/contact-controls';
import { FormDialog } from '@/features/contacts/contact-dialogs';
import { useFeedback } from '@/hooks/use-feedback';
import { campaignRequest, type CampaignsResult } from './campaign-route';
import { campaignPath, stateBadge } from './campaign-words';

export type FormCampaignsView = {
  used: AssetCampaigns['items'];
  /** What it can still be added to. Empty for people who can't change campaigns. */
  choices: readonly { id: string; name: string }[];
};

const AddToCampaignDialog = ({
  orgId,
  formId,
  choices,
  onClose,
}: {
  orgId: string;
  formId: string;
  choices: FormCampaignsView['choices'];
  onClose: () => void;
}) => {
  const adding = useFetcher<CampaignsResult>();
  const [campaignId, setCampaignId] = useState(choices.length === 1 ? (choices[0]?.id ?? '') : '');
  useFeedback(adding, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title="Add to a campaign"
      description="The campaign then shows how this form is doing. To credit responses to it, share the campaign’s tracking links to a page of your website that shows the form. A link straight to the form’s own page can’t be credited: those responses show “No source”."
      submit="Add to campaign"
      busyText="Adding…"
      fetcher={adding}
      valid={Boolean(campaignId)}
      onClose={onClose}
      onSubmit={() =>
        void adding.submit(
          ...campaignRequest(orgId, {
            intent: 'add-asset',
            campaignId,
            input: { type: 'form', formId },
          }),
        )
      }
    >
      <ChoiceField
        label="Campaign"
        value={campaignId}
        choices={[
          { value: '', label: 'Choose a campaign' },
          ...choices.map(({ id, name }) => ({ value: id, label: name })),
        ]}
        onChange={setCampaignId}
      />
    </FormDialog>
  );
};

export const FormCampaigns = ({
  orgId,
  formId,
  view: { used, choices },
}: {
  orgId: string;
  formId: string;
  view: FormCampaignsView;
}) => {
  const [adding, setAdding] = useState(false);
  if (used.length === 0 && choices.length === 0) return null;
  return (
    <section aria-labelledby="share-campaigns" className="space-y-3">
      <h2 id="share-campaigns" className="text-lg font-semibold">
        Campaigns
      </h2>
      <p className="text-sm text-muted-foreground">
        {used.length === 0
          ? 'This form isn’t part of a campaign.'
          : 'To see what each place brings, share a campaign’s tracking links to a page of your website that shows this form. Responses on the form’s own page show “No source”.'}
      </p>
      {used.length > 0 && (
        <ul className="divide-y divide-divider border-y border-divider text-sm">
          {used.map(({ assetId, campaign, state }) => (
            <li key={assetId} className="flex flex-wrap items-center gap-2 py-3">
              <Link to={campaignPath(orgId, campaign.id)} className="font-medium wrap-anywhere">
                {campaign.name}
              </Link>
              <StatusBadge status={stateBadge[state]} />
            </li>
          ))}
        </ul>
      )}
      {choices.length > 0 && (
        <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
          Add to a campaign
        </Button>
      )}
      {adding && (
        <AddToCampaignDialog
          orgId={orgId}
          formId={formId}
          choices={choices}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
};
