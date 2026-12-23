<script setup lang="ts">
import { useAssetUrl } from '~/utils/game-assets';
import { pickCharms } from '~/utils/home-charms';

/**
 * The home page's introduction (P2Home 1–2, P2HomeHero): what the site is, in
 * a band across the window right under the header, with the charms of six
 * random members around the words. The words need no data, so they also show
 * while the page loads and when its data fails.
 */
const { motifs } = defineProps<{
  /** Every charm picture there is; empty until the roster has come. */
  motifs: string[];
}>();
const { site, t } = useSite();
const h = useHomeText();
const asset = useAssetUrl();

/**
 * The title in two parts, the second kept whole when the line wraps
 * (「非官方資料庫」); the English title wraps between any words.
 */
const title = computed(() => {
  const [, name, rest] = /^(hololive Dreams )(.+)$/.exec(t('home.lead')) ?? [];
  return name && rest ? { name, rest } : { name: t('home.lead'), rest: '' };
});

// Drawn in the browser: a page out of the cache would show everyone the same
// six. They stay while the visitor is on the home page, also when a change of
// language rebuilds it, and are drawn anew the next time it opens.
const charms = useState<string[]>('home-charms', () => []);
onMounted(() =>
  watch(
    () => motifs,
    (all) => {
      if (charms.value.length === 0) charms.value = pickCharms(all);
    },
    { immediate: true },
  ),
);
const router = useRouter();
const { name: home } = useRoute();
onBeforeUnmount(() => {
  if (router.currentRoute.value.name !== home) charms.value = [];
});
</script>

<template>
  <section
    class="page-band home-hero"
    :class="{ 'home-hero--latin': site !== 'zh-TW' }"
    aria-labelledby="home-title"
  >
    <!-- A picture that fails to load simply never shows. Those a narrower
         window hides are not downloaded (lazy). -->
    <img
      v-for="charm in charms"
      :key="charm"
      :src="asset(charm) ?? undefined"
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
      fetchpriority="low"
      class="home-hero__charm pic pic--disc"
    />
    <div class="home-hero__text">
      <h1 id="home-title">
        {{ title.name }}<span v-if="title.rest">{{ title.rest }}</span>
      </h1>
      <p>{{ h('intro.tagline') }}</p>
    </div>
  </section>
</template>

<style scoped>
.home-hero {
  position: relative;
  overflow: hidden;
  border-bottom: 1px solid var(--border);
  background: var(--header);
}
.home-hero__text {
  position: relative;
  padding: 76px 32px;
  text-align: center;
}
.home-hero h1 {
  margin: 0;
  font-size: 44px;
  line-height: 56px;
  letter-spacing: -0.01em;
  text-wrap: balance;
}
.home-hero h1 span {
  display: inline-block;
}
.home-hero p {
  margin: 12px 0 0;
  font-size: 17px;
  line-height: 28px;
  color: var(--text-muted);
}
.home-hero--latin h1 {
  font-size: 40px;
  line-height: 52px;
}

/* Fixed places, sizes and angles; only the pictures change. */
.home-hero__charm {
  position: absolute;
  top: var(--y);
  left: calc(50% + var(--x));
  display: block;
  width: var(--size);
  height: var(--size);
  transform: rotate(var(--turn));
  pointer-events: none;
  /* fixed-colour: a light disc on the band while it loads. */
  --pic-hint: linear-gradient(
    90deg,
    #ffffff99 0%,
    #ffffffe6 40%,
    #ffffff99 80%
  );
}
html[data-theme$='dark'] .home-hero__charm {
  /* fixed-colour: a light disc on the band while it loads. */
  --pic-hint: linear-gradient(
    90deg,
    #ffffff14 0%,
    #ffffff29 40%,
    #ffffff14 80%
  );
}
.home-hero__charm:nth-of-type(1) {
  --x: -630px;
  --y: 56px;
  --size: 140px;
  --turn: -10deg;
}
.home-hero__charm:nth-of-type(2) {
  --x: -467px;
  --y: 152px;
  --size: 84px;
  --turn: 12deg;
}
.home-hero__charm:nth-of-type(3) {
  --x: -704px;
  --y: 150px;
  --size: 80px;
  --turn: 8deg;
}
.home-hero__charm:nth-of-type(4) {
  --x: 396px;
  --y: 24px;
  --size: 88px;
  --turn: 10deg;
}
.home-hero__charm:nth-of-type(5) {
  --x: 500px;
  --y: 104px;
  --size: 120px;
  --turn: -8deg;
}
.home-hero__charm:nth-of-type(6) {
  --x: 622px;
  --y: 24px;
  --size: 76px;
  --turn: -12deg;
}

/* Four, closer to the title. */
@media (min-width: 1024px) and (max-width: 1439px) {
  .home-hero__text {
    padding-inline: 24px;
  }
  .home-hero__charm:nth-of-type(1) {
    --x: -502px;
    --y: 34px;
    --size: 104px;
  }
  .home-hero__charm:nth-of-type(2) {
    --x: -456px;
    --y: 160px;
    --size: 72px;
  }
  .home-hero__charm:nth-of-type(3) {
    --x: 400px;
    --y: 24px;
    --size: 80px;
    --turn: 10deg;
  }
  .home-hero__charm:nth-of-type(4) {
    --x: 402px;
    --y: 128px;
    --size: 100px;
    --turn: -8deg;
  }
  .home-hero__charm:nth-of-type(n + 5) {
    display: none;
  }
}

/* Three above the words and two below. */
@media (max-width: 1023px) {
  .home-hero__text {
    padding: 108px 24px 96px;
  }
  .home-hero h1 {
    font-size: 36px;
    line-height: 46px;
  }
  .home-hero__charm:nth-of-type(1) {
    top: 16px;
    left: 7%;
    --size: 72px;
  }
  .home-hero__charm:nth-of-type(2) {
    top: 24px;
    left: calc(50% - 27px);
    --size: 54px;
    --turn: 8deg;
  }
  .home-hero__charm:nth-of-type(3) {
    top: 16px;
    right: 7%;
    left: auto;
    --size: 70px;
    --turn: 10deg;
  }
  .home-hero__charm:nth-of-type(4) {
    top: auto;
    bottom: 14px;
    left: 16%;
    --size: 60px;
    --turn: 8deg;
  }
  .home-hero__charm:nth-of-type(5) {
    top: auto;
    right: 16%;
    bottom: 14px;
    left: auto;
    --size: 60px;
    --turn: -10deg;
  }
  .home-hero__charm:nth-of-type(6) {
    display: none;
  }
}
@media (max-width: 640px) {
  .home-hero__text {
    padding: 96px 16px 88px;
  }
  .home-hero h1 {
    font-size: 28px;
    line-height: 38px;
  }
  .home-hero p {
    margin-top: 8px;
    font-size: 15px;
    line-height: 24px;
  }
}
</style>
