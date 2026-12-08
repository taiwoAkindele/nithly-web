import * as React from 'react';
import { ArrowLeftIcon, CircleAlertIcon, DownloadIcon, FileUpIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { LetterIcon, PageHeader } from '@/layouts/page-header';
import {
  findDuplicate,
  readImportFile,
  type ImportCandidate,
  type ImportFormat,
  type SkippedRow,
} from '@/vault/import/parse-import';
import { useToast } from '@/components/ui/toast';
import { csvTemplate, TEMPLATE_FILE_NAMES, xlsxTemplate } from '@/vault/import/template';
import { useVaultData } from '@/vault/vault-data';
import type { Vault } from '@/vault/vault-service';
import { BusyButton } from '../auth/form-parts';
import { Loading, LoadFailed } from '../vaults/VaultsPages';

const itemsLabel = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`;

const formatLabels: Record<ImportFormat, string> = {
  csv: 'CSV file',
  xlsx: 'Excel file',
  env: '.env file',
};

/** Field labels only, never values: the preview shows what will come in, masked. */
const summaryOf = (candidate: ImportCandidate) =>
  candidate.draft.fields.length > 0
    ? candidate.draft.fields.map((field) => field.label).join(', ')
    : 'Notes only';

type Reading = {
  format: ImportFormat;
  fileName: string;
  candidates: ImportCandidate[];
  skipped: SkippedRow[];
};

type Step =
  | { name: 'choose' }
  | { name: 'preview'; reading: Reading }
  | { name: 'done'; vault: Vault; imported: number };

const VaultChoice = ({
  vaults,
  value,
  onChange,
}: {
  vaults: Vault[];
  value: string;
  onChange: (vaultId: string) => void;
}) => {
  const labelId = React.useId();
  return (
    <div className="flex flex-col gap-2">
      <Label id={labelId} asChild>
        <span>Import into</span>
      </Label>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => next && onChange(next)}
        aria-labelledby={labelId}
        className="flex-wrap"
      >
        {vaults.map((vault) => (
          <ToggleGroupItem key={vault.id} value={vault.id}>
            {vault.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
};

const download = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};

/** Blank templates with the headings the importer reads. Made here; nothing is fetched. */
const TemplateLinks = () => {
  const notify = useToast();

  const get = (format: 'csv' | 'xlsx') => {
    download(format === 'csv' ? csvTemplate() : xlsxTemplate(), TEMPLATE_FILE_NAMES[format]);
    notify({
      title: 'Template downloaded',
      description: 'Fill in one key and value per row, save it, then choose it here.',
      variant: 'success',
    });
  };

  return (
    <div className="flex flex-col gap-2 rounded-md border border-divider bg-surface p-4">
      <p className="font-semibold">Starting from scratch?</p>
      <p className="text-sm text-muted-foreground">
        Download a template and fill in one key and value per row. Rows with the same name become
        one item. Then choose the file above. The Excel template has an example.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="secondary" size="sm" onClick={() => get('xlsx')}>
          <DownloadIcon aria-hidden />
          Excel template
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={() => get('csv')}>
          <DownloadIcon aria-hidden />
          CSV template
        </Button>
      </div>
    </div>
  );
};

/** Step 1: the file and the vault. The file is read here, in memory, and never uploaded. */
const ChooseStep = ({
  vaults,
  vaultId,
  onVaultChange,
  onRead,
}: {
  vaults: Vault[];
  vaultId: string;
  onVaultChange: (vaultId: string) => void;
  onRead: (reading: Reading) => void;
}) => {
  const fileId = React.useId();
  const hintId = React.useId();
  const errorId = React.useId();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError('Choose a file to import.');
      inputRef.current?.focus();
      return;
    }

    setBusy(true);
    const result = await readImportFile(file);
    setBusy(false);

    // The browser keeps the chosen file only as long as the field holds it.
    if (inputRef.current) inputRef.current.value = '';

    if (!result.ok) {
      setError(result.message);
      inputRef.current?.focus();
      return;
    }
    setError(undefined);
    onRead(result);
  };

  return (
    <form noValidate onSubmit={submit} className="flex max-w-xl flex-col gap-5">
      <VaultChoice vaults={vaults} value={vaultId} onChange={onVaultChange} />

      <div className="flex flex-col gap-2">
        <Label htmlFor={fileId}>File</Label>
        <Input
          ref={inputRef}
          id={fileId}
          type="file"
          accept=".csv,.xlsx,.env,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          {...(error ? { 'aria-invalid': true as const } : {})}
          onChange={() => setError(undefined)}
          className="py-2.5 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-raised file:px-3 file:py-1 file:font-semibold file:text-foreground"
        />
        <p id={hintId} className="text-sm text-muted-foreground">
          The template below, a CSV or Excel (.xlsx) export from another password manager or
          browser, or a .env file. Up to 2 MB.
        </p>
        {error && (
          <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-destructive">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
      </div>

      <TemplateLinks />

      <Alert title="Read on this device" variant="info">
        The file never leaves your browser. Nothing is imported until you’ve checked the preview.
      </Alert>

      <BusyButton type="submit" busy={busy} busyLabel="Reading file…" className="w-fit">
        <FileUpIcon aria-hidden />
        Read file
      </BusyButton>
    </form>
  );
};

/** Step 2: what will come in, duplicates to decide on, and the confirmation. */
const PreviewStep = ({
  reading,
  vault,
  onBack,
  onDone,
}: {
  reading: Reading;
  vault: Vault;
  onBack: () => void;
  onDone: (imported: number) => void;
}) => {
  const { items = [], saveItem } = useVaultData();
  const [envName, setEnvName] = React.useState(reading.fileName);
  const [importAnyway, setImportAnyway] = React.useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = React.useState<number>();
  const [failedAfter, setFailedAfter] = React.useState<number>();
  const envNameId = React.useId();

  const inVault = items.filter((item) => item.vaultId === vault.id);
  const rows = reading.candidates.map((candidate) => {
    const draft =
      reading.format === 'env'
        ? { ...candidate.draft, name: envName.trim() || reading.fileName }
        : candidate.draft;
    const duplicate = findDuplicate(draft, inVault);
    const included = !duplicate || importAnyway.has(candidate.key);
    return { candidate, draft, duplicate, included };
  });
  const toImport = rows.filter((row) => row.included);
  const duplicates = rows.filter((row) => row.duplicate).length;
  const busy = progress !== undefined;

  const toggle = (key: string, include: boolean) => {
    setImportAnyway((current) => {
      const next = new Set(current);
      if (include) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const runImport = async () => {
    setFailedAfter(undefined);
    let imported = 0;
    for (const { draft } of toImport) {
      setProgress(imported);
      const result = await saveItem({ ...draft, vaultId: vault.id });
      if (!result.ok) {
        setProgress(undefined);
        setFailedAfter(imported);
        return;
      }
      imported += 1;
    }
    onDone(imported);
  };

  return (
    <div className="flex flex-col gap-6">
      <p className="text-[0.9375rem]">
        {formatLabels[reading.format]} <span className="font-semibold">{reading.fileName}</span>:{' '}
        {itemsLabel(toImport.length)} ready for {vault.name}
        {duplicates > 0 &&
          `, ${duplicates} ${duplicates === 1 ? 'looks like a duplicate' : 'look like duplicates'}`}
        {reading.skipped.length > 0 &&
          `, ${reading.skipped.length} ${reading.skipped.length === 1 ? 'line' : 'lines'} skipped`}
        .
      </p>

      {reading.skipped.length > 0 && (
        <Alert title="Some lines were skipped" variant="warning">
          <ul className="list-disc pl-5">
            {reading.skipped.slice(0, 10).map((row) => (
              <li key={`${row.where}-${row.reason}`}>
                {row.where}: {row.reason}
              </li>
            ))}
          </ul>
          {reading.skipped.length > 10 && <p>And {reading.skipped.length - 10} more.</p>}
        </Alert>
      )}

      {reading.format === 'env' && (
        <div className="flex max-w-xl flex-col gap-2">
          <Label htmlFor={envNameId}>Item name</Label>
          <Input
            id={envNameId}
            value={envName}
            onChange={(event) => setEnvName(event.target.value)}
            autoComplete="off"
          />
          <p className="text-sm text-muted-foreground">
            Every variable becomes a masked field of this one item.
          </p>
        </div>
      )}

      <ul
        aria-label="Items in the file"
        className="flex flex-col overflow-hidden rounded-md border border-divider bg-surface"
      >
        {rows.map(({ candidate, draft, duplicate, included }) => (
          <li
            key={candidate.key}
            className="flex min-h-16 flex-wrap items-center gap-3 border-t border-divider px-4 py-3 first:border-t-0"
          >
            <LetterIcon name={draft.name} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold">{draft.name}</span>
              <span className="truncate text-sm text-muted-foreground">{summaryOf(candidate)}</span>
            </span>
            {duplicate ? (
              <span className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">Looks like “{duplicate.name}”</Badge>
                <ToggleGroup
                  type="single"
                  value={included ? 'import' : 'skip'}
                  onValueChange={(value) => value && toggle(candidate.key, value === 'import')}
                  aria-label={`${draft.name}: duplicate`}
                >
                  <ToggleGroupItem value="skip">Skip</ToggleGroupItem>
                  <ToggleGroupItem value="import">Import anyway</ToggleGroupItem>
                </ToggleGroup>
              </span>
            ) : (
              <Badge>New</Badge>
            )}
          </li>
        ))}
      </ul>

      {failedAfter !== undefined && (
        <Alert title="The import stopped" variant="danger">
          {itemsLabel(failedAfter)} were imported before Nithly couldn’t be reached. Check{' '}
          {vault.name} before you try again, so nothing is imported twice.
        </Alert>
      )}

      <p role="status" className="sr-only">
        {busy && `Importing ${(progress ?? 0) + 1} of ${toImport.length}`}
      </p>

      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={onBack} disabled={busy}>
          Choose another file
        </Button>
        <BusyButton
          onClick={runImport}
          busy={busy}
          busyLabel={`Importing ${(progress ?? 0) + 1} of ${toImport.length}…`}
          disabled={toImport.length === 0}
        >
          Import {itemsLabel(toImport.length)} into {vault.name}
        </BusyButton>
      </div>
    </div>
  );
};

const DoneStep = ({
  vault,
  imported,
  onAgain,
}: {
  vault: Vault;
  imported: number;
  onAgain: () => void;
}) => {
  return (
    <div className="flex max-w-xl flex-col gap-5">
      <Alert title={`${itemsLabel(imported)} imported into ${vault.name}`} variant="success">
        Sample vault: they’re kept in memory until you refresh. Nothing is encrypted or sent yet.
      </Alert>
      <Alert title="Delete the file you imported" variant="warning">
        It holds your passwords in plain text. Delete it, and empty the bin or trash too.
      </Alert>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link to={`/vaults/${vault.id}`}>Open {vault.name}</Link>
        </Button>
        <Button variant="secondary" onClick={onAgain}>
          Import another file
        </Button>
      </div>
    </div>
  );
};

/**
 * Imports items from a file (PRD P-07): read and checked on this device,
 * previewed, duplicates reviewed, then saved only on an explicit confirmation.
 * Nothing from the file is kept once you leave this page or lock.
 */
export const ImportPage = () => {
  const location = useLocation();
  const { vaults, failed } = useVaultData();
  const requestedVault = (location.state as { vaultId?: unknown } | null)?.vaultId;
  const [chosenVaultId, setChosenVaultId] = React.useState(
    typeof requestedVault === 'string' ? requestedVault : undefined,
  );
  const [step, setStep] = React.useState<Step>({ name: 'choose' });

  if (failed || !vaults) {
    return (
      <>
        <PageHeader title="Import items" />
        {failed ? <LoadFailed /> : <Loading what="vaults" />}
      </>
    );
  }

  const vault = vaults.find((candidate) => candidate.id === chosenVaultId) ?? vaults[0];
  if (!vault) return <PageHeader title="Import items" />;

  return (
    <>
      <Button asChild variant="ghost" className="mb-4 -ml-3 px-3">
        <Link to="/vaults">
          <ArrowLeftIcon aria-hidden />
          All vaults
        </Link>
      </Button>
      <PageHeader
        title="Import items"
        description="Bring in items from a CSV or Excel file, or a .env file."
      />

      {step.name === 'choose' && (
        <ChooseStep
          vaults={vaults}
          vaultId={vault.id}
          onVaultChange={setChosenVaultId}
          onRead={(reading) => setStep({ name: 'preview', reading })}
        />
      )}
      {step.name === 'preview' && (
        <PreviewStep
          reading={step.reading}
          vault={vault}
          onBack={() => setStep({ name: 'choose' })}
          onDone={(imported) => setStep({ name: 'done', vault, imported })}
        />
      )}
      {step.name === 'done' && (
        <DoneStep
          vault={step.vault}
          imported={step.imported}
          onAgain={() => setStep({ name: 'choose' })}
        />
      )}
    </>
  );
};
