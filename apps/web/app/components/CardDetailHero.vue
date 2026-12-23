<script setup lang="ts">
import {
  ImageOff,
  LoaderCircle,
  X,
  Maximize,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from '@lucide/vue';

import type { CardDetail } from '@holodori/og/card-detail';
import type { MessageKey } from '@holodori/og/messages';

import { gameIcons, useAssetUrl } from '~/utils/game-assets';
import { gameLanguageTags } from '~/utils/locales';

/**
 * The top of a card page, drawn with the game's own artwork as the game
 * lays it out: the name tag in the member's color, the card frame, the key
 * ring through the tag's hole with the member's chain and charm, and the
 * attribute and rarity marks on the art's edge. Below it, the art controls.
 *
 * Sizes are in artwork units: the game's layout is 1024 units wide.
 */
const props = defineProps<{
  card: CardDetail['card'];
  /** The member's theme color, `#rrggbb`. */
  color: null | string;
  groups: CardDetail['characterGroups'];
  /** Stored paths of the page's artwork; absent in data built before them. */
  artwork?: CardDetail['artwork'];
  /** The member's images; absent in data built before the paths existed. */
  images?: CardDetail['characterImages'];
  /** Stored paths of the card's movies; absent in data built before them. */
  media?: CardDetail['media'];
  memberLink: string;
  /** The art of the fully bloomed card, which has its own animation. */
  bloomed: boolean;
}>();
const { game, t } = useSite();
const d = useCardDetailText();
const lang = computed(() => gameLanguageTags[game.value]);

const asset = useAssetUrl();
const art = computed(() => asset(props.card.images?.full));
/** The still art failed: its place shows the card's name (P1LoadingParts 6). */
const artBroken = ref(false);
watch(art, () => (artBroken.value = false));
const attribute = computed(() => gameIcons.attribute(props.card.attributeType));
const decorationImages = {
  chain: 'keyChain',
  motif: 'motif',
  wiring: 'keyWiring',
} as const;
const decoration = (role: 'chain' | 'motif' | 'wiring') =>
  asset(props.images?.[decorationImages[role]]);
/** Undefined when the data has no path, so an image is left without a source. */
const artwork = (kind: keyof NonNullable<CardDetail['artwork']>) =>
  asset(props.artwork?.[kind]) ?? undefined;
// Data built before the animation was exported has no path: the still star.
const rarityAnimation = computed(
  () => asset(props.artwork?.rarityAnimation) ?? gameIcons.rarityStar,
);
/** The tag's shape; without it (older data) a plain rounded plate stands in. */
const titleBase = computed(() => artwork('titleBase'));
const titlePictures = computed(() =>
  (['titleBase', 'titleGlitter', 'titleWave', 'titleGlow'] as const).flatMap(
    (kind) => artwork(kind) ?? [],
  ),
);
/**
 * The tag's height in pixels. Text has a minimum size, so a long name on a
 * phone takes more lines and the tag grows taller than the game's 164 units;
 * its rounded ends then scale with that height instead of stretching.
 */
const title = useTemplateRef<HTMLElement>('title');
let titleObserver: ResizeObserver | undefined;
onMounted(() => {
  if (typeof ResizeObserver !== 'function' || !title.value) return;
  titleObserver = new ResizeObserver(([entry]) => {
    if (entry)
      title.value?.style.setProperty(
        '--title-h',
        `${entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height}px`,
      );
  });
  titleObserver.observe(title.value);
});
onBeforeUnmount(() => titleObserver?.disconnect());

// --- Animated art and signature: only cards that ship movies (asset type 2) ---
const MOVIE_ASSET_TYPE = 2;
const animated = computed(() => props.card.assetType === MOVIE_ASSET_TYPE);
const switchMotif = computed(() => asset(props.images?.motifIcon));
const motion = ref(true);
const signature = ref(true);
/** Movies start in the browser only, once the stored choices are known. */
const ready = ref(false);
const canFullscreen = ref(false);
/**
 * iPhone Safari has no Fullscreen API for elements: there the art opens in
 * a viewer that covers the page instead (the old site's fullscreen dialog).
 */
const nativeFullscreen = ref(false);
const pseudoFullscreen = ref(false);
const calm = ref(false);
const screen = useTemplateRef<HTMLElement>('screen');
const stored = {
  motion: 'holodori-card-motion',
  signature: 'holodori-card-signature',
} as const;
function remember(key: keyof typeof stored, on: boolean) {
  try {
    localStorage.setItem(stored[key], on ? '1' : '0');
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
}
function recall(key: keyof typeof stored) {
  try {
    return localStorage.getItem(stored[key]);
  } catch {
    return null;
  }
}
onMounted(() => {
  const connection = (navigator as { connection?: { saveData?: boolean } })
    .connection;
  calm.value = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const quiet = calm.value || connection?.saveData === true;
  motion.value = (recall('motion') ?? (quiet ? '0' : '1')) === '1';
  signature.value = (recall('signature') ?? '1') === '1';
  nativeFullscreen.value =
    typeof screen.value?.requestFullscreen === 'function';
  canFullscreen.value = true;
  ready.value = true;
});
// A movie that fails to play switches itself off; only choices are stored.
function setMotion(event: Event) {
  motion.value = (event.target as HTMLInputElement).checked;
  remember('motion', motion.value);
}
function setSignature(event: Event) {
  signature.value = (event.target as HTMLInputElement).checked;
  remember('signature', signature.value);
}
const fullscreenButton = useTemplateRef<HTMLButtonElement>('fullscreenButton');
const closeButton = useTemplateRef<HTMLButtonElement>('closeButton');
function toggleFullscreen() {
  if (!nativeFullscreen.value) return setPseudoFullscreen(true);
  if (document.fullscreenElement) void document.exitFullscreen();
  else void screen.value?.requestFullscreen();
}
function setPseudoFullscreen(on: boolean) {
  if (on === pseudoFullscreen.value) return;
  pseudoFullscreen.value = on;
  document.documentElement.classList.toggle('card-hero-viewer-open', on);
  setFullscreen(on);
  if (on) void nextTick(() => closeButton.value?.focus());
  else fullscreenButton.value?.focus();
}
function onViewerKey(event: KeyboardEvent) {
  if (!pseudoFullscreen.value) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    setPseudoFullscreen(false);
  } else if (event.key === 'Tab' && screen.value) {
    // Focus stays inside the viewer, as in a dialog.
    const stops = [
      ...screen.value.querySelectorAll<HTMLElement>('button:not([disabled])'),
    ];
    const first = stops[0];
    const last = stops.at(-1);
    const inside = screen.value.contains(document.activeElement);
    if (!first || !last) return;
    if (event.shiftKey && (document.activeElement === first || !inside)) {
      event.preventDefault();
      last.focus();
    } else if (
      !event.shiftKey &&
      (document.activeElement === last || !inside)
    ) {
      event.preventDefault();
      first.focus();
    }
  }
}

// --- Voice line: 5★ cards only; others have no path (P1DetailVoiceStates) ---
const voiceSrc = computed(() => asset(props.media?.voice) ?? null);
const voice = useCardVoice(voiceSrc);
const fullscreen = ref(false);
/** The fullscreen failure note fades after a while; replay brings it back. */
const voiceNote = ref(false);
let voiceNoteTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => voice.failed.value && fullscreen.value,
  (show) => {
    clearTimeout(voiceNoteTimer);
    voiceNote.value = show;
    if (show)
      voiceNoteTimer = setTimeout(() => (voiceNote.value = false), 3000);
  },
);
function setFullscreen(now: boolean) {
  if (now === fullscreen.value) return;
  fullscreen.value = now;
  if (!voiceSrc.value) return;
  if (now) voice.enterFullscreen();
  else voice.stop();
}
function onFullscreenChange() {
  setFullscreen(document.fullscreenElement === screen.value);
}
onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('keydown', onViewerKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  document.removeEventListener('keydown', onViewerKey);
  document.documentElement.classList.remove('card-hero-viewer-open');
  clearTimeout(voiceNoteTimer);
});
</script>

<template>
  <div class="card-hero" :style="color ? { '--card-color': color } : undefined">
    <div class="card-hero__artwork">
      <header ref="title" class="card-hero__title">
        <!-- The tag's colour until its shape and patterns are there: they are
             masks and borders, so the pictures beside it tell when. -->
        <div v-if="titleBase" class="card-hero__title-wait" aria-hidden="true">
          <img v-for="src in titlePictures" :key="src" :src="src" alt="" />
        </div>
        <div
          v-if="titleBase"
          class="card-hero__title-layers"
          :style="{ '--title-base': `url('${titleBase}')` }"
          aria-hidden="true"
        >
          <div
            class="card-hero__glitter"
            :style="{ backgroundImage: `url('${artwork('titleGlitter')}')` }"
          />
          <div
            class="card-hero__wave"
            :style="{ backgroundImage: `url('${artwork('titleWave')}')` }"
          />
          <div
            class="card-hero__glow"
            :style="{ borderImageSource: `url('${artwork('titleGlow')}')` }"
          />
        </div>
        <div v-else class="card-hero__title-fallback" aria-hidden="true" />
        <div
          v-if="titleBase"
          class="card-hero__title-outline"
          :style="{ borderImageSource: `url('${artwork('titleOutline')}')` }"
          aria-hidden="true"
        />
        <div class="card-hero__title-content">
          <h1 :lang="lang">{{ card.name }}</h1>
          <div class="card-hero__member">
            <NuxtLink :to="memberLink" :lang="lang"
              >{{ card.characterName }}<LinkArrow :stroke-width="2.5"
            /></NuxtLink>
            <CardGroupLabel
              v-for="group in groups"
              :key="group.id"
              :group="group"
              :artwork="props.artwork"
              :lang="lang"
            />
          </div>
        </div>
      </header>

      <div class="card-hero__frame">
        <div class="card-hero__ornaments" aria-hidden="true">
          <img
            v-if="decoration('chain')"
            :src="decoration('chain')!"
            alt=""
            class="card-hero__chain card-hero__ornament"
            draggable="false"
          />
          <img
            v-if="decoration('motif')"
            :src="decoration('motif')!"
            alt=""
            class="card-hero__motif card-hero__ornament pic pic--disc"
            draggable="false"
          />
        </div>
        <div
          class="card-hero__frame-base"
          :style="{ borderImageSource: `url('${artwork('cardBase')}')` }"
          aria-hidden="true"
        />
        <div
          class="card-hero__frame-outline"
          :style="{ borderImageSource: `url('${artwork('cardOutline')}')` }"
          aria-hidden="true"
        />
        <div class="card-hero__card">
          <div class="card-hero__stage">
            <Teleport to="body" :disabled="!pseudoFullscreen">
              <div
                ref="screen"
                class="card-hero__screen"
                :class="{ 'card-hero__screen--viewer': pseudoFullscreen }"
                :role="pseudoFullscreen ? 'dialog' : undefined"
                :aria-modal="pseudoFullscreen ? 'true' : undefined"
                :aria-label="
                  pseudoFullscreen
                    ? d('art.viewerLabel', { name: card.name })
                    : undefined
                "
              >
                <img
                  v-if="art && !artBroken"
                  v-img-error="() => (artBroken = true)"
                  :src="art"
                  :alt="card.name"
                  :lang="lang"
                  class="card-hero__art pic"
                  width="2048"
                  height="1152"
                  draggable="false"
                />
                <PictureNote v-if="art && !artBroken" />
                <span v-if="artBroken" class="card-hero__fallback" :lang="lang"
                  ><ImageOff :size="28" aria-hidden="true" />{{
                    card.name
                  }}</span
                >
                <CardDetailMedia
                  v-if="ready && animated"
                  :key="card.id"
                  v-model:animate="motion"
                  v-model:show-signature="signature"
                  :asset-id="card.assetId"
                  :media="props.media"
                  :variant="bloomed ? 'full_1' : 'full_0'"
                />
                <div
                  v-if="fullscreen && voiceSrc"
                  class="card-hero__voice-overlay"
                >
                  <button
                    type="button"
                    class="card-hero__voice-round"
                    :aria-label="d('art.voiceReplay')"
                    :title="d('art.voiceReplay')"
                    :aria-busy="voice.loading.value || undefined"
                    @click="voice.replay"
                  >
                    <LoaderCircle
                      v-if="voice.loading.value"
                      :size="20"
                      class="card-hero__spin"
                      aria-hidden="true"
                    />
                    <RotateCcw v-else :size="20" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    class="card-hero__voice-round"
                    :aria-label="d('art.voiceMute')"
                    :title="d('art.voiceMute')"
                    :aria-pressed="voice.muted.value"
                    @click="voice.toggleMuted"
                  >
                    <VolumeX
                      v-if="voice.muted.value"
                      :size="20"
                      aria-hidden="true"
                    />
                    <Volume2 v-else :size="20" aria-hidden="true" />
                  </button>
                  <span
                    v-if="voiceNote"
                    role="status"
                    class="card-hero__voice-pill"
                    >{{ d('art.voiceFailed') }}</span
                  >
                </div>
                <button
                  v-if="pseudoFullscreen"
                  ref="closeButton"
                  type="button"
                  class="card-hero__voice-round card-hero__viewer-close"
                  :aria-label="d('art.closeFullscreen')"
                  :title="d('art.closeFullscreen')"
                  @click="setPseudoFullscreen(false)"
                >
                  <X :size="20" aria-hidden="true" />
                </button>
              </div>
            </Teleport>
            <img
              v-if="attribute"
              :src="attribute"
              :alt="t(`attr.${card.attributeType}` as MessageKey)"
              :title="t(`attr.${card.attributeType}` as MessageKey)"
              class="card-hero__attr"
              draggable="false"
            />
            <span
              class="card-hero__stars"
              role="img"
              :aria-label="t('rarity.stars', { n: card.rarity })"
              :title="t('rarity.stars', { n: card.rarity })"
            >
              <img
                v-for="n in card.rarity"
                :key="n"
                :src="calm ? gameIcons.rarityStar : rarityAnimation"
                alt=""
                draggable="false"
              />
            </span>
          </div>
        </div>
        <div
          v-if="decoration('wiring')"
          class="card-hero__wiring-mask"
          :style="{ maskImage: `url('${artwork('ringMask')}')` }"
          aria-hidden="true"
        >
          <img
            :src="decoration('wiring')!"
            alt=""
            class="card-hero__wiring card-hero__ornament"
            draggable="false"
          />
        </div>
      </div>
    </div>
    <div
      v-if="canFullscreen || animated || voiceSrc"
      class="card-hero__controls"
      role="group"
      :aria-label="d('art.controls')"
    >
      <button
        v-if="canFullscreen"
        ref="fullscreenButton"
        type="button"
        class="card-hero__fullscreen"
        @click="toggleFullscreen"
      >
        <Maximize :size="18" aria-hidden="true" /><span>{{
          d('art.fullscreen')
        }}</span>
      </button>
      <span v-if="voiceSrc" class="card-hero__voice">
        <button
          type="button"
          class="card-hero__text-button"
          :class="{
            'card-hero__text-button--busy': voice.loading.value,
            'card-hero__text-button--on': voice.playing.value,
          }"
          :aria-pressed="voice.loading.value || voice.playing.value"
          :aria-busy="voice.loading.value || undefined"
          @click="voice.toggle"
        >
          <LoaderCircle
            v-if="voice.loading.value"
            :size="18"
            class="card-hero__spin"
            aria-hidden="true"
          />
          <Square
            v-else-if="voice.playing.value"
            :size="18"
            aria-hidden="true"
          />
          <RotateCcw
            v-else-if="voice.failed.value"
            :size="18"
            aria-hidden="true"
          />
          <Volume2 v-else :size="18" aria-hidden="true" /><span>{{
            voice.loading.value
              ? d('art.voiceLoading')
              : voice.playing.value
                ? d('art.voiceStop')
                : voice.failed.value
                  ? d('art.voiceRetry')
                  : d('art.voice')
          }}</span>
        </button>
        <span
          v-if="voice.failed.value"
          role="status"
          class="card-hero__voice-note"
          >{{ d('art.voiceFailed') }}</span
        >
      </span>
      <span class="card-hero__spacer" />
      <span v-if="animated" class="card-hero__switches">
        <label class="card-switch">
          <span>{{ d('art.motion') }}</span>
          <input
            type="checkbox"
            role="switch"
            :checked="motion"
            @change="setMotion"
          />
          <span class="card-switch__track" aria-hidden="true"
            ><span
              class="card-switch__motif"
              :style="
                switchMotif
                  ? { backgroundImage: `url('${switchMotif}')` }
                  : undefined
              " /><span class="card-switch__knob"
          /></span>
        </label>
        <label class="card-switch">
          <span>{{ d('art.signature') }}</span>
          <input
            type="checkbox"
            role="switch"
            :checked="signature"
            @change="setSignature"
          />
          <span class="card-switch__track" aria-hidden="true"
            ><span
              class="card-switch__motif"
              :style="
                switchMotif
                  ? { backgroundImage: `url('${switchMotif}')` }
                  : undefined
              " /><span class="card-switch__knob"
          /></span>
        </label>
      </span>
    </div>
  </div>
</template>

<style scoped>
.card-hero {
  /* Room on the left for the key ring, chain and charm off the frame. */
  --hang: 56px;
  --card-color: var(--action);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding-left: var(--hang);
}
.card-hero__artwork {
  display: flow-root;
  container-type: inline-size;
  --artwork-unit: calc(100cqw / 1024);
}

.card-hero__title {
  position: relative;
  z-index: 1;
  width: calc(976 * var(--artwork-unit));
  min-height: calc(164 * var(--artwork-unit));
  /* Set from the real height in the browser; one sprite unit of the tag. */
  --title-unit: max(var(--artwork-unit), calc(var(--title-h, 0px) / 164));
  margin-top: calc(10 * var(--artwork-unit));
  margin-left: calc(8 * var(--artwork-unit));
  transform: rotate(-1deg);
  transform-origin: calc(32 * var(--artwork-unit)) 50%;
}
.card-hero__title-layers,
.card-hero__title-outline,
.card-hero__glitter,
.card-hero__glow,
.card-hero__frame-base,
.card-hero__frame-outline {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.card-hero__title-layers {
  overflow: hidden;
  background: var(--card-color);
  /*
   * The tag's shape cut from its 141 x 164 sprite, stretched sideways as the
   * game does: the sprite's left 87.5 units (the rounded end with the key
   * ring's hole) at the left, its right 53.5 units at the right, and a solid
   * middle joining them, overlapping both ends so no seam shows. Image masks,
   * not an SVG <mask> reference: Safari on iPhone drew nothing under the
   * SVG mask this replaced, which left only the outline.
   */
  /* fixed-colour: mask layers, not a visible colour. */
  mask-image:
    var(--title-base), linear-gradient(#000000, #000000), var(--title-base);
  mask-size:
    calc(141 * var(--title-unit)) 100%,
    calc(100% - 137 * var(--title-unit)) 100%,
    calc(141 * var(--title-unit)) 100%;
  mask-position:
    0 0,
    calc(83.5 * var(--title-unit)) 0,
    100% 0;
  mask-repeat: no-repeat;
}
.card-hero__glitter {
  background-size: calc(217 * var(--artwork-unit))
    calc(217 * var(--artwork-unit));
  background-position: calc(-4.268 * var(--artwork-unit))
    calc(342.777 * var(--artwork-unit));
}
.card-hero__wave {
  position: absolute;
  left: 20.3794%;
  top: 68.2896%;
  width: 104.8197%;
  height: 303.1585%;
  background-size: 20% 100%;
  background-repeat: repeat-x;
  background-position: -8.25% 0;
  opacity: calc(115 / 255);
  transform: rotate(151deg) scaleY(-1);
}
.card-hero__glow {
  border: calc(70 * var(--artwork-unit)) solid transparent;
  border-image-slice: 70 fill;
}
.card-hero__title-outline {
  border: solid transparent;
  border-width: 0 calc(53.5 * var(--title-unit)) 0
    calc(87.5 * var(--title-unit));
  border-image-slice: 0 53 0 87 fill;
}
/* As wide and high as the fallback, but starting after 0.2s. */
.card-hero__title-wait {
  position: absolute;
  inset: 0;
  border-radius: calc(82 * var(--artwork-unit));
}
.card-hero__title-wait img {
  display: none;
}
html[data-pictures] .card-hero__title-wait:has(img:not([data-loaded])) {
  animation: title-wait 0.2s step-end both;
}
.card-hero__title-wait:has(img[data-failed]) ~ .card-hero__title-layers {
  display: none;
}
@keyframes title-wait {
  from {
    background: transparent;
  }
  to {
    background: var(--card-color);
  }
}
.card-hero__title-fallback {
  position: absolute;
  inset: 0 calc(8 * var(--artwork-unit)) 0 calc(55 * var(--artwork-unit));
  border-radius: calc(40 * var(--artwork-unit));
  background: var(--card-color);
}
.card-hero__title-content {
  position: relative;
  padding: max(0.625rem, calc(24 * var(--artwork-unit)))
    calc(64 * var(--artwork-unit)) max(0.625rem, calc(24 * var(--artwork-unit)))
    max(2.5rem, calc(96 * var(--artwork-unit)));
  /* fixed-colour: drawn over the card art, the same in every theme. */
  color: #ffffff;
  font-weight: 800;
  text-shadow:
    0 0 2px rgb(36 35 76 / 85%),
    0 0 4px rgb(36 35 76 / 65%);
}
.card-hero__title-content h1 {
  margin: 0;
  font-size: max(1rem, calc(36 * var(--artwork-unit)));
  font-weight: inherit;
  line-height: calc(49 / 36);
  overflow-wrap: anywhere;
}
.card-hero__member {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: calc(15 * var(--artwork-unit));
  min-height: calc(64 * var(--artwork-unit));
  margin-top: calc(3 * var(--artwork-unit));
}
.card-hero__member a {
  display: inline-flex;
  align-items: center;
  gap: 0.15em;
  min-width: 0;
  color: inherit;
  text-decoration: none;
  font-size: max(1.5rem, calc(48 * var(--artwork-unit)));
  font-weight: inherit;
  line-height: calc(64 / 48);
  overflow-wrap: anywhere;
}
.card-hero__member a svg {
  flex: none;
  width: 0.6em;
  height: 0.6em;
  /* fixed-colour: a shadow, the same in every theme like --shadow-1. */
  filter: drop-shadow(0 0 2px rgb(36 35 76 / 85%));
}
@media (hover: hover) {
  .card-hero__member a:hover {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
}
.card-hero__member a:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
  border-radius: 6px;
}

.card-hero__frame {
  position: relative;
  z-index: 2;
  width: calc(1012 * var(--artwork-unit));
  margin-top: calc(-30.506 * var(--artwork-unit));
  margin-left: calc(12 * var(--artwork-unit));
}
.card-hero__frame-base,
.card-hero__frame-outline {
  border: calc(70 * var(--artwork-unit)) solid transparent;
  border-image-slice: 69 fill;
}
.card-hero__frame-base {
  opacity: 0.65;
}
.card-hero__card {
  position: relative;
  margin-left: calc(36 * var(--artwork-unit));
  margin-right: calc(16 * var(--artwork-unit));
  padding-top: calc(38 * var(--artwork-unit));
  padding-bottom: calc(16 * var(--artwork-unit));
}
.card-hero__ornaments {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.card-hero__ornaments img,
.card-hero__wiring {
  position: absolute;
  max-width: none;
  object-fit: fill;
  pointer-events: none;
}
/* The key ring comes as one, or not at all. */
html[data-pictures]
  .card-hero__frame:has(.card-hero__ornament:not([data-loaded]))
  .card-hero__ornament:not(.pic) {
  visibility: hidden;
}
html[data-pictures]
  .card-hero__frame:has(.card-hero__ornament[data-failed])
  .card-hero__ornament {
  visibility: hidden;
}
.card-hero__chain {
  left: calc(-47.984 * var(--artwork-unit));
  top: calc(22 * var(--artwork-unit));
  width: calc(77.988 * var(--artwork-unit));
  height: calc(166.375 * var(--artwork-unit));
}
.card-hero__motif {
  left: calc(-102.325 * var(--artwork-unit));
  top: calc(144.497 * var(--artwork-unit));
  width: calc(186.667 * var(--artwork-unit));
  height: calc(186.667 * var(--artwork-unit));
}
.card-hero__wiring-mask {
  position: absolute;
  left: calc(-176.017 * var(--artwork-unit));
  top: calc(-134.01 * var(--artwork-unit));
  width: calc(240 * var(--artwork-unit));
  height: calc(240 * var(--artwork-unit));
  mask-size: 100% 100%;
  mask-repeat: no-repeat;
  mask-mode: alpha;
  pointer-events: none;
}
.card-hero__wiring {
  left: calc(11.371 * var(--artwork-unit));
  top: calc(12.37 * var(--artwork-unit));
  width: calc(214 * var(--artwork-unit));
  height: calc(214 * var(--artwork-unit));
  transform: rotate(104deg);
}

.card-hero__stage {
  position: relative;
  aspect-ratio: 16 / 9;
  border-radius: calc(36 * var(--artwork-unit));
}
.card-hero__screen {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--surface-sunken);
  overflow: hidden;
}
.card-hero__fallback {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px;
  color: var(--text-muted);
  font-size: 14px;
  text-align: center;
}
.card-hero__art {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
/* The art first: its note stands where the movie's does. */
html[data-pictures]
  .card-hero__screen:has(.card-hero__art:not([data-loaded], [data-failed]))
  :deep(.card-media__loading) {
  visibility: hidden;
}
.card-hero__attr {
  position: absolute;
  left: calc(-8 * var(--artwork-unit));
  top: calc(-8 * var(--artwork-unit));
  width: calc(72 * var(--artwork-unit));
  height: calc(72 * var(--artwork-unit));
  object-fit: contain;
}
.card-hero__stars {
  position: absolute;
  left: calc(-16 * var(--artwork-unit));
  top: calc(72 * var(--artwork-unit));
  bottom: calc(8 * var(--artwork-unit));
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
}
.card-hero__stars img {
  display: block;
  width: calc(56 * var(--artwork-unit));
  height: calc(56 * var(--artwork-unit));
  margin-top: calc(-16 * var(--artwork-unit));
  object-fit: fill;
}
.card-hero__stars img:first-child {
  margin-top: 0;
}
.card-hero__screen:fullscreen {
  border-radius: 0;
  /* fixed-colour: drawn over the card art, the same in every theme. */
  background: #000000;
}
/* The viewer standing in for fullscreen where the API is missing (iPhone). */
.card-hero__screen--viewer {
  position: fixed;
  z-index: 1000;
  border-radius: 0;
  /* fixed-colour: drawn over the card art, the same in every theme. */
  background: #000000;
}
.card-hero__viewer-close {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 10px);
  right: calc(env(safe-area-inset-right, 0px) + 10px);
  z-index: 2;
}
/* Clear of the notch and the home indicator (P1DetailVoiceStates 3). */
.card-hero__screen--viewer .card-hero__voice-overlay {
  top: calc(env(safe-area-inset-top, 0px) + 10px);
  left: calc(env(safe-area-inset-left, 0px) + 10px);
}

.card-hero__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 20px;
}
.card-hero__fullscreen {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  margin-left: -8px;
  padding: 0 8px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-brand);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
@media (hover: hover) {
  .card-hero__fullscreen:hover {
    background: var(--brand-subtle);
  }
}
.card-hero__fullscreen:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.card-hero__spacer {
  flex: 1;
}
.card-hero__voice {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.card-hero__text-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 8px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text-brand);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
/* Without a fullscreen button (iPhone) the voice button starts the row. */
.card-hero__voice:first-child .card-hero__text-button {
  margin-left: -8px;
}
@media (hover: hover) {
  .card-hero__text-button:hover {
    background: var(--brand-subtle);
  }
}
.card-hero__text-button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.card-hero__text-button--on {
  background: var(--brand-subtle);
}
.card-hero__text-button--busy {
  color: var(--text-muted);
  cursor: progress;
}
.card-hero__voice-note {
  font-size: 13px;
  color: var(--text-muted);
}
.card-hero__switches {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 20px;
}
.card-hero__spin {
  animation: card-hero-spin 1s linear infinite;
}
@keyframes card-hero-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .card-hero__spin {
    animation: none;
  }
}
/* Inside the fullscreen art: replay and mute in the top left corner. */
.card-hero__voice-overlay {
  position: absolute;
  top: 16px;
  left: 16px;
  z-index: 2;
  display: flex;
  gap: 8px;
}
.card-hero__voice-round {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: 99px;
  /* fixed-colour: drawn over the card art, the same in every theme. */
  background: #0000008c;
  color: #ffffff;
  cursor: pointer;
  -webkit-backdrop-filter: blur(4px);
  backdrop-filter: blur(4px);
}
.card-hero__voice-round:focus-visible {
  /* fixed-colour: drawn over the card art, the same in every theme. */
  outline: 2px solid #ffffff;
  outline-offset: 2px;
}
.card-hero__voice-pill {
  align-self: center;
  padding: 6px 12px;
  border-radius: 99px;
  /* fixed-colour: drawn over the card art, the same in every theme. */
  background: #0000008c;
  color: #ffffff;
  font-size: 13px;
}
.card-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  font-size: 14px;
  color: var(--text);
  cursor: pointer;
}
.card-switch input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}
.card-switch__track {
  position: relative;
  display: inline-block;
  width: 46px;
  height: 26px;
  border-radius: 99px;
  /* fixed-colour: the game's card purple, the same in every theme. */
  background: rgb(98 98 142 / 55%);
  transition: background-color 0.15s;
}
/* The member's motif shows on the side the knob has left. */
.card-switch__motif {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 14px;
  height: 14px;
  background: center / contain no-repeat;
}
.card-switch input:checked + .card-switch__track .card-switch__motif {
  right: auto;
  left: 6px;
}
.card-switch__knob {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 20px;
  height: 20px;
  border-radius: 99px;
  /* fixed-colour: switch knobs are white in light and dark, as designed. */
  background: #ffffff;
  box-shadow: 0 1px 2px #0003;
  transition: left 0.15s;
}
.card-switch input:checked + .card-switch__track {
  background: var(--card-color);
}
.card-switch input:checked + .card-switch__track .card-switch__knob {
  left: 23px;
}
@media (hover: hover) {
  .card-switch:hover .card-switch__track {
    filter: brightness(0.92);
  }
}
.card-switch input:focus-visible + .card-switch__track {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .card-switch__track,
  .card-switch__knob {
    transition: none;
  }
}

/* Phones: less room beside the art, and the fullscreen and voice labels
   would push a switch onto a second row, so the icons alone stay. */
@media (max-width: 640px) {
  .card-hero {
    --hang: 32px;
  }
  .card-hero__controls {
    gap: 4px 16px;
    margin-left: calc(-1 * var(--hang));
  }
  .card-hero__switches {
    gap: 4px 16px;
  }
  .card-hero__voice-overlay {
    top: 10px;
    left: 10px;
    gap: 6px;
  }
  .card-hero__voice-round {
    width: 40px;
    height: 40px;
  }
  .card-hero__fullscreen {
    justify-content: center;
    width: 40px;
    margin-left: -11px;
    padding: 0;
  }
  .card-hero__text-button {
    justify-content: center;
    width: 40px;
    padding: 0;
  }
  .card-hero__voice:first-child .card-hero__text-button {
    margin-left: -11px;
  }
  .card-hero__fullscreen span,
  .card-hero__text-button span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
</style>

<style>
/* The page behind the fullscreen viewer does not scroll. */
html.card-hero-viewer-open {
  overflow: hidden;
}
</style>
