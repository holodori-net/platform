<script setup lang="ts">
import {
  dateOptions,
  dateTimeOptions,
  timeLocale,
} from '@holodori/og/date-format';

/**
 * A date and time in the site's one form, "2026/12/05 18:21" (or "2026/12/05"
 * with `date`), in the reader's time zone (canvas note rules-datetime). With
 * `text`, the time stands where the text says `{date}`, so a sentence such as
 * "{date} 上架・2 張" keeps it inline.
 *
 * `<NuxtTime>` moves server-drawn times to the browser's time zone before the
 * page hydrates, so the server's zone never shows.
 */
const props = defineProps<{
  date?: boolean;
  datetime: string;
  text?: string;
}>();
const options = computed(() => (props.date ? dateOptions : dateTimeOptions));
const around = computed(() => {
  const [before = '', ...rest] = (props.text ?? '{date}').split('{date}');
  return { after: rest.join('{date}'), before };
});
</script>

<template>
  <!-- No wrapper element: the parent's styles for its own spans stay off it. -->
  {{ around.before
  }}<NuxtTime :datetime="datetime" :locale="timeLocale" v-bind="options" />{{
    around.after
  }}
</template>
