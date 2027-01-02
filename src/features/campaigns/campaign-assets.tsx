// The forms and pages a campaign uses, what each received, and how much came from the campaign.
import { useState } from 'react';
import { Layers, Plus } from 'lucide-react';
import { Link, useFetcher } from 'react-router';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { CampaignAsset } from '@/api/compatible';
import type { CampaignOptions } from '@/api/contracts/contracts';
import { StatusBadge } from '@/components/status-badge';
import { ChoiceField } from '@/features/contacts/contact-controls';
import { FormDialog } from '@/features/contacts/contact-dialogs';
import { coverageText, isKnown, notCounted } from '@/features/reports/availability';
import { useFeedback } from '@/hooks/use-feedback';
import { answeredFields } from './campaign-dialogs';
import { campaignRequest, type CampaignsResult } from './campaign-route';

const AddAssetDialog = ({
  orgId,
  campaignId,
  assets,
  options,
  onClose,
}: {
  orgId: string;
  campaignId: string;
  assets: readonly CampaignAsset[];
  options: CampaignOptions;
  onClose: () => void;
}) => {
  const adding = useFetcher<CampaignsResult>();
  const taken = new Set(assets.map(({ formId }) => formId));
  const forms = options.forms.filter(({ id }) => !taken.has(id));
  const [type, setType] = useState<'form' | 'page'>(forms.length > 0 ? 'form' : 'page');
  const [formId, setFormId] = useState('');
  const [websiteId, setWebsiteId] = useState(options.websites[0]?.id ?? '');
  const [path, setPath] = useState('');
  const problems = answeredFields(adding);
  useFeedback(adding, { inlineErrors: true, onDone: onClose });
  return (
    <FormDialog
      title="Add an asset"
      description="Only shows how it is doing beside the campaign. It never changes what the campaign is credited with."
      submit="Add to campaign"
      busyText="Adding…"
      fetcher={adding}
      valid={type === 'form' ? Boolean(formId) : Boolean(websiteId && path.trim())}
      onClose={onClose}
      onSubmit={() =>
        void adding.submit(
          ...campaignRequest(orgId, {
            intent: 'add-asset',
            campaignId,
            input: type === 'form' ? { type, formId } : { type, websiteId, path: path.trim() },
          }),
        )
      }
    >
      <ChoiceField
        label="What to add"
        value={type}
        choices={[
          { value: 'form', label: 'A form' },
          { value: 'page', label: 'A page on your website' },
        ]}
        onChange={(value) => setType(value === 'form' ? 'form' : 'page')}
      />
      {type === 'form' ? (
        <ChoiceField
          label="Form"
          value={formId}
          choices={[
            { value: '', label: 'Choose a published form' },
            ...forms.map(({ id, name }) => ({ value: id, label: name })),
          ]}
          {...(forms.length === 0 && { hint: 'Every published form is here already.' })}
          error={problems['formId']}
          onChange={setFormId}
        />
      ) : (
        <>
          <ChoiceField
            label="Website"
            value={websiteId}
            choices={
              options.websites.length > 0
                ? options.websites.map(({ id, name }) => ({ value: id, label: name }))
                : [{ value: '', label: 'No websites yet' }]
            }
            error={problems['websiteId']}
            onChange={setWebsiteId}
          />
          <Field label="Page" hint="Its path, such as /december." error={problems['path']}>
            {(control) => (
              <Input
                {...control}
                autoComplete="off"
                autoCapitalize="none"
                maxLength={200}
                readOnly={adding.state !== 'idle'}
                value={path}
                onChange={(event) => setPath(event.target.value)}
              />
            )}
          </Field>
        </>
      )}
    </FormDialog>
  );
};

const unitText = (
  { unit, availability }: CampaignAsset,
  count: number,
  part: 'all' | 'campaign',
) => {
  // All of a form's conversions are always known. Which of them a campaign brought may not be.
  if (!isKnown(availability) && !(unit === 'conversions' && part === 'all')) return notCounted;
  const word = unit === 'visits' ? 'visit' : 'conversion';
  return `${count.toLocaleString()} ${count === 1 ? word : `${word}s`}`;
};

export const CampaignAssetsTab = ({
  orgId,
  campaignId,
  assets,
  options,
  canManage,
  canReadForms,
}: {
  orgId: string;
  campaignId: string;
  assets: readonly CampaignAsset[];
  options: CampaignOptions;
  canManage: boolean;
  canReadForms: boolean;
}) => {
  const removing = useFetcher<CampaignsResult>();
  const [adding, setAdding] = useState(false);
  useFeedback(removing);
  const add = canManage && (
    <Button size="sm" onClick={() => setAdding(true)}>
      <Plus aria-hidden /> Add an asset
    </Button>
  );
  return (
    <div className="space-y-4">
      {assets.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-divider bg-surface p-6 text-center text-sm">
          <Layers aria-hidden className="size-5 text-muted-foreground" />
          <p className="font-medium">
            Add the forms and pages this campaign uses, to see how each is doing.
          </p>
          {add && <div className="mt-2">{add}</div>}
        </div>
      ) : (
        <>
          {add}
          <div className="rounded-xl border border-divider bg-surface">
            <Table aria-label="Assets" className="text-sm">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="px-3 sm:px-4">
                    Asset
                  </TableHead>
                  <TableHead scope="col" className="px-3 text-right sm:px-4">
                    All activity
                  </TableHead>
                  <TableHead scope="col" className="px-3 text-right sm:px-4">
                    From this campaign
                  </TableHead>
                  {canManage && (
                    <TableHead scope="col" className="w-24">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {assets.map((asset) => (
                  <TableRow key={asset.id}>
                    <th
                      scope="row"
                      className="h-13 min-w-40 px-3 py-2 text-left font-medium whitespace-normal wrap-anywhere sm:px-4"
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        {asset.formId && canReadForms ? (
                          <Link to={`/organizations/${orgId}/forms/${asset.formId}`}>
                            {asset.label}
                          </Link>
                        ) : (
                          asset.label
                        )}
                        {asset.archived && <StatusBadge status="archived" />}
                      </span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {asset.type === 'form' ? 'Form' : 'Page'}
                        {asset.website && ` on ${asset.website.name}`}
                        {coverageText(asset.availability) &&
                          ` · ${coverageText(asset.availability) ?? ''}`}
                      </span>
                    </th>
                    <TableCell className="px-3 text-right tabular-nums sm:px-4">
                      {unitText(asset, asset.all, 'all')}
                    </TableCell>
                    <TableCell className="px-3 text-right tabular-nums sm:px-4">
                      {unitText(asset, asset.fromCampaign, 'campaign')}
                    </TableCell>
                    {canManage && (
                      <TableCell className="px-2 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${asset.label}`}
                          disabled={removing.state !== 'idle'}
                          onClick={() =>
                            void removing.submit(
                              ...campaignRequest(orgId, {
                                intent: 'remove-asset',
                                campaignId,
                                assetId: asset.id,
                              }),
                            )
                          }
                        >
                          Remove
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
      <p className="text-sm text-muted-foreground">
        All activity is everything the asset received, from anywhere. A page’s count is visits that
        began there. A page whose address is hidden can’t be counted on its own.
      </p>
      {adding && (
        <AddAssetDialog
          orgId={orgId}
          campaignId={campaignId}
          assets={assets}
          options={options}
          onClose={() => setAdding(false)}
        />
      )}
    </div>
  );
};
