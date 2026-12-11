import type { ItemDraft, ItemField, VaultItem } from '../item-service';
import { CsvFormatError, parseCsv } from './csv';
import { parseEnv } from './env';
import { readXlsx, XlsxFormatError, type SheetRow } from './xlsx';

/**
 * Turns a chosen file into items to import, on this device (PRD P-07): the
 * file is never uploaded or stored. Malformed or oversized files are refused
 * whole, so an import is never half done.
 */

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ITEMS = 5_000;

export type ImportFormat = 'csv' | 'xlsx' | 'env';
export type ImportDraft = Omit<ItemDraft, 'id' | 'vaultId'>;
export type ImportCandidate = { key: string; where: string; draft: ImportDraft };
export type SkippedRow = { where: string; reason: string };

export type ImportReading =
  | {
      ok: true;
      format: ImportFormat;
      fileName: string;
      candidates: ImportCandidate[];
      skipped: SkippedRow[];
    }
  | { ok: false; message: string };

const refuse = (message: string): ImportReading => ({ ok: false, message });

const formatOf = (fileName: string): ImportFormat | 'xls' | undefined => {
  const name = fileName.toLocaleLowerCase();
  if (name.endsWith('.csv')) return 'csv';
  if (name.endsWith('.xlsx')) return 'xlsx';
  if (name.endsWith('.xls')) return 'xls';
  if (name === '.env' || name.startsWith('.env.') || name.endsWith('.env')) return 'env';
  return undefined;
};

const field = (
  label: string,
  value: string,
  hidden: boolean,
  role?: ItemField['role'],
): ItemField => ({
  id: crypto.randomUUID(),
  label,
  value,
  hidden,
  ...(role ? { role } : {}),
});

/* ---------- Tables: CSV and Excel ---------- */

type Column =
  'name' | 'key' | 'value' | 'url' | 'username' | 'password' | 'notes' | 'totp' | 'folder' | 'tags';

/** Headings that common password managers and browsers use, after normalising. */
const COLUMN_NAMES: Record<Column, readonly string[]> = {
  name: ['name', 'title', 'item name', 'account', 'account name'],
  key: ['key', 'variable', 'env var', 'environment variable'],
  value: ['value'],
  url: ['url', 'uri', 'login uri', 'website', 'web site', 'site', 'login url'],
  username: ['username', 'user name', 'user', 'login', 'login username', 'email', 'email address'],
  password: ['password', 'pass', 'login password'],
  notes: ['notes', 'note', 'extra', 'comments', 'comment'],
  totp: [
    'totp',
    'otp',
    'login totp',
    'one time password',
    'one time code secret',
    'otpauth',
    'authenticator key',
  ],
  folder: ['folder', 'group', 'grouping', 'category'],
  tags: ['tags', 'tag', 'labels'],
};

const normalise = (heading: string) =>
  heading.toLocaleLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

const findColumns = (headings: string[]): Partial<Record<Column, number>> => {
  const normalised = headings.map(normalise);
  const columns: Partial<Record<Column, number>> = {};

  for (const [column, names] of Object.entries(COLUMN_NAMES) as [Column, readonly string[]][]) {
    const index = normalised.findIndex((heading) => names.includes(heading));
    if (index !== -1) columns[column] = index;
  }
  return columns;
};

/** Folders as they are, then each comma-separated tag, without repeats. */
const tagsFrom = (folders: string[], tagCells: string[]) => {
  const seen = new Set<string>();
  return [...folders, ...tagCells.flatMap((cell) => cell.split(','))]
    .map((tag) => tag.trim())
    .filter((tag) => {
      const key = tag.toLocaleLowerCase();
      if (!tag || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
};

type Table = {
  rows: SheetRow[];
  cell: (row: SheetRow, column: Column) => string;
};

type TableResult = { candidates: ImportCandidate[]; skipped: SkippedRow[] };

const isBlank = (row: SheetRow) => row.cells.every((value) => !value.trim());

/**
 * Nithly's template: one key and value per row. Rows with the same name become
 * one item with a field per key; a name on one row only is a single key/value
 * item. Every value is masked.
 */
const keyValueTable = ({ rows, cell }: Table): TableResult => {
  const groups = new Map<string, { name: string; rows: SheetRow[] }>();
  const skipped: SkippedRow[] = [];

  for (const row of rows) {
    if (isBlank(row)) continue;
    const where = `Row ${row.number}`;
    const key = cell(row, 'key');
    const value = cell(row, 'value');

    if (!key && !value) {
      skipped.push({ where, reason: 'No key or value in this row.' });
      continue;
    }
    if (!key) {
      skipped.push({ where, reason: 'This value has no key.' });
      continue;
    }
    if (!value) {
      skipped.push({ where, reason: `${key} has no value.` });
      continue;
    }

    // A row without a name is its own item, named after its key.
    const name = cell(row, 'name') || key;
    const groupKey = cell(row, 'name') ? `name:${name.toLocaleLowerCase()}` : `row:${row.number}`;
    const group = groups.get(groupKey) ?? { name, rows: [] };
    group.rows.push(row);
    groups.set(groupKey, group);
  }

  const candidates = [...groups.values()].map((group): ImportCandidate => {
    const seenKeys = new Set<string>();
    const fields: ItemField[] = [];
    for (const row of group.rows) {
      const key = cell(row, 'key');
      if (seenKeys.has(key.toLocaleLowerCase())) {
        skipped.push({
          where: `Row ${row.number}`,
          reason: `${key} is already in “${group.name}”; the first one is kept.`,
        });
        continue;
      }
      seenKeys.add(key.toLocaleLowerCase());
      fields.push(field(key, cell(row, 'value'), true));
    }

    const notes = [...new Set(group.rows.map((row) => cell(row, 'notes')).filter(Boolean))];
    const tags = tagsFrom(
      group.rows.map((row) => cell(row, 'folder')),
      group.rows.map((row) => cell(row, 'tags')),
    );
    const first = group.rows[0]?.number ?? 0;

    return {
      key: `row-${first}`,
      where: `Row ${first}`,
      draft: {
        name: group.name,
        kind: fields.length === 1 ? 'single' : 'group',
        fields,
        notes: notes.join('\n'),
        tags,
      },
    };
  });

  return { candidates, skipped };
};

/** Exports from password managers and browsers: one login per row. */
const loginTable = ({ rows, cell }: Table): TableResult => {
  const candidates: ImportCandidate[] = [];
  const skipped: SkippedRow[] = [];

  for (const row of rows) {
    // Blank rows, such as a trailing line, are left out quietly.
    if (isBlank(row)) continue;

    const where = `Row ${row.number}`;
    const name = cell(row, 'name');
    const url = cell(row, 'url');
    const username = cell(row, 'username');
    const password = cell(row, 'password');
    const notes = cell(row, 'notes');
    const totp = cell(row, 'totp');

    if (!name && !url && !username && !password && !notes) {
      skipped.push({ where, reason: 'Nothing to import in this row.' });
      continue;
    }

    const fields = [
      username && field('Username', username, false),
      password && field('Password', password, true, 'password'),
      url && field('Website', url, false),
      totp && field('One-time code secret', totp, true),
    ].filter((entry): entry is ItemField => Boolean(entry));

    candidates.push({
      key: `${where}-${candidates.length}`,
      where,
      draft: {
        name: name || (url && hostOf(url)) || username || `Imported item ${row.number}`,
        kind: 'group',
        fields,
        notes,
        tags: tagsFrom([cell(row, 'folder')], [cell(row, 'tags')]),
      },
    });
  }

  return { candidates, skipped };
};

const tableToCandidates = (rows: SheetRow[]): TableResult | { message: string } => {
  const [headingRow, ...dataRows] = rows;
  const columns = findColumns(headingRow?.cells ?? []);
  const table: Table = {
    rows: dataRows,
    cell: (row, column) => {
      const index = columns[column];
      return index === undefined ? '' : (row.cells[index] ?? '').trim();
    },
  };

  if (columns.key !== undefined && columns.value !== undefined) return keyValueTable(table);

  const isLoginExport =
    columns.password !== undefined ||
    (columns.name !== undefined && columns.username !== undefined);
  if (isLoginExport) return loginTable(table);

  return {
    message:
      'We couldn’t find the columns we need. Use the template, with name, key and value headings, or an export with name, website, username and password headings.',
  };
};

/* ---------- .env ---------- */

const envToCandidates = (text: string, fileName: string) => {
  const { variables, problems } = parseEnv(text);
  const skipped = problems.map(({ line, reason }) => ({ where: `Line ${line}`, reason }));
  if (variables.length === 0) return { message: 'No variables were found in this file.' };

  const candidate: ImportCandidate = {
    key: 'env',
    where: fileName,
    draft: {
      name: fileName,
      kind: 'group',
      fields: variables.map(({ key, value }) => field(key, value, true)),
      notes: '',
      tags: [],
    },
  };
  return { candidates: [candidate], skipped };
};

/* ---------- Reading a file ---------- */

/** TextDecoder drops a leading byte-order mark by itself. */
const decode = (bytes: ArrayBuffer) => new TextDecoder('utf-8').decode(bytes);

export const readImportFile = async (file: File): Promise<ImportReading> => {
  const format = formatOf(file.name);

  if (format === 'xls') {
    return refuse('Old Excel files (.xls) can’t be read. Save it as .xlsx or CSV and try again.');
  }
  if (!format) return refuse('Choose a CSV, Excel (.xlsx) or .env file.');
  if (file.size > MAX_IMPORT_BYTES) {
    return refuse('This file is larger than 2 MB. Split it into smaller files.');
  }

  try {
    const bytes = await file.arrayBuffer();
    let result: { candidates: ImportCandidate[]; skipped: SkippedRow[] } | { message: string };

    if (format === 'env') {
      result = envToCandidates(decode(bytes), file.name);
    } else {
      const rows =
        format === 'csv'
          ? parseCsv(decode(bytes)).map((cells, index) => ({ number: index + 1, cells }))
          : await readXlsx(bytes, MAX_IMPORT_ITEMS + 1);
      result = tableToCandidates(rows);
    }

    if ('message' in result) return refuse(result.message);
    if (result.candidates.length === 0) return refuse('There’s nothing to import in this file.');
    if (result.candidates.length > MAX_IMPORT_ITEMS) {
      return refuse(
        `This file has ${result.candidates.length.toLocaleString('en')} items. Import up to 5,000 at a time: split the file and import each part.`,
      );
    }

    return { ok: true, format, fileName: file.name, ...result };
  } catch (error) {
    if (error instanceof CsvFormatError || error instanceof XlsxFormatError) {
      return refuse(`This file can’t be read. ${error.message}`);
    }
    return refuse('This file can’t be read.');
  }
};

/* ---------- Duplicates ---------- */

const valueOf = (fields: readonly ItemField[], label: string) =>
  fields
    .find((entry) => entry.label === label)
    ?.value.trim()
    .toLocaleLowerCase() ?? '';

/**
 * An item already in the vault that this one looks like: the same name, or
 * the same website and username.
 */
export const findDuplicate = (
  draft: ImportDraft,
  existing: readonly VaultItem[],
): VaultItem | undefined => {
  const name = draft.name.trim().toLocaleLowerCase();
  const website = valueOf(draft.fields, 'Website');
  const username = valueOf(draft.fields, 'Username');

  return existing.find((item) => {
    if (item.name.trim().toLocaleLowerCase() === name) return true;
    return (
      website !== '' &&
      username !== '' &&
      valueOf(item.fields, 'Website') === website &&
      valueOf(item.fields, 'Username') === username
    );
  });
};
