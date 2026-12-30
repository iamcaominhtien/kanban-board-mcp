/**
 * Draws one sheet in one team's colour, once: the art, and on it the colour multiplied where the mask lets it through.
 * The browser then only moves the finished picture, which costs far less than blending it again for every frame
 * (`docs/design/home-trial.md`).
 */
import { read } from '../useSized';

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`cannot load ${url}`));
    image.src = url;
  });
}

/** The picture at `url`; with `height`, decoded straight to that height, so no larger bitmap is kept. */
async function picture(url: string, height?: number): Promise<HTMLImageElement | ImageBitmap> {
  if (!height) return load(url);
  return createImageBitmap(await read(url), { resizeHeight: height, resizeQuality: 'high' });
}

const sizeOf = (p: HTMLImageElement | ImageBitmap) =>
  'naturalWidth' in p ? [p.naturalWidth, p.naturalHeight] : [p.width, p.height];

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  return [canvas, context];
}

/**
 * The address of the finished sheet; the caller frees it with `URL.revokeObjectURL`.
 * @param frame - The height of one frame in pixels; left out, the sheet keeps the size of its file.
 */
export async function compose(art: string, mask: string, color: string, frame?: number): Promise<string> {
  const [body, share] = await Promise.all([picture(art, frame), picture(mask, frame)]);
  const [width, height] = sizeOf(body);
  const [paint, paintContext] = canvasOf(width, height);
  paintContext.fillStyle = color;
  paintContext.fillRect(0, 0, width, height);
  // the mask's alpha is the share of the colour
  paintContext.globalCompositeOperation = 'destination-in';
  paintContext.drawImage(share, 0, 0);
  const [sheet, context] = canvasOf(width, height);
  context.drawImage(body, 0, 0);
  context.globalCompositeOperation = 'multiply';
  context.drawImage(paint, 0, 0);
  const blob = await new Promise<Blob | null>((done) => sheet.toBlob(done, 'image/png'));
  // the pixels go now, not with the next collection
  for (const canvas of [paint, sheet]) canvas.width = 0;
  for (const source of [body, share]) if ('close' in source) source.close();
  if (!blob) throw new Error('no picture');
  return URL.createObjectURL(blob);
}
