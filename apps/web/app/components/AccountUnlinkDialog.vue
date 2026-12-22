<script setup lang="ts">
import type { DefaultResponse, GameProfile } from '~/utils/account-types';

/** Unlinks a game account from the site account (P6AuthStates 10). */
const { next, profile } = defineProps<{
  /** The one that becomes the default, when this one was. */
  next: GameProfile | null;
  profile: GameProfile;
}>();
const emit = defineEmits<{ close: []; unlinked: [] }>();
const { call } = useAccount();
const { a } = useAccountText();
const unlinking = ref(false);
const failed = ref(false);
async function submit() {
  if (unlinking.value) return;
  unlinking.value = true;
  failed.value = false;
  try {
    await call<DefaultResponse>(`/v1/me/game-profiles/${profile.linkId}`, {
      method: 'DELETE',
    });
    emit('unlinked');
  } catch {
    failed.value = true;
    unlinking.value = false;
  }
}
</script>

<template>
  <AccountDialog
    :title="a('unbind.title', { name: profile.name })"
    :locked="unlinking"
    @close="emit('close')"
    @submit="submit"
  >
    <div class="unlink-text">
      <AccountNotice v-if="failed" tone="danger">{{
        a('unbind.failed')
      }}</AccountNotice>
      <p>
        {{ a('unbind.body', { name: profile.name })
        }}<template v-if="next">
          {{ a('unbind.next', { name: next.name }) }}</template
        >
      </p>
      <p class="hd-muted">{{ a('unbind.game') }}</p>
    </div>
    <template #actions>
      <button
        type="button"
        class="hd-btn hd-btn--secondary account-button"
        :disabled="unlinking"
        @click="emit('close')"
      >
        {{ a('unbind.cancel') }}
      </button>
      <button
        type="submit"
        class="hd-btn account-button account-button--solid-danger"
        :disabled="unlinking"
      >
        {{ a(unlinking ? 'unbind.loading' : 'unbind.confirm') }}
      </button>
    </template>
  </AccountDialog>
</template>

<style scoped>
.unlink-text {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.unlink-text p {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
