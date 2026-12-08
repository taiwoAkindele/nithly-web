/**
 * Writes a small .xlsx file in the browser, with no third-party code: text
 * cells only, one or more sheets, stored in a ZIP archive without compression.
 * A fixed set of cell styles lays out the import template; readXlsx reads it back.
 */

/** The cell styles the writer knows, by name. */
export type CellStyle = 'title' | 'subtitle' | 'label' | 'text' | 'heading' | 'warning';

/** Part of a cell's text, optionally in bold or red. */
export type TextRun = { text: string; bold?: boolean; red?: boolean };

export type Cell = string | { text: string | TextRun[]; style?: CellStyle };

export type SheetData = {
  name: string;
  rows: Cell[][];
  /** Widths in characters, from column A. Columns past the list keep the default. */
  columnWidths?: number[];
  /** Heights in points, by row number (1-based). */
  rowHeights?: Record<number, number>;
  /** Ranges such as "B2:C2". */
  merges?: string[];
  hideGridlines?: boolean;
  freezeTopRow?: boolean;
};

const encoder = new TextEncoder();

/* ---------- ZIP (stored entries) ---------- */

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

/** CRC-32, which ZIP readers such as Excel check. */
export const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const concat = (chunks: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let position = 0;
  for (const chunk of chunks) {
    joined.set(chunk, position);
    position += chunk.length;
  }
  return joined;
};

/** A ZIP archive of the given files, stored without compression. */
export const writeZip = (files: { name: string; content: string }[]): Uint8Array<ArrayBuffer> => {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const crc = crc32(data);

    const local = new Uint8Array(30 + name.length + data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true); // version needed
    localView.setUint16(6, 0x0800, true); // names are UTF-8
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true); // version made by
    centralView.setUint16(6, 20, true); // version needed
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint32(42, offset, true);
    central.set(name, 46);

    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }

  const centralSize = centrals.reduce((total, entry) => total + entry.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);

  return concat([...locals, ...centrals, end]);
};

/* ---------- Spreadsheet XML ---------- */

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships';

/** Escapes text for XML, dropping characters XML can't hold. */
const escapeXml = (text: string) =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** 0 → A, 25 → Z, 26 → AA. */
export const columnLetters = (index: number): string => {
  let letters = '';
  let remaining = index + 1;
  while (remaining > 0) {
    const digit = (remaining - 1) % 26;
    letters = String.fromCharCode(65 + digit) + letters;
    remaining = Math.floor((remaining - 1) / 26);
  }
  return letters;
};

/* ---------- Styles ---------- */

const BRAND = 'FF6355E7';
const BRAND_TINT = 'FFEFEDFD';
const RED = 'FFB42318';
const BORDER = 'FFD0D5DD';
const TEXT = 'FF101828';
const WHITE = 'FFFFFFFF';
const font = (start: string, color: string, size = 11) =>
  `<font>${start}<sz val="${size}"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`;

/**
 * Fonts: 0 normal, 1 bold, 2 large bold white, 3 bold red.
 * Fills: 0 and 1 are the two Excel requires; 2 brand, 3 brand tint.
 * Borders: 0 none, 1 a thin line along the bottom.
 */
const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${MAIN}"><fonts count="4">${font('', TEXT)}${font('<b/>', TEXT)}${font('<b/>', WHITE, 14)}${font('<b/>', RED)}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="${BRAND}"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="${BRAND_TINT}"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="${BORDER}"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** Each style's position in cellXfs above. */
const STYLE_INDEX: Record<CellStyle, number> = {
  title: 1,
  subtitle: 2,
  label: 3,
  text: 4,
  heading: 5,
  warning: 6,
};

/* ---------- Sheets ---------- */

const runXml = ({ text, bold, red }: TextRun) => {
  const properties = `${bold ? '<b/>' : ''}<sz val="11"/><color rgb="${red ? RED : TEXT}"/><rFont val="Calibri"/><family val="2"/>`;
  return `<r><rPr>${properties}</rPr><t xml:space="preserve">${escapeXml(text)}</t></r>`;
};

const cellXml = (cell: Cell, reference: string) => {
  const { text, style } = typeof cell === 'string' ? { text: cell, style: undefined } : cell;
  const styleAttribute = style ? ` s="${STYLE_INDEX[style]}"` : '';

  if (typeof text === 'string') {
    return `<c r="${reference}"${styleAttribute} t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;
  }

  return `<c r="${reference}"${styleAttribute} t="inlineStr"><is>${text.map(runXml).join('')}</is></c>`;
};

const sheetXml = ({
  rows,
  columnWidths = [],
  rowHeights = {},
  merges = [],
  hideGridlines,
  freezeTopRow,
}: SheetData) => {
  const pane = freezeTopRow
    ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
    : '';
  const views = `<sheetViews><sheetView workbookViewId="0"${hideGridlines ? ' showGridLines="0"' : ''}>${pane}</sheetView></sheetViews>`;

  const cols =
    columnWidths.length > 0
      ? `<cols>${columnWidths
          .map(
            (width, index) =>
              `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`,
          )
          .join('')}</cols>`
      : '';

  const body = rows
    .map((cells, rowIndex) => {
      const number = rowIndex + 1;
      const height = rowHeights[number];
      const heightAttributes = height ? ` ht="${height}" customHeight="1"` : '';
      const content = cells
        .map((cell, columnIndex) => cellXml(cell, `${columnLetters(columnIndex)}${number}`))
        .join('');
      return `<row r="${number}"${heightAttributes}>${content}</row>`;
    })
    .join('');

  const mergeXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges.map((range) => `<mergeCell ref="${range}"/>`).join('')}</mergeCells>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${MAIN}">${views}${cols}<sheetData>${body}</sheetData>${mergeXml}</worksheet>`;
};

/** An .xlsx workbook with these sheets, in order. */
export const writeXlsx = (sheets: SheetData[]): Uint8Array<ArrayBuffer> => {
  const numbered = sheets.map((sheet, index) => ({ ...sheet, number: index + 1 }));

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${numbered
    .map(
      ({ number }) =>
        `<Override PartName="/xl/worksheets/sheet${number}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('')}</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELATIONSHIPS}"><Relationship Id="rId1" Type="${RELATIONSHIPS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${MAIN}" xmlns:r="${RELATIONSHIPS}"><sheets>${numbered
    .map(
      ({ name, number }) =>
        `<sheet name="${escapeXml(name.slice(0, 31))}" sheetId="${number}" r:id="rId${number}"/>`,
    )
    .join('')}</sheets></workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PACKAGE_RELATIONSHIPS}">${numbered
    .map(
      ({ number }) =>
        `<Relationship Id="rId${number}" Type="${RELATIONSHIPS}/worksheet" Target="worksheets/sheet${number}.xml"/>`,
    )
    .join(
      '',
    )}<Relationship Id="rIdStyles" Type="${RELATIONSHIPS}/styles" Target="styles.xml"/></Relationships>`;

  return writeZip([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbook },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
    { name: 'xl/styles.xml', content: STYLES_XML },
    ...numbered.map((sheet) => ({
      name: `xl/worksheets/sheet${sheet.number}.xml`,
      content: sheetXml(sheet),
    })),
  ]);
};
