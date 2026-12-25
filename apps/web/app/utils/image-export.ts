/**
 * What every image a visitor saves needs, however it is drawn: pictures from
 * the asset host, a tint, the file and its download.
 */

/**
 * Fetches a file of the asset host for a canvas. The page may already hold it
 * from an `<img>` without CORS, and the browser can answer the CORS request
 * from that cached copy, which has no `Access-Control-Allow-Origin` and
 * fails; then it is fetched again past the cache.
 */
export async function fetchCors(
  url: string,
  signal?: AbortSignal,
): Promise<Response> {
  const options: RequestInit = signal ? { signal } : {};
  try {
    return await fetch(url, options);
  } catch (error) {
    if (signal?.aborted) throw error;
    return fetch(url, { ...options, cache: 'reload' });
  }
}

/** Waits until a picture can be drawn; rejects when it cannot be read. */
export function imageLoaded(image: HTMLImageElement): Promise<void> {
  if (image.complete && image.naturalWidth) return Promise.resolve();
  return new Promise((resolve, reject) => {
    image.addEventListener('load', () => resolve(), { once: true });
    image.addEventListener(
      'error',
      () => reject(new Error(`image ${image.src.slice(0, 80)}`)),
      { once: true },
    );
  });
}

/** A picture a canvas may draw and still be read from. */
export async function canvasImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  if (src.startsWith('data:')) {
    image.src = src;
    await imageLoaded(image);
    return image;
  }
  const response = await fetchCors(src);
  if (!response.ok) throw new Error(`${src}: HTTP ${response.status}`);
  const url = URL.createObjectURL(await response.blob());
  try {
    image.src = url;
    await imageLoaded(image);
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A picture's shape in one colour, at a share of its own opacity. */
export function tintedPicture(
  picture: HTMLImageElement | ImageBitmap,
  size: { height: number; width: number },
  color: string,
  alpha = 1,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D canvas');
  ctx.globalAlpha = alpha;
  ctx.drawImage(picture, 0, 0, size.width, size.height);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size.width, size.height);
  return canvas;
}

/** The canvas as a file; `quality` (0 to 1) is for JPEG. */
export function canvasBlob(
  canvas: HTMLCanvasElement,
  type: 'image/jpeg' | 'image/png',
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob'))),
      type,
      quality,
    ),
  );
}

/** Saves a file under a name, as a click on a download link does. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari reads the file after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
