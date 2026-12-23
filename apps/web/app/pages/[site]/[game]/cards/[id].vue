<script setup lang="ts">
import {
  calculateCardGrowth,
  getMaxCardGrowth,
  selectCardGrowthLevel,
} from '@holodori/game-data/model/cards/stats';
import { Clock, Grid2X2, Share2, Shirt } from '@lucide/vue';

import type { CardItem, CardsResponse } from '~/utils/api-types';
import type { MessageKey } from '@holodori/og/messages';

import { memberUrlId } from '~/composables/useCardFilters';
import {
  type CardDetail,
  skillEffectTypes,
  type SkillTables,
  skillUnlockStage,
} from '@holodori/og/card-detail';
import { cardShareDescription } from '@holodori/og/card-share';
import { gameIcons } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';

interface MemberResponse {
  theme: null | { color4: string };
}

const route = useRoute();
const { game, path, site, t } = useSite();
const d = useCardDetailText();
const id = computed(() => String(route.params.id));
const lang = computed(() => gameLanguageTags[game.value]);
/** The attribute's icon failed to load: its name stays (P1LoadingParts 6). */
const attrBroken = ref(false);
watch(id, () => (attrBroken.value = false));

const baseURL = apiBase();
const { data, error, pending, refresh } = await useAsyncData(
  () => `card-${game.value}-${id.value}`,
  async () => {
    const query = { game: game.value };
    // The skill tables are large; the page keeps only the effect types
    // that pick each skill's icon.
    const { skills, ...detail } = await $fetch<
      CardDetail & { skills: SkillTables }
    >(`/cards/${encodeURIComponent(id.value)}`, { baseURL, query, retry: 1 });
    // The member's colors and other cards decorate the page; it stands
    // without them, so their failures leave those parts out.
    const [member, list] = await Promise.all([
      $fetch<MemberResponse>(
        `/members/${encodeURIComponent(detail.card.characterId)}`,
        { baseURL, query },
      ).catch(() => null),
      $fetch<Pick<CardsResponse, 'cards'>>('/cards', {
        baseURL,
        query: { ...query, fields: 'cards' },
      }).catch(() => null),
    ]);
    const ofMember = (list?.cards ?? []).filter(
      (card) => card.characterId === detail.card.characterId,
    );
    return {
      detail,
      effectTypes: skillEffectTypes(detail.card, skills),
      memberTotal: ofMember.length,
      others: ofMember
        .filter((card) => card.id !== detail.card.id)
        .sort((a, b) => b.rarity - a.rarity || b.order - a.order),
      theme: member?.theme?.color4 ?? null,
    };
  },
  // Lazy: opened in the browser, the page draws its skeleton at once; the
  // server still renders it with its data.
  { lazy: true, watch: [id, game] },
);
const loading = useLoading(() => pending.value && !data.value);
const failed = computed(
  () => loading.view.value.timedOut && pending.value && !data.value,
);
const waiting = computed(
  () =>
    !failed.value &&
    (loading.view.value.skeleton || (pending.value && !data.value)),
);

const notFound = computed(() => error.value?.statusCode === 404);
if (import.meta.server && error.value) {
  const event = useRequestEvent();
  if (event) setResponseStatus(event, notFound.value ? 404 : 503);
}

const detail = computed(() => data.value?.detail);
const card = computed(() => detail.value?.card);

// The preview image shows the card fully grown (P1OgDetail).
useShareMeta(() => ({
  description: detail.value
    ? cardShareDescription(site.value, detail.value)
    : null,
  image: card.value
    ? {
        alt: `${card.value.name} - ${card.value.characterName}`,
        image: {
          game: game.value,
          id: card.value.id,
          kind: 'card',
          site: site.value,
        },
      }
    : undefined,
  noindex: notFound.value,
  title: card.value
    ? `${card.value.name} - ${card.value.characterName}`
    : error.value
      ? d(notFound.value ? 'notFound.title' : 'error.title')
      : t('cards.title'),
  url: notFound.value ? null : undefined,
}));

const memberCards = computed(() =>
  card.value
    ? `${path('/cards')}?chr=${memberUrlId(card.value.characterId)}`
    : path('/cards'),
);
const memberPage = computed(() =>
  card.value ? path(`/members/${card.value.characterId}`) : path('/'),
);

// --- Growth: the level picks the limit break, the bloom stage the rest ---
const growth = computed(() => detail.value?.growth);
const top = computed(() =>
  growth.value ? getMaxCardGrowth(growth.value) : null,
);
const level = ref(top.value?.level ?? 1);
const bloom = ref(top.value?.potentialUpgradeCount ?? 0);
watch(top, (value) => {
  level.value = value?.level ?? 1;
  bloom.value = value?.potentialUpgradeCount ?? 0;
});
const selection = computed(() =>
  growth.value
    ? selectCardGrowthLevel(growth.value, {
        level: level.value,
        potentialUpgradeCount: bloom.value,
      })
    : null,
);
const grown = computed(() =>
  growth.value && selection.value
    ? calculateCardGrowth(growth.value, selection.value)
    : null,
);
const skillLevels = computed(() => ({
  active: grown.value?.skillLevels.activeSkill ?? 1,
  passive: grown.value?.skillLevels.passiveSkill ?? 1,
  special: grown.value?.skillLevels.specialSkill ?? 1,
}));

const costume = computed(() =>
  detail.value && card.value?.costumeId
    ? (detail.value.costumes[card.value.costumeId] ?? null)
    : null,
);
const asset = useAssetUrl();
const costumeImage = computed(() => asset(costume.value?.images?.thumbnail));
const connect = computed(() => {
  const effectId = card.value?.skillTreeConnectEffectId;
  const rows = effectId ? (detail.value?.connectEffects[effectId] ?? []) : [];
  if (!detail.value || !growth.value || !rows.length) return null;
  const current =
    rows.find(
      (row) => row.level === (grown.value?.skillLevels.connectEffect ?? 1),
    ) ?? rows[0]!;
  return {
    current: current.level,
    levels: rows
      .filter((row) => row.description)
      .map((row) => ({
        level: row.level,
        stage: skillUnlockStage(growth.value!.potentials, 'connect', row.level),
        text: row.description,
      })),
    positions: detail.value.connectExtents[current.extentGroupId] ?? [],
  };
});

const removed = computed(() => {
  if (!card.value?.removedAt) return null;
  const seen = detail.value?.lastSeen;
  return {
    at: seen?.builtAt ?? card.value.removedAt,
    // `<SiteTime>` puts the time in, in the reader's time zone.
    text: d('removed.body', {
      date: '{date}',
      version: (seen?.masterVersion ?? detail.value!.masterVersion).slice(0, 7),
    }),
  };
});

const others = computed<CardItem[]>(() => data.value?.others ?? []);

/** What the member says on the card: around it, and by bloom stage. */
const voices = computed(() => {
  // Data built before the voices has none.
  const lines = (detail.value?.voices ?? []).map((line) => ({
    ...line,
    foldable: line.kind === 'detail',
  }));
  return [
    lines.filter(({ kind }) => kind !== 'bloom'),
    lines.filter(({ kind }) => kind === 'bloom'),
  ];
});
</script>

<template>
  <div class="page-stack card-detail">
    <template v-if="waiting">
      <nav class="breadcrumb" :aria-label="d('breadcrumb.label')">
        <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
        <NuxtLink :to="path('/cards')">{{ t('cards.title') }}</NuxtLink> /
        <span
          class="sk card-detail__sk-crumb"
          :class="{ 'is-hidden': !loading.view.value.skeleton }"
          aria-hidden="true"
        />
      </nav>
      <LoadingState :shown="loading.view.value.skeleton">
        <div class="card-detail__top">
          <div class="card-detail__sk-hero">
            <div class="card-detail__sk-artwork">
              <span class="sk card-detail__sk-plate" />
              <div class="card-detail__sk-frame">
                <span class="sk card-detail__sk-art" />
              </div>
            </div>
            <div class="card-detail__sk-actions">
              <span class="sk" style="width: 110px; height: 20px" />
              <span class="sk" style="width: 200px; height: 20px" />
            </div>
          </div>
          <div class="card-detail__side">
            <div class="card-detail__facts">
              <span class="sk" style="width: 130px; height: 22px" />
              <span class="sk" style="width: 46px; height: 22px" />
              <span class="sk" style="width: 60px; height: 22px" />
              <span class="card-detail__share">
                <Share2 :size="18" aria-hidden="true" />{{ d('share.label') }}
              </span>
            </div>
            <CardDetailGrowth :level="1" :bloom="0" />
            <div class="card-detail__sk-panel card-detail__sk-skills">
              <div v-for="n in 3" :key="n">
                <span
                  class="sk"
                  style="width: 56px; height: 56px; border-radius: 12px"
                />
                <div>
                  <span class="sk" style="width: 30%; height: 16px" />
                  <span
                    class="sk"
                    style="width: 100%; height: 12px; margin-top: 12px"
                  />
                  <span
                    class="sk"
                    style="width: 85%; height: 12px; margin-top: 8px"
                  />
                </div>
              </div>
            </div>
          </div>
          <div class="card-detail__extras">
            <div v-for="n in 2" :key="n" class="card-detail__extra">
              <span
                class="sk"
                style="width: 40%; height: 16px; margin: 3px 0"
              />
              <div class="card-detail__extra-body">
                <span
                  class="sk"
                  style="
                    flex: none;
                    width: 96px;
                    height: 96px;
                    border-radius: 10px;
                  "
                />
                <div style="flex: 1">
                  <span class="sk" style="width: 100%; height: 12px" />
                  <span
                    class="sk"
                    style="width: 80%; height: 12px; margin-top: 8px"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
        <VoiceLinesSkeleton
          :groups="[
            [92, 58, 40, 66],
            [56, 60, 64, 86, 80],
          ]"
        />
        <section class="card-detail__others">
          <span class="sk" style="width: 220px; height: 24px; margin: 3px 0" />
          <div class="card-grid">
            <CardTileSkeleton v-for="n in 4" :key="n" />
          </div>
        </section>
      </LoadingState>
    </template>
    <CardDetailState
      v-else-if="failed || error || !detail || !card"
      :kind="notFound ? 'notFound' : 'error'"
      @retry="loading.retry(refresh)"
    />
    <template v-else>
      <nav class="breadcrumb" :aria-label="d('breadcrumb.label')">
        <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
        <NuxtLink :to="path('/cards')">{{ t('cards.title') }}</NuxtLink> /
        <NuxtLink :to="memberPage" :lang="lang">{{
          card.characterName
        }}</NuxtLink>
        / <span :lang="lang">{{ card.name }}</span>
      </nav>
      <div v-if="removed" class="card-detail__removed" role="note">
        <Clock :size="18" aria-hidden="true" />
        <span
          ><b>{{ d('removed.lead') }}</b
          ><SiteTime :datetime="removed.at" :text="removed.text"
        /></span>
      </div>
      <div class="card-detail__top">
        <CardDetailHero
          class="card-detail__hero"
          :card="card"
          :groups="detail.characterGroups"
          :artwork="detail.artwork"
          :images="detail.characterImages"
          :media="detail.media"
          :color="data?.theme ?? null"
          :member-link="memberPage"
          :bloomed="bloom === (top?.potentialUpgradeCount ?? 0)"
        />
        <div class="card-detail__side">
          <div class="card-detail__facts">
            <RarityStars :n="card.rarity" :size="22" />
            <span class="card-detail__fact"
              ><img
                v-if="gameIcons.attribute(card.attributeType) && !attrBroken"
                v-img-error="() => (attrBroken = true)"
                :src="gameIcons.attribute(card.attributeType)!"
                alt=""
                class="card-detail__attr-icon pic pic--disc"
                width="22"
                height="22"
              />{{ t(`attr.${card.attributeType}` as MessageKey) }}</span
            >
            <span
              v-for="stat in card.specializations"
              :key="stat"
              class="card-detail__fact card-detail__fact--spec"
              ><span
                class="card-detail__spec-badge"
                :class="`card-detail__spec-badge--${stat}`"
                ><StatIcon named :stat="stat" /></span
              ><span class="card-detail__fact-text">{{
                d('spec.label', { stat: t(`stat.${stat}`) })
              }}</span></span
            >
            <span v-if="removed" class="card-detail__gone">{{
              d('removed.tag')
            }}</span>
            <CardShareMenu
              :id="card.id"
              :asset-id="card.assetId"
              :level="selection?.level ?? level"
              :bloom="selection?.potentialUpgradeCount ?? bloom"
            />
          </div>
          <CardDetailGrowth
            v-if="growth && grown && top && selection"
            v-model:level="level"
            v-model:bloom="bloom"
            :growth="growth"
            :limit-break="selection.limitBreakCount"
            :max-level="top.level"
            :max-bloom="top.potentialUpgradeCount"
            :stats="grown.stats"
            :total="grown.total"
          />
          <CardDetailSkills
            v-if="growth"
            :skill-text="detail.skillText"
            :effect-types="data?.effectTypes ?? null"
            :artwork="detail.artwork"
            :icons="detail.skillIcons"
            :levels="skillLevels"
            :potentials="growth.potentials"
          />
        </div>
        <div
          v-if="detail.skillText.leader || connect"
          class="card-detail__extras"
        >
          <section v-if="detail.skillText.leader" class="card-detail__extra">
            <h2>
              <Shirt :size="18" aria-hidden="true" />{{ d('leader.title') }}
            </h2>
            <div class="card-detail__extra-body">
              <img
                v-if="costumeImage"
                :src="costumeImage"
                alt=""
                class="card-detail__costume pic pic--icon"
                width="112"
                height="112"
                loading="lazy"
              />
              <div class="card-detail__extra-text">
                <p
                  v-if="costume"
                  class="card-detail__costume-name"
                  :lang="lang"
                >
                  {{ costume.name }}
                </p>
                <p :lang="lang">
                  <SkillText :text="detail.skillText.leader" />
                </p>
              </div>
            </div>
          </section>
          <section v-if="connect" class="card-detail__extra">
            <h2>
              <Grid2X2 :size="18" aria-hidden="true" />{{ d('connect.title')
              }}<span>{{ d('skill.current', { n: connect.current }) }}</span>
            </h2>
            <div class="card-detail__extra-body">
              <ConnectGrid
                v-if="connect.positions.length"
                :positions="connect.positions"
                :label="d('connect.figure', { n: connect.positions.length })"
              />
              <SkillLevelList
                :levels="connect.levels"
                :current="connect.current"
              />
            </div>
          </section>
        </div>
      </div>
      <CardObtain
        v-if="detail?.obtain?.gachas.length"
        :gachas="detail.obtain.gachas"
      />
      <VoiceLines :title="d('voices.title')" :groups="voices" />
      <section v-if="others.length" class="card-detail__others">
        <div class="card-detail__others-head">
          <h2 :lang="lang">
            {{ d('others.title', { name: card.characterName }) }}
          </h2>
          <NuxtLink :to="memberCards"
            >{{ d('others.all', { n: data?.memberTotal ?? 0 }) }}<LinkArrow
          /></NuxtLink>
        </div>
        <div class="card-grid">
          <CardTile v-for="other in others" :key="other.id" :card="other" />
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.card-detail {
  gap: var(--space-6);
}
.card-detail__removed {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 16px;
  border: 1px solid var(--border-control);
  border-radius: 12px;
  background: var(--surface-sunken);
  font-size: 14px;
  line-height: 22px;
}
.card-detail__removed svg {
  flex: none;
  margin-top: 2px;
}
.card-detail__top {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-5) var(--space-6);
}
.card-detail__side {
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-width: 0;
}
/* Two columns from the width where the art and the panels both fit. */
@media (min-width: 1040px) {
  .card-detail__top {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    grid-template-rows: auto 1fr;
    align-items: start;
  }
  .card-detail__side {
    grid-column: 2;
    grid-row: 1 / span 2;
  }
  .card-detail__share:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }
  .card-detail__extras {
    grid-column: 1;
    grid-row: 2;
  }
}
.card-detail__sk-crumb {
  display: inline-block;
  width: 120px;
  height: 12px;
  vertical-align: middle;
}
/* The hero's skeleton takes the boxes of CardDetailHero: the hang on the
   left, the title plate (its one-line name and member row) and the framed
   16:9 art, in units of the artwork's width, then the controls row. */
.card-detail__sk-hero {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding-left: 56px;
}
.card-detail__sk-artwork {
  display: flow-root;
  container-type: inline-size;
  --u: calc(100cqw / 1024);
}
.card-detail__sk-plate {
  width: calc(976 * var(--u));
  height: max(
    calc(164 * var(--u)),
    calc(
      2 * max(0.625rem, calc(24 * var(--u))) + max(1rem, calc(36 * var(--u))) *
        49 / 36 + 3 * var(--u) +
        max(calc(64 * var(--u)), max(1.5rem, calc(48 * var(--u))) * 64 / 48)
    )
  );
  margin: calc(10 * var(--u)) 0 0 calc(8 * var(--u));
  border-radius: 12px;
}
.card-detail__sk-frame {
  width: calc(1012 * var(--u));
  margin: calc(-30.506 * var(--u)) 0 0 calc(12 * var(--u));
  padding: calc(38 * var(--u)) calc(16 * var(--u)) calc(16 * var(--u))
    calc(36 * var(--u));
}
.card-detail__sk-art {
  aspect-ratio: 16 / 9;
  border-radius: calc(36 * var(--u));
}
.card-detail__sk-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 40px;
}
.card-detail__sk-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}
.card-detail__sk-skills {
  gap: 0;
  padding-top: 2px;
}
.card-detail__sk-skills > div {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: 12px;
  padding: 14px 0;
}
.card-detail__sk-skills > div + div {
  border-top: 1px solid var(--border);
}
.card-detail__facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-height: 32px;
}
/* Attribute and specialization share one style (P1Detail 3): a 22px round
   game icon, then the name in bold. The attribute's icon is the game's own;
   the specialization's is the stat's white icon on a white-rimmed circle in
   the stat's colour. */
.card-detail__fact {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 700;
  /* fixed-colour: the game's card colours (fact line and stat colours), as designed in light and dark. */
  color: #62628e;
}
html[data-theme$='dark'] .card-detail__fact {
  /* fixed-colour: the game's card colours (fact line and stat colours), as designed in light and dark. */
  color: #b4b4d8;
}
/* On a phone the row stays on one line (P1Detail 3): the share button is
   its icon alone, "5 星" is left to the stars (and their label), and a long
   specialization name is cut short. */
@media (max-width: 640px) {
  .card-detail__facts {
    flex-wrap: nowrap;
  }
  .card-detail__facts :deep(.rarity-stars__text:has(+ .rarity-stars__icons)) {
    display: none;
  }
}
.card-detail__fact--spec {
  min-width: 0;
}
.card-detail__fact-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.card-detail__attr-icon {
  flex: none;
  display: block;
  width: 22px;
  height: 22px;
}
.card-detail__spec-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  /* fixed-colour: the game's card colours (fact line and stat colours), as designed in light and dark. */
  border: 2px solid #fff;
  border-radius: 999px;
  color: #fff;
}
.card-detail__spec-badge :deep(.stat-icon) {
  width: 11px;
  height: 11px;
}
.card-detail__spec-badge--performance {
  /* fixed-colour: the game's card colours (fact line and stat colours), as designed in light and dark. */
  background: #ff3bc8;
}
.card-detail__spec-badge--technique {
  /* fixed-colour: the game's card colours (fact line and stat colours), as designed in light and dark. */
  background: #3b89ff;
}
.card-detail__spec-badge--sense {
  /* fixed-colour: the game's card colours (fact line and stat colours), as designed in light and dark. */
  background: #ffac1c;
}
.card-detail__gone {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  background: var(--surface-sunken);
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 500;
}
.card-detail__share {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 32px;
  margin-left: auto;
  padding: 0 0 0 10px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-brand);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
@media (hover: hover) {
  .card-detail__share:hover {
    text-decoration: underline;
  }
}
.card-detail__share:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.card-detail__extras {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
  gap: 12px;
  align-items: start;
}
.card-detail__extra {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}
.card-detail__extra h2 {
  margin: 0;
  font-size: 15px;
  line-height: 22px;
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  align-items: center;
}
.card-detail__extra h2 svg {
  flex: none;
  color: var(--text-brand);
}
.card-detail__extra h2 span {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-muted);
}
.card-detail__extra-body {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}
.card-detail__extra-body > :last-child {
  flex: 1;
  min-width: 0;
}
.card-detail__extra-text p {
  margin: 0;
  font-size: 13.5px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
.card-detail__extra-text .card-detail__costume-name {
  margin-bottom: 4px;
  font-weight: 700;
}
/* The game's costume thumbnail, whole, at the size the skill icons read at. */
.card-detail__costume {
  flex: none;
  width: 112px;
  height: 112px;
  border-radius: 10px;
  object-fit: contain;
}
@media (max-width: 420px) {
  .card-detail__costume,
  .card-detail__extra :deep(.connect-grid) {
    width: 96px;
    height: 96px;
  }
}
.card-detail__others {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.card-detail__others-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
  flex-wrap: wrap;
}
.card-detail__others-head h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.card-detail__others-head a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 32px;
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
}
@media (hover: hover) {
  .card-detail__others-head a:hover {
    text-decoration: underline;
  }
}
/* The tiles carry their own bottom gap; the section must not add to it. */
.card-detail__others .card-grid {
  margin-bottom: -20px;
}
</style>
