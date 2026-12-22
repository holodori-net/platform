<script setup lang="ts">
import { ChevronDown } from '@lucide/vue';

import { type LegalDocument, legalLabels, legalLocale } from '~/utils/legal';
import { siteLanguageTags } from '~/utils/locales';

/**
 * The privacy policy or the terms of service (P6Privacy, P6Terms), with a
 * table of contents beside it, folded above the text on narrow screens. The
 * whole article is in the document's language; the Japanese site shows the
 * English version.
 */
const { document: legal } = defineProps<{ document: LegalDocument }>();
const { path, site } = useSite();

const locale = computed(() => legalLocale(site.value));
const text = computed(() => legal.texts[locale.value]);
const label = computed(() => legalLabels[locale.value]);
const current = useCurrentSection(() =>
  text.value.sections.map(({ id }) => id),
);
</script>

<template>
  <div class="page-stack">
    <div class="legal-page" :lang="siteLanguageTags[locale]">
      <article class="legal-page__text">
        <header class="legal-page__head">
          <nav class="breadcrumb" :aria-label="label.breadcrumb">
            <NuxtLink :to="path('/')">{{ label.home }}</NuxtLink> /
            {{ text.title }}
          </nav>
          <h1>{{ text.title }}</h1>
          <span class="legal-page__updated"
            >{{ label.updated }}{{ legal.updated }}</span
          >
          <p>{{ text.intro }}</p>
          <details class="legal-toc-fold">
            <summary>
              {{ label.toc }}<ChevronDown :size="16" aria-hidden="true" />
            </summary>
            <ol class="legal-toc__list">
              <li v-for="section in text.sections" :key="section.id">
                <a
                  :href="`#${section.id}`"
                  :aria-current="
                    current === section.id ? 'location' : undefined
                  "
                  >{{ section.title }}</a
                >
              </li>
            </ol>
          </details>
        </header>

        <section
          v-for="section in text.sections"
          :id="section.id"
          :key="section.id"
        >
          <h2>{{ section.title }}</h2>
          <template v-for="(block, index) in section.blocks" :key="index">
            <ul v-if="'list' in block">
              <li v-for="(item, itemIndex) in block.list" :key="itemIndex">
                <LegalInlineText :runs="item" />
              </li>
            </ul>
            <p v-else><LegalInlineText :runs="block" /></p>
          </template>
        </section>
      </article>

      <nav class="legal-toc" :aria-label="label.toc">
        <span class="legal-toc__title">{{ label.toc }}</span>
        <ol class="legal-toc__list">
          <li v-for="section in text.sections" :key="section.id">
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
.legal-page {
  width: 100%;
  max-width: 1120px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 240px;
  gap: 48px;
  align-items: start;
}
.legal-page__text {
  display: flex;
  flex-direction: column;
}
.legal-page__head {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-bottom: 20px;
}
.legal-page__head .breadcrumb {
  line-height: 20px;
}
.legal-page__head h1 {
  margin: 0;
  font-size: 28px;
  line-height: 36px;
}
.legal-page__head p {
  margin: 4px 0 8px;
}
.legal-page__updated {
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.legal-page__text section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 24px 0;
  border-top: 1px solid var(--border);
  scroll-margin-top: 16px;
}
.legal-page__text h2 {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
}
.legal-page__text section p,
.legal-page__text section ul {
  margin: 0;
  font-size: 15px;
  line-height: 26px;
}
.legal-page__text section ul {
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.legal-toc {
  position: sticky;
  top: 24px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.legal-toc__title {
  padding: 0 12px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}
.legal-toc__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.legal-toc__list a {
  display: block;
  padding: 6px 12px;
  border-radius: 8px;
  color: var(--text-muted);
  text-decoration: none;
  font-size: 14px;
  line-height: 22px;
}
@media (hover: hover) {
  .legal-toc__list a:hover {
    color: var(--text);
    background: var(--surface-raised);
  }
}
.legal-toc__list a[aria-current] {
  color: var(--text-brand);
  background: var(--brand-subtle);
  font-weight: 700;
}

.legal-toc-fold {
  display: none;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  padding: 0 6px;
}
.legal-toc-fold summary {
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  list-style: none;
}
.legal-toc-fold summary::-webkit-details-marker {
  display: none;
}
.legal-toc-fold[open] summary svg {
  transform: rotate(180deg);
}
.legal-toc-fold ol {
  padding-bottom: 8px;
}
/* The same width as the about page's: below it the contents fold away. */
@media (max-width: 900px) {
  .legal-page {
    grid-template-columns: minmax(0, 1fr);
  }
  .legal-toc {
    display: none;
  }
  .legal-toc-fold {
    display: block;
  }
}
</style>
