/** How long an object must stay removable before it is deleted. */
export const SWEEP_GRACE_MS = 14 * 24 * 60 * 60 * 1000;

/** Why the asset export kept an object it no longer uses (the tools' change files). */
export type KeptReason = 'gone' | 'source-changed' | 'unknown';

/**
 * What an unused object is.
 * - `replaced`: the pipeline exported the same, unchanged game file again.
 * - `preview`: a link preview image that is not one of the current ones.
 * - `gone`, `source-changed`, `unknown`: kept by an export for that reason.
 * - `unrecorded`: no export recorded what became of it.
 *
 * Only the first two are ever removed; the others are listed.
 */
export type SweepCategory = 'preview' | 'replaced' | 'unrecorded' | KeptReason;

const removable: ReadonlySet<SweepCategory> = new Set(['preview', 'replaced']);

export interface StoredObject {
  key: string;
  size: number;
}

export interface SweepInput {
  /** Objects an export kept, with the reason. */
  kept: ReadonlyMap<string, KeptReason>;
  /** When each marked object was first found removable. */
  marks: Readonly<Record<string, string>>;
  now: Date;
  /** Everything under `objects/` and `og/`. */
  objects: readonly StoredObject[];
  /**
   * The current link preview images (`og/…`); undefined when they are not
   * known for sure, and then no preview image is marked or due.
   */
  previews: ReadonlySet<string> | undefined;
  /** Objects something still refers to. */
  referenced: ReadonlySet<string>;
  /** Objects an export replaced. */
  replaced: ReadonlySet<string>;
}

export interface SweepPlan {
  categories: Partial<Record<SweepCategory, { bytes: number; count: number }>>;
  /** Marked objects whose time is up. */
  due: StoredObject[];
  /** The marks to store; an object used again has none. */
  marks: Record<string, string>;
  /** When the next marked object that is not due yet will be. */
  nextDueAt: null | string;
  /** Every unused object by category, removable or not. */
  unused: Partial<Record<SweepCategory, string[]>>;
}

/** Sorts the stored objects into used, removable and only listed ones. */
export function planSweep(input: SweepInput): SweepPlan {
  const plan: SweepPlan = {
    categories: {},
    due: [],
    marks: {},
    nextDueAt: null,
    unused: {},
  };
  const category = (key: string): SweepCategory | undefined => {
    if (input.referenced.has(key)) return undefined;
    if (key.startsWith('og/'))
      return !input.previews || input.previews.has(key) ? undefined : 'preview';
    // Kept by any export wins over replaced by another.
    return (
      input.kept.get(key) ??
      (input.replaced.has(key) ? 'replaced' : 'unrecorded')
    );
  };
  let next = Infinity;
  for (const object of input.objects) {
    const { key, size } = object;
    const kind = category(key);
    if (!kind) {
      // Previews that cannot be judged now keep the time they waited.
      const mark = input.marks[key];
      if (mark && key.startsWith('og/') && !input.previews)
        plan.marks[key] = mark;
      continue;
    }
    const total = (plan.categories[kind] ??= { bytes: 0, count: 0 });
    total.bytes += size;
    total.count++;
    (plan.unused[kind] ??= []).push(key);
    if (!removable.has(kind)) continue;
    const since = input.marks[key] ?? input.now.toISOString();
    plan.marks[key] = since;
    const dueAt = Date.parse(since) + SWEEP_GRACE_MS;
    if (dueAt <= input.now.getTime()) plan.due.push(object);
    else next = Math.min(next, dueAt);
  }
  if (next !== Infinity) plan.nextDueAt = new Date(next).toISOString();
  return plan;
}
