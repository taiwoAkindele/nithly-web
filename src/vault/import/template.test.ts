import { describe, expect, it } from 'vitest';
import { readImportFile } from './parse-import';
import { csvTemplate, INSTRUCTIONS_SHEET_NAME, TEMPLATE_HEADINGS, xlsxTemplate } from './template';
import { readXlsx } from './xlsx';
import { crc32, writeXlsx } from './xlsx-writer';

const readOk = async (file: File) => {
  const reading = await readImportFile(file);
  if (!reading.ok) throw new Error(`Expected the file to be read: ${reading.message}`);
  return reading;
};

/** The template is stored without compression, so its XML can be read as text. */
const templateText = async () => new TextDecoder().decode(await xlsxTemplate().arrayBuffer());

const shapeOf = (reading: Awaited<ReturnType<typeof readOk>>) =>
  reading.candidates.map(({ draft }) => ({
    name: draft.name,
    kind: draft.kind,
    fields: draft.fields.map(({ label, value, hidden }) => [label, value, hidden]),
  }));

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('Excel template', () => {
  it('opens on the instructions, with the Items sheet after them', async () => {
    const text = await templateText();
    const sheetNames = [...text.matchAll(/<sheet name="([^"]+)"/g)].map((match) => match[1]);
    expect(sheetNames).toEqual([INSTRUCTIONS_SHEET_NAME, 'Items']);
  });

  it('lays out the instructions with styles, merged bands and the required columns marked', async () => {
    const text = await templateText();
    expect(text).toContain('xl/styles.xml');
    expect(text).toContain('<mergeCell ref="B2:D2"/>');
    expect(text).toContain('showGridLines="0"');
    expect(text).toContain('Nithly import template');
    for (const column of TEMPLATE_HEADINGS) expect(text).toContain(`>${column}</t>`);
    expect(text.split('>*</t>')).toHaveLength(3); // key* and value*
    expect(text).toContain('state="frozen"');
  });

  it('has the headings and no rows to import on its Items sheet', async () => {
    const rows = await readXlsx(await xlsxTemplate().arrayBuffer(), 100);
    expect(rows).toEqual([{ number: 1, cells: ['name', 'key', 'value', 'notes', 'tags'] }]);
  });

  it('is refused as empty until it is filled in', async () => {
    const reading = await readImportFile(new File([xlsxTemplate()], 'template.xlsx'));
    expect(reading.ok ? '' : reading.message).toMatch(/nothing to import/);
  });

  it('groups rows by name once filled in, every value masked', async () => {
    const filled = writeXlsx([
      {
        name: 'Items',
        rows: [
          [...TEMPLATE_HEADINGS],
          ['Stripe', 'STRIPE_SECRET_KEY', 'sk_test_SAMPLE', '', 'payments'],
          ['Staging database', 'HOST', 'db.example.com', 'Read-only replica', 'staging'],
          ['staging database', 'PASSWORD', 'sample-db', '', 'database, Staging'],
        ],
      },
    ]);
    const reading = await readOk(new File([filled], 'filled.xlsx'));

    expect(shapeOf(reading)).toEqual([
      { name: 'Stripe', kind: 'single', fields: [['STRIPE_SECRET_KEY', 'sk_test_SAMPLE', true]] },
      {
        name: 'Staging database',
        kind: 'group',
        fields: [
          ['HOST', 'db.example.com', true],
          ['PASSWORD', 'sample-db', true],
        ],
      },
    ]);
    const database = reading.candidates[1]?.draft;
    expect(database?.notes).toBe('Read-only replica');
    expect(database?.tags).toEqual(['staging', 'database']);
  });
});

describe('readXlsx sheet choice', () => {
  it('reads the sheet named Items wherever it is', async () => {
    const bytes = writeXlsx([
      { name: 'Read me', rows: [['Not data']] },
      { name: 'items', rows: [['name', 'key', 'value']] },
    ]);
    expect(await readXlsx(bytes.buffer, 10)).toEqual([
      { number: 1, cells: ['name', 'key', 'value'] },
    ]);
  });

  it('reads the first sheet when none is named Items', async () => {
    const bytes = writeXlsx([
      { name: 'Export', rows: [['first']] },
      { name: 'Other', rows: [['second']] },
    ]);
    expect(await readXlsx(bytes.buffer, 10)).toEqual([{ number: 1, cells: ['first'] }]);
  });

  it('reads styled and part-red cells as their plain text', async () => {
    const bytes = writeXlsx([
      {
        name: 'Items',
        rows: [
          [
            { text: 'name', style: 'heading' },
            {
              text: [
                { text: 'key', bold: true },
                { text: '*', red: true },
              ],
              style: 'label',
            },
          ],
        ],
      },
    ]);
    expect(await readXlsx(bytes.buffer, 10)).toEqual([{ number: 1, cells: ['name', 'key*'] }]);
  });
});

describe('CSV template', () => {
  it('is the heading row', async () => {
    expect(await csvTemplate().text()).toBe('name,key,value,notes,tags\r\n');
  });

  it('names an item after its key when name is empty, and reports rows it can’t use', async () => {
    const text = [
      'name,key,value,notes,tags',
      ',API_TOKEN,sample-token,,',
      ',OTHER_TOKEN,sample-other,,',
      'Mail,,sample-orphan,,',
      'Mail,SMTP_USER,,,',
      'Mail,SMTP_PASSWORD,sample-smtp,,',
      'Mail,smtp_password,sample-again,,',
      'Empty,,,,',
    ].join('\n');
    const reading = await readOk(new File([text], 'filled.csv'));

    expect(reading.candidates.map(({ draft }) => [draft.name, draft.kind])).toEqual([
      ['API_TOKEN', 'single'],
      ['OTHER_TOKEN', 'single'],
      ['Mail', 'single'],
    ]);
    expect(reading.skipped).toEqual([
      { where: 'Row 4', reason: 'This value has no key.' },
      { where: 'Row 5', reason: 'SMTP_USER has no value.' },
      { where: 'Row 8', reason: 'No key or value in this row.' },
      { where: 'Row 7', reason: 'smtp_password is already in “Mail”; the first one is kept.' },
    ]);
  });

  it('prefers key and value over login columns when a file has both', async () => {
    const reading = await readOk(
      new File(['name,key,value,password\nApp,TOKEN,sample-token,ignored\n'], 'both.csv'),
    );
    expect(shapeOf(reading)).toEqual([
      { name: 'App', kind: 'single', fields: [['TOKEN', 'sample-token', true]] },
    ]);
  });
});
