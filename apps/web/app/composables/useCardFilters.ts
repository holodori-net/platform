import type { LocationQuery } from 'vue-router';

import type { CardItem } from '~/utils/api-types';

import {
  cardSkillMatches,
  type SkillFact,
  type SkillFilter,
  skillFilterActive,
} from '~/utils/skill-facets';

export const statKeys = ['performance', 'technique', 'sense'] as const;
export type StatKey = (typeof statKeys)[number];

/** URL values of the attribute types (`?attr=cute`), in game order. */
export const attributeKeys: Record<number, string> = {
  1: 'cute',
  2: 'pure',
  3: 'happy',
};

export const sortKeys = [
  'order',
  'rarity',
  'character',
  'performance',
  'technique',
  'sense',
  'total',
] as const;
export type SortKey = (typeof sortKeys)[number];
export type Direction = 'asc' | 'desc';

/** Direction a sort starts in: the game order of characters ascends, the rest descend. */
export const defaultDirection = (sort: SortKey): Direction =>
  sort === 'character' ? 'asc' : 'desc';

export interface CardFilters {
  attr: number[];
  chr: string[];
  dir: Direction;
  /** Connect-effect ranges, by `shapeKey`. */
  ext: string[];
  q: string;
  rarity: number[];
  /** The skill filter (P1FilterSkill). */
  skill: SkillFilter;
  sort: SortKey;
  spec: StatKey[];
}

export const emptySkillFilter = (): SkillFilter => ({
  cond: [],
  eff: [],
  skx: [],
  slot: [],
  sq: '',
  tgt: [],
});

const list = (value: LocationQuery[string] | undefined) =>
  (Array.isArray(value) ? value.join(',') : (value ?? ''))
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const attributeByKey = Object.fromEntries(
  Object.entries(attributeKeys).map(([type, key]) => [key, Number(type)]),
);

/** `chr-00030` → `30`, the member id the URLs use. */
export const memberUrlId = (id: string) =>
  String(Number(id.replace(/^chr-/, '')));
/** `30` → `chr-00030`. */
export const memberIdFromUrl = (value: string) =>
  /^\d+$/.test(value) ? `chr-${value.padStart(5, '0')}` : undefined;

export function parseFilters(query: LocationQuery): CardFilters {
  const sort = sortKeys.find((key) => key === query.sort) ?? 'order';
  const dir =
    query.dir === 'asc' || query.dir === 'desc'
      ? query.dir
      : defaultDirection(sort);
  return {
    attr: list(query.attr).flatMap((key) =>
      key in attributeByKey ? [attributeByKey[key]!] : [],
    ),
    chr: list(query.chr).flatMap((value) => {
      const id = memberIdFromUrl(value);
      return id ? [id] : [];
    }),
    dir,
    ext: list(query.ext),
    q: typeof query.q === 'string' ? query.q : '',
    rarity: list(query.rarity)
      .map(Number)
      .filter((value) => Number.isInteger(value) && value > 0),
    skill: {
      cond: list(query.cond),
      eff: list(query.eff),
      skx: list(query.skx),
      slot: list(query.slot),
      sq: typeof query.sq === 'string' ? query.sq : '',
      tgt: list(query.tgt),
    },
    sort,
    spec: list(query.spec).filter((key): key is StatKey =>
      (statKeys as readonly string[]).includes(key),
    ),
  };
}

/** The query for `filters`; defaults are left out, so plain list URLs stay clean. */
export function filtersQuery(filters: CardFilters): Record<string, string> {
  const query: Record<string, string> = {};
  if (filters.q.trim()) query.q = filters.q;
  if (filters.rarity.length) query.rarity = filters.rarity.join(',');
  if (filters.attr.length)
    query.attr = filters.attr.map((type) => attributeKeys[type]).join(',');
  if (filters.spec.length) query.spec = filters.spec.join(',');
  if (filters.chr.length) query.chr = filters.chr.map(memberUrlId).join(',');
  const { skill } = filters;
  for (const key of ['slot', 'eff', 'cond', 'tgt', 'skx'] as const)
    if (skill[key].length) query[key] = skill[key].join(',');
  if (skill.sq.trim()) query.sq = skill.sq;
  if (filters.ext.length) query.ext = filters.ext.join(',');
  if (filters.sort !== 'order') query.sort = filters.sort;
  if (filters.dir !== defaultDirection(filters.sort)) query.dir = filters.dir;
  return query;
}

export type FilterKey = 'attr' | 'chr' | 'ext' | 'rarity' | 'skill' | 'spec';

/** What `matches` needs besides the card: data loaded with or after the list. */
export interface MatchContext {
  /** Skill facts by card id; null until they load, when the skill filter waits. */
  facts: null | Readonly<Record<string, readonly SkillFact[]>>;
  searchText: Readonly<Record<string, string>>;
  /** The card's connect range, by `shapeKey`. */
  shapeOf: (card: CardItem) => string | undefined;
}

/** Whether `card` passes every filter except `skip` (for per-option counts). */
export function matches(
  card: CardItem,
  filters: CardFilters,
  context: MatchContext,
  skip?: FilterKey,
) {
  const tokens = filters.q.toLowerCase().split(/\s+/u).filter(Boolean);
  if (tokens.length) {
    const text = context.searchText[card.id] ?? '';
    if (!tokens.every((token) => text.includes(token))) return false;
  }
  if (skip !== 'rarity' && filters.rarity.length)
    if (!filters.rarity.includes(card.rarity)) return false;
  if (skip !== 'attr' && filters.attr.length)
    if (!filters.attr.includes(card.attributeType)) return false;
  if (skip !== 'spec' && filters.spec.length)
    if (!card.specializations.some((key) => filters.spec.includes(key)))
      return false;
  if (skip !== 'chr' && filters.chr.length)
    if (!filters.chr.includes(card.characterId)) return false;
  if (skip !== 'ext' && filters.ext.length) {
    const shape = context.shapeOf(card);
    if (!shape || !filters.ext.includes(shape)) return false;
  }
  if (skip !== 'skill' && context.facts && skillFilterActive(filters.skill))
    if (!cardSkillMatches(context.facts[card.id], filters.skill)) return false;
  return true;
}

/** Sorts in place; ties go by card id so the order is stable. */
export function sortCards(cards: CardItem[], sort: SortKey, dir: Direction) {
  const sign = dir === 'asc' ? 1 : -1;
  const value = (card: CardItem): number => {
    switch (sort) {
      case 'character':
        return card.characterOrder;
      case 'order':
        return card.order;
      case 'rarity':
        return card.rarity;
      case 'total':
        return card.total;
      default:
        return card.stats[sort];
    }
  };
  return cards.sort(
    (a, b) =>
      (value(a) - value(b)) * sign || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** The card list filters, read from and written to the URL query. */
export function useCardFilters() {
  const route = useRoute();
  const router = useRouter();
  const filters = computed(() => parseFilters(route.query));
  function update(patch: Partial<CardFilters>) {
    const next = { ...filters.value, ...patch };
    return router.replace({ query: filtersQuery(next) });
  }
  function toggle<K extends 'attr' | 'chr' | 'ext' | 'rarity' | 'spec'>(
    key: K,
    value: CardFilters[K][number],
  ) {
    const current = filters.value[key] as (typeof value)[];
    update({
      [key]: current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    });
  }
  return { filters, toggle, update };
}
