<script setup lang="ts">
import { ArrowDownToLine, Link2, Plus, RotateCcw } from '@lucide/vue';

import type {
  GameProfile,
  GameProfilesResponse,
  PendingBinding,
} from '~/utils/account-types';

import { accountError, clockTime } from '~/utils/account';

/**
 * The visitor's account (P6Account): linked game data, the ways to sign in,
 * and downloading or deleting it all. The server renders the frame only;
 * everything about the account loads in the browser.
 */
const route = useRoute();
const router = useRouter();
const { path } = useSite();
const { a } = useAccountText();
const { call, clear, refresh, status, user } = useAccount();
const { show: toast } = useToast();
useShareMeta(() => ({ noindex: true, title: a('account.title') }));

const sections = computed(() => [
  { id: 'game', title: a('game.title') },
  { id: 'login', title: a('methods.title') },
  { id: 'data', title: a('data.title') },
]);
const current = useCurrentSection(() => ['game', 'login', 'data']);
const { now } = useClock(10_000);

// --- Who is signed in ---
const userFailed = ref(false);
/** Whether the account service has said who is signed in. */
const asked = ref(false);
async function loadUser() {
  userFailed.value = false;
  const answered = await refresh();
  userFailed.value = !answered && !user.value;
  asked.value = answered;
}
const userWait = useLoading(() => !user.value && !userFailed.value);
const methodsFailed = computed(
  () => !user.value && (userFailed.value || userWait.view.value.timedOut),
);

// --- Linked game data ---
const game = ref<GameProfilesResponse | null>(null);
const gameError = ref(false);
async function readGame() {
  game.value = await call<GameProfilesResponse>('/v1/me/game-profiles');
}
async function loadGame() {
  gameError.value = false;
  try {
    await readGame();
  } catch (error) {
    gameError.value = accountError(error).code !== 'unauthorized';
  }
}
/** Reads the list and the header's account again; a failure changes nothing. */
function reread() {
  void refresh();
  readGame().catch(() => {});
}
const gameWait = useLoading(() => !game.value && !gameError.value);
const gameFailed = computed(
  () => !game.value && (gameError.value || gameWait.view.value.timedOut),
);
/** Nothing loaded: one message for the page instead of one per section. */
const allFailed = computed(() => gameFailed.value && methodsFailed.value);

function loadAll() {
  void userWait.retry(loadUser);
  void gameWait.retry(loadGame);
}

// Another tab may have signed in with another account: none of the first
// one's data stays.
watch(
  () => user.value?.id,
  (id, before) => {
    if (!before || id === before) return;
    game.value = null;
    unlinking.value = null;
    deleting.value = false;
    bindRequest.value = null;
    if (id) void gameWait.retry(loadGame);
  },
);

const profiles = computed(() => game.value?.profiles ?? []);
/** Links that wait for their code, as long as it is valid. */
const pending = computed(() =>
  (game.value?.pending ?? []).filter(
    ({ expiresAt }) => Date.parse(expiresAt) > now.value,
  ),
);
const limit = computed(() => game.value?.limit ?? 5);
const full = computed(() => profiles.value.length >= limit.value);
const unbound = computed(
  () => profiles.value.length === 0 && pending.value.length === 0,
);

function replaceProfile(fresh: GameProfile) {
  if (!game.value) return;
  game.value.profiles = game.value.profiles.map((profile) =>
    profile.linkId === fresh.linkId ? fresh : profile,
  );
}
function onSynced(fresh: GameProfile) {
  replaceProfile(fresh);
  if (game.value) game.value.gameAvailable = true;
  toast(a('toast.synced'));
  void refresh();
}
function onUnavailable() {
  if (game.value) game.value.gameAvailable = false;
}
function onDefaulted(linkId: null | string) {
  if (!game.value) return;
  for (const profile of game.value.profiles)
    profile.isDefault = profile.linkId === linkId;
  void refresh();
}

// Old data is refreshed in the background: the list is read again until the
// new data is there.
const refreshing = computed(
  () =>
    game.value !== null &&
    (!game.value.gameAvailable ||
      profiles.value.some((profile) => profile.refreshing)),
);
let poll: ReturnType<typeof setInterval> | undefined;
watch(refreshing, (waiting) => {
  clearInterval(poll);
  if (waiting && import.meta.client)
    poll = setInterval(() => {
      if (document.visibilityState === 'visible') reread();
    }, 30_000);
});
onBeforeUnmount(() => clearInterval(poll));

// --- Linking ---
const bindRequest = useBindRequest();
function onPending(entry: PendingBinding) {
  if (!game.value) return;
  game.value.pending = [
    entry,
    ...game.value.pending.filter(({ playerId }) => playerId !== entry.playerId),
  ];
}
function onLinked(profile: GameProfile) {
  if (game.value) {
    game.value.pending = game.value.pending.filter(
      ({ playerId }) => playerId !== profile.playerId,
    );
    game.value.profiles = [
      ...game.value.profiles.filter(({ linkId }) => linkId !== profile.linkId),
      profile,
    ];
  }
  reread();
}
onBeforeUnmount(() => (bindRequest.value = null));

// --- Unlinking ---
const unlinking = ref<GameProfile | null>(null);
const nextDefault = computed(() =>
  unlinking.value?.isDefault
    ? // The list has the oldest link first, after the default.
      (profiles.value.find(
        ({ linkId }) => linkId !== unlinking.value?.linkId,
      ) ?? null)
    : null,
);
function onUnlinked() {
  const gone = unlinking.value;
  const next = nextDefault.value;
  unlinking.value = null;
  if (!gone || !game.value) return;
  game.value.profiles = game.value.profiles
    .filter(({ linkId }) => linkId !== gone.linkId)
    .map((profile) =>
      profile.linkId === next?.linkId
        ? { ...profile, isDefault: true }
        : profile,
    );
  toast(a('toast.unbound', { name: gone.name }));
  reread();
}

// --- Data and deletion ---
const exporting = ref(false);
const exportFailed = ref(false);
async function exportData() {
  exporting.value = true;
  exportFailed.value = false;
  try {
    const blob = await call<Blob>('/v1/me/export', {
      responseType: 'blob',
      timeout: 60_000,
    });
    const file = `holodori-net-user-${user.value?.id ?? ''}.json`;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file;
    link.click();
    // Safari reads the file after the click has returned.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    toast(a('toast.exported', { file }));
  } catch (error) {
    exportFailed.value = accountError(error).code !== 'unauthorized';
  } finally {
    exporting.value = false;
  }
}
const deleting = ref(false);
async function onDeleted() {
  await navigateTo(path('/'));
  clear();
  toast(a('toast.deleted'));
}

// --- Opening the page ---
/** Signed out, here or elsewhere: sign in, then come back. */
function leave() {
  void navigateTo(
    { path: path('/login'), query: { return_to: path('/account') } },
    { replace: true },
  );
}
onMounted(() => {
  if (route.query.bind !== undefined) {
    // The first sign-in goes straight on to linking.
    bindRequest.value ??= {};
    const { bind: _, ...query } = route.query;
    void router.replace({ hash: route.hash, query });
  }
  void loadUser();
  void loadGame();
});
watch(
  () => asked.value && status.value === 'out' && !deleting.value,
  (out) => {
    if (out) leave();
  },
);
/** The dialog waits for the list, which says how many more fit. */
const bindOpen = computed(
  () => bindRequest.value !== null && game.value !== null,
);
</script>

<template>
  <div class="page-stack">
    <div class="account-page">
      <h1>{{ a('account.title') }}</h1>
      <ErrorState v-if="allFailed" heading="h2" @retry="loadAll" />
      <div v-else class="account-page__columns">
        <nav class="account-toc" :aria-label="a('account.toc')">
          <a
            v-for="section in sections"
            :key="section.id"
            :href="`#${section.id}`"
            :aria-current="current === section.id ? 'location' : undefined"
            >{{ section.title }}</a
          >
        </nav>

        <div class="account-page__sections">
          <section id="game">
            <div class="account-page__bar">
              <h2>{{ a('game.title') }}</h2>
              <span
                v-if="profiles.length > 0"
                class="account-badge"
                role="img"
                :aria-label="a('game.count', { limit, n: profiles.length })"
                >{{ profiles.length }} / {{ limit }}</span
              >
              <button
                v-if="!gameFailed && !(game && unbound)"
                type="button"
                class="hd-btn hd-btn--primary account-button"
                :disabled="!game || full"
                @click="bindRequest = {}"
              >
                <Plus aria-hidden="true" />{{ a('game.bindNew') }}
              </button>
            </div>
            <p v-if="full" class="account-page__hint">
              {{ a('game.full', { n: limit }) }}
            </p>

            <div v-if="gameFailed" class="account-row" role="alert">
              <div class="account-row__text">
                <b>{{ a('game.error') }}</b>
              </div>
              <button
                type="button"
                class="hd-btn hd-btn--secondary account-button"
                @click="gameWait.retry(loadGame)"
              >
                <RotateCcw aria-hidden="true" />{{ a('retry') }}
              </button>
            </div>
            <LoadingState
              v-else-if="!game"
              :shown="gameWait.view.value.skeleton"
            >
              <div class="account-cards">
                <div v-for="n in 2" :key="n" class="account-sk-card">
                  <div>
                    <span class="sk account-sk-face" />
                    <span class="account-sk-lines">
                      <span class="sk" style="width: 96px; height: 18px" />
                      <span class="sk" style="width: 140px; height: 13px" />
                    </span>
                  </div>
                  <span class="sk" style="width: 170px; height: 12px" />
                  <span class="sk account-sk-button" />
                </div>
              </div>
            </LoadingState>
            <div v-else-if="unbound" class="account-unbound">
              <b>{{ a('game.unbound.title') }}</b>
              <p>{{ a('game.unbound.hint') }}</p>
              <button
                type="button"
                class="hd-btn hd-btn--primary account-button"
                @click="bindRequest = {}"
              >
                <Link2 aria-hidden="true" />{{ a('game.bind') }}
              </button>
            </div>
            <template v-else>
              <div
                v-for="entry in pending"
                :key="entry.playerId"
                class="account-row"
              >
                <Link2 :size="18" aria-hidden="true" />
                <div class="account-row__text">
                  <b
                    >{{ entry.name }}
                    <span class="account-badge">{{
                      a('game.pending')
                    }}</span></b
                  >
                  <span>{{
                    a('game.pending.until', {
                      id: entry.playerId,
                      time: clockTime(entry.expiresAt, now),
                    })
                  }}</span>
                </div>
                <button
                  type="button"
                  class="hd-btn hd-btn--primary account-button"
                  @click="bindRequest = { pending: entry }"
                >
                  {{ a('game.pending.continue') }}
                </button>
              </div>
              <div v-if="profiles.length > 0" class="account-cards">
                <AccountGameCard
                  v-for="profile in profiles"
                  :key="profile.linkId"
                  :profile="profile"
                  :available="game.gameAvailable"
                  :now="now"
                  @synced="onSynced"
                  @unavailable="onUnavailable"
                  @defaulted="onDefaulted"
                  @unlink="unlinking = profile"
                />
              </div>
            </template>
          </section>

          <section id="login">
            <h2>{{ a('methods.title') }}</h2>
            <div v-if="methodsFailed" class="account-row" role="alert">
              <div class="account-row__text">
                <b>{{ a('methods.error') }}</b>
              </div>
              <button
                type="button"
                class="hd-btn hd-btn--secondary account-button"
                @click="userWait.retry(loadUser)"
              >
                <RotateCcw aria-hidden="true" />{{ a('retry') }}
              </button>
            </div>
            <LoadingState
              v-else-if="!user"
              :shown="userWait.view.value.skeleton"
            >
              <div class="account-row">
                <span class="sk account-sk-mark" />
                <span class="account-sk-lines">
                  <span class="sk" style="width: 70px; height: 18px" />
                  <span class="sk" style="width: 220px; height: 13px" />
                </span>
              </div>
            </LoadingState>
            <div
              v-for="method in user?.loginMethods ?? []"
              v-else
              :key="method.provider"
              class="account-row"
            >
              <GoogleIcon />
              <div class="account-row__text">
                <b>Google</b>
                <span
                  ><SiteTime
                    date
                    :datetime="method.connectedAt"
                    :text="
                      a('methods.since', {
                        date: '{date}',
                        email: method.email,
                      })
                    "
                /></span>
              </div>
            </div>
          </section>

          <section id="data">
            <h2>{{ a('data.title') }}</h2>
            <div class="account-row">
              <div class="account-row__text">
                <b>{{ a('data.export.title') }}</b>
                <span>{{ a('data.export.hint') }}</span>
              </div>
              <button
                type="button"
                class="hd-btn hd-btn--secondary account-button account-row__export"
                :disabled="exporting || !user"
                @click="exportData"
              >
                <ArrowDownToLine aria-hidden="true" />{{
                  a(exporting ? 'data.export.loading' : 'data.export')
                }}
              </button>
              <AccountNotice
                v-if="exportFailed"
                tone="danger"
                class="account-row__notice"
                >{{ a('data.export.failed') }}</AccountNotice
              >
            </div>
            <div class="account-row">
              <div class="account-row__text">
                <b>{{ a('data.delete') }}</b>
                <span>{{ a('data.delete.hint') }}</span>
              </div>
              <button
                type="button"
                class="hd-btn hd-btn--danger account-button"
                :disabled="!user"
                @click="deleting = true"
              >
                {{ a('data.delete') }}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>

    <AccountBindDialog
      v-if="bindOpen && bindRequest"
      :request="bindRequest"
      :limit="limit"
      :room="limit - profiles.length"
      @close="bindRequest = null"
      @pending="onPending"
      @linked="onLinked"
    />
    <AccountUnlinkDialog
      v-if="unlinking"
      :profile="unlinking"
      :next="nextDefault"
      @close="unlinking = null"
      @unlinked="onUnlinked"
    />
    <AccountDeleteDialog
      v-if="deleting"
      @close="deleting = false"
      @deleted="onDeleted"
    />
  </div>
</template>

<style scoped>
.account-page {
  width: 100%;
  max-width: 1056px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 28px;
}
.account-page h1 {
  margin: 0;
  font-size: 28px;
  line-height: 38px;
}
.account-page__columns {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 48px;
  align-items: start;
}
.account-page__sections {
  display: flex;
  flex-direction: column;
  gap: 40px;
}
.account-page section {
  display: flex;
  flex-direction: column;
  gap: 14px;
  scroll-margin-top: 16px;
}
.account-page h2 {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
}
.account-page__bar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
}
.account-page__bar .account-button {
  margin-left: auto;
}
.account-page__hint {
  margin: 0;
  font-size: 14px;
  line-height: 22px;
  color: var(--text-muted);
}

.account-toc {
  position: sticky;
  top: 24px;
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--border);
}
.account-toc a {
  display: flex;
  align-items: center;
  min-height: 36px;
  /* The 2px mark covers the line, and the text stays where it is. */
  margin-left: -1px;
  padding: 0 16px;
  border-left: 2px solid transparent;
  color: var(--text-muted);
  text-decoration: none;
  font-size: 14px;
  line-height: 20px;
}
@media (hover: hover) {
  .account-toc a:hover {
    color: var(--text-brand);
  }
}
.account-toc a[aria-current] {
  border-left-color: var(--text-brand);
  color: var(--text-brand);
  font-weight: 700;
}
.account-toc a:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
  border-radius: 6px;
}

.account-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--surface-sunken);
  color: var(--text);
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.account-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.account-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 16px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
}
.account-row > svg {
  flex: none;
  color: var(--text-muted);
}
.account-row__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.account-row__text b {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  font-size: 16px;
  line-height: 24px;
  overflow-wrap: anywhere;
}
.account-row__text > span {
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
.account-row__export {
  min-height: 44px;
  font-weight: 500;
}
.account-row__notice {
  flex-basis: 100%;
}
.account-unbound {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 20px;
  border: 1px dashed var(--border-control);
  border-radius: 14px;
  background: var(--surface);
}
.account-unbound b {
  font-size: 16px;
  line-height: 24px;
}
.account-unbound p {
  margin: 2px 0 12px;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}

/* The skeleton: a card and a row the size of the real ones. */
.account-sk-card {
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
}
.account-sk-card > div {
  display: flex;
  align-items: center;
  gap: 12px;
}
.account-sk-face {
  flex: none;
  width: 48px;
  height: 48px;
  border-radius: 999px;
}
.account-sk-lines {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.account-sk-lines .sk {
  max-width: 100%;
}
.account-sk-button {
  width: 104px;
  height: 36px;
  border-radius: 10px;
}
.account-sk-mark {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 999px;
}

@media (max-width: 900px) {
  .account-page__columns {
    grid-template-columns: minmax(0, 1fr);
  }
  .account-toc {
    display: none;
  }
}
@media (max-width: 640px) {
  .account-page {
    gap: 16px;
  }
  .account-cards {
    grid-template-columns: minmax(0, 1fr);
  }
  .account-row > .account-button {
    flex-basis: 100%;
  }
}
</style>
