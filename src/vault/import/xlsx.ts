/**
 * Reads one sheet of an .xlsx file into rows of text, on this device: the one
 * named "Items" if there is one (the template's), otherwise the first,
 * with no third-party code. An .xlsx file is a ZIP archive of XML: the browser
 * unzips it (DecompressionStream) and reads the XML (DOMParser).
 *
 * Only cell values are read. Formulas and macros are never run; a formula's
 * last saved result is used. Unpacking stops at MAX_UNPACKED_BYTES, so a small
 * file that unpacks to gigabytes (a "zip bomb") is refused.
 */

export class XlsxFormatError extends Error {}

export const MAX_UNPACKED_BYTES = 20 * 1024 * 1024;

/** Columns past this are ignored: no import needs them, and they'd cost memory. */
export const MAX_COLUMNS = 100;

const NOT_XLSX = 'This isn’t an .xlsx file, or it’s damaged or password-protected.';
const TOO_BIG = 'This spreadsheet is too large to import. Split it into smaller files.';
const TOO_MANY_ROWS = (maxRows: number) =>
  `This spreadsheet has more than ${(maxRows - 1).toLocaleString('en')} rows. Split it into smaller files.`;

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;

/** Lists the files in a ZIP archive from its central directory. */
const readZipEntries = (view: DataView): Map<string, ZipEntry> => {
  // The end record is in the last 22 bytes, plus a comment of up to 65,535 bytes.
  let end = -1;
  for (
    let offset = view.byteLength - 22;
    offset >= Math.max(0, view.byteLength - 65_557);
    offset -= 1
  ) {
    if (view.getUint32(offset, true) === END_OF_CENTRAL_DIRECTORY) {
      end = offset;
      break;
    }
  }
  if (end === -1) throw new XlsxFormatError(NOT_XLSX);

  const count = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  const entries = new Map<string, ZipEntry>();
  const decoder = new TextDecoder();

  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== CENTRAL_DIRECTORY_ENTRY) {
      throw new XlsxFormatError(NOT_XLSX);
    }
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    // Bit 0: encrypted. 0xFFFFFFFF: a ZIP64 archive, far larger than any import.
    if (flags & 1) throw new XlsxFormatError(NOT_XLSX);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
      throw new XlsxFormatError(TOO_BIG);
    }

    const nameBytes = new Uint8Array(view.buffer, view.byteOffset + offset + 46, nameLength);
    const name = decoder.decode(nameBytes);
    entries.set(name, { name, method, compressedSize, uncompressedSize, localHeaderOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
};

/** Unpacks one file, counting bytes as they come so a lying size can't get past the limit. */
const unpack = async (view: DataView, entry: ZipEntry, budget: { left: number }) => {
  const header = entry.localHeaderOffset;
  if (header + 30 > view.byteLength || view.getUint32(header, true) !== LOCAL_FILE_HEADER) {
    throw new XlsxFormatError(NOT_XLSX);
  }
  const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
  if (start + entry.compressedSize > view.byteLength) throw new XlsxFormatError(NOT_XLSX);

  const data = new Uint8Array(view.buffer, view.byteOffset + start, entry.compressedSize);

  if (entry.method === 0) {
    budget.left -= data.byteLength;
    if (budget.left < 0) throw new XlsxFormatError(TOO_BIG);
    return new TextDecoder().decode(data);
  }
  if (entry.method !== 8) throw new XlsxFormatError(NOT_XLSX);

  const source = new ReadableStream<BufferSource>({
    start: (controller) => {
      controller.enqueue(data.slice());
      controller.close();
    },
  });
  const stream = source.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      budget.left -= value.byteLength;
      if (budget.left < 0) {
        await reader.cancel();
        throw new XlsxFormatError(TOO_BIG);
      }
      chunks.push(value);
      length += value.byteLength;
    }
  } catch (error) {
    if (error instanceof XlsxFormatError) throw error;
    throw new XlsxFormatError(NOT_XLSX);
  }

  const joined = new Uint8Array(length);
  let position = 0;
  for (const chunk of chunks) {
    joined.set(chunk, position);
    position += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
};

const parseXml = (text: string): Document => {
  const document = new DOMParser().parseFromString(text, 'application/xml');
  if (document.getElementsByTagName('parsererror').length > 0) {
    throw new XlsxFormatError(NOT_XLSX);
  }
  return document;
};

/** Elements by local name, whatever namespace prefix the writer used. */
const byName = (parent: Document | Element, name: string) =>
  Array.from(parent.getElementsByTagNameNS('*', name));

/** A string's text, leaving out phonetic hints (rPh) that some writers add. */
const textOf = (element: Element) =>
  byName(element, 't')
    .filter((t) => t.parentElement?.localName !== 'rPh')
    .map((t) => t.textContent ?? '')
    .join('');

/** "C12" → 2 (zero-based column). */
const columnIndex = (reference: string): number | undefined => {
  const letters = /^([A-Z]+)\d+$/.exec(reference)?.[1];
  if (!letters) return undefined;
  return [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;
};

/** The sheet the import template keeps its rows on, after the instructions. */
export const ITEMS_SHEET_NAME = 'Items';

/**
 * Where the sheet to read is, from the workbook and its relationships: the
 * one named "Items" if there is one, otherwise the first.
 */
const sheetToReadPath = async (
  view: DataView,
  entries: Map<string, ZipEntry>,
  budget: { left: number },
) => {
  const fallback = 'xl/worksheets/sheet1.xml';
  const workbookEntry = entries.get('xl/workbook.xml');
  const relsEntry = entries.get('xl/_rels/workbook.xml.rels');
  if (!workbookEntry || !relsEntry) return fallback;

  const workbook = parseXml(await unpack(view, workbookEntry, budget));
  const sheets = byName(workbook, 'sheet');
  const itemsSheet = sheets.find(
    (sheet) => sheet.getAttribute('name')?.trim().toLowerCase() === ITEMS_SHEET_NAME.toLowerCase(),
  );
  const relationId = (itemsSheet ?? sheets[0])?.getAttributeNS(
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    'id',
  );
  if (!relationId) return fallback;

  const rels = parseXml(await unpack(view, relsEntry, budget));
  const target = byName(rels, 'Relationship')
    .find((relation) => relation.getAttribute('Id') === relationId)
    ?.getAttribute('Target');
  if (!target) return fallback;

  return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
};

/** Each row with its spreadsheet row number, for messages that point at a row. */
export type SheetRow = { number: number; cells: string[] };

/** Reads at most `maxRows` rows; a sheet with more is refused as too large. */
export const readXlsx = async (bytes: ArrayBuffer, maxRows: number): Promise<SheetRow[]> => {
  const view = new DataView(bytes);
  const entries = readZipEntries(view);
  const budget = { left: MAX_UNPACKED_BYTES };

  const sheetEntry = entries.get(await sheetToReadPath(view, entries, budget));
  if (!sheetEntry) throw new XlsxFormatError(NOT_XLSX);

  const sharedEntry = entries.get('xl/sharedStrings.xml');
  const shared = sharedEntry
    ? byName(parseXml(await unpack(view, sharedEntry, budget)), 'si').map(textOf)
    : [];

  const sheet = parseXml(await unpack(view, sheetEntry, budget));

  const rowElements = byName(sheet, 'row');
  if (rowElements.length > maxRows) throw new XlsxFormatError(TOO_MANY_ROWS(maxRows));

  return rowElements.map((rowElement, rowIndex) => {
    const cells: string[] = [];
    byName(rowElement, 'c').forEach((cellElement, cellIndex) => {
      const column = columnIndex(cellElement.getAttribute('r') ?? '') ?? cellIndex;
      if (column >= MAX_COLUMNS) return;
      const type = cellElement.getAttribute('t');
      const value = byName(cellElement, 'v')[0]?.textContent ?? '';

      let text: string;
      if (type === 's') text = shared[Number(value)] ?? '';
      else if (type === 'inlineStr') text = textOf(cellElement);
      else if (type === 'b') text = value === '1' ? 'TRUE' : 'FALSE';
      else text = value;

      while (cells.length < column) cells.push('');
      cells[column] = text;
    });

    const number = Number(rowElement.getAttribute('r')) || rowIndex + 1;
    return { number, cells };
  });
};
