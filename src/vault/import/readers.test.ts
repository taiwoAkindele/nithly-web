import { describe, expect, it } from 'vitest';
import { CsvFormatError, parseCsv } from './csv';
import { parseEnv } from './env';
import { makeXlsx, makeZip } from './test-files';
import { MAX_COLUMNS, readXlsx, XlsxFormatError } from './xlsx';

describe('parseCsv', () => {
  it('reads plain rows, with or without a final line break', () => {
    expect(parseCsv('a,b\r\nc,d\r\n')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(parseCsv('a,b\nc,d')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  it('keeps commas, quotes and line breaks inside quoted cells', () => {
    expect(parseCsv('name,notes\n"Smith, J","He said ""hi""\nthen left"')).toEqual([
      ['name', 'notes'],
      ['Smith, J', 'He said "hi"\nthen left'],
    ]);
  });

  it('keeps empty cells', () => {
    expect(parseCsv('a,,c\n,,')).toEqual([
      ['a', '', 'c'],
      ['', '', ''],
    ]);
  });

  it('refuses a quote that is never closed', () => {
    expect(() => parseCsv('a,"b\nc')).toThrow(CsvFormatError);
  });
});

describe('parseEnv', () => {
  it('reads variables, quotes, export and comments', () => {
    const { variables, problems } = parseEnv(
      [
        '# Staging',
        'API_KEY=sample-key # rotate monthly',
        'export DB_URL="postgres://example.com/db"',
        "GREETING='hello # not a comment'",
        'QUOTED="say \\"hi\\"\\nbye"',
        '',
      ].join('\n'),
    );
    expect(problems).toEqual([]);
    expect(variables.map(({ key, value }) => [key, value])).toEqual([
      ['API_KEY', 'sample-key'],
      ['DB_URL', 'postgres://example.com/db'],
      ['GREETING', 'hello # not a comment'],
      ['QUOTED', 'say "hi"\nbye'],
    ]);
  });

  it('reports lines it cannot read, and keeps the last of a repeated key', () => {
    const { variables, problems } = parseEnv('A=1\nnot a variable\n1BAD=x\nB="open\nA=2');
    expect(variables.map(({ key, value }) => [key, value])).toEqual([['A', '2']]);
    // 2: no "=", 3: invalid name, 4: unclosed quote, 5: A repeated.
    expect(problems.map((problem) => problem.line)).toEqual([2, 3, 4, 5]);
  });
});

describe('readXlsx', () => {
  it('reads the first sheet, stored or deflated', async () => {
    const rows = [
      ['name', 'username', 'password'],
      ['Email & more', 'alex@example.com', 'sample-<pass>'],
    ];
    for (const deflate of [true, false]) {
      const sheet = await readXlsx(await makeXlsx(rows, { deflate }), 100);
      expect(sheet).toEqual([
        { number: 1, cells: rows[0] },
        { number: 2, cells: rows[1] },
      ]);
    }
  });

  it('fills gaps between cells and reads inline strings, numbers and booleans', async () => {
    const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const file = await makeZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        content: `<worksheet xmlns="${main}"><sheetData><row r="3"><c r="A3" t="inlineStr"><is><t>PIN</t></is></c><c r="C3"><v>1234</v></c><c r="D3" t="b"><v>1</v></c></row></sheetData></worksheet>`,
      },
    ]);
    expect(await readXlsx(file, 100)).toEqual([{ number: 3, cells: ['PIN', '', '1234', 'TRUE'] }]);
  });

  it('ignores columns past the limit', async () => {
    const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const file = await makeZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        content: `<worksheet xmlns="${main}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c><c r="XFD1" t="inlineStr"><is><t>far</t></is></c></row></sheetData></worksheet>`,
      },
    ]);
    const [row] = await readXlsx(file, 100);
    expect(row?.cells).toEqual(['a']);
    expect(MAX_COLUMNS).toBeLessThan(16_384);
  });

  it('refuses files that are not .xlsx', async () => {
    const notZip = new TextEncoder().encode('name,password\nx,y').buffer;
    await expect(readXlsx(notZip, 100)).rejects.toThrow(XlsxFormatError);
  });

  it('refuses a sheet with too many rows', async () => {
    const rows = Array.from({ length: 12 }, (_, index) => [`row ${index}`]);
    await expect(readXlsx(await makeXlsx(rows), 10)).rejects.toThrow(/more than 9 rows/);
  });

  it('stops unpacking a file that grows past the limit', async () => {
    const huge = `<worksheet>${' '.repeat(21 * 1024 * 1024)}</worksheet>`;
    const bomb = await makeZip([
      { name: 'xl/worksheets/sheet1.xml', content: huge, deflate: true },
    ]);
    expect(bomb.byteLength).toBeLessThan(200_000);
    await expect(readXlsx(bomb, 100)).rejects.toThrow(/too large/);
  });
});
