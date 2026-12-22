<script setup lang="ts">
import { Check, Clock, Copy, Link2, RefreshCw, WifiOff } from '@lucide/vue';

import type { BindRequest } from '~/composables/useBindRequest';
import type {
  GamePlayer,
  GameProfile,
  LookupResponse,
  PendingBinding,
  ProfileResponse,
} from '~/utils/account-types';

import {
  type AccountError,
  accountError,
  clockTime,
  isPlayerId,
  normalizePlayerId,
  timeLeft,
} from '~/utils/account';

/**
 * Links a game account in four steps (P6AuthStates 2, 3): its player ID, a
 * look at who that is, a code put into the in-game status, done. Closed
 * after the third step began, the link waits on the account page.
 */
const { limit, request, room } = defineProps<{
  /** How many game accounts one site account holds. */
  limit: number;
  request: BindRequest;
  /** How many more game accounts fit, counting the one being linked. */
  room: number;
}>();
const emit = defineEmits<{
  close: [];
  linked: [profile: GameProfile];
  pending: [pending: PendingBinding];
}>();
const { call } = useAccount();
const { a, facts } = useAccountText();
const face = useMemberFaces();
const { now, tick } = useClock(1000);
const { copied, copy } = useCopied();

const step = ref<1 | 2 | 3 | 4>(request.pending ? 3 : 1);
const id = ref(request.pending?.playerId ?? request.playerId ?? '');
const player = ref<null | (Omit<GamePlayer, 'status'> & { status?: string })>(
  request.pending ?? null,
);
const boundElsewhere = ref(false);
const code = ref<null | PendingBinding>(request.pending ?? null);
const linked = ref<GameProfile | null>(null);
const busy = ref(false);
/** Under the ID field: what is wrong with what was typed. */
const idError = ref<null | string>(null);
/** What the last call answered instead of a result. */
const problem = ref<AccountError | null>(null);
/** When looking up and checking work again after too many tries. */
const lookupLimit = ref<null | string>(null);
const verifyLimit = ref<null | string>(null);

const passed = (time: null | string) =>
  time === null || Date.parse(time) <= now.value;
const lookupBlocked = computed(() => !passed(lookupLimit.value));
const verifyBlocked = computed(() => !passed(verifyLimit.value));
const expired = computed(
  () => code.value !== null && passed(code.value.expiresAt),
);
const playerFace = computed(() => face(player.value?.oshiId));
const linkedFace = computed(() => face(linked.value?.oshiId));

const steps = computed(() =>
  ([1, 2, 3, 4] as const).map((number) => ({
    done: number < step.value,
    label: a(`bind.step${number}`),
    number,
  })),
);

// Each step starts at its first field, or at its content for screen readers.
const content = useTemplateRef<HTMLElement>('content');
const field = useTemplateRef<HTMLInputElement>('field');
async function go(to: 1 | 2 | 3 | 4) {
  step.value = to;
  problem.value = null;
  await nextTick();
  if (to === 1) field.value?.focus();
  else content.value?.focus();
}
onMounted(() => {
  if (step.value === 1) field.value?.focus();
});

/** Runs one call of the dialog; an answer that is an error is shown. */
async function run(work: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  problem.value = null;
  try {
    await work();
  } catch (error) {
    // The clock of the page is up to a second old.
    tick();
    const found = accountError(error);
    if (found.code === 'invalid_player_id')
      idError.value = a('bind.id.invalid');
    else if (found.code === 'player_not_found' && step.value === 1)
      idError.value = a('bind.id.notFound');
    else if (found.code === 'too_many_attempts' && found.retryAt) {
      if (step.value === 1) lookupLimit.value = found.retryAt;
      else verifyLimit.value = found.retryAt;
    } else if (found.code === 'code_expired' && code.value)
      code.value = { ...code.value, expiresAt: new Date(0).toISOString() };
    else problem.value = found;
  } finally {
    busy.value = false;
  }
}

function lookup() {
  id.value = normalizePlayerId(id.value);
  idError.value = isPlayerId(id.value) ? null : a('bind.id.invalid');
  if (idError.value || lookupBlocked.value) {
    field.value?.focus();
    return;
  }
  return run(async () => {
    const found = await call<LookupResponse>('/v1/me/game-profiles/lookup', {
      body: { playerId: id.value },
      method: 'POST',
    });
    if (found.boundTo === 'self') {
      idError.value = a('bind.boundSelf');
      return;
    }
    player.value = found.player;
    boundElsewhere.value = found.boundTo === 'other';
    await go(2);
  });
}
function requestCode() {
  return run(async () => {
    const pending = await call<PendingBinding>('/v1/me/game-profiles/code', {
      body: { playerId: id.value },
      method: 'POST',
    });
    code.value = pending;
    emit('pending', pending);
    await go(3);
  });
}
function verify() {
  if (expired.value || verifyBlocked.value) return;
  return run(async () => {
    const { profile } = await call<ProfileResponse>(
      '/v1/me/game-profiles/verify',
      { body: { playerId: id.value }, method: 'POST' },
    );
    linked.value = profile;
    emit('linked', profile);
    await go(4);
  });
}
function another() {
  id.value = '';
  player.value = null;
  code.value = null;
  linked.value = null;
  boundElsewhere.value = false;
  void go(1);
}
function submit() {
  if (step.value === 1) void lookup();
  else if (step.value === 2) void requestCode();
  else if (step.value === 3) void verify();
  else emit('close');
}
</script>

<template>
  <AccountDialog
    wide
    :title="a('bind.title')"
    @close="emit('close')"
    @submit="submit"
  >
    <p v-if="step === 1" class="bind-text">{{ a('bind.intro') }}</p>
    <ol class="bind-steps" :aria-label="a('bind.steps')">
      <li
        v-for="entry in steps"
        :key="entry.number"
        :class="{ 'bind-steps__done': entry.done }"
        :aria-current="entry.number === step ? 'step' : undefined"
      >
        <span class="bind-steps__mark" aria-hidden="true">
          <Check v-if="entry.done" :size="14" />
          <template v-else>{{ entry.number }}</template>
        </span>
        {{ entry.label }}
      </li>
    </ol>

    <div ref="content" class="bind-content" tabindex="-1">
      <template v-if="step === 1">
        <div class="bind-field">
          <label for="bind-player-id"
            >{{ a('bind.id.label')
            }}<span class="hd-brand-text" aria-hidden="true">＊</span></label
          >
          <input
            id="bind-player-id"
            ref="field"
            v-model="id"
            type="text"
            required
            autocomplete="off"
            autocapitalize="characters"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="search"
            :placeholder="a('bind.id.placeholder')"
            :aria-invalid="idError !== null"
            :aria-describedby="
              idError ? 'bind-id-error bind-id-hint' : 'bind-id-hint'
            "
            @input="idError = null"
          />
          <span
            v-if="idError"
            id="bind-id-error"
            class="bind-field__error"
            role="alert"
            >{{ idError }}</span
          >
          <span id="bind-id-hint" class="bind-field__hint">{{
            a('bind.id.hint')
          }}</span>
        </div>
        <p v-if="lookupBlocked" class="bind-line" role="status">
          <Clock :size="14" aria-hidden="true" />{{
            a('bind.lookup.limit', { time: clockTime(lookupLimit!, now) })
          }}
        </p>
      </template>

      <template v-else-if="step === 2 && player">
        <div class="bind-player">
          <AccountAvatar :icon="playerFace.icon" :size="56" />
          <div>
            <b>{{ player.name }}</b>
            <span>{{
              facts(
                a('game.level', { level: player.level }),
                playerFace.name && a('game.oshi', { name: playerFace.name }),
              )
            }}</span>
            <span v-if="player.status">{{
              a('bind.confirm.status', { status: player.status })
            }}</span>
          </div>
        </div>
        <AccountNotice v-if="boundElsewhere" tone="warning" :icon="Link2">{{
          a('bind.boundOther')
        }}</AccountNotice>
        <p class="bind-text">{{ a('bind.confirm.question') }}</p>
      </template>

      <template v-else-if="step === 3 && code">
        <div class="bind-code">
          <b :aria-label="`${a('bind.code.label')} ${code.code}`">{{
            code.code
          }}</b>
          <button
            type="button"
            class="hd-btn hd-btn--secondary account-button account-button--sm"
            @click="copy(code.code)"
          >
            <Check v-if="copied" aria-hidden="true" /><Copy
              v-else
              aria-hidden="true"
            /><span aria-live="polite">{{
              a(copied ? 'bind.code.copied' : 'bind.code.copy')
            }}</span>
          </button>
        </div>
        <ol class="bind-how">
          <li>{{ a('bind.code.step1') }}</li>
          <li>{{ a('bind.code.step2') }}</li>
          <li>{{ a('bind.code.step3') }}</li>
        </ol>
        <AccountNotice v-if="expired" tone="neutral" :icon="RefreshCw">
          {{ a('bind.expired') }}
          <template #action>
            <button
              type="button"
              class="hd-btn hd-btn--secondary account-button account-button--sm"
              :disabled="busy"
              @click="requestCode"
            >
              {{ a('bind.expired.renew') }}
            </button>
          </template>
        </AccountNotice>
        <p v-else class="bind-line">
          <Clock :size="14" aria-hidden="true" />{{
            a('bind.code.time', { time: timeLeft(code.expiresAt, now) })
          }}
        </p>
        <p v-if="verifyBlocked" class="bind-line" role="status">
          <Clock :size="14" aria-hidden="true" />{{
            a('bind.verify.limit', { time: clockTime(verifyLimit!, now) })
          }}
        </p>
      </template>

      <div v-else-if="linked" class="bind-done">
        <AccountAvatar :icon="linkedFace.icon" :size="64" />
        <b>{{ a('bind.done.title', { name: linked.name }) }}</b>
        <span
          ><template v-if="linked.isDefault"
            >{{ a('bind.done.default') }}<br /></template
          >{{ a('bind.done.revert') }}</span
        >
      </div>

      <AccountNotice
        v-if="problem?.code === 'code_not_in_status'"
        tone="warning"
        >{{
          problem.status
            ? a('bind.notInStatus', { status: problem.status })
            : a('bind.notInStatus.empty')
        }}</AccountNotice
      >
      <AccountNotice
        v-else-if="problem?.code === 'game_unavailable'"
        tone="neutral"
        :icon="WifiOff"
        >{{ a('bind.unavailable') }}</AccountNotice
      >
      <AccountNotice
        v-else-if="problem?.code === 'game_busy'"
        tone="warning"
        :icon="Clock"
        >{{ a('bind.busy') }}</AccountNotice
      >
      <AccountNotice
        v-else-if="problem?.code === 'link_limit'"
        tone="warning"
        >{{ a('game.full', { n: limit }) }}</AccountNotice
      >
      <AccountNotice v-else-if="problem" tone="danger">{{
        a('bind.failed')
      }}</AccountNotice>
    </div>

    <template #actions>
      <template v-if="step === 1">
        <button
          type="button"
          class="hd-btn hd-btn--secondary account-button"
          @click="emit('close')"
        >
          {{ a('bind.cancel') }}
        </button>
        <button
          type="submit"
          class="hd-btn hd-btn--primary account-button"
          :disabled="busy || lookupBlocked"
        >
          {{ a(busy ? 'bind.lookup.loading' : 'bind.lookup') }}
        </button>
      </template>
      <template v-else-if="step === 2">
        <button
          type="button"
          class="hd-btn hd-btn--secondary account-button"
          :disabled="busy"
          @click="go(1)"
        >
          {{ a('bind.confirm.no') }}
        </button>
        <button
          type="submit"
          class="hd-btn hd-btn--primary account-button"
          :disabled="busy"
        >
          {{ a('bind.confirm') }}
        </button>
      </template>
      <template v-else-if="step === 3">
        <button
          type="button"
          class="hd-btn hd-btn--secondary account-button"
          :disabled="busy"
          @click="go(2)"
        >
          {{ a('bind.back') }}
        </button>
        <button
          type="submit"
          class="hd-btn hd-btn--primary account-button"
          :disabled="busy || expired || verifyBlocked"
        >
          {{ a(busy ? 'bind.checking' : 'bind.check') }}
        </button>
      </template>
      <template v-else>
        <button
          v-if="room > 0"
          type="button"
          class="hd-btn hd-btn--secondary account-button"
          @click="another"
        >
          {{ a('bind.done.another') }}
        </button>
        <button type="submit" class="hd-btn hd-btn--primary account-button">
          {{ a('bind.done') }}
        </button>
      </template>
    </template>
  </AccountDialog>
</template>

<style scoped>
.bind-text {
  margin: 0;
}
.bind-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.bind-content:focus {
  outline: none;
}
.bind-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 22px;
  color: var(--text-muted);
}
.bind-steps li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}
.bind-steps li:not(:last-child)::after {
  content: '';
  width: 12px;
  height: 1px;
  background: var(--border);
}
.bind-steps__done {
  color: var(--text);
}
.bind-steps li[aria-current] {
  color: var(--text-brand);
  font-weight: 700;
}
.bind-steps__mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: 12px;
}
.bind-steps__done .bind-steps__mark,
.bind-steps li[aria-current] .bind-steps__mark {
  border-color: transparent;
  background: var(--action);
  color: var(--on-action);
}
.bind-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bind-field label {
  font-weight: 700;
}
.bind-field input {
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--border-control);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 20px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.bind-field input::placeholder {
  color: var(--text-muted);
  text-transform: none;
  opacity: 1;
}
.bind-field input:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}
.bind-field input[aria-invalid='true'] {
  border-color: var(--danger);
  box-shadow: 0 0 0 1px var(--danger);
}
.bind-field__error {
  font-size: 13px;
  line-height: 20px;
  color: var(--danger);
}
.bind-field__hint {
  font-size: 12px;
  line-height: 18px;
  color: var(--text-muted);
}
.bind-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.bind-line svg {
  flex: none;
  margin-top: 3px;
}
.bind-player {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 14px;
  background: var(--surface-sunken);
}
.bind-player > div {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
.bind-player b {
  font-size: 20px;
  line-height: 26px;
  color: var(--text);
}
.bind-player :deep(.account-avatar) {
  background: var(--surface);
}
.bind-code {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border: 1.5px solid var(--action);
  border-radius: 14px;
  background: var(--brand-subtle);
}
.bind-code b {
  min-width: 0;
  font-size: 32px;
  line-height: 40px;
  letter-spacing: 0.08em;
  overflow-wrap: anywhere;
  user-select: all;
}
.bind-code button {
  flex: none;
}
.bind-how {
  margin: 0;
  padding-left: 20px;
}
.bind-done {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  text-align: center;
  line-height: 22px;
  color: var(--text-muted);
}
.bind-done b {
  font-size: 20px;
  line-height: 28px;
  color: var(--success);
  overflow-wrap: anywhere;
}
/* The code stays on one line beside its button. */
@media (max-width: 560px) {
  .bind-code b {
    font-size: 5.4vw;
    letter-spacing: 0.02em;
  }
}
</style>
