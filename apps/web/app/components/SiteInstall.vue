<script setup lang="ts">
import { Download } from '@lucide/vue';

/**
 * The install button (P1Install): shown only while the browser offers to
 * install the site, and never again once the visitor has turned it down.
 */
const { installable } = useAppState();
const { prefs, update } = usePrefs();
const { $app } = useNuxtApp();
const text = useAppText();

// Whether this window is the installed site; known in the browser only.
const installed = ref(false);
onMounted(() => {
  installed.value = matchMedia('(display-mode: standalone)').matches;
});
const shown = computed(
  () => installable.value && prefs.value.install && !installed.value,
);
async function install() {
  const accepted = await $app.install();
  if (!accepted) update({ install: false });
}
</script>

<template>
  <button
    v-if="shown"
    type="button"
    class="hd-btn hd-btn--secondary site-install"
    :title="text('install')"
    @click="install"
  >
    <Download :size="16" aria-hidden="true" /><span
      class="site-install__label"
      >{{ text('install') }}</span
    >
  </button>
</template>

<style scoped>
.site-install {
  flex: none;
  white-space: nowrap;
  gap: 6px;
  padding: 0 12px;
  color: var(--text);
}
/* Narrower headers have room for the icon only; the label stays for
   screen readers. Next to the search field it is a square button. */
@media (max-width: 1023px) {
  .site-install {
    width: var(--control-md);
    padding: 0;
  }
  .site-install__label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
/* Next to the search button it is a plain icon button like it. */
@media (max-width: 767px) {
  .site-install {
    width: 44px;
    height: 44px;
    border: 0;
    background: transparent;
  }
  .site-install :deep(svg) {
    width: 22px;
    height: 22px;
  }
}
</style>
