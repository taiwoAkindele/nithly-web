// Importing contacts from a file, one short step at a time: choose, match, check, run, result.
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import {
  Link,
  redirect,
  useFetcher,
  useLoaderData,
  useRevalidator,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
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
import { Textarea } from '@/components/ui/textarea';
import {
  contactLimits,
  id,
  importOptions,
  importTarget,
  type ContactImport,
  type ContactOptions,
  type ImportOptions,
  type ImportProblem,
  type ImportTarget,
} from '@/api/contracts/contracts';
import { useFileDownload } from '@/api/download';
import { formFailure, requireAuthentication } from '@/api/transport';
import { RequestError } from '@/app/layout';
import { formatDateTime } from '@/components/dates';
import { panel } from '@/features/forms/builder-controls';
import { workspacesApi } from '@/features/workspaces/api';
import { useFeedback } from '@/hooks/use-feedback';
import { PageHeader } from '@/layouts/page-header';
import { can } from '@/lib/permissions';
import { contactsApi } from './api';
import { ChoiceField, sendJson, TagPicker } from './contact-controls';
import { orgIdOf } from './contact-route';
import { personName, plural, propertyLabel } from './contact-words';

/* ------------------------------------------------------------------ route */

export const loadImport = async ({ params, request }: LoaderFunctionArgs) => {
  const orgId = orgIdOf(params);
  const { signal } = request;
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  if (!can(organization, 'contacts.import')) return { organization, data: null };
  const importId = id.safeParse(new URL(request.url).searchParams.get('import'));
  const [options, recent, current] = await requireAuthentication(
    Promise.all([
      contactsApi.options(orgId, signal),
      contactsApi.imports(orgId, signal),
      importId.success ? contactsApi.import(orgId, importId.data, signal) : null,
    ]),
  );
  return { organization, data: { options, recent, current } };
};

type ImportResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
};
const importIntent = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('check'), importId: id, options: importOptions }),
  z.object({ intent: z.enum(['start', 'discard']), importId: id }),
]);
type ImportIntent = z.input<typeof importIntent>;

const importPath = (orgId: string, importId?: string) =>
  `/organizations/${orgId}/contacts/import${importId ? `?import=${importId}` : ''}`;

export const manageImport = async ({ params, request }: ActionFunctionArgs) => {
  const orgId = orgIdOf(params);
  const { signal } = request;
  try {
    // The file itself arrives as a form; every other step is JSON.
    if (request.headers.get('Content-Type')?.startsWith('multipart/form-data')) {
      const file = (await request.formData()).get('file');
      if (!(file instanceof File) || file.size === 0) {
        return { error: { message: 'Choose a CSV file.', requestId: undefined } };
      }
      if (file.size > contactLimits.importBytes) {
        return {
          error: {
            message: 'This file is over 5 MB. Split it into smaller files.',
            requestId: undefined,
          },
        };
      }
      const uploaded = await requireAuthentication(contactsApi.upload(orgId, file, signal));
      return redirect(importPath(orgId, uploaded.id));
    }
    const parsed = importIntent.safeParse(await request.json());
    if (!parsed.success) {
      return { error: { message: 'Check the choices and try again.', requestId: undefined } };
    }
    const body = parsed.data;
    switch (body.intent) {
      case 'check':
        await requireAuthentication(
          contactsApi.checkImport(orgId, body.importId, body.options, signal),
        );
        return {};
      case 'start':
        await requireAuthentication(contactsApi.startImport(orgId, body.importId, signal));
        return {};
      case 'discard':
        await requireAuthentication(contactsApi.discardImport(orgId, body.importId, signal));
        return redirect(importPath(orgId));
    }
  } catch (error) {
    if (error instanceof Response) throw error;
    return { error: formFailure(error) };
  }
};

/* ------------------------------------------------------------------ words */

const targetLabel = (target: ImportTarget) => {
  if (target === 'email') return 'Email';
  return target === 'tags' ? 'Tags' : propertyLabel(target);
};
const problemText: Record<ImportProblem, string> = {
  no_identity: 'No email, name or phone number',
  invalid_email: 'The email isn’t valid',
  invalid_phone: 'The phone number isn’t valid',
  too_long: 'A value is too long',
  repeated: 'The email is already in an earlier row',
  restricted: 'Processing is restricted for that contact',
  tag_limit: 'Too many tags',
};
const stateText: Record<ContactImport['state'], string> = {
  uploaded: 'Not started',
  checked: 'Not started',
  running: 'Running',
  finished: 'Finished',
  failed: 'Stopped',
};

/* ------------------------------------------------------------------ steps */

const Step = ({
  id: stepId,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) => (
  <section aria-labelledby={stepId} className="max-w-3xl space-y-5">
    <h2 id={stepId} className="text-lg font-semibold">
      {title}
    </h2>
    {children}
  </section>
);

const ChooseFile = () => {
  const uploading = useFetcher<ImportResult>();
  const [chosen, setChosen] = useState(false);
  const pending = uploading.state !== 'idle';
  return (
    <Step id="import-file" title="Choose a file">
      <uploading.Form method="post" encType="multipart/form-data" className="space-y-4">
        {!pending && uploading.data?.error && <RequestError {...uploading.data.error} />}
        <Field
          label="CSV file"
          hint={`The first row must be headings. Up to ${contactLimits.importRows.toLocaleString()} rows and 5 MB. In Excel or Google Sheets, save or download the sheet as CSV.`}
        >
          {(control) => (
            <Input
              {...control}
              type="file"
              name="file"
              accept=".csv,text/csv"
              required
              className="py-2"
              onChange={(event) => setChosen(Boolean(event.target.files?.length))}
            />
          )}
        </Field>
        <Button type="submit" disabled={pending || !chosen}>
          {pending ? 'Reading the file…' : 'Continue'}
        </Button>
      </uploading.Form>
    </Step>
  );
};

const RecentImports = ({ orgId, recent }: { orgId: string; recent: ContactImport[] }) =>
  recent.length > 0 && (
    <section aria-labelledby="recent-imports" className="max-w-3xl space-y-3">
      <h2 id="recent-imports" className="text-lg font-semibold">
        Recent imports
      </h2>
      <div className="rounded-xl border border-divider bg-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Uploaded</TableHead>
              <TableHead>By</TableHead>
              <TableHead>Rows</TableHead>
              <TableHead>State</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recent.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <Link to={importPath(orgId, item.id)} className="font-medium">
                    {formatDateTime(item.createdAt)}
                  </Link>
                </TableCell>
                <TableCell>{personName(item.createdBy)}</TableCell>
                <TableCell>{item.rows.toLocaleString()}</TableCell>
                <TableCell>{stateText[item.state]}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );

const Discard = ({ importId, disabled }: { importId: string; disabled: boolean }) => {
  const discarding = useFetcher<ImportResult>();
  useFeedback(discarding);
  return (
    <Button
      variant="ghost"
      disabled={disabled || discarding.state !== 'idle'}
      onClick={() =>
        void discarding.submit({ intent: 'discard', importId } satisfies ImportIntent, sendJson)
      }
    >
      {discarding.state !== 'idle' ? 'Discarding…' : 'Discard this file'}
    </Button>
  );
};

const MatchColumns = ({
  orgId,
  item,
  options,
  onChecked,
}: {
  orgId: string;
  item: ContactImport;
  options: ContactOptions;
  onChecked: () => void;
}) => {
  const checking = useFetcher<ImportResult>();
  const [choices, setChoices] = useState<ImportOptions>(item.options);
  const [noteMissing, setNoteMissing] = useState(false);
  const pending = checking.state !== 'idle';
  const checked = useEffectEvent(onChecked);
  useEffect(() => {
    if (checking.state === 'idle' && checking.data && !checking.data.error) checked();
  }, [checking.data, checking.state]);
  const { mapping, marketing } = choices;
  const targetOf = (index: number) =>
    importTarget.options.find((target) => mapping[target] === index) ?? '';
  const match = (index: number, value: string) => {
    const next = Object.fromEntries(
      Object.entries(mapping).filter(([target, at]) => at !== index && target !== value),
    );
    const target = importTarget.safeParse(value);
    setChoices({
      ...choices,
      mapping: target.success ? { ...next, [target.data]: index } : next,
    });
  };
  return (
    <Step id="import-match" title="Match the columns">
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          const missing = marketing !== null && !marketing.note.trim();
          setNoteMissing(missing);
          if (missing) return;
          void checking.submit(
            JSON.stringify({
              intent: 'check',
              importId: item.id,
              options: choices,
            } satisfies ImportIntent),
            sendJson,
          );
        }}
      >
        {!pending && checking.data?.error && <RequestError {...checking.data.error} />}
        <p className="text-sm text-muted-foreground">
          {plural(item.rows, 'row')} found. Check what each column holds; columns left out aren’t
          imported.
        </p>
        <div className="divide-y divide-divider border-y border-divider">
          {item.columns.map((column, index) => (
            <div key={index} className="grid gap-3 py-4 sm:grid-cols-2 sm:items-center">
              <div className="min-w-0 text-sm">
                <p className="font-medium wrap-anywhere">
                  {column.heading || `Column ${(index + 1).toLocaleString()}`}
                </p>
                <p className="truncate text-muted-foreground">
                  {column.samples.filter(Boolean).join(', ') || 'Empty in the first rows'}
                </p>
              </div>
              <ChoiceField
                label={`“${column.heading || `Column ${(index + 1).toLocaleString()}`}” holds`}
                value={targetOf(index)}
                choices={[
                  { value: '', label: 'Leave out' },
                  ...importTarget.options.map((target) => ({
                    value: target,
                    label: targetLabel(target),
                  })),
                ]}
                disabled={pending}
                onChange={(value) => match(index, value)}
              />
            </div>
          ))}
        </div>
        <ChoiceField
          label="People who are already contacts"
          value={choices.existing}
          choices={[
            { value: 'fill', label: 'Only fill in what’s empty' },
            { value: 'update', label: 'Replace their details with the file’s' },
          ]}
          hint="People are matched by email address."
          disabled={pending}
          onChange={(value) =>
            setChoices({ ...choices, existing: value === 'update' ? 'update' : 'fill' })
          }
        />
        <TagPicker
          orgId={orgId}
          label="Add tags to everyone in the file"
          tags={options.tags}
          selected={choices.tagIds}
          onChange={(tagIds) => setChoices({ ...choices, tagIds })}
          canCreate={options.tags.length < contactLimits.workspaceTags}
          max={20}
          disabled={pending}
        />
        <ChoiceField
          label="Marketing"
          value={marketing?.status ?? ''}
          choices={[
            { value: '', label: 'Don’t record anything' },
            { value: 'subscribed', label: 'Everyone in the file agreed to marketing' },
            { value: 'unsubscribed', label: 'Everyone in the file said no to marketing' },
          ]}
          hint="Anyone who unsubscribed before stays unsubscribed."
          disabled={pending}
          onChange={(value) =>
            setChoices({
              ...choices,
              marketing:
                value === 'subscribed' || value === 'unsubscribed'
                  ? { status: value, note: marketing?.note ?? '' }
                  : null,
            })
          }
        />
        {marketing && (
          <Field
            label="How do you know?"
            hint="Such as: they signed up at our December fair, on paper forms we keep."
            error={noteMissing && !marketing.note.trim() ? 'Say how you know.' : undefined}
          >
            {(control) => (
              <Textarea
                {...control}
                value={marketing.note}
                maxLength={contactLimits.consentNote}
                readOnly={pending}
                onChange={(event) =>
                  setChoices({
                    ...choices,
                    marketing: { status: marketing.status, note: event.target.value },
                  })
                }
              />
            )}
          </Field>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? 'Checking…' : 'Check the file'}
          </Button>
          <Discard importId={item.id} disabled={pending} />
        </div>
      </form>
    </Step>
  );
};

const Counts = ({ item, done }: { item: ContactImport; done: boolean }) => {
  const counts = item.counts ?? { created: 0, updated: 0, unchanged: 0, skipped: 0 };
  return (
    <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {[
        { label: done ? 'Added' : 'New contacts', value: counts.created },
        { label: done ? 'Updated' : 'To update', value: counts.updated },
        { label: 'Already the same', value: counts.unchanged },
        { label: done ? 'Skipped' : 'To skip', value: counts.skipped },
      ].map(({ label, value }) => (
        <div key={label} className="flex flex-col-reverse gap-1">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
};

const Problems = ({ item }: { item: ContactImport }) =>
  item.problems.length > 0 && (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Why rows are skipped</p>
      <ul className="list-disc space-y-1 pl-5">
        {item.problems.map(({ problem, rows }) => (
          <li key={problem}>
            {problemText[problem]}: {plural(rows, 'row')}
          </li>
        ))}
      </ul>
    </div>
  );

const Review = ({ item, onChange }: { item: ContactImport; onChange: () => void }) => {
  const starting = useFetcher<ImportResult>();
  const pending = starting.state !== 'idle';
  const ready = (item.counts?.created ?? 0) + (item.counts?.updated ?? 0);
  return (
    <Step id="import-review" title="Check before importing">
      <div className={panel}>
        <Counts item={item} done={false} />
        <Problems item={item} />
      </div>
      {item.withoutEmail > 0 && (
        <Alert variant="warning" title={`${plural(item.withoutEmail, 'row')} without an email`}>
          People are matched by email, so importing this file again would add them again.
        </Alert>
      )}
      {!pending && starting.data?.error && <RequestError {...starting.data.error} />}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending || ready === 0}
          onClick={() =>
            void starting.submit(
              { intent: 'start', importId: item.id } satisfies ImportIntent,
              sendJson,
            )
          }
        >
          {pending ? 'Starting…' : `Import ${plural(ready, 'contact')}`}
        </Button>
        <Button variant="secondary" disabled={pending} onClick={onChange}>
          Change the choices
        </Button>
        <Discard importId={item.id} disabled={pending} />
      </div>
      {ready === 0 && (
        <p className="text-sm text-muted-foreground">There’s nothing to import from this file.</p>
      )}
    </Step>
  );
};

/** Asks again every few seconds while an import runs. */
const useProgress = (running: boolean) => {
  const revalidator = useRevalidator();
  const refresh = useEffectEvent(() => {
    if (revalidator.state === 'idle') void revalidator.revalidate();
  });
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(refresh, 3_000);
    return () => window.clearInterval(timer);
  }, [running]);
};

const Progress = ({ item }: { item: ContactImport }) => {
  useProgress(true);
  const percent = item.rows > 0 ? Math.floor((item.processed / item.rows) * 100) : 0;
  return (
    <Step id="import-progress" title="Importing">
      <progress
        aria-label="Rows done"
        max={100}
        value={percent}
        className="h-2 w-full accent-primary"
      />
      <p role="status" className="text-sm text-muted-foreground">
        {item.processed.toLocaleString()} of {plural(item.rows, 'row')} done. You can leave this
        page; the import carries on.
      </p>
    </Step>
  );
};

const Result = ({ orgId, item }: { orgId: string; item: ContactImport }) => {
  const download = useFileDownload();
  const failed = item.state === 'failed';
  return (
    <Step id="import-result" title={failed ? 'The import stopped' : 'Import finished'}>
      {failed && (
        <Alert variant="danger" title="Not every row was imported">
          What’s below was done and stays. Import the same file again to finish it: people with an
          email aren’t added twice.
        </Alert>
      )}
      <div className={panel}>
        <Counts item={item} done />
        <Problems item={item} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to={`/organizations/${orgId}/contacts?origin=import&created=1`}>
            See imported contacts
          </Link>
        </Button>
        {(item.counts?.skipped ?? 0) > 0 && (
          <Button
            variant="secondary"
            disabled={download.pending}
            onClick={() => void download.start(contactsApi.skippedRows(orgId, item.id))}
          >
            {download.pending ? 'Preparing…' : 'Download skipped rows'}
          </Button>
        )}
        <Button asChild variant="ghost">
          <Link to={importPath(orgId)}>Import another file</Link>
        </Button>
      </div>
    </Step>
  );
};

const CurrentImport = ({
  orgId,
  item,
  options,
}: {
  orgId: string;
  item: ContactImport;
  options: ContactOptions;
}) => {
  const [matching, setMatching] = useState(item.state === 'uploaded');
  if (item.state === 'running') return <Progress item={item} />;
  if (item.state === 'finished' || item.state === 'failed') {
    return <Result orgId={orgId} item={item} />;
  }
  return matching || item.state === 'uploaded' ? (
    <MatchColumns
      orgId={orgId}
      item={item}
      options={options}
      onChecked={() => setMatching(false)}
    />
  ) : (
    <Review item={item} onChange={() => setMatching(true)} />
  );
};

export const ContactImportPage = () => {
  const { organization, data } = useLoaderData<typeof loadImport>();
  const orgId = organization.id;
  return (
    <div className="min-w-0">
      <p className="mb-3 text-sm">
        <Link to={`/organizations/${orgId}/contacts`} className="text-muted-foreground">
          ← All contacts
        </Link>
      </p>
      <PageHeader
        title="Import contacts"
        description="Add people your business already knows from a CSV file."
      />
      {!data && (
        <Alert variant="info" title="You can’t import contacts in this workspace">
          Ask an owner or administrator of {organization.name} to give you access, under Team.
        </Alert>
      )}
      {data && !data.current && (
        <div className="space-y-10">
          <ChooseFile />
          <RecentImports orgId={orgId} recent={data.recent} />
        </div>
      )}
      {data?.current && (
        <CurrentImport
          key={data.current.id}
          orgId={orgId}
          item={data.current}
          options={data.options}
        />
      )}
    </div>
  );
};
