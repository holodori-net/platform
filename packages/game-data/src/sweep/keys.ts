import { z } from 'zod';

/** Raising it makes the sweep run again for the build it last ran for. */
export const SWEEP_VERSION = 2;

/** The sweep's prefix in the pipeline bucket (`_done.json`, marks, reports). */
export const SWEEP_PREFIX = 'sweep';

/** `sweep/marks.json.gz`: since when each object has been removable. */
export const SWEEP_MARKS_KEY = `${SWEEP_PREFIX}/marks.json.gz`;

/** `sweep/due.json`: when the oldest mark has waited long enough. */
export const SWEEP_DUE_KEY = `${SWEEP_PREFIX}/due.json`;

/** `sweep/report.json`: the counts of the last sweep. */
export const SWEEP_REPORT_KEY = `${SWEEP_PREFIX}/report.json`;

/** `sweep/list.json.gz`: every object the last sweep found unused, by category. */
export const SWEEP_LIST_KEY = `${SWEEP_PREFIX}/list.json.gz`;

/**
 * `sweep/purge/…`: object keys that were deleted and may still be cached by
 * the CDN. The orchestrator purges them and then removes the file.
 */
export const SWEEP_PURGE_PREFIX = `${SWEEP_PREFIX}/purge/`;

export const sweepDueSchema = z.object({ dueAt: z.iso.datetime().nullable() });

export const sweepPurgeSchema = z.object({ keys: z.array(z.string()) });

/** Objects under `objects/` one sweep may delete unless it is told otherwise. */
export const DEFAULT_SWEEP_MAX_OBJECTS = 5000;

export interface SweepMode {
  /** Delete what is due; without it the sweep only marks and lists. */
  deletes: boolean;
  maxObjects: number;
}

/** The sweep's key: the pregen step it follows, and how it runs. */
export const sweepKey = (renderKey: string, mode: SweepMode) =>
  `${renderKey}@sweep-${SWEEP_VERSION}-${mode.deletes ? `delete-${mode.maxObjects}` : 'list'}`;

/** `render/{masterVersion}/images.json`: the images the pregen job made sure of. */
export const renderImagesKey = (masterVersion: string) =>
  `render/${masterVersion}/images.json`;

export const renderImagesSchema = z.object({
  /** The names under `og/`, without the extension. */
  images: z.array(z.string().regex(/^[0-9a-f]{64}$/)).min(1),
  /** The pregen step's key. */
  key: z.string(),
});
