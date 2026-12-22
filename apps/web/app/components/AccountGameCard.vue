<script setup lang="ts">
import { Clock, RefreshCw, WifiOff } from '@lucide/vue';

import type {
  DefaultResponse,
  GameProfile,
  ProfileResponse,
} from '~/utils/account-types';

import { accountError, clockTime, timeAgo } from '~/utils/account';
import { siteLanguageTags } from '~/utils/locales';

/**
 * A linked game account (P6Account 3): who it is, how fresh its data is,
 * and syncing, unlinking and making it the default (P6AuthStates 6).
 */
const { available, now, profile } = defineProps<{
  /** Whether the game can be reached. */
  available: boolean;
  now: number;
  profile: GameProfile;
}>();
const emit = defineEmits<{
  defaulted: [linkId: null | string];
  synced: [profile: GameProfile];
  unavailable: [];
  unlink: [];
}>();
const { call } = useAccount();
const { a, facts } = useAccountText();
const { site } = useSite();
const face = useMemberFaces();
const oshi = computed(() => face(profile.oshiId));

const syncing = ref(false);
const failure = ref<'busy' | 'default' | 'failed' | null>(null);
/** The limit a refused sync named, until the list is read again. */
const limited = ref<null | string>(null);
const availableAt = computed(() => {
  const time = limited.value ?? profile.syncAvailableAt;
  return time && Date.parse(time) > now ? time : null;
});
const notice = computed(() => {
  if (!available) return 'unavailable';
  if (syncing.value) return null;
  return failure.value ?? (profile.syncFailed ? 'failed' : null);
});
const line = computed(() => {
  const ago = timeAgo(profile.syncedAt, now, siteLanguageTags[site.value]);
  return facts(
    a('sync.last', { time: ago ?? a('sync.justNow') }),
    availableAt.value
      ? a('sync.available', { time: clockTime(availableAt.value, now) })
      : profile.refreshing && available && !notice.value
        ? a('sync.auto')
        : null,
  );
});

async function sync() {
  syncing.value = true;
  failure.value = null;
  try {
    const { profile: fresh } = await call<ProfileResponse>(
      `/v1/me/game-profiles/${profile.linkId}/sync`,
      { method: 'POST' },
    );
    limited.value = null;
    emit('synced', fresh);
  } catch (error) {
    const { code, retryAt } = accountError(error);
    if (code === 'sync_limit' && retryAt) limited.value = retryAt;
    else if (code === 'game_unavailable') emit('unavailable');
    else failure.value = code === 'game_busy' ? 'busy' : 'failed';
  } finally {
    syncing.value = false;
  }
}

const defaulting = ref(false);
async function makeDefault() {
  defaulting.value = true;
  failure.value = null;
  try {
    const { defaultLinkId } = await call<DefaultResponse>(
      '/v1/me/game-profiles/default',
      { body: { linkId: profile.linkId }, method: 'PUT' },
    );
    emit('defaulted', defaultLinkId);
  } catch {
    failure.value = 'default';
  } finally {
    defaulting.value = false;
  }
}
</script>

<template>
  <article
    class="game-card"
    :class="{ 'game-card--default': profile.isDefault }"
  >
    <div class="game-card__head">
      <AccountAvatar :icon="oshi.icon" :size="48" />
      <div class="game-card__name">
        <h3>{{ profile.name }}</h3>
        <span>{{
          facts(
            a('game.level', { level: profile.level }),
            oshi.name && a('game.oshi', { name: oshi.name }),
          )
        }}</span>
      </div>
      <span v-if="profile.isDefault" class="game-card__default">{{
        a('game.default')
      }}</span>
      <button
        v-else
        type="button"
        class="account-link game-card__make-default"
        :aria-label="a('game.setDefault.label', { name: profile.name })"
        :disabled="defaulting"
        @click="makeDefault"
      >
        {{ a('game.setDefault') }}
      </button>
    </div>
    <AccountNotice
      v-if="notice === 'unavailable'"
      tone="neutral"
      :icon="WifiOff"
      >{{ a('sync.unavailable') }}</AccountNotice
    >
    <AccountNotice v-else-if="notice === 'busy'" tone="warning" :icon="Clock">{{
      a('sync.busy')
    }}</AccountNotice>
    <AccountNotice v-else-if="notice" tone="danger">{{
      a(notice === 'default' ? 'game.setDefault.failed' : 'sync.failed')
    }}</AccountNotice>
    <span class="game-card__sync" role="status">
      <template v-if="syncing"
        ><RefreshCw class="game-card__spin" :size="14" aria-hidden="true" />{{
          a('sync.reading')
        }}</template
      >
      <template v-else>{{ line }}</template>
    </span>
    <div class="game-card__actions">
      <button
        type="button"
        class="hd-btn hd-btn--secondary account-button account-button--sm"
        :disabled="syncing || !available || availableAt !== null"
        @click="sync"
      >
        <RefreshCw aria-hidden="true" />{{
          syncing
            ? a('sync.loading')
            : notice === 'busy' || notice === 'failed'
              ? a('retry')
              : a('sync.now')
        }}
      </button>
      <button
        type="button"
        class="account-link account-link--danger"
        :disabled="syncing"
        @click="emit('unlink')"
      >
        {{ a('game.unbind') }}
      </button>
    </div>
  </article>
</template>

<style scoped>
.game-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
}
.game-card--default {
  /* A line of 1.5px without moving what is inside. */
  border-color: var(--action);
  box-shadow: 0 0 0 0.5px var(--action);
}
.game-card__head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.game-card__name {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.game-card__name h3 {
  margin: 0;
  font-size: 18px;
  line-height: 26px;
  color: var(--text);
  overflow-wrap: anywhere;
}
.game-card__default {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border-radius: 999px;
  background: var(--action);
  color: var(--on-action);
  font-size: 12px;
  font-weight: 700;
}
.game-card__make-default {
  flex: none;
  font-size: 13px;
}
.game-card__sync {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.game-card__spin {
  animation: game-card-spin 1.2s linear infinite;
}
@keyframes game-card-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .game-card__spin {
    animation: none;
  }
}
.game-card__actions {
  display: flex;
  align-items: center;
  gap: 16px;
}
/* Cards of one row end on the same line, whatever notice one shows. */
.game-card__actions {
  margin-top: auto;
}
</style>
