import type { CardItem, CardSkillText, SkillLevelText } from './api-types';

/**
 * What the skill filter (P1FilterSkill) reads of each card's skills: per
 * skill slot, the effects, the conditions it needs, whom it boosts, and its
 * text, all at the skill's highest level. Built from `GET /cards?fields=skills`.
 */

export const skillSlots = ['active', 'special', 'passive', 'leader'] as const;
export type SkillSlot = (typeof skillSlots)[number];

/** Effect kinds, in the design's order. */
export const effectKeys = [
  'performance',
  'technique',
  'sense',
  'all',
  'score',
  'scoreSupport',
  'life',
  'probability',
  'judgement',
] as const;
export type EffectKey = (typeof effectKeys)[number];

/** What one skill does, at its highest level, without its text. */
export interface SkillCore {
  /** `attr:cute`, `grp:grp-gen_5` (in the deck), `lead:grp-holox` (leader), `combo`, `life`. */
  conditions: string[];
  effects: EffectKey[];
  slot: SkillSlot;
  /** `all`, `self`, `attr:cute`, `grp:grp-gen_5`; empty for score skills, which boost no one. */
  targets: string[];
  /** The largest percentage (or amount) among the effects, for sorting. */
  value: number;
}

export interface SkillFact extends SkillCore {
  /** The slot and text: one "kind" of skill in the matching list. */
  kind: string;
  text: string;
}

/** The skill-related parts of `GET /cards?fields=skills`. */
export interface SkillsPayload {
  activeEffects?: Record<string, SkillEffectRow[]>;
  activeSkills?: Record<string, SkillLevelRow[]>;
  effects?: Record<string, SkillEffectRow[]>;
  leaderSkills?: Record<string, SkillLevelRow>;
  passiveSkills?: Record<string, SkillLevelRow[]>;
  specialSkills?: Record<string, SkillLevelRow[]>;
  targets?: { description: Described | null; id: string }[];
  triggers?: Record<string, { description: Described | null }[]>;
}
interface Described {
  params: Record<string, unknown>;
  templateId: string;
}
interface SkillEffectRow {
  description: Described | null;
  type: number;
}
type SkillLevelRow = Record<string, unknown> & { level?: number };

/** `effect:5:…` → 5. */
const templateType = (description: Described | null | undefined) =>
  Number(description?.templateId.split(':')[1]);

/** Effect types of the passive and leader skills (`effect:<type>`). */
const passiveEffects: Record<number, EffectKey> = {
  4: 'performance',
  5: 'technique',
  6: 'sense',
  8: 'all',
  10: 'scoreSupport',
  11: 'probability',
};
/** Effect types of the active and special skills (`activeEffect:<type>`). */
const activeEffects: Record<number, EffectKey> = {
  1: 'score',
  5: 'scoreSupport',
  6: 'probability',
  8: 'life',
  9: 'judgement',
};

const refId = (value: unknown) =>
  typeof value === 'object' && value !== null && 'id' in value
    ? String((value as { id: unknown }).id)
    : undefined;

function conditionsOf(rows: { description: Described | null }[] = []) {
  return rows.flatMap(({ description }) => {
    const params = description?.params ?? {};
    switch (templateType(description)) {
      case 2:
        return [`lead:${refId(params.group)}`];
      case 7:
        return [`grp:${refId(params.group)}`];
      case 8:
        return [`attr:${refId(params.attribute)}`];
      case 9:
        return ['combo'];
      case 10:
        return ['life'];
      default:
        return [];
    }
  });
}

function targetOf(description: Described | null | undefined) {
  switch (templateType(description)) {
    case 1:
      return 'self';
    case 2:
      return 'all';
    case 4:
      return `grp:${refId(description?.params.group)}`;
    case 5:
      return `attr:${refId(description?.params.attribute)}`;
    default:
      return undefined;
  }
}

const valueOf = (description: Described | null) => {
  const { amount, percent } = description?.params ?? {};
  return typeof percent === 'number'
    ? percent
    : typeof amount === 'number'
      ? amount
      : 0;
};

const ids = (row: SkillLevelRow | undefined, ...keys: string[]) =>
  keys.flatMap((key) =>
    typeof row?.[key] === 'string' ? [row[key] as string] : [],
  );
const highest = (rows: SkillLevelRow[] | undefined) =>
  rows?.reduce<SkillLevelRow | undefined>(
    (best, row) => (!best || (row.level ?? 0) > (best.level ?? 0) ? row : best),
    undefined,
  );

/**
 * What every card's skills do, from `GET /cards?fields=skills`. Compact and
 * free of text, so it can travel in the page payload; `skillFacts` adds the
 * texts.
 */
export function skillCores(
  cards: readonly CardItem[],
  skills: SkillsPayload,
  costumes: Readonly<Record<string, { leaderSkillId: null | string }>>,
): Record<string, SkillCore[]> {
  const targets = new Map((skills.targets ?? []).map((row) => [row.id, row]));
  const result: Record<string, SkillCore[]> = {};
  const core = (
    slot: SkillSlot,
    row: SkillLevelRow | undefined,
    effectTable: Record<string, SkillEffectRow[]> | undefined,
    effectKinds: Record<number, EffectKey>,
  ): SkillCore[] => {
    if (!row) return [];
    const effectRows = ids(
      row,
      'liveActiveSkillEffectGroupId',
      'additionalLiveActiveSkillEffectGroupId',
      'livePassiveSkillEffectGroupId',
      'additionalLivePassiveSkillEffectGroupId',
    ).flatMap((id) => effectTable?.[id] ?? []);
    const triggerRows = ids(
      row,
      'liveSkillTriggerGroupId',
      'additionalLiveSkillTriggerGroupId',
    ).flatMap((id) => skills.triggers?.[id] ?? []);
    const targetKeys = effectRows.flatMap((e) => {
      const target = refId(e.description?.params.target);
      const key = target
        ? targetOf(targets.get(target)?.description)
        : undefined;
      return key ? [key] : [];
    });
    return [
      {
        conditions: [...new Set(conditionsOf(triggerRows))],
        effects: [
          ...new Set(effectRows.flatMap((e) => effectKinds[e.type] ?? [])),
        ],
        slot,
        targets: [...new Set(targetKeys)],
        value: Math.max(0, ...effectRows.map((e) => valueOf(e.description))),
      },
    ];
  };
  for (const card of cards) {
    const leaderId = card.costumeId
      ? costumes[card.costumeId]?.leaderSkillId
      : null;
    result[card.id] = [
      ...core(
        'active',
        highest(skills.activeSkills?.[card.liveActiveSkillId ?? '']),
        skills.activeEffects,
        activeEffects,
      ),
      ...core(
        'special',
        highest(skills.specialSkills?.[card.liveSpecialSkillId ?? '']),
        skills.activeEffects,
        activeEffects,
      ),
      ...core(
        'passive',
        highest(skills.passiveSkills?.[card.livePassiveSkillId ?? '']),
        skills.effects,
        passiveEffects,
      ),
      ...core(
        'leader',
        leaderId ? skills.leaderSkills?.[leaderId] : undefined,
        skills.effects,
        passiveEffects,
      ),
    ];
  }
  return result;
}

const textAt = (rows: readonly SkillLevelText[] | undefined) =>
  rows?.reduce<SkillLevelText | undefined>(
    (best, row) => (!best || row.level > best.level ? row : best),
    undefined,
  )?.text;

/** The skill text of `slot` at its highest level. */
export function slotText(
  text: CardSkillText | undefined,
  slot: SkillSlot,
): string | undefined {
  if (!text) return undefined;
  return slot === 'leader' ? (text.leader ?? undefined) : textAt(text[slot]);
}

/** `cores` with their texts; skills without a text are left out. */
export function skillFacts(
  cores: Readonly<Record<string, readonly SkillCore[]>>,
  texts: Readonly<Record<string, CardSkillText>>,
): Record<string, SkillFact[]> {
  const result: Record<string, SkillFact[]> = {};
  for (const [id, list] of Object.entries(cores)) {
    result[id] = list.flatMap((item) => {
      const text = slotText(texts[id], item.slot);
      return text ? [{ ...item, kind: `${item.slot}\u0000${text}`, text }] : [];
    });
  }
  return result;
}

export interface SkillFilter {
  cond: string[];
  eff: string[];
  /** Short ids (`kindId`) of skill kinds unticked in the matching list. */
  skx: string[];
  slot: string[];
  /** Words the skill text must contain. */
  sq: string;
  tgt: string[];
}
export type SkillFilterKey = 'cond' | 'eff' | 'slot' | 'tgt';

export const skillFilterActive = (filter: SkillFilter) =>
  filter.cond.length +
    filter.eff.length +
    filter.skx.length +
    filter.slot.length +
    filter.tgt.length >
    0 || filter.sq.trim() !== '';

/** A short, stable id for a skill kind, for the URL (FNV-1a, base 36). */
export function kindId(kind: string) {
  let hash = 0x811c9dc5;
  for (const char of kind) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

const plainText = (text: string) =>
  text.replaceAll(/\[\/?[a-z]+(?:=[a-z]+)?\]/g, '').toLowerCase();

/**
 * Whether one skill passes the filter: every group that has a selection
 * (slot, effect, condition, target) matches one of its values, the text has
 * every word, and its kind is not unticked. `skip` leaves out one group, for
 * that group's own option counts; `kinds` leaves out the unticked kinds, for
 * the matching list itself.
 */
export function skillMatches(
  fact: SkillFact,
  filter: SkillFilter,
  options: { kinds?: boolean; skip?: SkillFilterKey } = {},
) {
  const { kinds = true, skip } = options;
  const any = (key: SkillFilterKey, values: readonly string[]) =>
    skip === key ||
    !filter[key].length ||
    values.some((v) => filter[key].includes(v));
  if (!any('slot', [fact.slot])) return false;
  if (!any('eff', fact.effects)) return false;
  if (!any('cond', fact.conditions)) return false;
  if (!any('tgt', fact.targets)) return false;
  const words = filter.sq.toLowerCase().split(/\s+/u).filter(Boolean);
  if (words.length) {
    const text = plainText(fact.text);
    if (!words.every((word) => text.includes(word))) return false;
  }
  if (kinds && filter.skx.includes(kindId(fact.kind))) return false;
  return true;
}

/** Whether a card has a skill that passes the filter (or no filter is set). */
export function cardSkillMatches(
  facts: readonly SkillFact[] | undefined,
  filter: SkillFilter,
  options?: { kinds?: boolean; skip?: SkillFilterKey },
) {
  if (!skillFilterActive(filter)) return true;
  return (facts ?? []).some((fact) => skillMatches(fact, filter, options));
}
