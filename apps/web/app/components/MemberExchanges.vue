<script setup lang="ts">
import type { MemberVoicesPayload } from '@holodori/game-data/model/member-pages';

import type { VoiceState } from '~/composables/useVoicePlayer';
import type { Projected } from '~/utils/api-types';

import { memberIdFromUrl, memberUrlId } from '~/composables/useCardFilters';
import { gameLanguageTags } from '~/utils/locales';
import { LOAD_TIMEOUT_MS } from '~/utils/music-player';

/**
 * What two members say to each other when a live starts (P8MemberVoice 3,
 * states P8MemberAssetStates 4): one partner at a time, kept in the address.
 * One press plays both lines, one after the other.
 */
type Partner = Projected<MemberVoicesPayload>['exchanges'][number];
type Exchange = Partner['exchanges'][number];

const props = defineProps<{
  japanese: boolean;
  /** The member the page is about. */
  member: { icon: null | string; id: string; name: string };
  partners: Partner[];
}>();
const { game, path, t } = useSite();
const m = useMemberText();
const lang = computed(() => gameLanguageTags[game.value]);
const asset = useAssetUrl();
const route = useRoute();
const router = useRouter();
const voice = useVoicePlayer();

const total = computed(() =>
  props.partners.reduce((sum, { exchanges }) => sum + exchanges.length, 0),
);
const partner = computed(
  () =>
    props.partners.find(
      ({ id }) => id === memberIdFromUrl(String(route.query.with ?? '')),
    ) ?? props.partners[0],
);
const picker = ref<HTMLElement>();
function choose(id: string) {
  void router.replace({ query: { ...route.query, with: memberUrlId(id) } });
}
/** Arrow keys move along the partners, as one tab stop. */
function onKey(event: KeyboardEvent) {
  const by = { ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1 }[
    event.key
  ];
  if (!by) return;
  event.preventDefault();
  const count = props.partners.length;
  const now = props.partners.findIndex(({ id }) => id === partner.value?.id);
  const to = (now + by + count) % count;
  choose(props.partners[to]!.id);
  (picker.value?.children[to] as HTMLElement | undefined)?.focus();
}
// On phones the partners scroll sideways: the chosen one starts in view.
onMounted(() => {
  const box = picker.value;
  const button = box?.querySelector<HTMLElement>('[aria-checked="true"]');
  if (box && button && box.scrollWidth > box.clientWidth)
    box.scrollLeft =
      button.offsetLeft - box.offsetLeft - (box.clientWidth - 48) / 2;
});

const speakers = computed(
  () =>
    new Map(
      [props.member, ...(partner.value ? [partner.value] : [])].map(
        ({ icon, id, name }) => [id, { icon: asset(icon), name }],
      ),
    ),
);
/** The exchanges that can be heard, those every pair has first. */
const shown = computed(() =>
  (partner.value?.exchanges ?? []).flatMap((exchange) => {
    const sources = exchange.lines.map((line) => asset(line.audio));
    return sources.every((src) => src !== null)
      ? [{ ...exchange, sources: sources as string[] }]
      : [];
  }),
);

// --- Two lines in a row ---
const active = ref<null | { id: string; line: number; sources: string[] }>(
  null,
);
/**
 * The line after the one playing, loaded meanwhile and played from memory,
 * so the exchange goes on without a break.
 */
let ahead: { abort: AbortController; files: Promise<null | string>[] } = {
  abort: new AbortController(),
  files: [],
};
/** The next line is due and its file is not here yet. */
const waiting = ref(false);
function forget() {
  ahead.abort.abort();
  for (const file of ahead.files)
    void file.then((url) => url && URL.revokeObjectURL(url));
  ahead = { abort: new AbortController(), files: [] };
  waiting.value = false;
}
function loadAhead(sources: string[]) {
  forget();
  const { abort } = ahead;
  setTimeout(() => abort.abort(), LOAD_TIMEOUT_MS);
  ahead.files = sources.slice(1).map(async (src) => {
    try {
      const response = await fetch(src, { signal: abort.signal });
      return response.ok ? URL.createObjectURL(await response.blob()) : null;
    } catch {
      // The player tries the file itself, and says so when that fails.
      return null;
    }
  });
}
onBeforeUnmount(forget);
const activeState = computed(() => {
  if (!active.value) return 'idle';
  if (waiting.value) return 'loading';
  return voice.stateOf(active.value.sources[active.value.line]!);
});
function stateOf(exchange: { id: string }): VoiceState {
  return active.value?.id === exchange.id ? activeState.value : 'idle';
}
/** Between the lines and while one stalls, the exchange keeps its place. */
function isOn(exchange: { id: string }) {
  const state = stateOf(exchange);
  return state === 'playing' || (state === 'loading' && progress.value > 0);
}
function toggle(exchange: Pick<Exchange, 'id'> & { sources: string[] }) {
  const state = stateOf(exchange);
  if (state === 'playing' || state === 'loading') {
    active.value = null;
    forget();
    voice.stop();
  } else if (state === 'failed') {
    voice.start(active.value!.sources[active.value!.line]!);
  } else {
    active.value = { id: exchange.id, line: 0, sources: exchange.sources };
    voice.start(exchange.sources[0]!);
    loadAhead(exchange.sources);
  }
}
watch(activeState, async (state, before) => {
  const now = active.value;
  if (!now || state !== 'idle' || before === 'idle') return;
  // The line ended, or something else (a pause, another sound) stopped it.
  const ended =
    voice.current.value === now.sources[now.line] &&
    voice.duration.value > 0 &&
    voice.currentTime.value >= voice.duration.value - 0.25;
  const next = now.line + 1;
  if (!ended || next >= now.sources.length) {
    active.value = null;
    forget();
    return;
  }
  const { files } = ahead;
  waiting.value = true;
  const file = await files[next - 1];
  // Stopped, or another exchange started, while the file came.
  if (ahead.files !== files) return;
  if (document.hidden) {
    active.value = null;
    forget();
    return;
  }
  const sources = now.sources.map((src, at) =>
    at === next && file ? file : src,
  );
  active.value = { ...now, line: next, sources };
  voice.start(sources[next]!);
  waiting.value = false;
});
// Another sound took the player while the next line was awaited.
watch(voice.current, (src) => {
  if (!waiting.value || !active.value) return;
  if (src === active.value.sources[active.value.line]) return;
  active.value = null;
  forget();
});
watch(partner, () => {
  if (active.value) {
    active.value = null;
    forget();
    voice.stop();
  }
});
/** How far the exchange is, each line an equal share of it (%). */
const progress = computed(() => {
  const now = active.value;
  if (!now) return 0;
  const part =
    voice.duration.value > 0
      ? Math.min(1, voice.currentTime.value / voice.duration.value)
      : 0;
  return ((now.line + part) / now.sources.length) * 100;
});
</script>

<template>
  <section
    v-if="partner"
    class="exchanges"
    :aria-label="m('exchange.title', { n: total })"
  >
    <h2>{{ m('exchange.title', { n: total }) }}</h2>
    <div class="exchanges__body">
      <div
        ref="picker"
        class="exchanges__partners"
        role="radiogroup"
        :aria-label="m('exchange.pick')"
        @keydown="onKey"
      >
        <button
          v-for="entry in partners"
          :key="entry.id"
          type="button"
          role="radio"
          :aria-checked="entry.id === partner.id"
          :aria-label="entry.name"
          :lang="lang"
          :tabindex="entry.id === partner.id ? 0 : -1"
          :title="entry.name"
          @click="choose(entry.id)"
        >
          <MemberFace :icon="asset(entry.icon)" :name="entry.name" :size="40" />
        </button>
      </div>
      <div class="exchanges__card">
        <h3 aria-live="polite">
          <MemberFace
            :icon="asset(partner.icon)"
            :name="partner.name"
            :size="28"
          />
          <span>{{ m('exchange.with', { name: partner.name }) }}</span>
          <i>{{ shown.length }}</i>
        </h3>
        <p v-if="!shown.length" class="exchanges__empty">
          {{ m('exchange.empty') }}
        </p>
        <div
          v-for="(exchange, n) in shown"
          :key="exchange.id"
          class="exchange"
          :class="{ 'exchange--on': isOn(exchange) }"
        >
          <VoicePlayButton
            :name="m('exchange.play', { n: n + 1, name: partner.name })"
            :state="stateOf(exchange)"
            @click="toggle(exchange)"
          />
          <div class="exchange__body">
            <span v-if="exchange.card" class="exchange__card"
              >{{ m('exchange.cardOnly')
              }}<NuxtLink
                :to="path(`/cards/${exchange.card.id}`)"
                :lang="lang"
                >{{ exchange.card.name }}</NuxtLink
              ></span
            >
            <p
              v-for="(line, at) in exchange.lines"
              :key="at"
              :class="{
                'exchange__line--now': isOn(exchange) && active?.line === at,
              }"
            >
              <MemberFace
                :icon="speakers.get(line.characterId)?.icon ?? null"
                labelled
                :name="speakers.get(line.characterId)?.name ?? ''"
                :size="22"
              />
              <span
                ><span :lang="lang">{{ line.text }}</span
                ><span v-if="japanese" class="exchange__ja" lang="ja">{{
                  line.textJa
                }}</span></span
              >
            </p>
            <span
              v-if="stateOf(exchange) === 'failed'"
              role="status"
              class="exchange__failed"
              >{{ t('voice.failed') }}</span
            >
          </div>
          <span
            v-if="isOn(exchange)"
            class="exchange__progress"
            :style="{ width: `${progress}%` }"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.exchanges {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.exchanges h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.exchanges__body {
  display: grid;
  grid-template-columns: minmax(0, 432px) minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}
.exchanges__partners {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
}
.exchanges__partners button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  margin: auto;
  padding: 2px;
  border: 2px solid transparent;
  border-radius: 99px;
  background: transparent;
  cursor: pointer;
}
@media (hover: hover) {
  .exchanges__partners button:hover {
    border-color: var(--border);
  }
}
.exchanges__partners button[aria-checked='true'] {
  border-color: var(--action);
}
.exchanges__partners button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}
.exchanges__card {
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  overflow: hidden;
}
.exchanges h3 {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 12px 16px;
  border-bottom: 1px solid var(--border);
  font-size: 15px;
  line-height: 24px;
}
.exchanges h3 i {
  font-style: normal;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.exchanges__empty {
  margin: 0;
  padding: 16px;
  color: var(--text-muted);
}
.exchange {
  position: relative;
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
  padding: 12px 16px;
}
.exchange + .exchange {
  border-top: 1px solid color-mix(in srgb, var(--border) 60%, var(--surface));
}
.exchange--on {
  background: var(--surface-raised);
}
.exchange__card,
.exchange__failed {
  display: block;
  font-size: 12px;
  line-height: 24px;
  color: var(--text-muted);
}
.exchange__failed {
  margin-top: 4px;
  font-size: 13px;
}
.exchange__body {
  min-width: 0;
}
.exchange p {
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 8px;
  margin: 0;
  font-size: 14px;
  line-height: 22px;
  overflow-wrap: anywhere;
}
.exchange p + p {
  margin-top: 6px;
}
.exchange__line--now {
  color: var(--text-brand);
  font-weight: 700;
}
.exchange__ja {
  display: block;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
  color: var(--text-muted);
}
.exchange__progress {
  position: absolute;
  left: 0;
  bottom: 0;
  height: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--action);
  transition: width 0.25s linear;
}
@media (prefers-reduced-motion: reduce) {
  .exchange__progress {
    transition: none;
  }
}
@container (max-width: 760px) {
  .exchanges__body {
    grid-template-columns: minmax(0, 1fr);
  }
  /* Three rows that scroll sideways. */
  .exchanges__partners {
    grid-template-columns: none;
    grid-template-rows: repeat(3, 48px);
    grid-auto-flow: column;
    grid-auto-columns: 48px;
    justify-content: start;
    overflow-x: auto;
    scrollbar-width: thin;
  }
}
</style>
