import type { ShareImage } from '@holodori/og/share-image';
import type { OgNode } from '@holodori/og/templates';

import { stableJson } from '@holodori/core';
import { ogQuality } from '@holodori/og/build';
import { rendererVersion } from '@holodori/og/job';
import { isDrawnOnRequest } from '@holodori/og/share-image';
import { createHash } from 'node:crypto';

import type { DrawTimings } from './draw.ts';
import type { Queue, QueuePriority } from './queue.ts';

import { createLru } from './lru.ts';

// Bump it (in @holodori/og/job) when the same tree would come out different:
// a new renderer, other fonts, other encoder settings.
export { rendererVersion };

/** Where finished images are kept, by key. */
export interface ImageStore {
  get(key: string): Promise<Uint8Array | undefined>;
  has(key: string): Promise<boolean>;
  put(key: string, bytes: Uint8Array): Promise<void>;
}

export interface RendererDeps {
  build(image: ShareImage, scale: number): Promise<OgNode>;
  draw(
    tree: OgNode,
    quality: number,
    scale: number,
  ): Promise<{ jpeg: Uint8Array; timings: DrawTimings }>;
  log(
    level: 'error' | 'info',
    msg: string,
    fields: Record<string, unknown>,
  ): void;
  queue: Queue;
  /** The images the data fixes; absent, they are kept in memory only. */
  store: ImageStore | undefined;
}

export interface Rendered {
  bytes: Uint8Array;
  key: string;
  source: 'drawn' | 'memory' | 'store';
}

/** The key of an image: what is drawn and how. */
export function imageKey(tree: OgNode, quality: number, scale: number) {
  return createHash('sha256')
    .update(stableJson({ quality, rendererVersion, scale, tree }))
    .digest('hex');
}

/**
 * Turns requests into JPEG bytes: the tree is built (cheap), and the image
 * is drawn only when neither memory nor the store has it. An image of a
 * visitor's own choice is not stored: the CDN keeps it. Identical
 * requests at the same time share one result; the work stops when every
 * client waiting for it has left.
 */
export function createRenderer(
  deps: RendererDeps,
  options: { memoryCache: number },
) {
  const memory = createLru<string, Uint8Array>(options.memoryCache);
  const inFlight = new Map<
    string,
    { controller: AbortController; promise: Promise<Rendered>; users: number }
  >();

  async function produce(
    image: ShareImage,
    scale: number,
    priority: QueuePriority,
    signal: AbortSignal,
  ): Promise<Rendered> {
    const started = performance.now();
    const tree = await deps.build(image, scale);
    const buildMs = Math.round(performance.now() - started);
    const quality = ogQuality(image, scale);
    const key = imageKey(tree, quality, scale);
    const cached = memory.get(key);
    if (cached) return { bytes: cached, key, source: 'memory' };
    const store = isDrawnOnRequest(image) ? undefined : deps.store;
    const stored = await store?.get(key);
    if (stored) {
      memory.set(key, stored);
      return { bytes: stored, key, source: 'store' };
    }
    const waitStart = performance.now();
    const queued = deps.queue.stats().waiting;
    let waitMs = 0;
    const drawn = await deps.queue.run(
      () => {
        waitMs = Math.round(performance.now() - waitStart);
        signal.throwIfAborted();
        return deps.draw(tree, quality, scale);
      },
      { priority, signal },
    );
    memory.set(key, drawn.jpeg);
    deps.log('info', 'image drawn', {
      bytes: drawn.jpeg.length,
      buildMs,
      kind: image.kind,
      queued,
      rssMb: Math.round(process.memoryUsage.rss() / 2 ** 20),
      scale,
      waitMs,
      ...drawn.timings,
    });
    if (store)
      await store.put(key, drawn.jpeg).catch((error: unknown) =>
        deps.log('error', 'image store failed', {
          error: error instanceof Error ? error.message : String(error),
          key,
        }),
      );
    return { bytes: drawn.jpeg, key, source: 'drawn' };
  }

  return {
    /**
     * Makes sure the store has one image, drawing it when it does not (the
     * pregen command): nothing is read back or kept in memory.
     */
    async prepare(
      image: ShareImage,
      scale = 1,
    ): Promise<{ key: string; source: 'drawn' | 'store' }> {
      const tree = await deps.build(image, scale);
      const quality = ogQuality(image, scale);
      const key = imageKey(tree, quality, scale);
      if (!deps.store) throw new Error('The pregen command needs S3');
      if (await deps.store.has(key)) return { key, source: 'store' };
      const drawn = await deps.queue.run(() => deps.draw(tree, quality, scale));
      await deps.store.put(key, drawn.jpeg);
      deps.log('info', 'image drawn', {
        bytes: drawn.jpeg.length,
        kind: image.kind,
        rssMb: Math.round(process.memoryUsage.rss() / 2 ** 20),
        scale,
        ...drawn.timings,
      });
      return { key, source: 'drawn' };
    },
    /** Draws (or finds) one image; rejects with the signal's reason when the client leaves. */
    render(
      image: ShareImage,
      scale: number,
      options: { priority?: QueuePriority; signal?: AbortSignal } = {},
    ): Promise<Rendered> {
      const id = stableJson({ image, scale });
      let entry = inFlight.get(id);
      if (!entry) {
        const controller = new AbortController();
        const promise = produce(
          image,
          scale,
          options.priority ?? 'preview',
          controller.signal,
        ).finally(() => inFlight.delete(id));
        // Every client may leave before it settles.
        promise.catch(() => undefined);
        entry = { controller, promise, users: 0 };
        inFlight.set(id, entry);
      }
      const shared = entry;
      shared.users++;
      const signal = options.signal;
      if (!signal)
        return shared.promise.finally(() => {
          shared.users--;
        });
      return new Promise<Rendered>((resolve, reject) => {
        const leave = () => {
          shared.users--;
          if (shared.users === 0) shared.controller.abort(signal.reason);
          reject(signal.reason);
        };
        if (signal.aborted) return leave();
        signal.addEventListener('abort', leave, { once: true });
        shared.promise
          .finally(() => signal.removeEventListener('abort', leave))
          .then(
            (value) => {
              shared.users--;
              resolve(value);
            },
            (error: unknown) => {
              shared.users--;
              reject(error);
            },
          );
      });
    },
  };
}
