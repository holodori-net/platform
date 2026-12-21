<script setup lang="ts">
import { useAssetUrl } from '~/utils/game-assets';

/**
 * A member group on a card's name plate: the game's ribbon shape in the
 * group's two colors. Sizes follow `--artwork-unit` of the card artwork.
 */
const props = defineProps<{
  /** Stored paths of the plate's artwork; absent in data built before them. */
  artwork?: { groupBase: null | string; groupOutline: null | string };
  group: { color1: string; color2: string; name: string };
}>();
const asset = useAssetUrl();
const base = computed(() => asset(props.artwork?.groupBase));
const outline = computed(() => asset(props.artwork?.groupOutline));
const color = (value: string) => (value.startsWith('#') ? value : `#${value}`);
</script>

<template>
  <span class="card-group-label">
    <span
      class="card-group-label__fill"
      :style="{
        backgroundImage: `linear-gradient(to right, ${color(group.color1)}, ${color(group.color2)})`,
        '--group-base': base ? `url('${base}')` : undefined,
      }"
      aria-hidden="true"
    />
    <span
      class="card-group-label__outline"
      :style="{
        borderImageSource: `url('${outline}')`,
      }"
      aria-hidden="true"
    />
    <span class="card-group-label__text">{{ group.name }}</span>
  </span>
</template>

<style scoped>
.card-group-label {
  --label-unit: max(0.5px, var(--artwork-unit));
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
  height: calc(48 * var(--label-unit));
  padding-left: calc(12 * var(--label-unit));
  padding-right: calc(16 * var(--label-unit));
  /* fixed-colour: the game's group label, drawn like the in-game one. */
  color: #ffffff;
  font-size: calc(28 * var(--label-unit));
  font-weight: 800;
  line-height: 1;
  text-shadow:
    -1px 0 rgb(98 98 142 / 55%),
    1px 0 rgb(98 98 142 / 55%),
    0 -1px rgb(98 98 142 / 55%),
    0 1px rgb(98 98 142 / 55%);
}
.card-group-label__fill,
.card-group-label__outline {
  position: absolute;
  inset: 0;
}
.card-group-label__fill {
  overflow: hidden;
  /*
   * The ribbon's shape from its 32.5 x 48 sprite, stretched sideways: the
   * left 20 units and the right 12.5 units keep their shape, a solid middle
   * joins them (see the title plate in CardDetailHero).
   */
  /* fixed-colour: mask layers, not a visible colour. */
  mask-image:
    var(--group-base), linear-gradient(#000000, #000000), var(--group-base);
  mask-size:
    calc(32.5 * var(--label-unit)) 100%,
    calc(100% - 28.5 * var(--label-unit)) 100%,
    calc(32.5 * var(--label-unit)) 100%;
  mask-position:
    0 0,
    calc(16 * var(--label-unit)) 0,
    100% 0;
  mask-repeat: no-repeat;
}
.card-group-label__outline {
  border: solid transparent;
  border-width: 0 calc(12.5 * var(--label-unit)) 0 calc(20 * var(--label-unit));
  border-image-slice: 0 12 0 19 fill;
  opacity: 0.65;
}
.card-group-label__text {
  position: relative;
  white-space: nowrap;
}
</style>
