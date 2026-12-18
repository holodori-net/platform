<script lang="ts">
type Stat = 'performance' | 'sense' | 'technique';
/** The stats whose file this tab has already tried, shared by every icon. */
const probed = new Set<Stat>();
</script>

<script setup lang="ts">
/**
 * The game's icon of a stat (performance, technique, sense), drawn in the
 * text colour around it: the game's own files are white, so a mask over
 * `currentColor` keeps them readable in either theme and in coloured text.
 * Its size comes from where it sits; 16px otherwise.
 *
 * A mask cannot report a failed file, so the file is also loaded as a
 * picture once per stat; when that fails the icon turns into the stat's
 * first letter (P1LoadingParts 6), or into nothing when `named` says the
 * stat's name is already written beside it.
 */
import { gameIcons } from '~/utils/game-assets';

const props = defineProps<{ named?: boolean; stat: Stat }>();
const { t } = useSite();
const broken = useState<Partial<Record<Stat, boolean>>>(
  'stat-icon-broken',
  () => ({}),
);
const probe = (stat: Stat) => {
  if (import.meta.server || probed.has(stat)) return;
  probed.add(stat);
  const img = new Image();
  img.onerror = () => (broken.value = { ...broken.value, [stat]: true });
  img.src = gameIcons.stat(stat);
};
onMounted(() => probe(props.stat));
watch(
  () => props.stat,
  (stat) => probe(stat),
);
const style = computed(() => ({
  '--stat-icon': `url(${gameIcons.stat(props.stat)})`,
}));
</script>

<template>
  <template v-if="broken[stat]">
    <span v-if="!named" class="stat-icon--text" aria-hidden="true">{{
      t(`stat.${stat}`).slice(0, 1)
    }}</span>
  </template>
  <span v-else class="stat-icon" :style="style" aria-hidden="true" />
</template>
