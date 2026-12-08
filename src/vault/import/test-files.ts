import { columnLetters, writeXlsx } from './xlsx-writer';

/**
 * Builds small .xlsx files for tests. makeZip writes deflated or hand-made
 * parts, which the app's writer doesn't produce. SYNTHETIC data only.
 */

type Part = { name: string; content: string; deflate?: boolean };

const encoder = new TextEncoder();

const concat = (chunks: Uint8Array[]) => {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let position = 0;
  for (const chunk of chunks) {
    joined.set(chunk, position);
    position += chunk.length;
  }
  return joined;
};

const deflateRaw = async (bytes: Uint8Array) => {
  const source = new ReadableStream<BufferSource>({
    start: (controller) => {
      controller.enqueue(bytes.slice());
      controller.close();
    },
  });
  const reader = source.pipeThrough(new CompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return concat(chunks);
    chunks.push(value);
  }
};

export const makeZip = async (parts: Part[]): Promise<ArrayBuffer> => {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const part of parts) {
    const name = encoder.encode(part.name);
    const raw = encoder.encode(part.content);
    const data = part.deflate ? await deflateRaw(raw) : raw;
    const method = part.deflate ? 8 : 0;

    const local = new Uint8Array(30 + name.length + data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(8, method, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, raw.length, true);
    localView.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(10, method, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, raw.length, true);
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
  endView.setUint16(8, parts.length, true);
  endView.setUint16(10, parts.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);

  return concat([...locals, ...centrals, end]).buffer;
};

/**
 * A workbook whose first sheet holds `rows`. Stored files come from the app's
 * own writer; deflated ones are built here, since the writer doesn't compress.
 */
export const makeXlsx = async (rows: string[][], { deflate = true } = {}) => {
  if (!deflate) return writeXlsx([{ name: 'Sheet1', rows }]).buffer;

  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const strings: string[] = [];
  const sheetRows = rows
    .map((cells, rowIndex) => {
      const cellXml = cells
        .map((value, columnIndex) => {
          strings.push(value);
          return `<c r="${columnLetters(columnIndex)}${rowIndex + 1}" t="s"><v>${strings.length - 1}</v></c>`;
        })
        .join('');
      return `<row r="${rowIndex + 1}">${cellXml}</row>`;
    })
    .join('');
  const escapeXml = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  return makeZip([
    {
      name: 'xl/workbook.xml',
      content: `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Passwords" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      deflate,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/data.xml"/></Relationships>`,
      deflate,
    },
    {
      name: 'xl/sharedStrings.xml',
      content: `<sst xmlns="${main}">${strings.map((value) => `<si><t>${escapeXml(value)}</t></si>`).join('')}</sst>`,
      deflate,
    },
    {
      name: 'xl/worksheets/data.xml',
      content: `<worksheet xmlns="${main}"><sheetData>${sheetRows}</sheetData></worksheet>`,
      deflate,
    },
  ]);
};
