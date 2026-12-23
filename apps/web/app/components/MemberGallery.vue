<script setup lang="ts">
import type { GalleryPicture, GallerySection } from '~/utils/member-gallery';

/**
 * The sections of a member's pictures (P8MemberGallery) under a row of links
 * that stays at the top and marks the section being read, and the viewer
 * their tiles open.
 */
const props = defineProps<{ sections: GallerySection[] }>();
const m = useMemberText();
const current = useCurrentSection(() => props.sections.map(({ id }) => id));

const countOf = (section: GallerySection) =>
  section.groups.reduce((sum, { pictures }) => sum + pictures.length, 0);

const jump = ref<HTMLElement>();
watch(current, () => {
  const box = jump.value;
  const link = box?.querySelector<HTMLElement>(`[href="#${current.value}"]`);
  if (!box || !link || box.scrollWidth <= box.clientWidth) return;
  const left = link.offsetLeft - (box.clientWidth - link.offsetWidth) / 2;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  box.scrollTo({ behavior: still ? 'auto' : 'smooth', left });
});

// --- The viewer: steps through the pictures of the section it was opened in ---
const pictures = ref<GalleryPicture[]>([]);
const index = ref<null | number>(null);
function open(section: GallerySection, picture: GalleryPicture) {
  // The outfits that lead to a card are not part of the run.
  pictures.value = section.groups
    .flatMap((group) => group.pictures)
    .filter((entry) => !entry.cardId);
  index.value = pictures.value.findIndex(({ key }) => key === picture.key);
}

/** Columns of a section's grid on wide screens. */
const columnsOf = (section: GallerySection) =>
  ({ birthday: 3, faces: 7, titles: 14 })[section.id as string] ?? 8;
</script>

<template>
  <div class="gallery">
    <nav ref="jump" class="gallery__jump" :aria-label="m('pictures.jump')">
      <a
        v-for="section in sections"
        :key="section.id"
        :href="`#${section.id}`"
        :aria-current="current === section.id ? 'true' : undefined"
        >{{ section.title
        }}<i v-if="section.counted">{{ countOf(section) }}</i></a
      >
    </nav>
    <section
      v-for="section in sections"
      :id="section.id"
      :key="section.id"
      class="gallery__section"
      :aria-label="section.title"
    >
      <h2>
        {{
          section.counted
            ? m('pictures.counted', {
                n: countOf(section),
                title: section.title,
              })
            : section.title
        }}
      </h2>
      <div
        v-if="section.id === 'full' || section.id === 'live-skin'"
        :class="`gallery__${section.id}`"
      >
        <MemberPictureTile
          v-for="picture in section.groups[0]!.pictures"
          :key="picture.key"
          :picture="picture"
          @open="open(section, picture)"
        />
      </div>
      <div
        v-else
        class="gallery__grid"
        :class="`gallery__grid--${section.id}`"
        :style="{ '--columns': columnsOf(section) }"
      >
        <div
          v-for="group in section.groups"
          :key="group.key"
          class="gallery__group"
          :style="{ '--span': Math.min(group.span, columnsOf(section)) }"
        >
          <div v-if="group.title" class="gallery__group-head">
            <h3>
              {{ group.title }} <span>{{ group.pictures.length }}</span>
            </h3>
            <p v-if="group.note">{{ group.note }}</p>
          </div>
          <MemberPictureTile
            v-for="picture in group.pictures"
            :key="picture.key"
            :picture="picture"
            @open="open(section, picture)"
          />
        </div>
      </div>
    </section>
    <MemberPictureDialog v-model="index" :pictures="pictures" />
  </div>
</template>

<style scoped>
.gallery {
  display: flex;
  flex-direction: column;
  gap: 36px;
}
.gallery__jump {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  margin: -16px 0 -20px;
  padding: 12px 0;
  background: var(--canvas);
}
.gallery__jump::-webkit-scrollbar {
  display: none;
}
.gallery__jump a {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: 99px;
  background: var(--surface);
  color: var(--text);
  font-size: 14px;
  text-decoration: none;
  white-space: nowrap;
}
@media (hover: hover) {
  .gallery__jump a:hover {
    background: var(--surface-raised);
  }
}
.gallery__jump a:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
.gallery__jump a[aria-current] {
  border-color: var(--action);
  background: var(--brand-subtle);
  color: var(--text-brand);
  font-weight: 700;
}
.gallery__jump i {
  font-style: normal;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.gallery__section {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 12px;
  /* The row of links stays above it. */
  scroll-margin-top: 76px;
}
.gallery h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.gallery h3 {
  margin: 0;
  font-size: 14px;
  line-height: 22px;
}
.gallery h3 span {
  font-weight: 500;
  color: var(--text-muted);
}
.gallery__group-head p {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
}
.gallery__grid {
  display: grid;
  grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
  gap: 20px 12px;
}
.gallery__group {
  grid-column: span var(--span);
  display: grid;
  grid-template-columns: subgrid;
  gap: 12px;
  align-content: start;
  align-items: start;
}
.gallery__group-head {
  grid-column: 1 / -1;
}
.gallery__grid :deep(.picture-tile--title-medium) {
  grid-column: span 2;
}
.gallery__grid :deep(.picture-tile--title-large) {
  grid-column: span 3;
}
.gallery__grid--birthday :deep(.picture-tile--title-medium) {
  grid-column: span 1;
}
.gallery__full {
  display: grid;
  grid-template-columns: minmax(0, 340px) minmax(0, 1fr);
  gap: 20px;
  height: 480px;
}
.gallery__full > :only-child {
  grid-column: 1 / -1;
}
.gallery__full :deep(.picture-tile__frame),
.gallery__full :deep(.member-picture) {
  height: 480px;
}
.gallery__full :deep(.member-picture--wide) {
  aspect-ratio: auto;
}
.gallery__live-skin {
  display: grid;
  grid-template-columns: minmax(0, 560px) repeat(4, minmax(0, 1fr));
  grid-auto-rows: minmax(0, 1fr);
  gap: 12px;
}
.gallery__live-skin > :deep(.picture-tile--wide) {
  grid-row: span 2;
  margin-right: 8px;
}
@container (max-width: 760px) {
  .gallery__grid {
    grid-template-columns: repeat(var(--narrow, 3), minmax(0, 1fr));
    gap: 20px 8px;
  }
  .gallery__grid--titles,
  .gallery__grid--faces,
  .gallery__grid--icons {
    --narrow: 4;
  }
  .gallery__group {
    grid-column: 1 / -1;
    gap: 12px 8px;
  }
  .gallery__full {
    grid-template-columns: minmax(0, 1fr);
    height: auto;
  }
  .gallery__full :deep(.picture-tile__frame),
  .gallery__full :deep(.member-picture) {
    height: auto;
  }
  .gallery__full :deep(.picture-tile--art .member-picture) {
    aspect-ratio: 1;
  }
  .gallery__full :deep(.member-picture--wide) {
    aspect-ratio: 16 / 9;
  }
  .gallery__live-skin {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: auto;
    gap: 8px;
  }
  .gallery__live-skin > :deep(.picture-tile--wide) {
    grid-column: 1 / -1;
    grid-row: auto;
    margin: 0 0 12px;
  }
}
@media (max-width: 640px) {
  /* The links run to the edge of the window. */
  .gallery__jump {
    margin-right: calc(-1 * var(--page-inset));
    padding-right: var(--page-inset);
  }
}
</style>
