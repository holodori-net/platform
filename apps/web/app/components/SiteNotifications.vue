<script setup lang="ts">
import { Bell, Check, Link2, RefreshCw, WifiOff, X } from '@lucide/vue';

import type {
  AccountNotification,
  NotificationsResponse,
} from '~/utils/account-types';

import { timeAgo } from '~/utils/account';
import { siteLanguageTags } from '~/utils/locales';

/**
 * The bell of a signed-in header and its panel (P6Notifications). Opening
 * the panel marks what it shows as read; what was new keeps its mark until
 * the panel closes.
 */
const { path, site } = useSite();
const { a } = useAccountText();
const { call, user } = useAccount();
const bindRequest = useBindRequest();
const { now, tick } = useClock(30_000);

const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const panel = useTemplateRef<HTMLElement>('panel');
const { close, open } = usePopover(root, button);
const unread = computed(() => user.value?.unreadNotifications ?? 0);

const list = ref<AccountNotification[] | null>(null);
const cursor = ref<null | string>(null);
const failed = ref(false);
const loadingMore = ref(false);
/** The opening whose answer counts: an earlier one's is dropped. */
let turn = 0;
async function load(more = false) {
  const mine = (turn += 1);
  failed.value = false;
  if (more) loadingMore.value = true;
  else list.value = null;
  try {
    const page = await call<NotificationsResponse>(
      more
        ? `/v1/me/notifications?cursor=${encodeURIComponent(cursor.value ?? '')}`
        : '/v1/me/notifications',
    );
    if (mine !== turn) return;
    tick();
    list.value = more
      ? [...(list.value ?? []), ...page.notifications]
      : page.notifications;
    cursor.value = page.nextCursor;
    // Reading a page of the list marks that page as read, not the rest.
    const seen = page.notifications.filter(({ read }) => !read).length;
    if (user.value)
      user.value = {
        ...user.value,
        unreadNotifications: Math.max(0, unread.value - seen),
      };
  } catch {
    if (mine === turn) failed.value = true;
  } finally {
    loadingMore.value = false;
  }
}
const wait = useLoading(() => open.value && !list.value && !failed.value);
const unreadable = computed(
  () => !list.value && (failed.value || wait.view.value.timedOut),
);

watch(open, async (now) => {
  // On phones the page behind the panel stays put (P6Notifications 4).
  document.documentElement.classList.toggle('notifications-open', now);
  if (!now) {
    turn += 1;
    return;
  }
  void load();
  await nextTick();
  panel.value?.focus();
});
onBeforeUnmount(() => {
  turn += 1;
  document.documentElement.classList.remove('notifications-open');
});

function rebind(entry: AccountNotification) {
  close();
  bindRequest.value = { playerId: entry.data.playerId };
  void navigateTo(path('/account'));
}
const time = (entry: AccountNotification) =>
  timeAgo(entry.createdAt, now.value, siteLanguageTags[site.value]) ??
  a('sync.justNow');
</script>

<template>
  <div ref="root" class="site-notifications">
    <button
      ref="button"
      type="button"
      class="site-notifications__button"
      aria-haspopup="dialog"
      :aria-expanded="open"
      :aria-label="
        unread > 0
          ? a('notifications.count', { n: unread })
          : a('notifications.title')
      "
      :title="a('notifications.title')"
      @click="open = !open"
    >
      <Bell :size="20" aria-hidden="true" />
      <span
        v-if="unread > 0"
        class="site-notifications__count"
        aria-hidden="true"
        >{{ unread > 9 ? '9+' : unread }}</span
      >
    </button>
    <div
      v-if="open"
      class="notification-scrim"
      aria-hidden="true"
      @click="close()"
    />
    <section
      v-if="open"
      ref="panel"
      class="notification-panel"
      role="dialog"
      :aria-label="a('notifications.title')"
      tabindex="-1"
    >
      <header>
        <h2>{{ a('notifications.title') }}</h2>
        <button
          type="button"
          class="icon-button"
          :aria-label="a('close')"
          @click="close(true)"
        >
          <X :size="20" aria-hidden="true" />
        </button>
      </header>
      <div v-if="unreadable" class="notification-state" role="alert">
        <span class="notification-state__icon"
          ><WifiOff :size="20" aria-hidden="true"
        /></span>
        <b>{{ a('notifications.error.title') }}</b>
        <p>{{ a('notifications.error.hint') }}</p>
        <button
          type="button"
          class="hd-btn hd-btn--secondary account-button"
          @click="wait.retry(load)"
        >
          <RefreshCw aria-hidden="true" />{{ a('retry') }}
        </button>
      </div>
      <LoadingState
        v-else-if="!list"
        :shown="wait.view.value.skeleton"
        :label="a('notifications.loading')"
      >
        <div>
          <div
            v-for="width in ['80%', '65%', '72%']"
            :key="width"
            class="notification"
          >
            <span class="sk notification__icon" />
            <span class="notification-sk">
              <span class="sk" :style="{ height: '14px', width }" />
              <span class="sk" style="width: 95%; height: 12px" />
              <span class="sk" style="width: 30%; height: 10px" />
            </span>
          </div>
        </div>
      </LoadingState>
      <div v-else-if="list.length === 0" class="notification-state">
        <span class="notification-state__icon"
          ><Bell :size="20" aria-hidden="true"
        /></span>
        <b>{{ a('notifications.empty.title') }}</b>
        <p>{{ a('notifications.empty.hint') }}</p>
      </div>
      <template v-else>
        <ul>
          <li
            v-for="entry in list"
            :key="entry.id"
            class="notification"
            :class="{ 'notification--unread': !entry.read }"
          >
            <span class="notification__icon"
              ><Link2 :size="18" aria-hidden="true"
            /></span>
            <div class="notification__text">
              <span class="notification__title"
                ><span>{{
                  a('notifications.moved.title', { name: entry.data.name })
                }}</span
                ><i v-if="!entry.read"
                  ><span class="hd-sr">{{ a('notifications.unread') }}</span></i
                ></span
              >
              <p>
                {{ a('notifications.moved.body', { id: entry.data.playerId }) }}
              </p>
              <time :datetime="entry.createdAt">{{ time(entry) }}</time>
              <span v-if="entry.rebound" class="notification__rebound"
                ><Check :size="14" aria-hidden="true" />{{
                  a('notifications.rebound')
                }}</span
              >
              <button
                v-else
                type="button"
                class="hd-btn hd-btn--secondary account-button"
                @click="rebind(entry)"
              >
                <Link2 aria-hidden="true" />{{ a('notifications.rebind') }}
              </button>
            </div>
          </li>
          <li v-if="cursor" class="notification-more">
            <button
              type="button"
              class="account-link"
              :disabled="loadingMore"
              @click="load(true)"
            >
              {{ a(failed ? 'retry' : 'notifications.more') }}
            </button>
          </li>
        </ul>
        <footer>{{ a('notifications.keep') }}</footer>
      </template>
    </section>
  </div>
</template>

<style scoped>
/* The panel ends where the header's tools do (site.css), not at the bell. */
.site-notifications {
  display: flex;
  flex: none;
}
.site-notifications__button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
}
.site-notifications__button[aria-expanded='true'] {
  background: var(--surface-sunken);
}
.site-notifications__button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
@media (hover: hover) {
  .site-notifications__button:hover {
    border-color: var(--action);
    background: var(--brand-subtle);
  }
}
.site-notifications__count {
  position: absolute;
  top: 1px;
  right: 0;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--action);
  color: var(--on-action);
  font-size: 11px;
  font-weight: 700;
  line-height: 18px;
  text-align: center;
}
.notification-scrim {
  display: none;
}
.notification-panel {
  position: absolute;
  right: 0;
  top: calc(100% + 10px);
  z-index: 30;
  width: 400px;
  max-height: calc(100dvh - 76px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-2);
}
.notification-panel:focus {
  outline: none;
}
.notification-panel header {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 56px;
  padding: 0 6px 0 16px;
  border-bottom: 1px solid var(--border);
}
.notification-panel h2 {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
}
.notification-panel header .icon-button {
  width: 44px;
  height: 44px;
}
.notification-panel ul {
  min-height: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.notification-panel footer {
  flex: none;
  padding: 10px 16px;
  border-top: 1px solid var(--border);
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.notification {
  display: flex;
  gap: 12px;
  padding: 14px 16px;
}
.notification + .notification {
  border-top: 1px solid var(--border);
}
.notification--unread {
  background: var(--brand-subtle);
}
.notification__icon {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 999px;
}
.notification__icon:not(.sk) {
  background: var(--warning-subtle);
  color: var(--warning);
}
.notification__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
.notification__title {
  align-self: stretch;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  line-height: 22px;
}
.notification__title > span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.notification--unread .notification__title {
  font-weight: 700;
}
.notification__title i {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--text-brand);
}
.notification__text p {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.notification__text time {
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.notification__text .account-button {
  min-height: 44px;
  margin-top: 4px;
}
.notification__rebound {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
  font-size: 13px;
  line-height: 20px;
  color: var(--success);
}
.notification-sk {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 0 1px;
}
.notification-more {
  display: flex;
  justify-content: center;
  padding: 4px;
  border-top: 1px solid var(--border);
}
.notification-more .account-link {
  min-height: 44px;
}
.notification-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 36px 24px 40px;
  text-align: center;
}
.notification-state__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  margin-bottom: 8px;
  border-radius: 999px;
  background: var(--surface-sunken);
  color: var(--text-muted);
}
.notification-state b {
  font-size: 15px;
  line-height: 24px;
}
.notification-state p {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.notification-state .account-button {
  min-height: 44px;
  margin-top: 8px;
}
@media (max-width: 767px) {
  /* A plain icon like the search button beside it. */
  .site-notifications__button {
    border-color: transparent;
    background: transparent;
  }
  .notification-panel {
    right: var(--page-inset);
  }
}
@media (max-width: 640px) {
  /* Across the window under the header, with the page dimmed behind it. */
  .notification-panel {
    left: 0;
    right: 0;
    top: 100%;
    width: auto;
    max-height: calc(100dvh - 110px);
    border-width: 0 0 1px;
    border-radius: 0 0 16px 16px;
  }
  .notification-scrim {
    position: absolute;
    left: 0;
    right: 0;
    top: 100%;
    z-index: 29;
    display: block;
    height: 100vh;
    background: var(--scrim);
  }
}
</style>
