import { Link } from 'react-router';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { AnalyticsChannel, AttributionReport, TrafficReport } from '@/api/contracts/contracts';
import { CountTable, Section } from './report-parts';

export type AttributionModel = AttributionReport['model'];

export const channelText: Record<AnalyticsChannel, string> = {
  paid: 'Paid',
  email: 'Email',
  campaign: 'Campaign',
  search: 'Search',
  social: 'Social',
  referral: 'Referral',
  direct: 'Direct',
  unknown: 'Unknown',
};
const deviceText = { mobile: 'Mobile', tablet: 'Tablet', desktop: 'Desktop' } as const;
const models: { value: AttributionModel; label: string }[] = [
  { value: 'converting', label: 'Converting visit' },
  { value: 'first', label: 'First touch' },
];

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** A list's rows, or a line saying there's nothing to list. */
const Listed = ({
  label,
  rows,
  valueLabel,
  empty,
}: {
  label: string;
  rows: { key: string; name: string; count: number }[];
  valueLabel: string;
  empty: string;
}) =>
  rows.length > 0 ? (
    <CountTable
      label={label}
      rows={rows}
      valueLabel={valueLabel}
      name={`${valueLabel} by ${label.toLowerCase()}`}
    />
  ) : (
    <p className="mt-3 text-sm text-muted-foreground">{empty}</p>
  );

/** Visits from consented visitors, and where counted conversions came from. */
export const Acquisition = ({
  traffic,
  attribution,
  model,
  onModel,
  websitesPath,
}: {
  traffic: TrafficReport;
  attribution: AttributionReport;
  model: AttributionModel;
  onModel: (model: AttributionModel) => void;
  /** Where the tracking code is found, for people who can open websites. */
  websitesPath: string | null;
}) => {
  const attributed = attribution.channels.reduce((sum, { count }) => sum + count, 0);
  const { noSource, notRecorded } = attribution.unattributed;
  const rate =
    traffic.sessions > 0
      ? (attribution.trackedConversions / traffic.sessions).toLocaleString(undefined, {
          style: 'percent',
          maximumFractionDigits: 1,
        })
      : null;

  return (
    <>
      <Section id="report-traffic" title="Traffic">
        {traffic.sessions === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No visits counted in this period. Visits are counted once the tracking code is on your
            website and visitors accept analytics.{' '}
            {websitesPath && (
              <Link to={websitesPath} className="font-medium underline underline-offset-4">
                Find the tracking code
              </Link>
            )}
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm">
              <span className="font-semibold tabular-nums">
                {plural(traffic.visitors, 'visitor', 'visitors')}
              </span>
              {' · '}
              <span className="tabular-nums">{plural(traffic.sessions, 'visit', 'visits')}</span>
              {' · '}
              <span className="tabular-nums">
                {plural(traffic.pageViews, 'page view', 'page views')}
              </span>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Only visitors who accepted analytics on your website are counted.
            </p>
            <div className="grid gap-x-10 lg:grid-cols-2">
              <Listed
                label="Landing page"
                valueLabel="Visits"
                empty="No landing pages."
                rows={traffic.landingPages.map(({ path, count }) => ({
                  key: path,
                  name: path,
                  count,
                }))}
              />
              <Listed
                label="Channel"
                valueLabel="Visits"
                empty="No channels."
                rows={traffic.channels.map(({ channel, count }) => ({
                  key: channel,
                  name: channelText[channel],
                  count,
                }))}
              />
              <Listed
                label="Source"
                valueLabel="Visits"
                empty="No sources: visits came direct."
                rows={traffic.sources.map(({ source, count }) => ({
                  key: source,
                  name: source,
                  count,
                }))}
              />
              <Listed
                label="Device"
                valueLabel="Visits"
                empty="No devices."
                rows={traffic.devices.map(({ device, count }) => ({
                  key: device,
                  name: deviceText[device],
                  count,
                }))}
              />
            </div>
          </>
        )}
      </Section>
      <Section
        id="report-attribution"
        title="Where conversions came from"
        action={
          <Select value={model} onValueChange={(value) => onModel(value as AttributionModel)}>
            <SelectTrigger aria-label="Attribution model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {models.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      >
        <p className="mt-3 text-sm text-muted-foreground">
          {model === 'first'
            ? 'First touch: how each visitor first found your website.'
            : 'Converting visit: the visit in which each form was sent.'}{' '}
          {attribution.total > 0 &&
            `${plural(attributed, 'conversion has', 'conversions have')} a source.`}
          {noSource > 0 &&
            ` ${plural(noSource, 'has', 'have')} none: no analytics consent or campaign link.`}
          {notRecorded > 0 &&
            ` ${plural(notRecorded, 'was', 'were')} counted before sources were kept.`}
        </p>
        {rate && (
          <p className="mt-1 text-sm">
            <span className="font-semibold tabular-nums">{rate}</span> of tracked visits converted.
          </p>
        )}
        {attributed === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No conversions with a source in this period.
          </p>
        ) : (
          <div className="grid gap-x-10 lg:grid-cols-2">
            <Listed
              label="Channel"
              valueLabel="Conversions"
              empty="No channels."
              rows={attribution.channels.map(({ channel, count }) => ({
                key: channel,
                name: channelText[channel],
                count,
              }))}
            />
            <Listed
              label="Campaign"
              valueLabel="Conversions"
              empty="No campaign links."
              rows={attribution.campaigns.map(({ campaign, count }) => ({
                key: campaign,
                name: campaign,
                count,
              }))}
            />
            <Listed
              label="Source"
              valueLabel="Conversions"
              empty="No sources."
              rows={attribution.sources.map(({ source, count }) => ({
                key: source,
                name: source,
                count,
              }))}
            />
            <Listed
              label="Landing page"
              valueLabel="Conversions"
              empty="No landing pages."
              rows={attribution.landingPages.map(({ path, count }) => ({
                key: path,
                name: path,
                count,
              }))}
            />
          </div>
        )}
      </Section>
    </>
  );
};
