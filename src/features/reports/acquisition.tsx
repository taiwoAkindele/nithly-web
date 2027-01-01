import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { AttributionReport, TrafficReport } from '@/api/compatible';
import { channelText } from '@/lib/channels';
import { coverageText, gapText, visitNotes } from './availability';
import { conversionRate, CountTable, Section } from './report-parts';

export type AttributionModel = AttributionReport['model'];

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
  rows: { key: string; name: ReactNode; count: number }[];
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

/** Where counted conversions came from, under one model: of a workspace, or of one form. */
export const ConversionSources = ({
  attribution,
  model,
  onModel,
  campaignPath,
  children,
}: {
  attribution: AttributionReport;
  model: AttributionModel;
  onModel: (model: AttributionModel) => void;
  campaignPath: (campaignId: string) => string;
  /** What the visits say about these conversions, where visits are counted. */
  children?: ReactNode;
}) => {
  const attributed = attribution.channels.reduce((sum, { count }) => sum + count, 0);
  const { noSource, notRecorded } = attribution.unattributed;
  const uncounted = gapText(attribution.gaps);
  return (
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
          ` ${plural(noSource, 'shows', 'show')} “No source”: Nithly can’t tell where they came from. That isn’t the same as coming direct.`}
        {notRecorded > 0 &&
          ` ${plural(notRecorded, 'was', 'were')} counted before sources were kept.`}
        {attribution.total > 0 &&
          uncounted &&
          ` Visits weren’t counted for all or part of ${uncounted}, so conversions from then may have no source.`}
      </p>
      {children}
      {attributed + noSource === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          No conversions with a source in this period.
        </p>
      ) : (
        <div className="grid gap-x-10 lg:grid-cols-2">
          <Listed
            label="Channel"
            valueLabel="Conversions"
            empty="No channels."
            rows={[
              ...attribution.channels.map(({ channel, count }) => ({
                key: channel as string,
                name: channelText[channel],
                count,
              })),
              ...(noSource > 0 ? [{ key: 'none', name: 'No source', count: noSource }] : []),
            ]}
          />
          <Listed
            label="Campaign"
            valueLabel="Conversions"
            empty="No campaign links."
            rows={attribution.campaigns.map(({ campaign, count, record }) => ({
              key: campaign,
              name: record ? (
                <span className="flex min-w-0 flex-col">
                  <Link to={campaignPath(record.id)} className="wrap-anywhere">
                    {record.name}
                  </Link>
                  <span className="text-xs font-normal text-muted-foreground wrap-anywhere">
                    {campaign}
                  </span>
                </span>
              ) : (
                campaign
              ),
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
  );
};

/** Visits from consented visitors, and where counted conversions came from. */
export const Acquisition = ({
  traffic,
  attribution,
  model,
  onModel,
  campaignPath,
  websitesPath,
}: {
  traffic: TrafficReport;
  attribution: AttributionReport;
  model: AttributionModel;
  onModel: (model: AttributionModel) => void;
  campaignPath: (campaignId: string) => string;
  /** Where the tracking code is found, for people who can open websites. */
  websitesPath: string | null;
}) => {
  // A server from before campaigns doesn't say how many visits converted.
  const rate = traffic.conversion && conversionRate(traffic.conversion);
  const visitsCover = coverageText(traffic.availability?.visits);
  const rateCovers = coverageText(traffic.availability?.rate);
  const visits = traffic.availability?.visits;
  const notes = visitNotes(traffic);
  // No visit was ever recorded, so there is no traffic to report on: not even that there was none.
  const neverCounted = visits?.state === 'unavailable' && visits.from === null && !notes;

  return (
    <>
      {!neverCounted && (
        <Section id="report-traffic" title="Traffic">
          {traffic.sessions === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {visits?.state === 'unavailable'
                ? `Visits weren’t counted in this period.${visits.from && visitsCover ? ` ${visitsCover}.` : ''}`
                : 'No visits counted in this period.'}{' '}
              {notes && `${notes} `}
              Visits are counted once the tracking code is on your website and visitors accept
              analytics.{' '}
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
                {visitsCover && ` ${visitsCover}.`}
                {notes && ` ${notes}`}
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
                  empty="No website or link said where these visits came from."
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
      )}
      <ConversionSources
        attribution={attribution}
        model={model}
        onModel={onModel}
        campaignPath={campaignPath}
      >
        {rate && (
          <p className="mt-1 text-sm">
            <span className="font-semibold tabular-nums">{rate}</span> of tracked visits converted.
            {rateCovers && <span className="text-muted-foreground"> {rateCovers}.</span>}
          </p>
        )}
        {!rate && traffic.sessions > 0 && traffic.availability?.rate.state === 'unavailable' && (
          <p className="mt-1 text-sm text-muted-foreground">
            Nithly can’t give a conversion rate for these visits: it didn’t record which of them
            sent a response.
          </p>
        )}
      </ConversionSources>
    </>
  );
};
