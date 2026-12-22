<script setup lang="ts">
/** Deletes the account for good (P6AuthStates 7). */
const emit = defineEmits<{ close: []; deleted: [] }>();
const { call } = useAccount();
const { a } = useAccountText();
const understood = ref(false);
const deleting = ref(false);
const failed = ref(false);
async function submit() {
  if (!understood.value || deleting.value) return;
  deleting.value = true;
  failed.value = false;
  try {
    await call('/v1/me', { method: 'DELETE' });
    emit('deleted');
  } catch {
    failed.value = true;
    deleting.value = false;
  }
}
</script>

<template>
  <AccountDialog
    :title="a('delete.title')"
    :locked="deleting"
    @close="emit('close')"
    @submit="submit"
  >
    <div class="delete-text">
      <AccountNotice v-if="failed" tone="danger">{{
        a('delete.failed')
      }}</AccountNotice>
      <p>{{ a('delete.body') }}</p>
      <p>{{ a('delete.game') }}</p>
      <AccountNotice tone="danger" role="note">{{
        a('delete.warning')
      }}</AccountNotice>
      <label class="delete-check">
        <input
          v-model="understood"
          type="checkbox"
          @click="deleting && $event.preventDefault()"
        />
        {{ a('delete.understood') }}
      </label>
    </div>
    <template #actions>
      <button
        type="button"
        class="hd-btn hd-btn--secondary account-button"
        :disabled="deleting"
        @click="emit('close')"
      >
        {{ a('delete.cancel') }}
      </button>
      <button
        type="submit"
        class="hd-btn account-button"
        :class="understood ? 'account-button--solid-danger' : 'hd-btn--danger'"
        :disabled="!understood || deleting"
      >
        {{ a(deleting ? 'delete.loading' : 'delete.confirm') }}
      </button>
    </template>
  </AccountDialog>
</template>

<style scoped>
.delete-text {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.delete-text p {
  margin: 0;
}
.delete-check {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  margin: -8px 0;
  cursor: pointer;
}
.delete-check input {
  flex: none;
  width: 20px;
  height: 20px;
  margin: 0;
  accent-color: var(--danger);
}
.delete-check input:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
</style>
