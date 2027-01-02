// A link's QR code, drawn here: the address goes to no other service. Loaded only when opened.
import { useMemo, useState } from 'react';
import { encode } from 'uqr';
import { saveFile } from '@/api/download';
import { Button } from '@/components/ui/button';

/** Scanners need dark squares on a light ground and an empty edge, whatever the theme. */
const ink = '#000000';
const paper = '#ffffff';
const quietEdge = 4;
/** Wide enough to print on a poster. */
const imageWidth = 1_200;

const fileName = (name: string) =>
  `qr-${
    name
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/gu, '-')
      .replaceAll(/^-+|-+$/gu, '') || 'link'
  }`;

/** One path of every dark square. */
const pathOf = (squares: boolean[][]) =>
  squares
    .flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])))
    .join('');

const drawImage = (squares: boolean[][]) => {
  const canvas = document.createElement('canvas');
  // Whole pixels for every square, so edges stay sharp.
  const scale = Math.ceil(imageWidth / squares.length);
  canvas.width = squares.length * scale;
  canvas.height = canvas.width;
  const context = canvas.getContext('2d');
  if (!context) return Promise.resolve(null);
  context.fillStyle = paper;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = ink;
  squares.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) context.fillRect(x * scale, y * scale, scale, scale);
    }),
  );
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
};

const QrCode = ({ name, url }: { name: string; url: string }) => {
  const [failed, setFailed] = useState(false);
  const squares = useMemo(() => encode(url, { ecc: 'M', border: quietEdge }).data, [url]);
  const size = squares.length;
  const path = useMemo(() => pathOf(squares), [squares]);
  const saveImage = async () => {
    const image = await drawImage(squares);
    setFailed(!image);
    if (image) saveFile(image, `${fileName(name)}.png`);
  };
  const saveDrawing = () =>
    saveFile(
      new Blob(
        [
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${paper}"/><path d="${path}" fill="${ink}"/></svg>`,
        ],
        { type: 'image/svg+xml' },
      ),
      `${fileName(name)}.svg`,
    );
  return (
    <div className="space-y-4">
      <svg
        role="img"
        aria-label={`QR code for ${name}`}
        viewBox={`0 0 ${size} ${size}`}
        shapeRendering="crispEdges"
        className="mx-auto w-full max-w-64 rounded-xl border border-divider"
      >
        <rect width={size} height={size} fill={paper} />
        <path d={path} fill={ink} />
      </svg>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="sm" onClick={() => void saveImage()}>
          Download PNG
        </Button>
        <Button size="sm" variant="secondary" onClick={saveDrawing}>
          Download SVG for print
        </Button>
      </div>
      {failed && (
        <p role="alert" className="text-center text-sm text-destructive">
          This browser couldn’t make the PNG. Download the SVG instead.
        </p>
      )}
    </div>
  );
};

export default QrCode;
