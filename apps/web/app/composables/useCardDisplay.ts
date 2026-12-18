const cookieName = 'hd_card_display';
/**
 * Where older versions kept it in localStorage. v2: the defaults moved to
 * the original site's order. The first key held the old defaults' order
 * for anyone who had touched the panel, so it is dropped rather than read.
 */
const legacy = {
  dropKeys: ['hd_card_display'],
  legacyKey: 'hd_card_display_v2',
};

/**
 * The parts of a card tile below its name, in the 顯示 panel's default
 * order: the original site's, with the skills from the special skill down
 * (stats, special, active, passive, costume, connect).
 */
export const displaySections = [
  'stats',
  'special',
  'active',
  'passive',
  'leader',
  'connect',
] as const;
/**
 * The default order before the skills were reversed. A stored order equal to
 * it was never rearranged (any change to the panel stores the whole state),
 * so it follows the new default.
 */
const formerDefaultOrder = [
  'stats',
  'passive',
  'active',
  'special',
  'leader',
  'connect',
];
export type DisplaySection = (typeof displaySections)[number];
/** The sections with two skill levels, each shown or hidden on its own. */
export const leveledSections = [
  'passive',
  'active',
  'special',
  'connect',
] as const;
export type LeveledSection = (typeof leveledSections)[number];
export const isLeveled = (section: DisplaySection): section is LeveledSection =>
  (leveledSections as readonly string[]).includes(section);

export interface CardDisplay {
  /** Lv.1 and Lv.2 of each leveled section. */
  levels: Record<LeveledSection, [boolean, boolean]>;
  on: Record<DisplaySection, boolean>;
  order: DisplaySection[];
}

/**
 * The original site's defaults: every section on, the skills at Lv.2 only
 * and the connect effect at both levels.
 */
export function defaultDisplay(): CardDisplay {
  return {
    levels: {
      active: [false, true],
      connect: [true, true],
      passive: [false, true],
      special: [false, true],
    },
    on: {
      active: true,
      connect: true,
      leader: true,
      passive: true,
      special: true,
      stats: true,
    },
    order: [...displaySections],
  };
}

/** A stored value, or the defaults where it is missing or broken. */
export function parseDisplay(raw: unknown): CardDisplay {
  const display = defaultDisplay();
  if (typeof raw !== 'object' || raw === null) return display;
  const value = raw as Partial<Record<keyof CardDisplay, unknown>>;
  if (Array.isArray(value.order)) {
    const order = value.order.filter((key): key is DisplaySection =>
      (displaySections as readonly unknown[]).includes(key),
    );
    if (order.join() !== formerDefaultOrder.join())
      display.order = [
        ...new Set([...order, ...displaySections]),
      ] as DisplaySection[];
  }
  if (typeof value.on === 'object' && value.on !== null) {
    for (const key of displaySections) {
      const on = (value.on as Record<string, unknown>)[key];
      if (typeof on === 'boolean') display.on[key] = on;
    }
  }
  if (typeof value.levels === 'object' && value.levels !== null) {
    for (const key of leveledSections) {
      const levels = (value.levels as Record<string, unknown>)[key];
      if (Array.isArray(levels)) {
        const [first, second] = levels as unknown[];
        if (typeof first === 'boolean' && typeof second === 'boolean')
          display.levels[key] = [first, second];
      }
    }
  }
  return display;
}

/** Moves `section` to `index` in `order`. */
export function moveSection(
  order: readonly DisplaySection[],
  section: DisplaySection,
  index: number,
): DisplaySection[] {
  const next = order.filter((key) => key !== section);
  next.splice(Math.max(0, Math.min(index, next.length)), 0, section);
  return next;
}

/** The sections a tile shows, in order. */
export function shownSections(display: CardDisplay): DisplaySection[] {
  return display.order.filter(
    (key) =>
      display.on[key] && (!isLeveled(key) || display.levels[key].some(Boolean)),
  );
}

/**
 * What card tiles show (the 顯示 panel). It lives in a cookie, so it
 * applies to every visit on this browser and the server renders it at once.
 */
export function useCardDisplay() {
  const { set, state: display } = useCookieSetting(
    cookieName,
    parseDisplay,
    legacy,
  );
  const copy = () => structuredClone(toRaw(display.value));
  return {
    display: readonly(display),
    move(section: DisplaySection, index: number) {
      set({
        ...copy(),
        order: moveSection(display.value.order, section, index),
      });
    },
    reset: () => set(defaultDisplay()),
    setAll(on: boolean) {
      const next = copy();
      for (const key of displaySections) next.on[key] = on;
      if (on)
        for (const key of leveledSections)
          if (!next.levels[key].some(Boolean)) next.levels[key] = [true, true];
      set(next);
    },
    shown: computed(() => shownSections(display.value)),
    toggle(section: DisplaySection) {
      const next = copy();
      next.on[section] = !next.on[section];
      if (
        next.on[section] &&
        isLeveled(section) &&
        !next.levels[section].some(Boolean)
      )
        next.levels[section] = [true, true];
      set(next);
    },
    /** Lv.1 (0) or Lv.2 (1); turning off the last level hides the section. */
    toggleLevel(section: LeveledSection, level: 0 | 1) {
      const next = copy();
      const levels = next.levels[section];
      levels[level] = !levels[level];
      if (!levels.some(Boolean)) {
        next.on[section] = false;
        levels[level] = true;
      } else next.on[section] = true;
      set(next);
    },
  };
}
