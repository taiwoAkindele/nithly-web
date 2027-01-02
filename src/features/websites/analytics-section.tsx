import type { ReactNode } from 'react';
import { useFetcher } from 'react-router';
import type { WebsiteAnalytics } from '@/api/compatible';
import type { AnalyticsProblem } from '@/api/contracts/contracts';
import { CopyField } from '@/components/copy-field';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { channelText } from '@/lib/channels';
import { periodText } from '@/features/reports/report-period';
import { HiddenPaths } from './hidden-paths';
import { formatDate, useFeedback, type FormResult } from './website-shared';

type Environment = WebsiteAnalytics['environments'][number];

const dateTime = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

/**
 * The code a business pastes into every page: one tag carrying the tracking ID, with no inline
 * code, so it works under a strict Content Security Policy and in tag managers.
 */
export const trackingSnippet = (trackingId: string, scriptUrl: string) =>
  `<script async src="${scriptUrl}" data-tracking-id="${trackingId}"></script>`;

/** For consent calls that can run before the tracking code has loaded. */
const queueLine =
  'window.nithly = window.nithly || function () { (nithly.q = nithly.q || []).push(arguments); };';

const Code = ({ children }: { children: string }) => (
  <pre className="mt-2 max-w-full overflow-x-auto rounded-md border border-divider bg-raised px-3 py-2 font-mono text-xs whitespace-pre">
    <code>{children}</code>
  </pre>
);

export const Guide = ({ title, children }: { title: string; children: ReactNode }) => (
  <details>
    <summary className="cursor-pointer text-sm font-medium">{title}</summary>
    <div className="mt-2 space-y-2 text-sm">{children}</div>
  </details>
);

/** Nithly itself doesn't offer analytics here. A business can't change that, so nothing is shown. */
const notOffered: ReadonlySet<AnalyticsProblem> = new Set(['switched_off', 'no_public_host']);
export const offersAnalytics = ({ problems }: Pick<WebsiteAnalytics, 'problems'>) =>
  !problems.some((problem) => notOffered.has(problem));

/** Why visits aren't counted here, where the business can do something about it. */
const problemText: Partial<Record<AnalyticsProblem, { title: string; text: string }>> = {
  website_analytics_off: {
    title: 'Visits aren’t counted on this website',
    text: 'An owner switched this website’s analytics off. Its tracking code sends nothing that’s kept. Forms and conversions keep working.',
  },
  no_verified_domain: {
    title: 'Visits aren’t counted until the domain is verified',
    text: 'Visits are accepted only from this website’s verified domains. Verify the domain above.',
  },
  website_archived: {
    title: 'This website is archived',
    text: 'Its events aren’t accepted and its tracking code does nothing. Restore the website to count visits again.',
  },
};

const Problems = ({ problems }: { problems: readonly AnalyticsProblem[] }) =>
  problems.map((problem) => {
    const shown = problemText[problem];
    return (
      shown && (
        <Alert key={problem} variant="warning" title={shown.title}>
          <p>{shown.text}</p>
        </Alert>
      )
    );
  });

const rejectionText: Record<keyof Environment['usage']['rejected'], string> = {
  origin: 'from an address that isn’t one of this website’s verified domains',
  rate: 'sent too fast from one connection',
  quota: 'over today’s limit',
  invalid: 'not in the expected format',
  bot: 'from automated browsers',
  disabled: 'while this website’s analytics was switched off',
};

/** The most events one message holds: one that doesn't fit any more is refused whole. */
const messageEvents = 20;
/** How many of the days with visits missing are named: the latest. */
const daysNamed = 5;
const latest = (days: readonly string[]) =>
  (days.length > daysNamed ? 'most recently ' : '') +
  days
    .slice(-daysNamed)
    .map((day) => periodText(day, day))
    .join(', ');

const Usage = ({
  usage,
  missedDays = [],
  doubtedDays = [],
}: Pick<Environment, 'usage' | 'missedDays' | 'doubtedDays'>) => {
  const share = usage.limit > 0 ? usage.accepted / usage.limit : 0;
  const reached =
    share >= 1 || (usage.rejected.quota > 0 && usage.accepted + messageEvents > usage.limit);
  const resets = usage.resetsAt ? dateTime.format(new Date(usage.resetsAt)) : 'tomorrow (UTC)';
  const refused = Object.entries(usage.rejected).filter(([, count]) => count > 0) as [
    keyof Environment['usage']['rejected'],
    number,
  ][];
  return (
    <div className="space-y-2 text-sm">
      <p>
        <span className="font-semibold tabular-nums">{usage.accepted.toLocaleString()}</span> of{' '}
        <span className="tabular-nums">{usage.limit.toLocaleString()}</span> events today. The count
        starts again {usage.resetsAt ? 'at' : ''} {resets}.
      </p>
      {reached ? (
        <Alert variant="warning" title="Today’s analytics limit is reached">
          <p>
            Visits aren’t counted again until {resets}. Forms keep working and every response is
            still received.
          </p>
        </Alert>
      ) : (
        share >= 0.8 && (
          <Alert variant="warning" title="Close to today’s analytics limit">
            <p>Forms keep working whatever happens to analytics.</p>
          </Alert>
        )
      )}
      {missedDays.length > 0 && (
        <p>
          Some visits weren’t counted on {missedDays.length} of the last 30 days:{' '}
          {latest(missedDays)}. Reports say so where it matters.
        </p>
      )}
      {doubtedDays.length > 0 && (
        <p className="text-muted-foreground">
          Some visits may be missing on {latest(doubtedDays)}: too many messages came from a few
          addresses, which is usually a robot. Reports say so, and their numbers don’t change.
        </p>
      )}
      {refused.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          {refused.map(([reason, count]) => (
            <li key={reason}>
              {count.toLocaleString()}{' '}
              {/* Only the daily limit counts events. A message can hold several. */}
              {(reason === 'quota' ? 'event' : 'message') + (count === 1 ? '' : 's')} not counted:{' '}
              {rejectionText[reason]}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const Recent = ({ environment }: { environment: Environment }) =>
  environment.recent.length === 0 ? (
    <p className="text-sm text-muted-foreground">No events received recently.</p>
  ) : (
    <div className="rounded-xl border border-divider bg-surface">
      <Table aria-label="Recent events" className="text-sm">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="h-10 px-3 sm:px-4">
              Page
            </TableHead>
            <TableHead scope="col" className="h-10 px-3 sm:px-4">
              Came from
            </TableHead>
            <TableHead scope="col" className="h-10 px-3 text-right sm:px-4">
              Received
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {environment.recent.map((event, index) => (
            <TableRow key={`${event.at}:${index}`}>
              <th scope="row" className="h-13 px-3 text-left font-medium whitespace-normal sm:px-4">
                <span className="wrap-anywhere">{event.path}</span>
                {event.kind === 'form_view' && (
                  <span className="block text-xs font-normal text-muted-foreground">Form seen</span>
                )}
              </th>
              <TableCell className="h-13 px-3 sm:px-4">{channelText[event.channel]}</TableCell>
              <TableCell className="h-13 px-3 text-right tabular-nums sm:px-4">
                <time dateTime={event.at}>{dateTime.format(new Date(event.at))}</time>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

/**
 * A website's analytics: its tracking code, whether events arrive, today's use, the last events
 * (no identifiers), and how to connect a consent tool and the business's own forms.
 */
/** The website's own switch, for owners: whether its visits are counted. */
const VisitSwitch = ({
  settings,
  canChange,
}: {
  settings: WebsiteAnalytics['settings'];
  canChange: boolean;
}) => {
  const saving = useFetcher<FormResult>();
  const pending = saving.state !== 'idle';
  useFeedback(saving);
  const label = 'Count visits on this website';
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-divider px-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        <p className="text-muted-foreground">
          {settings.enabled ? 'On' : 'Off'} · The tracking code works only while this is on.
        </p>
      </div>
      {canChange && (
        <saving.Form method="post">
          <input type="hidden" name="intent" value="analytics" />
          <input type="hidden" name="enabled" value={String(!settings.enabled)} />
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>
            {settings.enabled ? 'Turn off' : 'Turn on'}
            <span className="sr-only">: {label}</span>
          </Button>
        </saving.Form>
      )}
    </div>
  );
};

export const AnalyticsSection = ({
  analytics,
  canChange = false,
}: {
  analytics: WebsiteAnalytics;
  canChange?: boolean;
}) => {
  const production = analytics.environments.find(({ environment }) => environment === 'production');
  return (
    <section aria-labelledby="website-analytics" className="min-w-0">
      <h2 id="website-analytics" className="text-lg font-semibold">
        Analytics
      </h2>
      <div className="mt-3 space-y-4 border-y border-divider py-4">
        <Problems problems={analytics.problems} />
        <VisitSwitch settings={analytics.settings} canChange={canChange} />
        {!analytics.enabled || !analytics.scriptUrl || !production ? (
          analytics.problems.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Analytics isn’t available for this website right now. Forms and their conversions work
              without it.
            </p>
          )
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Badge variant={production.installed ? 'success' : 'neutral'}>
                {production.installed ? 'Receiving events' : 'Not seen yet'}
              </Badge>
              <span className="text-muted-foreground">
                {production.lastEventAt
                  ? `Last event ${formatDate(production.lastEventAt)}`
                  : 'Add the tracking code, then visit your website and accept analytics.'}
              </span>
            </div>
            <CopyField
              label="Tracking code"
              value={trackingSnippet(production.trackingId, analytics.scriptUrl)}
            />
            <p className="text-sm text-muted-foreground">
              Paste it into the head of every page. Nothing is collected until your consent tool
              tells it the visitor agreed.
            </p>
            <Usage {...production} />
            <Recent environment={production} />
            <Guide title="Connect your consent tool">
              <p>
                When a visitor accepts or refuses analytics, and on every page once they have
                chosen, call:
              </p>
              <Code>
                {
                  "nithly('consent', 'granted');\n// or, when they refuse or withdraw:\nnithly('consent', 'denied');"
                }
              </Code>
              <p>
                If your consent tool can run before the tracking code has loaded, add this line
                first, in your own script:
              </p>
              <Code>{queueLine}</Code>
              <p>
                Withdrawing stops collection in every tab and clears the visitor’s references from
                their browser. It doesn’t delete their past visits, which expire after the retention
                period. To let visitors delete them, call <code>nithly(&apos;forget&apos;)</code>{' '}
                from a “Delete my analytics data” choice; it works even after they withdrew.
                Browsers that send Global Privacy Control are never tracked.
              </p>
              <p className="font-medium">WordPress, Shopify, Wix and other site builders</p>
              <p>
                Paste the tracking code in your theme’s header or your builder’s custom code
                setting. In your consent plugin or app, add the two calls above to its “analytics
                accepted” and “analytics refused” callbacks.
              </p>
              <p className="font-medium">Google Tag Manager</p>
              <p>
                Add a Custom HTML tag with the tracking code, fired on All Pages. Send the two calls
                above from your consent tool’s tag or trigger.
              </p>
              <p className="font-medium">Sites with a Content Security Policy</p>
              <p>
                Add <code>{new URL(analytics.scriptUrl).origin}</code> to <code>script-src</code>{' '}
                and <code>connect-src</code>. Nothing else is needed.
              </p>
              <p className="font-medium">React, Next.js and other single-page sites</p>
              <p>
                Page changes without a reload are counted automatically. To count them yourself,
                call <code>nithly(&apos;spa&apos;, false)</code> once, then{' '}
                <code>nithly(&apos;page&apos;)</code> after each change.
              </p>
            </Guide>
            <Guide title="See where your form responses came from">
              <p>
                Responses to Nithly forms embedded in this website are linked to the visit
                automatically, if the visitor accepts analytics and hasn’t withdrawn when they send.
                Forms opened on their own page have no source, because that page can’t tell whether
                the visitor still agrees: to follow a campaign, link to a page of your website with
                the form on it.
              </p>
              <p>
                For your own forms sent through the API, ask for the visit reference on the page
                every time the form is sent, and send it with the response from your server. It
                works once, for two minutes, so don’t ask when the page loads and don’t store it.
                Never hold a form back for it, and never put your API key in the page.
              </p>
              <Code>
                {
                  '// On your page, when the form is sent:\nconst session = await new Promise((done) => {\n  setTimeout(() => done(null), 400); // never wait longer\n  if (typeof window.nithly === \'function\') window.nithly(\'session\', done);\n});\n\n// On your server, with the response (only when there is one):\n{ "answers": { ... }, "attribution": { "session": "<the reference>" } }'
                }
              </Code>
              <p>
                Attribution is optional: a missing, late or repeated reference never stops a
                response, which then has no source. Use the tracking code from the same website as
                your API key.
              </p>
              <p>
                Responses from visitors who didn’t accept analytics have no source, even when they
                came from a campaign link.
              </p>
            </Guide>
            {analytics.hiddenPaths && (
              <Guide title="Hide parts of page addresses">
                <HiddenPaths paths={analytics.hiddenPaths} canChange={canChange} />
              </Guide>
            )}
            <Guide title="What this collects">
              <ul className="list-disc space-y-1 pl-5">
                <li>
                  Pages visited, by address, without anything after a question mark. Emails, numbers
                  and codes are hidden, and so is what follows words such as “reset” or “customers”
                </li>
                <li>
                  Where the visit came from: campaign tags (UTM) and the referring site’s domain
                </li>
                <li>Device type: mobile, tablet or desktop</li>
                <li>
                  A random browser and visit reference, kept on the visitor’s device for 6 months
                </li>
              </ul>
              <p>
                Never names, emails, form answers, IP addresses, browser details or page content.
                Visits are kept 13 months and page views 90 days. Describe this in your privacy
                notice; your consent tool decides when it starts.
              </p>
            </Guide>
          </>
        )}
      </div>
    </section>
  );
};
