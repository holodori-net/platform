<script setup lang="ts">
import { Check, Copy, ExternalLink } from '@lucide/vue';

import {
  type AppBrowser,
  appBrowser,
  browserUrl,
  lineParameter,
  returnPath,
} from '~/utils/account';

/**
 * Signing in (P6Login): one button that goes to Google and back. Inside an
 * app's own browser, which Google refuses, the page opens itself in the
 * phone's browser instead (P6AuthStates 5).
 */
const route = useRoute();
const router = useRouter();
const { path } = useSite();
const { a } = useAccountText();
const { base, refresh, status } = useAccount();
const config = useRuntimeConfig();
useShareMeta(() => ({ noindex: true, title: a('login.title') }));

const returnTo = computed(() =>
  returnPath(route.query.return_to, config.public.siteUrl),
);
const failed = computed(() => typeof route.query.error === 'string');

/** Google's page, by way of the account service. */
const googleUrl = computed(
  () =>
    `${base}/auth/google/start?return_to=${encodeURIComponent(returnTo.value ?? path('/'))}`,
);
const leaving = ref(false);
function leave(event: MouseEvent) {
  if (leaving.value) event.preventDefault();
  else if (!event.ctrlKey && !event.metaKey && !event.shiftKey)
    leaving.value = true;
}
/** Back from Google's page, the browser may show this one as it was left. */
function onPageShow(event: PageTransitionEvent) {
  if (event.persisted) leaving.value = false;
}

// --- Inside an app ---
const app = ref<AppBrowser | null>(null);
/** This page's address in a browser, without the notice of a failure. */
const address = ref('');
const opener = computed(() =>
  app.value ? browserUrl(address.value, app.value, navigator.userAgent) : null,
);
const { copied, copy } = useCopied();
const jumpedKey = 'hd_line_jump';
/** LINE opens the browser by itself: once, whatever comes of it. */
function jump() {
  if (route.query[lineParameter] !== undefined) return;
  try {
    if (sessionStorage.getItem(jumpedKey)) return;
    sessionStorage.setItem(jumpedKey, '1');
  } catch {
    return;
  }
  if (opener.value) location.href = opener.value;
}

onMounted(async () => {
  window.addEventListener('pageshow', onPageShow);
  const url = new URL(location.href);
  url.searchParams.delete('error');
  url.searchParams.delete(lineParameter);
  url.hash = '';
  address.value = url.href;
  app.value = appBrowser(navigator.userAgent);
  if (app.value === 'line') jump();
  else if (route.query[lineParameter] !== undefined) {
    // Arrived from LINE: the parameter has done its work.
    const { [lineParameter]: _, ...query } = route.query;
    void router.replace({ query });
  }
  await refresh();
});
onBeforeUnmount(() => window.removeEventListener('pageshow', onPageShow));

// Someone signed in has nothing to do here.
watch(
  status,
  (now) => {
    if (import.meta.client && now === 'in')
      void navigateTo(returnTo.value ?? path('/account'), { replace: true });
  },
  { immediate: true },
);

/** The sentence about the legal pages, cut where its two links stand. */
const legal = computed(() =>
  a('login.legal')
    .split(/(\{terms\}|\{privacy\})/)
    .map((part) =>
      part === '{terms}'
        ? { text: a('login.legal.terms'), to: path('/terms') }
        : part === '{privacy}'
          ? { text: a('login.legal.privacy'), to: path('/privacy') }
          : { text: part, to: null },
    ),
);
</script>

<template>
  <div class="page-stack">
    <section class="login-card">
      <header>
        <h1>{{ a('login.title') }}</h1>
        <p>{{ a('login.lead') }}</p>
      </header>

      <template v-if="app">
        <AccountNotice tone="warning" role="note">{{
          a('login.app')
        }}</AccountNotice>
        <a
          v-if="opener"
          :href="opener"
          class="hd-btn hd-btn--primary account-button login-card__main"
        >
          <ExternalLink aria-hidden="true" />{{ a('login.app.open') }}
        </a>
        <p class="login-card__help">{{ a('login.app.help') }}</p>
        <span class="login-card__address">{{
          address.replace(/^https?:\/\//, '')
        }}</span>
        <button
          type="button"
          class="hd-btn hd-btn--secondary account-button login-card__copy"
          :class="{ 'login-card__copy--done': copied }"
          @click="copy(address)"
        >
          <Check v-if="copied" aria-hidden="true" /><Copy
            v-else
            aria-hidden="true"
          /><span aria-live="polite">{{
            a(copied ? 'login.app.copied' : 'login.app.copy')
          }}</span>
        </button>
        <ul>
          <li>{{ a('login.browse') }}</li>
        </ul>
      </template>

      <template v-else>
        <AccountNotice v-if="failed && !leaving" tone="warning">{{
          a('login.error.failed')
        }}</AccountNotice>
        <a
          :href="googleUrl"
          class="hd-btn hd-btn--secondary account-button login-card__main"
          :class="{ 'login-card__main--leaving': leaving }"
          :aria-disabled="leaving || undefined"
          @click="leave"
        >
          <template v-if="leaving">{{ a('login.google.loading') }}</template>
          <template v-else><GoogleIcon />{{ a('login.google') }}</template>
        </a>
        <ul>
          <li>{{ a('login.purpose') }}</li>
          <li>{{ a('login.browse') }}</li>
        </ul>
        <p class="login-card__legal">
          <template v-for="(part, index) in legal" :key="index"
            ><NuxtLink v-if="part.to" :to="part.to">{{ part.text }}</NuxtLink
            ><template v-else>{{ part.text }}</template></template
          >
        </p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.login-card {
  width: 100%;
  max-width: 440px;
  margin: 40px auto 0;
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 28px;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
}
.login-card header {
  text-align: center;
}
.login-card h1 {
  margin: 0;
  font-size: 24px;
  line-height: 32px;
}
.login-card p,
.login-card ul {
  margin: 0;
}
.login-card header p {
  margin-top: 6px;
  font-size: 14px;
  line-height: 22px;
  color: var(--text-muted);
}
.login-card__main {
  min-height: 52px;
  gap: 10px;
  border-radius: 12px;
  font-size: 16px;
}
.login-card__main :deep(svg) {
  width: 18px;
  height: 18px;
}
.login-card__main--leaving {
  color: var(--text-muted);
  cursor: default;
}
.login-card ul {
  padding-left: 18px;
  font-size: 13px;
  line-height: 22px;
  color: var(--text-muted);
}
.login-card .login-card__legal {
  font-size: 12px;
  line-height: 20px;
  text-align: center;
  color: var(--text-muted);
}
.login-card__help {
  font-size: 13px;
  line-height: 22px;
  color: var(--text-muted);
}
.login-card__address {
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--surface-sunken);
  font-size: 14px;
  line-height: 20px;
  overflow-wrap: anywhere;
  user-select: all;
}
.login-card__copy {
  min-height: 44px;
}
.login-card__copy--done {
  color: var(--success);
}
@media (max-width: 640px) {
  .login-card {
    margin-top: 8px;
    padding: 14px;
  }
}
</style>
