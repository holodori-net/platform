<script setup lang="ts">
import {
  Check,
  CircleAlert,
  Download,
  Link,
  LoaderCircle,
  Share,
  Share2,
} from '@lucide/vue';

import type { ShareImage } from '@holodori/og/share-image';

import { saveFile } from '~/utils/image-export';

/**
 * The card's share menu (P1ShareMenu): copy the address, the system share
 * sheet where there is one, and download the preview image at the level
 * and bloom stage the page shows, drawn in the browser. Without a card
 * (the song page, P2MusicDetail 3) it has no download.
 */
const props = defineProps<{
  /** `00015-5-uniq-0120-00`, for the file name. */
  assetId?: null | string;
  bloom?: number;
  id?: string;
  level?: number;
}>();
const { game, site } = useSite();
const config = useRuntimeConfig();
const imageUrl = useShareImageUrl();
const theme = useTheme();
const d = useCardDetailText();

const open = ref(false);
const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const menu = useTemplateRef<HTMLElement>('menu');
const manual = useTemplateRef<HTMLInputElement>('manual');
const menuId = useId();

/** Known in the browser only: the server draws the menu without it. */
const canShare = ref(false);
onMounted(() => (canShare.value = typeof navigator.share === 'function'));

const copied = ref(false);
/** The address to copy by hand when the clipboard is not allowed. */
const manualUrl = ref<null | string>(null);
const download = ref<'failed' | 'idle' | 'loading'>('idle');
let request: AbortController | undefined;
let closeTimer: ReturnType<typeof setTimeout> | undefined;

function items() {
  return [
    ...(menu.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
  ].filter((item) => !item.hasAttribute('disabled'));
}
function focusItem(index: number) {
  const list = items();
  if (!list.length) return;
  list[(index + list.length) % list.length]!.focus();
}

async function show() {
  open.value = true;
  await nextTick();
  focusItem(0);
}
function close(refocus = true) {
  if (!open.value) return;
  open.value = false;
  copied.value = false;
  manualUrl.value = null;
  clearTimeout(closeTimer);
  // Closing the menu cancels a download that is still being drawn.
  request?.abort();
  request = undefined;
  if (download.value === 'loading') download.value = 'idle';
  if (refocus) button.value?.focus();
}
function toggle() {
  if (open.value) close();
  else void show();
}

function onMenuKey(event: KeyboardEvent) {
  const list = items();
  const index = list.indexOf(document.activeElement as HTMLElement);
  if (event.key === 'ArrowDown') focusItem(index + 1);
  else if (event.key === 'ArrowUp') focusItem(index - 1);
  else if (event.key === 'Home') focusItem(0);
  else if (event.key === 'End') focusItem(list.length - 1);
  else if (event.key === 'Tab') return close(false);
  else return;
  event.preventDefault();
}
function onKey(event: KeyboardEvent) {
  if (open.value && event.key === 'Escape') close();
}
function onPointer(event: PointerEvent) {
  if (open.value && !root.value?.contains(event.target as Node)) close(false);
}
onMounted(() => {
  document.addEventListener('pointerdown', onPointer);
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointer);
  document.removeEventListener('keydown', onKey);
  clearTimeout(closeTimer);
  request?.abort();
});

async function copy() {
  const url = location.href;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    // No clipboard permission: the address is shown selected instead.
    manualUrl.value = url;
    await nextTick();
    manual.value?.focus();
    manual.value?.select();
    return;
  }
  copied.value = true;
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => close(), 1500);
}

async function systemShare() {
  close();
  try {
    await navigator.share({ title: document.title, url: location.href });
  } catch {
    // The visitor closed the sheet.
  }
}

/**
 * Draws the image here; a browser that cannot gets it from the rendering
 * service.
 */
async function draw(image: ShareImage, signal: AbortSignal): Promise<Blob> {
  try {
    const { drawOgImage } = await import('~/utils/og-image');
    return await drawOgImage(image, {
      apiBase: config.public.apiBase,
      assetsBase: config.public.assetsBase,
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    const response = await fetch(imageUrl(image), { signal });
    if (!response.ok)
      throw new Error(`HTTP ${response.status}`, { cause: error });
    return response.blob();
  }
}

async function save() {
  if (props.id === undefined) return;
  const pick = { bloom: props.bloom ?? 0, level: props.level ?? 1 };
  request?.abort();
  const controller = new AbortController();
  request = controller;
  download.value = 'loading';
  const image: ShareImage = {
    game: game.value,
    id: props.id,
    kind: 'card',
    pick,
    site: site.value,
    // The image wears the theme the page shows (P1OgDetailThemes).
    theme: {
      member: theme.member.value,
      mode: theme.dark.value ? 'dark' : 'light',
    },
  };
  try {
    const blob = await draw(image, controller.signal);
    if (controller.signal.aborted) return;
    const name = props.assetId ?? props.id.replace(/^card-/, '');
    saveFile(blob, `holodori-${name}-lv${pick.level}-b${pick.bloom}.jpg`);
    download.value = 'idle';
    close();
  } catch {
    if (controller.signal.aborted) return;
    download.value = 'failed';
    await nextTick();
    focusItem(items().length - 1);
  } finally {
    if (request === controller) request = undefined;
  }
}
</script>

<template>
  <span ref="root" class="share-menu">
    <button
      ref="button"
      type="button"
      class="share-menu__button"
      :class="{ 'is-open': open }"
      aria-haspopup="menu"
      :aria-expanded="open"
      :aria-controls="open ? menuId : undefined"
      :aria-label="d('share.label')"
      @click="toggle"
    >
      <Share2 :size="18" aria-hidden="true" /><span class="share-menu__label">{{
        d('share.label')
      }}</span>
    </button>
    <ul
      v-if="open"
      :id="menuId"
      ref="menu"
      role="menu"
      :aria-label="d('share.label')"
      class="share-menu__list"
      @keydown="onMenuKey"
    >
      <li role="none">
        <div v-if="manualUrl" class="share-menu__manual">
          <label :for="`${menuId}-url`">{{ d('share.copyManual') }}</label>
          <input
            :id="`${menuId}-url`"
            ref="manual"
            :value="manualUrl"
            readonly
            @focus="($event.target as HTMLInputElement).select()"
          />
        </div>
        <button
          v-else
          type="button"
          role="menuitem"
          class="share-menu__item"
          :class="{ 'is-done': copied }"
          @click="copy"
        >
          <Check v-if="copied" :size="18" aria-hidden="true" />
          <Link v-else :size="18" aria-hidden="true" />
          <span>{{ d(copied ? 'share.copied' : 'share.copy') }}</span>
        </button>
      </li>
      <li v-if="canShare" role="none">
        <button
          type="button"
          role="menuitem"
          class="share-menu__item"
          @click="systemShare"
        >
          <Share :size="18" aria-hidden="true" />
          <span>{{ d('share.system') }}</span>
        </button>
      </li>
      <li v-if="props.id !== undefined" role="none">
        <div
          v-if="download === 'failed'"
          role="alert"
          class="share-menu__item share-menu__item--failed"
        >
          <CircleAlert :size="18" aria-hidden="true" />
          <span
            >{{ d('share.downloadFailed')
            }}<small>{{ d('share.retryHint') }}</small></span
          >
          <button
            type="button"
            role="menuitem"
            class="share-menu__retry"
            @click="save"
          >
            {{ d('share.retry') }}
          </button>
        </div>
        <button
          v-else
          type="button"
          role="menuitem"
          class="share-menu__item"
          :class="{ 'is-busy': download === 'loading' }"
          :aria-disabled="download === 'loading'"
          @click="download === 'loading' ? undefined : save()"
        >
          <LoaderCircle
            v-if="download === 'loading'"
            :size="18"
            aria-hidden="true"
            class="share-menu__spinner"
          />
          <Download v-else :size="18" aria-hidden="true" />
          <span
            >{{
              d(
                download === 'loading' ? 'share.downloading' : 'share.download',
              )
            }}<small>{{
              d('share.downloadHint', {
                bloom: props.bloom ?? 0,
                language: d('share.language'),
                level: props.level ?? 1,
              })
            }}</small></span
          >
        </button>
      </li>
    </ul>
    <span role="status" class="hd-sr">{{
      copied ? d('share.copied') : ''
    }}</span>
  </span>
</template>

<style scoped>
.share-menu {
  position: relative;
  display: inline-flex;
  margin-left: auto;
}
.share-menu__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: var(--text-brand);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
@media (hover: hover) {
  .share-menu__button:hover {
    text-decoration: underline;
  }
}
/* On a phone the button is its icon alone, so the facts row before it
   stays on one line (P1Detail 3). Its 40px square reaches 4px above and
   below the row, which keeps the row's height (and P1LoadingDetail's). */
@media (max-width: 640px) {
  .share-menu {
    margin: -4px -8px -4px auto;
  }
  .share-menu__button {
    width: 40px;
    min-height: 40px;
    padding: 0;
  }
  .share-menu__label {
    display: none;
  }
}
.share-menu__button.is-open {
  border-color: var(--brand-muted);
  background: var(--surface-raised);
  text-decoration: none;
}
.share-menu__button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.share-menu__list {
  position: absolute;
  top: 40px;
  right: 0;
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 264px;
  max-width: calc(100vw - 32px);
  margin: 0;
  padding: 6px;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: var(--shadow-2);
}
.share-menu__item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 6px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  font-size: 14px;
  line-height: 20px;
  text-align: left;
  cursor: pointer;
}
.share-menu__item > svg {
  flex: none;
  color: var(--text-brand);
}
.share-menu__item > span {
  flex: 1;
  min-width: 0;
}
.share-menu__item small {
  display: block;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
button.share-menu__item:focus-visible,
.share-menu__item.is-busy,
.share-menu__item.is-done,
.share-menu__item--failed {
  background: var(--surface-sunken);
}
@media (hover: hover) {
  button.share-menu__item:hover {
    background: var(--surface-sunken);
  }
}
/* Focus moves into the menu as it opens: the shaded row with a bar on its
   edge shows where it is, lighter than a ring on every mouse-opened menu. */
button.share-menu__item:focus-visible {
  outline: none;
  box-shadow: inset 3px 0 0 var(--action);
}
.share-menu__item.is-busy {
  cursor: progress;
}
.share-menu__item.is-done,
.share-menu__item.is-done > svg {
  color: var(--success);
}
.share-menu__spinner {
  animation: share-menu-spin 0.9s linear infinite;
}
@keyframes share-menu-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .share-menu__spinner {
    animation: none;
  }
}
.share-menu__retry {
  flex: none;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--border-control);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text-brand);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}
@media (hover: hover) {
  .share-menu__retry:hover {
    background: var(--surface-raised);
  }
}
.share-menu__retry:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.share-menu__manual {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--text-muted);
}
.share-menu__manual input {
  min-height: 36px;
  padding: 0 8px;
  border: 1px solid var(--border-control);
  border-radius: 8px;
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
}
</style>
