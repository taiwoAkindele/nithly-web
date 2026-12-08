/**
 * Reads CSV text (RFC 4180) into rows of cells, on this device.
 * Handles quoted cells, commas and line breaks inside quotes, and "" as an
 * escaped quote. An unclosed quote makes the whole file invalid: half a file
 * is never imported.
 */
export class CsvFormatError extends Error {}

export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let index = 0;

  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };

  while (index < text.length) {
    const character = text.charAt(index);

    if (quoted) {
      if (character === '"' && text.charAt(index + 1) === '"') {
        cell += '"';
        index += 2;
        continue;
      }
      if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
      index += 1;
      continue;
    }

    if (character === '"' && cell === '') {
      quoted = true;
    } else if (character === ',') {
      endCell();
    } else if (character === '\r' && text.charAt(index + 1) === '\n') {
      endRow();
      index += 1;
    } else if (character === '\n' || character === '\r') {
      endRow();
    } else {
      cell += character;
    }
    index += 1;
  }

  if (quoted) throw new CsvFormatError('A quoted value is never closed.');

  // The last line, unless the file ended with a line break.
  if (cell !== '' || row.length > 0) endRow();

  return rows;
};
