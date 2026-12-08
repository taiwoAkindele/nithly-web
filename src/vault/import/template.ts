import { ITEMS_SHEET_NAME } from './xlsx';
import { writeXlsx, type Cell, type CellStyle, type SheetData, type TextRun } from './xlsx-writer';

/**
 * The import template: one key and value per row. Rows with the same name
 * become one item with a field per key. The Excel template opens on its
 * instructions; the rows go on the "Items" sheet, which has one heading row
 * and no example rows, so nothing made up is ever imported by mistake.
 */

export const TEMPLATE_HEADINGS = ['name', 'key', 'value', 'notes', 'tags'] as const;

export const INSTRUCTIONS_SHEET_NAME = 'Instructions';

const REQUIRED = '*';

/** A column of the Items sheet, described on the instructions sheet. */
type ColumnHelp = { column: string; required: boolean; description: string; note: TextRun };

const COLUMN_HELP: ColumnHelp[] = [
  {
    column: 'name',
    required: false,
    description: 'The item this row belongs to, like “Stripe” or “Staging database”',
    note: { text: 'Leave it empty to use the key as the name' },
  },
  {
    column: 'key',
    required: true,
    description: 'What the value is, like STRIPE_SECRET_KEY, HOST or PASSWORD',
    note: { text: 'Required', red: true },
  },
  {
    column: 'value',
    required: true,
    description: 'The value itself. It stays masked in Nithly until you choose Show',
    note: { text: 'Required', red: true },
  },
  {
    column: 'notes',
    required: false,
    description: 'Anything else to keep with the item',
    note: { text: 'Optional' },
  },
  {
    column: 'tags',
    required: false,
    description: 'Words to find the item by, separated by commas, like “staging, database”',
    note: { text: 'Optional' },
  },
];

/** One row of the instructions sheet, with the columns it merges and its height. */
type InstructionRow = { cells: Cell[]; merge?: 'B:D' | 'C:D'; height?: number };

const blankRow = (height?: number): InstructionRow =>
  height ? { cells: [], height } : { cells: [] };

/** Text across columns B to D. */
const wideRow = (text: string, style: CellStyle, height?: number): InstructionRow => ({
  cells: ['', { text, style }, { text: '', style }, { text: '', style }],
  merge: 'B:D',
  ...(height ? { height } : {}),
});

const columnRow = ({ column, required, description, note }: ColumnHelp): InstructionRow => ({
  cells: [
    '',
    {
      text: [
        { text: column, bold: true },
        ...(required ? [{ text: REQUIRED, bold: true, red: true }] : []),
      ],
      style: 'label',
    },
    { text: [{ text: `${description} - ` }, note], style: 'text' },
    { text: '', style: 'text' },
  ],
  merge: 'C:D',
  height: 24,
});

const exampleRow = (cells: string[], style: 'label' | 'text'): InstructionRow => ({
  cells: ['', ...cells.map((text) => ({ text, style }))],
});

const INSTRUCTIONS: InstructionRow[] = [
  blankRow(12),
  wideRow('Nithly import template', 'title', 40),
  wideRow(
    `Read these instructions, then fill in the ‘${ITEMS_SHEET_NAME}’ sheet: one key and value per row`,
    'subtitle',
    30,
  ),
  ...COLUMN_HELP.map(columnRow),
  blankRow(),
  wideRow('How rows become items', 'heading'),
  wideRow(
    'Rows with the same name become one item, with a field for each key. Capitals don’t matter.',
    'text',
  ),
  wideRow('A name used on one row only becomes a single key/value item.', 'text'),
  wideRow(
    `Keep the first row of the ${ITEMS_SHEET_NAME} sheet as it is. Rows without a key or a value are skipped, and listed before anything is imported.`,
    'text',
  ),
  blankRow(),
  wideRow('Example', 'heading'),
  exampleRow(['name', 'key', 'value'], 'label'),
  exampleRow(['Stripe', 'STRIPE_SECRET_KEY', '(your key)'], 'text'),
  exampleRow(['Staging database', 'HOST', '(your host)'], 'text'),
  exampleRow(['Staging database', 'PASSWORD', '(your password)'], 'text'),
  wideRow(
    'This makes two items: Stripe with one value, and Staging database with two fields.',
    'text',
  ),
  blankRow(),
  wideRow('After importing, delete this file: it holds your secrets in plain text.', 'warning'),
];

const instructionsSheet = (): SheetData => {
  const numbered = INSTRUCTIONS.map((row, index) => ({ ...row, number: index + 1 }));
  return {
    name: INSTRUCTIONS_SHEET_NAME,
    rows: numbered.map(({ cells }) => cells),
    columnWidths: [3, 22, 32, 60],
    rowHeights: Object.fromEntries(
      numbered.flatMap(({ number, height }) => (height ? [[number, height]] : [])),
    ),
    merges: numbered.flatMap(({ number, merge }) => {
      if (!merge) return [];
      const [from, to] = merge.split(':');
      return [`${from}${number}:${to}${number}`];
    }),
    hideGridlines: true,
  };
};

export const TEMPLATE_FILE_NAMES = {
  csv: 'nithly-import-template.csv',
  xlsx: 'nithly-import-template.xlsx',
} as const;

export const csvTemplate = (): Blob =>
  new Blob([`${TEMPLATE_HEADINGS.join(',')}\r\n`], { type: 'text/csv' });

export const xlsxTemplate = (): Blob =>
  new Blob(
    [
      writeXlsx([
        instructionsSheet(),
        {
          name: ITEMS_SHEET_NAME,
          rows: [TEMPLATE_HEADINGS.map((text) => ({ text, style: 'heading' as const }))],
          columnWidths: [28, 30, 40, 40, 28],
          freezeTopRow: true,
        },
      ]),
    ],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  );
