import { type ChartMessageKey, translateChart } from '~/utils/chart-messages';

/** The chart preview's texts in the current site locale. */
export function useChartText() {
  const { site } = useSite();
  return (key: ChartMessageKey, params?: Record<string, number | string>) =>
    translateChart(site.value, key, params);
}
