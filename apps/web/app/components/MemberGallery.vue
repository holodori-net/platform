<script setup lang="ts">
import {
  type GalleryPicture,
  type GallerySection,
  viewerPicture,
} from '~/utils/member-gallery';
import { gameLanguageTags } from '~/utils/locales';

/**
 * The sections of a member's pictures (P8MemberGallery), all of them or one
 * category, and the viewer their tiles open.
 */
const props = defineProps<{ sections: GallerySection[] }>();
const { game } = useSite();
const m = useMemberText();
const asset = useAssetUrl();

const countOf = (section: GallerySection) =>
  section.groups.reduce((sum, { pictures }) => sum + pictures.length, 0);

const { chosen, shown, toggle } = useCategory('image', () => props.sections);
const categories = computed(() =>
  props.sections.map((section) => ({
    count: section.counted ? countOf(section) : undefined,
    id: section.id,
    name: section.title,
  })),
);

// --- The viewer: steps through the pictures of the section it was opened in ---
const opened = ref(false);
const index = ref(0);
const run = ref<GalleryPicture[]>([]);
const pictures = computed(() =>
  run.value.map((picture) =>
    viewerPicture(picture, asset, gameLanguageTags[game.value]),
  ),
);
function open(section: GallerySection, picture: GalleryPicture) {
  // The outfits that lead to a card are not part of the run.
  run.value = section.groups
    .flatMap((group) => group.pictures)
    .filter((entry) => !entry.cardId);
  index.value = run.value.findIndex(({ key }) => key === picture.key);
  opened.value = true;
}

/** Columns of a section's grid on wide screens. */
const columnsOf = (section: GallerySection) =>
  ({ birthday: 3, faces: 7, titles: 14 })[section.id as string] ?? 8;
</script>

<template>
  <div class="gallery">
    <CategoryButtons
      class="gallery__categories"
      :categories="categories"
      :chosen="chosen?.id"
      :label="m('pictures.categories')"
      scrolls
      @toggle="toggle"
    />
    <section
      v-for="section in shown"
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
    <PictureViewer
      v-model:open="opened"
      v-model:index="index"
      :pictures="pictures"
    />
  </div>
</template>

<style scoped>
.gallery {
  display: flex;
  flex-direction: column;
  gap: 36px;
}
.gallery__categories {
  margin-bottom: -8px;
}
.gallery__section {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 12px;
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
/* The room keeps its proportions and sets the height of the row; the full
   art fills the frame beside it without adding to that height. */
.gallery__full {
  display: grid;
  grid-template-columns: minmax(0, 1fr) min(72%, 1024px);
  gap: 20px;
}
.gallery__full > :deep(.picture-tile--wide) {
  grid-column: 2;
}
.gallery__full > :deep(.picture-tile--wide:where(:only-child)) {
  grid-column: 1 / -1;
  max-width: 1024px;
}
.gallery__full > :deep(.picture-tile--art) {
  position: relative;
}
.gallery__full > :deep(.picture-tile--art) .picture-tile__frame {
  position: absolute;
  inset: 0;
}
.gallery__full
  > :deep(.picture-tile--art:where(:only-child))
  .picture-tile__frame {
  position: static;
  height: 480px;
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
  }
  .gallery__full > :deep(.picture-tile--wide) {
    grid-column: 1;
  }
  .gallery__full > :deep(.picture-tile--art) .picture-tile__frame {
    position: static;
    height: auto;
    aspect-ratio: 1;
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
</style>
