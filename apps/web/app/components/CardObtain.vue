<script setup lang="ts">
import { type ObtainGacha, obtainRows } from '@holodori/og/card-obtain';
import { gameLanguageTags } from '~/utils/locales';

/**
 * Where a card comes from (P1Detail, note 8): the gachas that hold it, with
 * their periods in the reader's time zone, the year written on both ends.
 */
const props = defineProps<{ gachas: readonly ObtainGacha[] }>();
const { game } = useSite();
const d = useCardDetailText();
const lang = computed(() => gameLanguageTags[game.value]);
// One clock for the server and the browser, so both mark the same rows ended.
const now = useState('card-obtain-now', () => Date.now());
const rows = computed(() => obtainRows(props.gachas, now.value));
</script>

<template>
  <section class="card-obtain" :aria-label="d('obtain.title')">
    <h2>{{ d('obtain.title') }}</h2>
    <ul>
      <li v-for="row in rows" :key="row.id">
        <div class="card-obtain__name">
          <span v-if="row.pickup" class="card-obtain__pickup">PICK UP</span>
          <span :lang="lang">{{ row.name }}</span>
        </div>
        <div class="card-obtain__when">
          <span v-if="row.state === 'permanent'" class="card-obtain__state">{{
            d('obtain.permanent')
          }}</span>
          <template v-else>
            <span>
              <SiteTime v-if="row.startAt" :datetime="row.startAt" />
              –
              <SiteTime v-if="row.endAt" :datetime="row.endAt" />
            </span>
            <span v-if="row.state === 'ended'" class="card-obtain__state">{{
              d('obtain.ended')
            }}</span>
          </template>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.card-obtain {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.card-obtain h2 {
  margin: 0;
  font-size: 22px;
  line-height: 30px;
}
.card-obtain ul {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  overflow: hidden;
}
.card-obtain li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 14px 16px;
}
.card-obtain li + li {
  border-top: 1px solid var(--border);
}
.card-obtain__name {
  flex: 1 1 280px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 15px;
  line-height: 22px;
  font-weight: 700;
}
.card-obtain__pickup {
  flex: none;
  padding: 2px 8px;
  border-radius: 99px;
  background: var(--brand-subtle);
  color: var(--text-brand);
  font-size: 12px;
  line-height: 18px;
  font-weight: 700;
}
.card-obtain__when {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  line-height: 20px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}
.card-obtain__state {
  padding: 1px 8px;
  border: 1px solid var(--border);
  border-radius: 99px;
  font-size: 12px;
  line-height: 18px;
}
</style>
