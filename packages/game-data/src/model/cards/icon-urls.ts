import type { CardStatKey } from './list-data.ts';

export const cardIconDataPath = '/data/card-icons.json';

export interface CardIconUrls {
  attributes: Partial<Record<number, string>>;
  stats: Record<CardStatKey, string>;
}
