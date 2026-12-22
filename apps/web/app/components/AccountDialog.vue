<script setup lang="ts">
import { X } from '@lucide/vue';

/**
 * A dialog of the account page (P6AuthStates 2, 7, 10): centred, or the whole
 * screen on phones. It is open for as long as it is on the page. `locked`
 * keeps it open while something that can't be stopped runs.
 */
const { locked = false, title } = defineProps<{
  locked?: boolean;
  title: string;
  wide?: boolean;
}>();
const emit = defineEmits<{ close: []; submit: [] }>();
const { a } = useAccountText();
const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const titleId = useId();

let opener: Element | null = null;
onMounted(() => {
  opener = document.activeElement;
  dialog.value?.showModal();
});
onBeforeUnmount(() => {
  dialog.value?.close();
  if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
});
/** The Escape key; Chromium closes on a second one whatever the page says. */
function onCancel(event: Event) {
  event.preventDefault();
  if (!locked) emit('close');
}
function onClose() {
  if (dialog.value?.isConnected) emit('close');
}
</script>

<template>
  <dialog
    ref="dialog"
    class="account-dialog"
    :class="{ 'account-dialog--wide': wide }"
    :aria-labelledby="titleId"
    @cancel="onCancel"
    @close="onClose"
  >
    <form
      class="account-dialog__frame"
      novalidate
      @submit.prevent="emit('submit')"
    >
      <header class="account-dialog__head">
        <h2 :id="titleId">{{ title }}</h2>
        <button
          v-if="!locked"
          type="button"
          class="icon-button account-dialog__close"
          :aria-label="a('close')"
          @click="emit('close')"
        >
          <X :size="20" aria-hidden="true" />
        </button>
      </header>
      <div class="account-dialog__body"><slot /></div>
      <footer class="account-dialog__foot"><slot name="actions" /></footer>
    </form>
  </dialog>
</template>

<style scoped>
.account-dialog {
  width: min(480px, calc(100vw - 32px));
  max-width: none;
  max-height: calc(100dvh - 48px);
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-2);
}
.account-dialog--wide {
  width: min(560px, calc(100vw - 32px));
}
.account-dialog::backdrop {
  background: var(--scrim);
}
.account-dialog__frame {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 50px);
}
.account-dialog__head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  /* As tall with the close button as without it. */
  min-height: 52px;
  padding: 16px 12px 0 24px;
}
.account-dialog__head h2 {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 18px;
  line-height: 26px;
  overflow-wrap: anywhere;
}
.account-dialog__close {
  flex: none;
  width: 36px;
  height: 36px;
}
.account-dialog__body {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 20px;
  min-height: 0;
  padding: 20px 24px;
  overflow-y: auto;
  font-size: 14px;
  line-height: 24px;
}
.account-dialog__foot {
  flex: none;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 14px 24px;
  border-top: 1px solid var(--border);
}
@media (max-width: 640px) {
  .account-dialog,
  .account-dialog--wide {
    width: 100vw;
    height: 100dvh;
    max-height: none;
    margin: 0;
    border: 0;
    border-radius: 0;
  }
  .account-dialog__frame {
    height: 100%;
    max-height: none;
  }
  .account-dialog__head {
    padding: 16px 8px 0 16px;
  }
  .account-dialog__body {
    flex: 1;
    padding: 16px;
  }
  .account-dialog__foot {
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
  }
  .account-dialog__foot :slotted(button) {
    flex: 1;
    min-width: 0;
    padding: 0 8px;
  }
}
</style>
