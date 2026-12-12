import jpeg from './fixtures/sample-image.jpg?inline';
import png from './fixtures/sample-image.png?inline';
import pdf from './fixtures/sample-document.pdf?url&inline';
import office from './fixtures/sample-office.docx?url&inline';
import type { FileFormat } from './model';

const sampleText =
  'Sample document\n\nReference DEMO-1042\nPrepared for Example household\n\nThis specimen contains fabricated information.';
const fixtureUrls = { jpeg, png, pdf, docx: office };

const fixtureBlob = (format: Exclude<FileFormat, 'txt'>) => {
  const url = fixtureUrls[format];
  const comma = url.indexOf(',');
  const mime = url.slice(5, url.indexOf(';'));
  const bytes = Uint8Array.from(atob(url.slice(comma + 1)), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: mime });
};

export const sampleDownload = (format: FileFormat) =>
  format === 'txt' ? new Blob([sampleText], { type: 'text/plain' }) : fixtureBlob(format);

export const samplePreview = (format: FileFormat) => {
  if (format === 'docx') return { kind: 'unsupported' } as const;
  if (format === 'txt') return { kind: 'text', text: sampleText } as const;
  return { kind: 'image', blob: fixtureBlob(format === 'pdf' ? 'png' : format) } as const;
};
