// What a campaign has brought: goals, the main numbers, the trend and what works.
import { Link } from 'react-router';
import type { CampaignPerformance } from '@/api/compatible';
import type { CampaignDetail, CampaignOptions, CampaignResults } from '@/api/contracts/contracts';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  coverageText,
  isBefore,
  isKnown,
  Known,
  notCounted,
  visitNotes,
} from '@/features/reports/availability';
import { conversionRate, Section, TrendChart } from '@/features/reports/report-parts';
import { bucketText, periodText } from '@/features/reports/report-period';
import { moneyText } from '@/lib/money';
import type { CampaignView } from './campaign-route';
import { datesText, goalName, linkChannel, metricLabels } from './campaign-words';

/* ------------------------------------------------------------------ goals */

const GoalMeter = ({
  goal,
  forms,
}: {
  goal: CampaignPerformance['goals'][number];
  forms: CampaignOptions['forms'];
}) => {
  const known = isKnown(goal.availability);
  const coverage = coverageText(goal.availability);
  const share = known ? goal.value / goal.target : 0;
  const percent = share.toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 0 });
  const chosen = goal.formIds.map(
    (formId) => forms.find(({ id }) => id === formId)?.name ?? 'a form no longer published',
  );
  const covers = (goal.from ?? goal.to) ? datesText(goal.from, goal.to) : 'Everything recorded';
  return (
    <li className="rounded-xl border border-divider bg-surface p-4">
      <p className="font-medium wrap-anywhere">{goalName(goal)}</p>
      <p className="mt-1 text-sm tabular-nums">
        <span className="text-2xl font-semibold">
          <Known value={goal.value} availability={goal.availability} />
        </span>{' '}
        <span className="text-muted-foreground">
          of {goal.target.toLocaleString()}
          {known && ` · ${goal.value >= goal.target ? 'Reached, ' : ''}${percent}`}
        </span>
      </p>
      <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-chart-track">
        <div
          className="h-full rounded-full bg-chart-1"
          style={{ width: `${Math.min(100, share * 100)}%` }}
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground wrap-anywhere">
        {goal.label && `${metricLabels[goal.metric]}. `}
        {covers}
        {chosen.length > 0 && `, from ${chosen.join(', ')}`}.{coverage && ` ${coverage}.`}
        {goal.incomplete && ' Some of its earliest visits are past your retention period and gone.'}
      </p>
    </li>
  );
};

/* ------------------------------------------------------------------ numbers */

/** How a number moved, in words: the direction never rests on a colour or an arrow. */
const changeText = (now: number, before: number) => {
  if (now === before) return `No change from ${before.toLocaleString()}`;
  const direction = now > before ? 'Up' : 'Down';
  if (before === 0) return `${direction} from 0`;
  const share = (Math.abs(now - before) / before).toLocaleString(undefined, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
  return `${direction} ${share} from ${before.toLocaleString()}`;
};
type Rate = { measured: number; converted: number };
/** Between two rates the difference is in points: a percentage of a percentage misleads. */
const rateChangeText = (now: Rate, before: Rate) => {
  const earlier = conversionRate(before);
  if (!earlier || now.measured === 0) return null;
  const points =
    Math.round((now.converted / now.measured - before.converted / before.measured) * 1_000) / 10;
  if (points === 0) return `No change from ${earlier}`;
  const size = Math.abs(points).toLocaleString();
  return `${points > 0 ? 'Up' : 'Down'} ${size} ${size === '1' ? 'point' : 'points'} from ${earlier}`;
};

const Figure = ({
  label,
  value,
  note,
  change,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  change?: string | null | undefined;
}) => (
  <div className="rounded-xl border border-divider bg-surface p-4">
    <dt className="text-sm text-muted-foreground">{label}</dt>
    <dd className="mt-1 text-2xl font-semibold tabular-nums wrap-anywhere">{value}</dd>
    {change && <dd className="mt-1 text-xs font-medium tabular-nums">{change}</dd>}
    {note && <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>}
  </div>
);

type ResultRow = { key: string; name: React.ReactNode } & Partial<CampaignResults>;

/** Names with the three results side by side. A result that can't be known is a dash. */
const ResultsTable = ({
  label,
  name,
  rows,
  visits = true,
}: {
  label: string;
  name: string;
  rows: ResultRow[];
  visits?: boolean;
}) => {
  const cell = (value: number | undefined) => (
    <TableCell className="h-13 px-2 text-right tabular-nums sm:px-3">
      {value === undefined ? notCounted : value.toLocaleString()}
    </TableCell>
  );
  return (
    <div className="mt-3 rounded-xl border border-divider bg-surface">
      <Table aria-label={name} className="text-sm">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="h-10 px-2 py-2 whitespace-normal sm:px-4">
              {label}
            </TableHead>
            {[...(visits ? ['Visits'] : []), 'Conversions', 'New contacts'].map((heading) => (
              <TableHead
                key={heading}
                scope="col"
                className="h-10 px-2 py-2 text-right whitespace-normal sm:px-3"
              >
                {heading}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key}>
              <th
                scope="row"
                className="h-13 min-w-24 px-2 text-left font-medium whitespace-normal wrap-anywhere sm:px-4"
              >
                {row.name}
              </th>
              {visits && cell(row.visits)}
              {cell(row.conversions)}
              {cell(row.newContacts)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
};

const anyResult = ({ visits = 0, conversions = 0, newContacts = 0 }: Partial<CampaignResults>) =>
  visits + conversions + newContacts > 0;

/* ------------------------------------------------------------------ page */

export const CampaignOverview = ({
  campaign,
  performance,
  forms,
  view,
  linksPath,
  settingsPath,
  formPath,
  contactsPath,
}: {
  campaign: CampaignDetail;
  performance: CampaignPerformance;
  forms: CampaignOptions['forms'];
  view: CampaignView;
  linksPath: string;
  settingsPath: string;
  /** Null for people who can't open forms. */
  formPath: ((formId: string) => string) | null;
  /** The people counted, for those who may see them. */
  contactsPath: ((contact: 'new' | 'existing') => string) | null;
}) => {
  const { results, conversion, costs, contactsReady, availability, previous } = performance;
  const visitsKnown = isKnown(availability?.visits);
  /** Whether a response could be credited to the campaign at all. If not, none isn't nought. */
  const credited = isKnown(availability?.conversions);
  const rate = isKnown(availability?.rate) ? conversionRate(conversion) : null;
  const rateCovers = coverageText(availability?.rate);
  const visitsCover = coverageText(availability?.visits);
  const notes = visitNotes(performance);
  const moved = (key: 'visits' | 'conversions' | 'newContacts') => {
    const before = previous?.[key];
    return before === null || before === undefined ? null : changeText(results[key], before);
  };
  const seen = ({ visits, ...counts }: CampaignResults) => ({
    ...counts,
    ...((visitsKnown || visits > 0) && { visits }),
  });
  const period = performance.all
    ? 'Everything recorded'
    : periodText(performance.from, performance.to);
  const people = (contact: 'new' | 'existing', count: number) =>
    contactsPath && count > 0 ? (
      <Link to={contactsPath(contact)} className="underline underline-offset-4">
        See them
      </Link>
    ) : null;
  const channels: ResultRow[] = [
    ...performance.channels.map(({ source, medium, ...counts }) => ({
      key: `${source ?? ''}:${medium ?? ''}`,
      name: [source ?? 'No source', medium].filter(Boolean).join(' · '),
      ...seen(counts),
    })),
    ...(anyResult(performance.otherChannels)
      ? [{ key: 'other', name: 'Other channels', ...seen(performance.otherChannels) }]
      : []),
  ];
  const links: ResultRow[] = [
    ...performance.links.map(({ id, name, channel, paid, leadsTo, visits, ...counts }) => ({
      key: id,
      name: (
        <span className="flex flex-col">
          {name}
          <span className="text-xs font-normal text-muted-foreground">
            {linkChannel({ channel, paid })}
          </span>
        </span>
      ),
      ...counts,
      ...(((leadsTo === 'page' && visitsKnown) || visits > 0) && { visits }),
    })),
    ...(anyResult(performance.otherLinks)
      ? [
          {
            key: 'other',
            name: (
              <span className="flex flex-col">
                Other links
                <span className="text-xs font-normal text-muted-foreground">
                  The campaign’s name with tags none of your links have
                </span>
              </span>
            ),
            ...seen(performance.otherLinks),
          },
        ]
      : []),
  ];
  const formRows: ResultRow[] = [
    ...performance.forms.map(({ id, name, conversions, newContacts }) => ({
      key: id,
      name: formPath ? <Link to={formPath(id)}>{name}</Link> : name,
      conversions,
      newContacts,
    })),
    ...(performance.otherForms.conversions > 0
      ? [{ key: 'other', name: 'Other forms', ...performance.otherForms }]
      : []),
  ];
  const empty = !anyResult(results);

  return (
    <div className="space-y-10">
      {performance.goals.length > 0 && (
        <Section
          id="campaign-goals"
          title="Goals"
          action={
            <Link to={settingsPath} className="text-sm font-medium">
              Change goals
            </Link>
          }
        >
          <p className="mt-1 text-sm text-muted-foreground">
            Goals cover the campaign’s own dates, whatever period is chosen here.
          </p>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {performance.goals.map((goal, index) => (
              <GoalMeter key={index} goal={goal} forms={forms} />
            ))}
          </ul>
        </Section>
      )}
      <Section id="campaign-results" title="Results">
        <p className="mt-1 text-sm text-muted-foreground">
          {period}. Days run midnight to midnight in the {performance.timeZone} time zone.
          {previous &&
            ` Changes are against ${periodText(previous.from, previous.to)}${
              previous.soFar ? ', up to the same point' : ''
            }.`}
        </p>
        {notes && <p className="mt-1 text-sm text-muted-foreground">{notes}</p>}
        <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
          <Figure
            label="Visits"
            value={<Known value={results.visits} availability={availability?.visits} />}
            change={moved('visits')}
            note={visitsCover ?? 'People who accepted analytics'}
          />
          <Figure
            label="Conversions"
            value={<Known value={results.conversions} availability={availability?.conversions} />}
            change={moved('conversions')}
            note={coverageText(availability?.conversions) ?? 'Accepted responses'}
          />
          <Figure
            label="New contacts"
            value={<Known value={results.newContacts} availability={availability?.newContacts} />}
            change={moved('newContacts')}
            note={
              credited
                ? people('new', results.newContacts)
                : coverageText(availability?.newContacts)
            }
          />
          <Figure
            label="Existing contacts"
            value={
              <Known value={results.existingContacts} availability={availability?.newContacts} />
            }
            note={
              credited
                ? (people('existing', results.existingContacts) ?? 'People you already knew')
                : coverageText(availability?.newContacts)
            }
          />
          <Figure
            label="Conversion rate"
            value={rate ?? notCounted}
            change={previous?.conversion && rateChangeText(conversion, previous.conversion)}
            note={
              rate ? (
                <>
                  {conversion.converted.toLocaleString()} of {conversion.measured.toLocaleString()}{' '}
                  tracked visits
                  {rateCovers && <span className="block">{rateCovers}</span>}
                </>
              ) : (
                (rateCovers ?? 'No tracked visits yet')
              )
            }
          />
        </dl>
        {!contactsReady ? (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            Nithly is still working out which past responses came from new people. New and existing
            contacts may rise until it finishes.
          </p>
        ) : (
          results.contactsUnknown > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              {results.contactsUnknown === 1
                ? '1 conversion came from someone Nithly can’t tell was new or not.'
                : `${results.contactsUnknown.toLocaleString()} conversions came from people Nithly can’t tell were new or not.`}
            </p>
          )
        )}
        {contactsPath && results.newContacts + results.existingContacts > 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            These counts can be higher than the list of people: they stay when someone is deleted.
          </p>
        )}
      </Section>
      {costs && (
        <Section id="campaign-costs" title="Costs">
          <p className="mt-1 text-sm text-muted-foreground">
            {performance.all
              ? 'Lifetime: all spending and all results.'
              : 'Spending dated in this period, and this period’s results.'}
          </p>
          <dl className="mt-3 grid gap-3 sm:grid-cols-3">
            <Figure label="Spent" value={moneyText(costs.spent, costs.currency)} />
            <Figure
              label="Cost per conversion"
              value={
                costs.perConversion === null ? '—' : moneyText(costs.perConversion, costs.currency)
              }
              note={costs.perConversion === null && coverageText(availability?.conversions)}
            />
            <Figure
              label="Cost per new contact"
              value={
                costs.perNewContact === null ? '—' : moneyText(costs.perNewContact, costs.currency)
              }
              note={costs.perNewContact === null && coverageText(availability?.newContacts)}
            />
          </dl>
        </Section>
      )}
      {empty ? (
        <p className="rounded-xl border border-divider bg-surface p-6 text-center text-sm">
          {campaign.names.length > 0 && !credited ? (
            'Nithly can’t tell which responses this campaign brought in this period. That isn’t the same as none: every response is in its form, and reports show it with “No source”.'
          ) : (
            <>
              Nothing recorded {view.period === 'all' ? 'yet' : 'in this period'}.{' '}
              {campaign.names.length === 0 ? (
                <Link to={linksPath} className="font-medium underline underline-offset-4">
                  Create a tracking link
                </Link>
              ) : (
                'Results appear here once people use the campaign’s links.'
              )}
            </>
          )}
        </p>
      ) : (
        <>
          <Section
            id="campaign-trend"
            title={performance.interval === 'day' ? 'By day' : 'By month'}
          >
            <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
              {(['conversions', 'visits'] as const).map((measure) => (
                <div key={measure} className="mt-3 min-w-0">
                  <h3 className="text-sm font-medium">{metricLabels[measure]}</h3>
                  {measure === 'visits' && !visitsKnown ? (
                    <p className="mt-3 text-sm text-muted-foreground">
                      Visits weren’t counted for this campaign in this period, so there is nothing
                      to draw. That isn’t the same as no visits.
                    </p>
                  ) : (
                    <TrendChart
                      interval={performance.interval}
                      series={performance.series.map((point) => ({
                        start: point.start,
                        count: point[measure],
                        counted: measure === 'conversions' || point.counted,
                      }))}
                    />
                  )}
                  {measure === 'visits' && visitsKnown && visitsCover && (
                    <p className="mt-2 text-xs text-muted-foreground">{visitsCover}.</p>
                  )}
                </div>
              ))}
            </div>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium">Show as a table</summary>
              <div className="mt-3 max-h-96 overflow-auto rounded-xl border border-divider bg-surface">
                <Table
                  aria-label={
                    performance.interval === 'day' ? 'Results by day' : 'Results by month'
                  }
                  className="text-sm"
                >
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead scope="col" className="px-3 sm:px-4">
                        {performance.interval === 'day' ? 'Day' : 'Month'}
                      </TableHead>
                      <TableHead scope="col" className="px-3 text-right sm:px-4">
                        Visits
                      </TableHead>
                      <TableHead scope="col" className="px-3 text-right sm:px-4">
                        Conversions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {performance.series.map(({ start, visits, conversions, counted = true }) => (
                      <TableRow key={start}>
                        <th scope="row" className="h-11 px-3 text-left font-medium sm:px-4">
                          {bucketText(start, performance.interval)}
                        </th>
                        <TableCell className="px-3 text-right tabular-nums sm:px-4">
                          {visits === 0 && (!counted || isBefore(start, availability?.visits))
                            ? notCounted
                            : visits.toLocaleString()}
                        </TableCell>
                        <TableCell className="px-3 text-right tabular-nums sm:px-4">
                          {conversions.toLocaleString()}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </details>
          </Section>
          <div className="grid gap-10 xl:grid-cols-2">
            <Section id="campaign-channels" title="By channel">
              <ResultsTable label="Source and medium" name="Results by channel" rows={channels} />
            </Section>
            {links.length > 0 && (
              <Section
                id="campaign-links"
                title="By link"
                action={
                  <Link to={linksPath} className="text-sm font-medium">
                    All links
                  </Link>
                }
              >
                <ResultsTable label="Link" name="Results by link" rows={links} />
              </Section>
            )}
            {formRows.length > 0 && (
              <Section id="campaign-forms" title="By form">
                <ResultsTable label="Form" name="Results by form" rows={formRows} visits={false} />
              </Section>
            )}
          </div>
        </>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">What Nithly can’t see</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">
          <li>QR code scans, only the visits and responses they lead to.</li>
          <li>WhatsApp chats, phone calls and visits to your shop.</li>
          <li>
            Where a response came from, unless it was sent in a visit to your website that accepted
            analytics. Responses from people who open a form’s own page straight from a link are
            received with “No source”, and aren’t counted for the campaign.
          </li>
          <li>Visits older than your analytics retention period.</li>
        </ul>
      </details>
    </div>
  );
};
