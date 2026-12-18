<script setup lang="ts">
import { Share2 } from '@lucide/vue';

/**
 * About the site (P1About): what it is, whose the material is, where the
 * data comes from and how to install it.
 */
const { path, t } = useSite();
const a = useAboutText();
const preview = useShareText();
useShareMeta(() => ({
  description: preview('about.description'),
  title: t('footer.about'),
}));

const sections = computed(() => [
  { id: 'intro', title: a('about.intro.title') },
  { id: 'disclaimer', title: a('about.disclaimer.title') },
  { id: 'data', title: a('about.data.title') },
  { id: 'install', title: a('about.install.title') },
]);

// The table of contents marks the section being read: the last one whose
// top has passed the upper part of the window.
const current = ref('intro');
function mark() {
  const line = window.innerHeight * 0.3;
  let found = sections.value[0]!.id;
  for (const { id } of sections.value) {
    const top = document.getElementById(id)?.getBoundingClientRect().top;
    if (top !== undefined && top <= line) found = id;
  }
  const atEnd =
    window.innerHeight + window.scrollY >=
    document.documentElement.scrollHeight - 2;
  current.value = atEnd ? sections.value.at(-1)!.id : found;
}
onMounted(() => {
  mark();
  window.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('resize', mark, { passive: true });
});
onBeforeUnmount(() => {
  window.removeEventListener('scroll', mark);
  window.removeEventListener('resize', mark);
});
</script>

<template>
  <div class="page-stack">
    <div class="about-page">
      <article class="about-page__text">
        <header class="about-page__head">
          <nav class="breadcrumb" :aria-label="a('breadcrumb.label')">
            <NuxtLink :to="path('/')">{{ t('common.home') }}</NuxtLink> /
            {{ t('footer.about') }}
          </nav>
          <h1 class="page-title">{{ t('footer.about') }}</h1>
        </header>

        <section id="intro">
          <h2>{{ a('about.intro.title') }}</h2>
          <p>{{ a('about.intro.body') }}</p>
        </section>

        <section id="disclaimer">
          <h2>{{ a('about.disclaimer.title') }}</h2>
          <p>{{ a('about.disclaimer.unofficial') }}</p>
          <p>{{ a('about.disclaimer.rights') }}</p>
        </section>

        <section id="data">
          <h2>{{ a('about.data.title') }}</h2>
          <ul>
            <li>{{ a('about.data.fetch') }}</li>
            <li>
              {{ a('about.data.changelog.before')
              }}<NuxtLink :to="path('/changelog')">{{
                t('footer.changelog')
              }}</NuxtLink
              >{{ a('about.data.changelog.after') }}
            </li>
            <li>{{ a('about.data.removed') }}</li>
            <li>{{ a('about.data.languages') }}</li>
          </ul>
        </section>

        <section id="install">
          <h2>{{ a('about.install.title') }}</h2>
          <p>{{ a('about.install.body') }}</p>
          <div class="about-install">
            <div>
              <b>{{ a('about.install.chrome.title') }}</b>
              <span>{{ a('about.install.chrome') }}</span>
            </div>
            <div>
              <b>{{ a('about.install.ios.title') }}</b>
              <span
                >{{ a('about.install.ios.before') }}
                <Share2 :size="14" aria-hidden="true" />{{
                  a('about.install.ios.after')
                }}</span
              >
            </div>
          </div>
        </section>
      </article>

      <nav class="about-toc" :aria-label="a('about.toc')">
        <span class="about-toc__title">{{ a('about.toc') }}</span>
        <ol>
          <li v-for="section in sections" :key="section.id">
            <a
              :href="`#${section.id}`"
              :aria-current="current === section.id ? 'location' : undefined"
              >{{ section.title }}</a
            >
          </li>
        </ol>
      </nav>
    </div>
  </div>
</template>

<style scoped>
.about-page {
  width: 100%;
  max-width: 1056px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 240px;
  gap: 48px;
  align-items: start;
}
.about-page__text {
  display: flex;
  flex-direction: column;
}
.about-page__head {
  padding-bottom: 20px;
}
.about-page__text section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 24px 0;
  border-top: 1px solid var(--border);
  scroll-margin-top: 16px;
}
.about-page__text h2 {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
}
.about-page__text p,
.about-page__text ul {
  margin: 0;
  font-size: 15px;
  line-height: 26px;
}
.about-page__text ul {
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.about-toc {
  position: sticky;
  top: 24px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.about-toc__title {
  padding: 0 12px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}
.about-toc ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.about-toc a {
  display: block;
  padding: 6px 12px;
  border-radius: 8px;
  color: var(--text-muted);
  text-decoration: none;
  font-size: 14px;
}
@media (hover: hover) {
  .about-toc a:hover {
    color: var(--text);
    background: var(--surface-raised);
  }
}
.about-toc a[aria-current] {
  color: var(--text-brand);
  background: var(--brand-subtle);
  font-weight: 700;
}

.about-install {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.about-install > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px 16px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  font-size: 14px;
  line-height: 22px;
}
.about-install svg {
  vertical-align: -2px;
}
@media (max-width: 640px) {
  .about-install {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* Below the desktop widths the sections follow each other closely enough
   that a table of contents only pushes them down. */
@media (max-width: 900px) {
  .about-page {
    grid-template-columns: minmax(0, 1fr);
  }
  .about-toc {
    display: none;
  }
}
</style>
