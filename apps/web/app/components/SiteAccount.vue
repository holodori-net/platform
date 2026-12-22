<script setup lang="ts">
import {
  ChevronDown,
  Link2,
  LogOut,
  SlidersVertical,
  UserRound,
} from '@lucide/vue';

/**
 * The account in the header (P6AuthStates 1): the way to sign in, or the
 * account's name with its menu. On phones the menu also has the display
 * settings, whose button gives way (P6Notifications 4).
 */
const route = useRoute();
const { path } = useSite();
const { a, facts } = useAccountText();
const s = useSettingsText();
const { clear, logout, status, user } = useAccount();
const { show: toast } = useToast();
const face = useMemberFaces();
const bindRequest = useBindRequest();
const settingsOpen = useSettingsOpen();

const root = useTemplateRef<HTMLElement>('root');
const button = useTemplateRef<HTMLButtonElement>('button');
const { close, open } = usePopover(root, button);

const profile = computed(() => user.value?.defaultProfile ?? null);
const name = computed(() => profile.value?.name ?? user.value?.displayName);
const icon = computed(() => face(profile.value?.oshiId).icon);
const others = computed(() => (user.value?.gameProfiles.count ?? 0) - 1);
const full = computed(
  () =>
    !!user.value &&
    user.value.gameProfiles.count >= user.value.gameProfiles.limit,
);

/** The login page, which comes back to this one. */
const login = computed(() => ({
  path: path('/login'),
  query: /\/login\/?$/.test(route.path)
    ? route.query
    : { return_to: route.fullPath },
}));

function bind() {
  close();
  bindRequest.value = {};
  void navigateTo(path('/account'));
}
function settings() {
  close();
  settingsOpen.value = true;
}
const leaving = ref(false);
async function signOut() {
  leaving.value = true;
  try {
    await logout();
  } catch {
    // A session that had already ended is what was asked for.
    if (user.value) {
      toast(a('toast.logoutFailed'), { failed: true });
      leaving.value = false;
      return;
    }
  }
  close();
  if (route.path === path('/account')) await navigateTo(path('/'));
  clear();
  leaving.value = false;
  toast(a('toast.loggedOut'));
}
// The panel the menu opened closes on Escape: the focus goes back here.
watch(settingsOpen, (now, before) => {
  if (before && !now && document.activeElement === document.body)
    button.value?.focus();
});
</script>

<template>
  <div v-if="user" ref="root" class="site-account">
    <button
      ref="button"
      type="button"
      class="site-account__button"
      :aria-expanded="open"
      :aria-label="a('header.account', { name: name ?? '' })"
      @click="open = !open"
    >
      <AccountAvatar :icon="icon" :size="32" />
      <span class="site-account__name">{{ name }}</span>
      <ChevronDown
        :size="14"
        aria-hidden="true"
        class="site-account__chevron"
      />
    </button>
    <div v-if="open" class="account-menu">
      <div class="account-menu__head">
        <AccountAvatar :icon="icon" :size="40" />
        <div>
          <b>{{ name }}</b>
          <span>{{
            profile
              ? facts(
                  a('game.level', { level: profile.level }),
                  others > 0 ? a('header.others', { n: others }) : null,
                )
              : a('header.unbound')
          }}</span>
        </div>
      </div>
      <NuxtLink :to="path('/account')" @click="close()">
        <UserRound :size="16" aria-hidden="true" />{{ a('account.title') }}
      </NuxtLink>
      <button type="button" :disabled="full" @click="bind">
        <Link2 :size="16" aria-hidden="true" />{{
          a(profile ? 'header.bindNew' : 'header.bind')
        }}
      </button>
      <button type="button" class="account-menu__settings" @click="settings">
        <SlidersVertical :size="16" aria-hidden="true" />{{ s('button.label') }}
      </button>
      <button type="button" :disabled="leaving" @click="signOut">
        <LogOut :size="16" aria-hidden="true" />{{ a('header.logout') }}
      </button>
    </div>
  </div>
  <!-- Hidden, but keeping its room, while a signed-in browser finds out who
       it is (accountHintScript). -->
  <NuxtLink
    v-else
    :to="login"
    rel="nofollow"
    class="site-login"
    :class="{ 'site-login--unknown': status === 'unknown' }"
    >{{ a('header.login') }}</NuxtLink
  >
</template>

<style scoped>
.site-login {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  padding: 0 14px;
  border-radius: 999px;
  background: var(--action);
  color: var(--on-action);
  font-size: 14px;
  font-weight: 700;
  line-height: 20px;
  text-decoration: none;
  white-space: nowrap;
}
.site-login:focus-visible,
.site-account__button:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
:global(html[data-account] .site-login--unknown) {
  visibility: hidden;
}
@media (hover: hover) {
  .site-login:hover {
    background: var(--action-hover);
  }
  .site-account__button:hover {
    border-color: var(--action);
    background: var(--brand-subtle);
  }
}
.site-account {
  flex: none;
  position: relative;
  display: flex;
}
.site-account__button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 12px 0 5px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.site-account__button[aria-expanded='true'] {
  border-color: var(--action);
  background: var(--brand-subtle);
}
.site-account__name {
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.site-account__chevron {
  flex: none;
}
.account-menu {
  position: absolute;
  right: 0;
  top: calc(100% + 10px);
  z-index: 30;
  width: 260px;
  display: flex;
  flex-direction: column;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-2);
}
.account-menu__head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
  padding: 12px 12px 14px;
  border-bottom: 1px solid var(--border);
}
.account-menu__head > div {
  min-width: 0;
  display: flex;
  flex-direction: column;
  font-size: 12px;
  line-height: 20px;
  color: var(--text-muted);
}
.account-menu__head b {
  font-size: 15px;
  line-height: 24px;
  color: var(--text);
  overflow-wrap: anywhere;
}
.account-menu > :is(a, button) {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 14px;
  text-align: start;
  text-decoration: none;
  cursor: pointer;
}
.account-menu > button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.account-menu > :is(a, button):focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
}
@media (hover: hover) {
  .account-menu > :is(a, button):not(:disabled):hover {
    background: var(--brand-subtle);
  }
}
.account-menu > .account-menu__settings {
  display: none;
}
/* Narrower headers have room for the picture only. */
@media (max-width: 1119px) {
  .site-account__name,
  .site-account__chevron {
    display: none;
  }
  .site-account__button {
    padding: 0 5px;
  }
}
@media (max-width: 767px) {
  .site-login {
    padding: 0 12px;
  }
  .account-menu > .account-menu__settings {
    display: flex;
  }
}
</style>
