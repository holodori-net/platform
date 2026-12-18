<script setup lang="ts">
import {
  ChevronDown,
  Monitor,
  Moon,
  Search,
  SlidersVertical,
  Sun,
} from '@lucide/vue';

import type { MembersResponse } from '~/utils/api-types';

import {
  type GameLocale,
  gameLanguageTags,
  gameLocales,
  isGameLocale,
  siteLanguageTags,
  type SiteLocale,
  siteLocales,
} from '~/utils/locales';
import { type ColorMode, colorModes, localizedPath } from '~/utils/prefs';
import { gameLocaleNames, siteLocaleNames } from '~/utils/settings-messages';
import {
  memberMatches,
  type ThemeMember,
  themeMembers,
} from '~/utils/theme-members';

/**
 * The display settings (P1Settings): a header button that opens a panel for
 * the languages, the color mode and the member theme. Every choice applies
 * at once and is kept in the `hd_prefs` cookie.
 */
const route = useRoute();
const { game, site } = useSite();
const s = useSettingsText();
const { prefs, update } = usePrefs();
const theme = useTheme();
const assetUrl = useAssetUrl();
const baseURL = apiBase();

/** The site's own theme is drawn from this member's colors. */
const siteThemeMember = 'chr-00015';
const currentId = computed(() => prefs.value.theme?.id ?? siteThemeMember);

// The current member's name and icon, for the button and the panel's
// "current" row, which shows even while the member list loads
// (P1LoadingParts 1). It takes one small request.
const { data: currentMember } = await useAsyncData(
  () => `settings-current-member-${game.value}-${currentId.value}`,
  async () => {
    const { member } = await $fetch<{
      member: { images?: { icon?: null | string }; name: string };
    }>(`/members/${currentId.value}`, {
      baseURL,
      query: { game: game.value },
    });
    return { icon: member.images?.icon ?? null, name: member.name };
  },
  { watch: [game, currentId] },
);

// --- The panel ---
const open = ref(false);
const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const panel = useTemplateRef<HTMLElement>('panel');
function close(refocus = false) {
  if (!open.value) return;
  open.value = false;
  if (refocus) button.value?.focus();
}
function outside(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) close();
}
function escape(event: KeyboardEvent) {
  if (event.key === 'Escape') close(true);
}
watch(open, async (now) => {
  if (now) {
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    void loadMembers();
    await nextTick();
    panel.value?.focus();
  } else {
    document.removeEventListener('pointerdown', outside);
    document.removeEventListener('keydown', escape);
  }
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside);
  document.removeEventListener('keydown', escape);
});
watch(
  () => route.path,
  () => close(),
);

// --- Languages ---
const { data: meta } = useNuxtData<{ gameLocales?: string[] }>('meta');
const gameChoices = computed(() => {
  const listed = (meta.value?.gameLocales ?? []).filter(isGameLocale);
  return listed.length > 0 ? listed : [...gameLocales];
});
function switchLocales(nextSite: SiteLocale, nextGame: GameLocale) {
  update({ game: nextGame, site: nextSite });
  void navigateTo(localizedPath(route.fullPath, nextSite, nextGame));
}
function pickSite(event: Event) {
  const value = (event.target as HTMLSelectElement).value as SiteLocale;
  switchLocales(value, game.value);
}
function pickGame(event: Event) {
  const value = (event.target as HTMLSelectElement).value as GameLocale;
  switchLocales(site.value, value);
}

// --- Color mode ---
const modeIcons = { dark: Moon, light: Sun, system: Monitor };
function pickMode(mode: ColorMode) {
  update({ mode });
}

// --- Member theme: the list loads when the panel first opens ---
const roster = useState<
  Record<string, ReturnType<typeof themeMembers> | undefined>
>('settings-roster', () => ({}));
const listed = computed(() => roster.value[game.value]);
const failed = ref(false);
const fetching = ref(false);
async function loadMembers() {
  const key = game.value;
  if (roster.value[key] || fetching.value) return;
  failed.value = false;
  fetching.value = true;
  try {
    const response = await $fetch<MembersResponse>('/members', {
      baseURL,
      query: { game: key },
    });
    roster.value = { ...roster.value, [key]: themeMembers(response) };
  } catch {
    failed.value = true;
  } finally {
    fetching.value = false;
  }
}
/** The member list's wait (P1LoadingParts 1): a skeleton after 150ms, an error after 10s. */
const loading = useLoading(() => open.value && !listed.value && !failed.value);
const listFailed = computed(
  () => failed.value || (loading.view.value.timedOut && !listed.value),
);
function retryMembers() {
  failed.value = false;
  void loading.retry(loadMembers);
}
watch(game, () => {
  if (open.value) void loadMembers();
});
const search = ref('');
const group = ref<null | string>(null);
const shown = computed(() =>
  (listed.value?.members ?? []).filter(
    (member) =>
      (group.value === null || member.group?.id === group.value) &&
      memberMatches(member, search.value),
  ),
);
const current = computed(() => {
  const member = listed.value?.members.find(
    (entry) => entry.id === currentId.value,
  );
  if (member)
    return {
      group: member.group?.name ?? null,
      icon: member.icon,
      name: member.name,
    };
  return currentMember.value
    ? {
        group: null,
        icon: currentMember.value.icon ?? prefs.value.theme?.icon ?? null,
        name: currentMember.value.name,
      }
    : prefs.value.theme
      ? { group: null, icon: prefs.value.theme.icon, name: null }
      : null;
});
async function pickMember(member: ThemeMember) {
  // The tokens are in before the name changes, so nothing flashes.
  await theme.load(member.id);
  update({ theme: { icon: member.icon, id: member.id } });
}
const lang = computed(() => gameLanguageTags[game.value]);
/** The widths of the generation chips the skeleton draws (P1LoadingParts 1). */
const skeletonGroups = [64, 52, 52, 52, 72, 52];
</script>

<template>
  <div ref="root" class="site-settings">
    <button
      ref="button"
      type="button"
      class="site-settings__button"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-label="
        current?.name
          ? s('button.current', { name: current.name })
          : s('button.label')
      "
      :title="s('button.label')"
      @click="open = !open"
    >
      <span
        class="site-settings__avatar"
        :style="
          current?.icon
            ? { backgroundImage: `url(${assetUrl(current.icon)})` }
            : undefined
        "
        aria-hidden="true"
      />
      <SlidersVertical :size="18" aria-hidden="true" />
    </button>

    <section
      v-if="open"
      ref="panel"
      class="settings-panel"
      role="dialog"
      :aria-label="s('button.label')"
      tabindex="-1"
    >
      <h2>{{ s('button.label') }}</h2>

      <div class="settings-panel__languages">
        <label>
          {{ s('language.site') }}
          <span class="settings-panel__select">
            <select :value="site" @change="pickSite">
              <option
                v-for="locale in siteLocales"
                :key="locale"
                :value="locale"
                :lang="siteLanguageTags[locale]"
              >
                {{ siteLocaleNames[locale] }}
              </option>
            </select>
            <ChevronDown :size="16" aria-hidden="true" />
          </span>
        </label>
        <label>
          {{ s('language.game') }}
          <span class="settings-panel__select">
            <select :value="game" @change="pickGame">
              <option
                v-for="locale in gameChoices"
                :key="locale"
                :value="locale"
                :lang="gameLanguageTags[locale]"
              >
                {{ gameLocaleNames[locale] ?? locale }}
              </option>
            </select>
            <ChevronDown :size="16" aria-hidden="true" />
          </span>
        </label>
      </div>

      <fieldset class="settings-panel__mode">
        <legend>{{ s('mode.label') }}</legend>
        <div>
          <button
            v-for="mode in colorModes"
            :key="mode"
            type="button"
            :aria-pressed="prefs.mode === mode"
            @click="pickMode(mode)"
          >
            <component :is="modeIcons[mode]" :size="16" aria-hidden="true" />
            {{ s(`mode.${mode}`) }}
          </button>
        </div>
      </fieldset>

      <div class="settings-panel__theme">
        <span id="settings-theme-label" class="settings-panel__label">{{
          s('theme.label')
        }}</span>
        <label
          class="settings-panel__search"
          :class="{ 'settings-panel__search--waiting': !listed }"
        >
          <Search :size="16" aria-hidden="true" />
          <span class="hd-sr">{{ s('theme.search') }}</span>
          <input
            v-model="search"
            type="search"
            :placeholder="s('theme.search')"
            :disabled="!listed"
          />
        </label>
        <PartError
          v-if="listFailed"
          :title="s('theme.failed')"
          :hint="s('theme.failedHint')"
          @retry="retryMembers"
        />
        <template v-else-if="listed">
          <div class="settings-panel__groups">
            <button
              type="button"
              :aria-pressed="group === null"
              @click="group = null"
            >
              {{ s('theme.all', { n: listed.members.length }) }}
            </button>
            <button
              v-for="entry in listed.groups"
              :key="entry.id"
              type="button"
              :aria-pressed="group === entry.id"
              :lang="lang"
              @click="group = entry.id"
            >
              {{ entry.name }}
            </button>
          </div>
          <div
            v-if="shown.length"
            class="settings-panel__members"
            role="group"
            :aria-label="s('theme.members')"
          >
            <button
              v-for="member in shown"
              :key="member.id"
              type="button"
              :aria-pressed="member.id === currentId"
              :aria-label="member.name"
              :title="member.name"
              @click="pickMember(member)"
            >
              <span
                :style="{
                  backgroundColor: member.color
                    ? `#${member.color}`
                    : undefined,
                  backgroundImage: member.icon
                    ? `url(${assetUrl(member.icon)})`
                    : undefined,
                }"
                aria-hidden="true"
              />
            </button>
          </div>
          <p v-else class="settings-panel__status">{{ s('theme.none') }}</p>
        </template>
        <LoadingState
          v-else
          :shown="loading.view.value.skeleton"
          :label="s('theme.loading')"
        >
          <div class="settings-panel__groups">
            <span
              v-for="(width, index) in skeletonGroups"
              :key="index"
              class="sk settings-panel__sk-group"
              :style="{ width: `${width}px` }"
            />
          </div>
          <div class="settings-panel__sk-members">
            <span v-for="n in 54" :key="n" class="settings-panel__sk-cell"
              ><span class="sk"
            /></span>
          </div>
        </LoadingState>
        <div v-if="current?.name" class="settings-panel__current">
          <span
            class="site-settings__avatar"
            :style="
              current.icon
                ? { backgroundImage: `url(${assetUrl(current.icon)})` }
                : undefined
            "
            aria-hidden="true"
          />
          <span
            >{{ s('theme.current') }}<b :lang="lang">{{ current.name }}</b
            ><template v-if="current.group"
              >（<span :lang="lang">{{ current.group }}</span
              >）</template
            ></span
          >
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.site-settings {
  position: relative;
  display: flex;
}
.site-settings__button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 10px 0 6px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
.site-settings__button[aria-expanded='true'] {
  border-color: var(--action);
  background: var(--brand-subtle);
}
@media (hover: hover) {
  .site-settings__button:hover {
    border-color: var(--action);
    background: var(--brand-subtle);
  }
}
.site-settings__avatar {
  flex: none;
  display: inline-block;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  background: var(--decor-brand) center / cover no-repeat;
}

.settings-panel {
  position: absolute;
  right: 0;
  top: calc(100% + 10px);
  z-index: 30;
  width: 400px;
  max-width: calc(100vw - 2 * var(--page-inset));
  max-height: calc(100dvh - 96px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 20px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-2);
}
.settings-panel:focus {
  outline: none;
}
.settings-panel h2 {
  margin: 0;
  font-size: 17px;
  line-height: 24px;
}
.settings-panel__languages {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.settings-panel__languages label,
.settings-panel__label,
.settings-panel__mode legend {
  font-size: 13px;
  font-weight: 700;
}
.settings-panel__languages label {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.settings-panel__select {
  position: relative;
  display: flex;
  align-items: center;
}
.settings-panel__select select {
  appearance: none;
  width: 100%;
  min-height: 40px;
  padding: 0 32px 0 12px;
  border: 1px solid var(--border-control);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  font-weight: 400;
  cursor: pointer;
}
.settings-panel__select svg {
  position: absolute;
  right: 12px;
  pointer-events: none;
}
.settings-panel__mode {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}
.settings-panel__mode legend {
  padding: 0;
  margin-bottom: 6px;
}
.settings-panel__mode div {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2px;
  padding: 3px;
  border-radius: 10px;
  background: var(--surface-sunken);
}
.settings-panel__mode button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 4px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
@media (hover: hover) {
  .settings-panel__mode button:hover {
    color: var(--text);
  }
}
.settings-panel__mode button[aria-pressed='true'] {
  background: var(--surface);
  color: var(--text-brand);
  font-weight: 700;
  box-shadow: 0 1px 2px #0000001f;
}
.settings-panel__theme {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.settings-panel__search {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 10px;
  border: 1px solid var(--border-control);
  border-radius: 10px;
  color: var(--text-muted);
}
.settings-panel__search:focus-within {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}
.settings-panel__search input {
  width: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 14px;
}
.settings-panel__groups {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  /* Sideways only: a vertical swipe over the row scrolls the page. */
  overflow-y: hidden;
  overscroll-behavior-x: contain;
  padding-bottom: 2px;
  scrollbar-width: thin;
}
.settings-panel__groups button {
  flex: none;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
@media (hover: hover) {
  .settings-panel__groups button:hover {
    border-color: var(--border-control);
  }
}
.settings-panel__groups button[aria-pressed='true'] {
  border-color: var(--brand-muted);
  background: var(--brand-subtle);
  color: var(--text-brand);
  font-weight: 700;
}
.settings-panel__members,
.settings-panel__sk-members {
  display: grid;
  grid-template-columns: repeat(9, minmax(0, 1fr));
  gap: 4px;
  min-height: 40px;
}
.settings-panel__members button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
}
.settings-panel__members span {
  width: 34px;
  max-width: calc(100% - 4px);
  aspect-ratio: 1;
  border-radius: 999px;
  background: center / cover no-repeat;
}
@media (hover: hover) {
  .settings-panel__members button:hover span {
    box-shadow:
      0 0 0 2px var(--surface),
      0 0 0 4px var(--border-control);
  }
}
.settings-panel__members button[aria-pressed='true'] span {
  box-shadow:
    0 0 0 2px var(--surface),
    0 0 0 4px var(--action);
}
.settings-panel__search--waiting {
  opacity: 0.5;
}
.settings-panel__sk-group {
  flex: none;
  height: 30px;
  border-radius: 999px;
}
/* A cell the size of a member's button, with the avatar's circle. */
.settings-panel__sk-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
}
.settings-panel__sk-cell .sk {
  width: 34px;
  max-width: calc(100% - 4px);
  aspect-ratio: 1;
  border-radius: 999px;
}
.settings-panel__status {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted);
}
.settings-panel__current {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--surface-sunken);
  font-size: 13px;
}
.settings-panel__current .site-settings__avatar {
  width: 24px;
  height: 24px;
}

/* On phones the panel spans the window below the header. */
@media (max-width: 640px) {
  .site-settings {
    position: static;
  }
  .site-settings__button {
    min-height: 40px;
    padding: 0 8px 0 4px;
  }
  .settings-panel {
    position: fixed;
    left: var(--page-inset);
    right: var(--page-inset);
    top: 64px;
    width: auto;
    max-height: calc(100dvh - 80px);
  }
}
</style>
