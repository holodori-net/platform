import type { SiteLocale } from '@holodori/game-data/language';

import {
  calculateCardGrowth,
  getMaxCardGrowth,
  selectCardGrowthLevel,
} from '@holodori/game-data/model/cards/stats';

import type { CardDetail } from './card-detail.ts';
import type { ObtainGacha } from './card-obtain.ts';

import { translateCardDetail } from './card-detail-messages.ts';
import { formatDate, shareTimeZone } from './date-format.ts';
import { type MessageKey, translate } from './messages.ts';
import { translateShare } from './share-messages.ts';

// What a card's link preview (P1OgDetail) says: the card at its level cap
// and last bloom stage, and where it comes from.

/**
 * The card at a level and bloom stage, fully grown (level cap, last stage)
 * when none is given: stats and skill levels. Null for a level or stage
 * the card does not have.
 */
export function cardShareGrowth(
  growth: CardDetail['growth'],
  pick?: { bloom: number; level: number },
) {
  const top = getMaxCardGrowth(growth);
  const level = pick?.level ?? top.level;
  const bloom = pick?.bloom ?? top.potentialUpgradeCount;
  if (
    !Number.isInteger(level) ||
    !Number.isInteger(bloom) ||
    level < 1 ||
    level > top.level ||
    bloom < 0 ||
    bloom > top.potentialUpgradeCount ||
    !growth.levels.some((row) => row.level === level)
  )
    return null;
  const selection = pick
    ? selectCardGrowthLevel(growth, { level, potentialUpgradeCount: bloom })
    : top;
  return { ...calculateCardGrowth(growth, selection), bloom, level };
}

const numberFormat = new Intl.NumberFormat('en-US');

/** "25,920": stats read the same in every locale. */
export const shareNumber = (value: number) => numberFormat.format(value);

/** "可愛・技巧特化": the card's attribute and specialty. */
export function cardShareFacts(
  site: SiteLocale,
  card: Pick<CardDetail['card'], 'attributeType' | 'specializations'>,
): string {
  const specialty = card.specializations[0];
  return [
    translate(site, `attr.${card.attributeType}` as MessageKey),
    ...(specialty
      ? [
          translateCardDetail(site, 'spec.label', {
            stat: translate(site, `stat.${specialty}` as MessageKey),
          }),
        ]
      : []),
  ].join(translateShare(site, 'separator'));
}

/** The og:description of a card page. */
export function cardShareDescription(
  site: SiteLocale,
  detail: Pick<CardDetail, 'card' | 'growth'>,
): string {
  const grown = cardShareGrowth(detail.growth)!;
  return translateShare(site, 'card.description', {
    bloom: grown.bloom,
    facts: cardShareFacts(site, detail.card),
    level: grown.level,
    member: detail.card.characterName,
    stars: detail.card.rarity,
    total: shareNumber(grown.total),
  });
}

/**
 * "取得方式：舞動之心聖誕時光轉蛋（PICK UP，2026/11/26 – 2026/12/06）": the
 * first gacha that holds the card, its days in Taiwan time (a preview cannot
 * know the reader's zone); null when none does.
 */
export function cardShareObtain(
  site: SiteLocale,
  gachas: readonly ObtainGacha[],
): null | string {
  const gacha = gachas[0];
  if (!gacha) return null;
  // Banner names can open with a catch line; the gacha's own name is last.
  const name = gacha.name
    .trim()
    .split(/\s*\n\s*/)
    .at(-1)!;
  const period =
    gacha.startAt === null && gacha.endAt === null
      ? translateCardDetail(site, 'obtain.permanent')
      : `${gacha.startAt ? formatDate(gacha.startAt, shareTimeZone) : ''} – ${
          gacha.endAt ? formatDate(gacha.endAt, shareTimeZone) : ''
        }`.trim();
  return translateShare(site, 'card.obtain', {
    gacha: name,
    when: [...(gacha.pickup ? ['PICK UP'] : []), period].join(
      translateShare(site, 'card.obtainSeparator'),
    ),
  });
}

/**
 * The cards list preview (P1OgCards): the newest cards by `addedAt`, the
 * latest batch first (by id within a batch), filled up with older ones.
 * Removed cards are left out.
 */
export function latestShareCards<
  Card extends { addedAt: null | string; id: string; removedAt: null | string },
>(cards: readonly Card[], shown = 4) {
  const listed = cards.filter((card) => !card.removedAt && card.addedAt);
  const newest = listed
    .sort((a, b) =>
      a.addedAt === b.addedAt
        ? a.id < b.id
          ? -1
          : a.id > b.id
            ? 1
            : 0
        : a.addedAt! < b.addedAt!
          ? 1
          : -1,
    )
    .slice(0, shown);
  const latest = newest[0]?.addedAt ?? null;
  return {
    /** The latest batch: when it came, and how many cards it brought. */
    batch: latest
      ? {
          addedAt: latest,
          count: listed.filter((card) => card.addedAt === latest).length,
        }
      : null,
    cards: newest.map((card) => ({ card, isNew: card.addedAt === latest })),
  };
}

/** "2026/12/15", the day in Taiwan time, for preview texts. */
export function shareDate(iso: string): string {
  return formatDate(iso, shareTimeZone);
}
