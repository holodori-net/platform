<script setup lang="ts">
import { RotateCw, Search } from '@lucide/vue';

/**
 * A whole-page state in place of a song (P2MusicDetailStates): the address leads nowhere, or the
 * data could not be read.
 */
defineProps<{ kind: 'error' | 'notFound' }>();
const emit = defineEmits<{ retry: [] }>();
const { online } = useAppState();
const { path, t } = useSite();
const d = useMusicDetailText();
const query = ref('');
function search() {
  const q = query.value.trim();
  void navigateTo({ path: path('/music'), query: q ? { q } : {} });
}
</script>

<template>
  <OfflineMissing v-if="kind === 'error' && !online" @retry="emit('retry')" />
  <div
    v-else
    class="music-state"
    :role="kind === 'error' ? 'alert' : undefined"
  >
    <template v-if="kind === 'notFound'">
      <span class="music-state__code">404</span>
      <h1>{{ d('notFound.title') }}</h1>
      <p>{{ d('notFound.body') }}</p>
      <form class="music-state__search" role="search" @submit.prevent="search">
        <label>
          <Search :size="18" aria-hidden="true" />
          <span class="hd-sr">{{ t('search.label') }}</span>
          <input
            v-model="query"
            type="search"
            enterkeyhint="search"
            :placeholder="t('search.placeholder')"
          />
        </label>
      </form>
      <div class="music-state__actions">
        <NuxtLink :to="path('/')" class="hd-btn hd-btn--primary">{{
          d('notFound.home')
        }}</NuxtLink>
        <NuxtLink :to="path('/music')" class="hd-btn hd-btn--secondary">{{
          d('notFound.list')
        }}</NuxtLink>
      </div>
    </template>
    <template v-else>
      <span class="music-state__icon"
        ><RotateCw :size="36" aria-hidden="true"
      /></span>
      <h1>{{ d('error.title') }}</h1>
      <p>{{ d('error.body') }}</p>
      <button
        type="button"
        class="hd-btn hd-btn--primary"
        @click="emit('retry')"
      >
        {{ t('error.retry') }}
      </button>
    </template>
  </div>
</template>

<style scoped>
.music-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 80px 24px;
  text-align: center;
}
.music-state__code {
  font-size: 72px;
  line-height: 80px;
  font-weight: 700;
  color: var(--text-brand);
}
.music-state__icon {
  display: inline-flex;
  color: var(--text-muted);
}
.music-state h1 {
  margin: 0;
  font-size: 24px;
  line-height: 32px;
}
.music-state p {
  margin: 0;
  max-width: 460px;
  font-size: 15px;
  color: var(--text-muted);
}
.music-state__search {
  width: 100%;
  max-width: 460px;
}
.music-state__search label {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 48px;
  padding: 0 14px;
  border: 1px solid var(--border-control);
  border-radius: 12px;
  background: var(--surface);
  color: var(--text-muted);
}
.music-state__search label:focus-within {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}
.music-state__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-size: 15px;
}
.music-state__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
@media (max-width: 640px) {
  .music-state {
    padding: 48px 0;
  }
}
</style>
