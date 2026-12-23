<script setup lang="ts">
/**
 * The three pages of a member (P8Member 2): each is a page of its own, so
 * these are links and the one that is open is the current page.
 */
const props = defineProps<{ memberId: string; name: string }>();
const { path } = useSite();
const m = useMemberText();
const route = useRoute();
const tabs = computed(() =>
  (
    [
      ['tabs.profile', ''],
      ['tabs.voices', '/voices'],
      ['tabs.pictures', '/pictures'],
    ] as const
  ).map(([key, tail]) => {
    const to = path(`/members/${props.memberId}${tail}`);
    return { current: route.path.replace(/\/$/, '') === to, key, to };
  }),
);
</script>

<template>
  <nav class="member-tabs" :aria-label="m('tabs.label', { member: name })">
    <NuxtLink
      v-for="tab in tabs"
      :key="tab.key"
      :to="tab.to"
      :aria-current="tab.current ? 'page' : undefined"
      >{{ m(tab.key) }}</NuxtLink
    >
  </nav>
</template>

<style scoped>
.member-tabs {
  display: flex;
  gap: 8px;
  border-bottom: 1px solid var(--border);
}
.member-tabs a {
  display: inline-flex;
  align-items: center;
  min-height: 48px;
  padding: 0 16px;
  color: var(--text-muted);
  font-size: 15px;
  text-align: center;
  text-decoration: none;
}
@media (hover: hover) {
  .member-tabs a:hover {
    border-radius: 10px 10px 0 0;
    background: var(--surface-raised);
    color: var(--text-brand);
  }
}
.member-tabs a:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: -2px;
  border-radius: 10px;
}
.member-tabs a[aria-current] {
  box-shadow: inset 0 -3px 0 var(--action);
  color: var(--text-brand);
  font-weight: 700;
}
@media (max-width: 640px) {
  .member-tabs {
    gap: 0;
  }
  .member-tabs a {
    flex: 1 1 auto;
    justify-content: center;
    padding: 0 8px;
    font-size: 14px;
  }
}
</style>
