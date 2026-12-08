import { describe, expect, it } from 'vitest';
import type { VaultItem } from '../item-service';
import {
  findDuplicate,
  MAX_IMPORT_BYTES,
  readImportFile,
  type ImportReading,
} from './parse-import';
import { makeXlsx } from './test-files';

const csvFile = (text: string, name = 'export.csv') => new File([text], name, { type: 'text/csv' });

const readOk = async (file: File) => {
  const reading = await readImportFile(file);
  if (!reading.ok) throw new Error(`Expected the file to be read: ${reading.message}`);
  return reading;
};

const messageOf = (reading: ImportReading) => (reading.ok ? '' : reading.message);

describe('readImportFile: tables', () => {
  it('recognises common headings and makes one item per row, secrets masked', async () => {
    const reading = await readOk(
      csvFile(
        [
          'folder,name,login_uri,login_username,login_password,login_totp,notes',
          'Work,Build server,https://ci.example.com,deploy,sample-pass,SAMPLESECRET,Rotates monthly',
          ',,https://shop.example.com/login,alex,sample-shop,,',
        ].join('\n'),
      ),
    );

    expect(reading.format).toBe('csv');
    const [first, second] = reading.candidates.map((candidate) => candidate.draft);
    expect(first?.name).toBe('Build server');
    expect(first?.tags).toEqual(['Work']);
    expect(first?.notes).toBe('Rotates monthly');
    expect(first?.fields.map(({ label, hidden }) => [label, hidden])).toEqual([
      ['Username', false],
      ['Password', true],
      ['Website', false],
      ['One-time code secret', true],
    ]);
    // No name: the website's host stands in.
    expect(second?.name).toBe('shop.example.com');
  });

  it('skips rows with nothing in them and reports them by row number', async () => {
    const reading = await readOk(csvFile('name,password,folder\nEmail,sample-1,\n,,Archive\n\n'));
    expect(reading.candidates).toHaveLength(1);
    expect(reading.skipped).toEqual([{ where: 'Row 3', reason: 'Nothing to import in this row.' }]);
  });

  it('reads Excel files the same way', async () => {
    const bytes = await makeXlsx([
      ['Title', 'Username', 'Password'],
      ['Router', 'admin', 'sample-router'],
    ]);
    const reading = await readOk(new File([bytes], 'passwords.xlsx'));
    expect(reading.format).toBe('xlsx');
    expect(reading.candidates[0]?.draft.name).toBe('Router');
  });

  it('refuses files it cannot use, whole', async () => {
    expect(messageOf(await readImportFile(csvFile('a,b\n1,2')))).toMatch(
      /couldn’t find the columns/,
    );
    expect(messageOf(await readImportFile(csvFile('name,password\n"open,x')))).toMatch(
      /can’t be read. A quoted value is never closed/,
    );
    expect(messageOf(await readImportFile(csvFile('name,password\n')))).toMatch(
      /nothing to import/,
    );
    expect(messageOf(await readImportFile(new File(['x'], 'old.xls')))).toMatch(/Save it as .xlsx/);
    expect(messageOf(await readImportFile(new File(['x'], 'notes.txt')))).toMatch(
      /Choose a CSV, Excel/,
    );
    expect(messageOf(await readImportFile(new File(['x'], 'fake.xlsx')))).toMatch(/isn’t an .xlsx/);

    const big = new File(['x'.repeat(MAX_IMPORT_BYTES + 1)], 'big.csv');
    expect(messageOf(await readImportFile(big))).toMatch(/larger than 2 MB/);
  });

  it('refuses more than 5,000 items', async () => {
    const rows = Array.from({ length: 5_001 }, (_, index) => `Item ${index},sample`);
    const reading = await readImportFile(csvFile(['name,password', ...rows].join('\n')));
    expect(messageOf(reading)).toMatch(/5,001 items. Import up to 5,000/);
  });
});

describe('readImportFile: .env', () => {
  it('makes one item, every value masked, named after the file', async () => {
    const reading = await readOk(
      new File(
        ['# staging\nAPI_KEY=sample-key\nDB_URL="postgres://x"\nnot valid\n'],
        '.env.staging',
      ),
    );
    expect(reading.format).toBe('env');
    expect(reading.candidates).toHaveLength(1);
    const draft = reading.candidates[0]?.draft;
    expect(draft?.name).toBe('.env.staging');
    expect(draft?.fields.map(({ label, hidden }) => [label, hidden])).toEqual([
      ['API_KEY', true],
      ['DB_URL', true],
    ]);
    expect(reading.skipped).toEqual([{ where: 'Line 4', reason: 'Not a KEY=value line.' }]);
  });

  it('refuses a file with no variables', async () => {
    expect(messageOf(await readImportFile(new File(['# only a comment'], 'prod.env')))).toMatch(
      /No variables/,
    );
  });
});

describe('findDuplicate', () => {
  const existing: VaultItem = {
    id: 'existing',
    vaultId: 'v',
    name: 'Email account',
    kind: 'group',
    fields: [
      { id: 'a', label: 'Username', value: 'alex@example.com', hidden: false },
      { id: 'b', label: 'Website', value: 'https://mail.example.com', hidden: false },
    ],
    notes: '',
    tags: [],
    updated: 'Today',
  };
  const draft = (name: string, username = '', website = '') => ({
    name,
    kind: 'group' as const,
    notes: '',
    tags: [],
    fields: [
      { id: '1', label: 'Username', value: username, hidden: false },
      { id: '2', label: 'Website', value: website, hidden: false },
    ],
  });

  it('matches the same name, or the same website and username', () => {
    expect(findDuplicate(draft('email ACCOUNT'), [existing])).toBe(existing);
    expect(
      findDuplicate(draft('Mail', 'Alex@example.com', 'https://mail.example.com'), [existing]),
    ).toBe(existing);
  });

  it('does not match on website or username alone', () => {
    expect(findDuplicate(draft('Mail', 'alex@example.com'), [existing])).toBeUndefined();
    expect(
      findDuplicate(draft('Mail', '', 'https://mail.example.com'), [existing]),
    ).toBeUndefined();
  });
});
