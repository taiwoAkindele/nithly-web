// What a campaign is: its details, its goals and the names its results are found by.
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { CampaignDetail, CampaignOptions } from '@/api/contracts/contracts';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';
import { formatDateTime } from '@/components/dates';
import { personName } from '@/features/contacts/contact-words';
import { EditCampaignDialog, GoalsDialog } from './campaign-dialogs';
import { datesText, goalName, metricLabels, objectiveLabels } from './campaign-words';
import { AddNameDialog, RemoveNameDialog } from './name-dialogs';

const Empty = ({ text = 'Not set' }: { text?: string }) => (
  <span className="text-muted-foreground">{text}</span>
);

type OpenDialog =
  | { kind: 'details' | 'goals' | 'add-name' }
  | { kind: 'remove-name'; name: { id: string; name: string } };

export const CampaignSettings = ({
  orgId,
  campaign,
  options,
  canManage,
}: {
  orgId: string;
  campaign: CampaignDetail;
  options: CampaignOptions;
  canManage: boolean;
}) => {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const close = () => setDialog(null);
  const { createdBy, updatedBy } = campaign;
  return (
    <div className="space-y-10">
      <SettingsSection id="campaign-details" title="Details">
        <SettingsRow
          label="Name"
          action={
            canManage && (
              <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'details' })}>
                Edit details
              </Button>
            )
          }
        >
          <span className="font-medium wrap-anywhere">{campaign.name}</span>
        </SettingsRow>
        <SettingsRow label="Description">
          {campaign.description ? (
            <p className="whitespace-pre-line wrap-anywhere">{campaign.description}</p>
          ) : (
            <Empty />
          )}
        </SettingsRow>
        <SettingsRow label="Objective">
          {campaign.objective ? objectiveLabels[campaign.objective] : <Empty />}
        </SettingsRow>
        <SettingsRow label="Audience">
          {campaign.audience ? (
            <span className="wrap-anywhere">{campaign.audience}</span>
          ) : (
            <Empty />
          )}
        </SettingsRow>
        <SettingsRow label="Dates">
          {datesText(campaign.startsOn, campaign.endsOn)}
          <p className="text-muted-foreground">
            They set its state and what its goals cover, never which results count.
          </p>
        </SettingsRow>
        <SettingsRow label="Owner">
          {campaign.owner ? (
            <span className="wrap-anywhere">{personName(campaign.owner)}</span>
          ) : (
            <Empty text="Nobody" />
          )}
        </SettingsRow>
        <SettingsRow label="Created">
          {formatDateTime(campaign.createdAt)}
          <p className="text-xs text-muted-foreground wrap-anywhere">By {personName(createdBy)}</p>
        </SettingsRow>
        <SettingsRow label="Last changed">
          {formatDateTime(campaign.updatedAt)}
          <p className="text-xs text-muted-foreground wrap-anywhere">By {personName(updatedBy)}</p>
        </SettingsRow>
      </SettingsSection>
      <SettingsSection id="campaign-goal-settings" title="Goals">
        <SettingsRow
          label="Targets"
          action={
            canManage && (
              <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'goals' })}>
                {campaign.goals.length === 0 ? 'Add goals' : 'Change goals'}
              </Button>
            )
          }
        >
          {campaign.goals.length === 0 ? (
            <Empty text="None yet" />
          ) : (
            <ul className="space-y-1">
              {campaign.goals.map((goal, index) => (
                <li key={index} className="wrap-anywhere">
                  {goalName(goal)}: {goal.target.toLocaleString()}
                  {goal.label && (
                    <span className="text-muted-foreground">
                      {' '}
                      ({metricLabels[goal.metric].toLowerCase()})
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </SettingsRow>
      </SettingsSection>
      <section aria-labelledby="campaign-names">
        <h2 id="campaign-names" className="text-lg font-semibold">
          Names in links
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Results are found by the campaign name (utm_campaign) links carry. Add a name used before
          to bring its results in.
        </p>
        {campaign.names.length > 0 && (
          <ul className="mt-3 divide-y divide-divider border-y border-divider text-sm">
            {campaign.names.map((name) => (
              <li key={name.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <code className="wrap-anywhere">{name.name}</code>
                  {name.linked && <Badge variant="outline">Used by your links</Badge>}
                </span>
                {canManage && !name.linked && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${name.name}`}
                    onClick={() => setDialog({ kind: 'remove-name', name })}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canManage && (
          <Button
            size="sm"
            variant="secondary"
            className="mt-3"
            onClick={() => setDialog({ kind: 'add-name' })}
          >
            Add older results
          </Button>
        )}
      </section>
      {dialog?.kind === 'details' && (
        <EditCampaignDialog
          orgId={orgId}
          campaign={campaign}
          people={options.people}
          onClose={close}
        />
      )}
      {dialog?.kind === 'goals' && (
        <GoalsDialog orgId={orgId} campaign={campaign} forms={options.forms} onClose={close} />
      )}
      {dialog?.kind === 'add-name' && (
        <AddNameDialog orgId={orgId} campaignId={campaign.id} onClose={close} />
      )}
      {dialog?.kind === 'remove-name' && (
        <RemoveNameDialog
          orgId={orgId}
          campaignId={campaign.id}
          name={dialog.name}
          onClose={close}
        />
      )}
    </div>
  );
};
