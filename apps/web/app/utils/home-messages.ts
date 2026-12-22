import type { SiteLocale } from './locales';

// The texts of the home page, kept apart from `messages.ts` so the page
// loads them alone.
const zhTW = {
  'birthdays.left': '{n} 天後',
  'birthdays.range': '30 天內',
  'birthdays.title': '即將生日',
  'birthdays.today': '今天生日',
  'intro.tagline': '查詢、篩選、比較，與交流。',
  'new.added': '{date} 上架・{n} 張',
  'new.all': '卡片列表',
  'new.count': '{n} 張',
  'new.next': '下一組',
  'new.prev': '上一組',
  'new.title': '新卡片',
  'songs.all': '音樂列表',
  'songs.opened': '{date} 開放・{n} 首',
  'songs.recent': '7 天內開放・{n} 首',
  'songs.title': '新歌曲',
};

export type HomeMessageKey = keyof typeof zhTW;

const ja: Record<HomeMessageKey, string> = {
  'birthdays.left': 'あと {n} 日',
  'birthdays.range': '30 日以内',
  'birthdays.title': 'もうすぐ誕生日',
  'birthdays.today': '今日が誕生日',
  'intro.tagline': '検索、絞り込み、比較、そして交流。',
  'new.added': '{date} 追加・{n} 枚',
  'new.all': 'カード一覧',
  'new.count': '{n} 枚',
  'new.next': '次へ',
  'new.prev': '前へ',
  'new.title': '新しいカード',
  'songs.all': '楽曲一覧',
  'songs.opened': '{date} 公開・{n} 曲',
  'songs.recent': '7 日以内に公開・{n} 曲',
  'songs.title': '新しい楽曲',
};

const en: Record<HomeMessageKey, string> = {
  'birthdays.left': 'in {n} days',
  'birthdays.range': 'Next 30 days',
  'birthdays.title': 'Upcoming birthdays',
  'birthdays.today': 'Birthday today',
  'intro.tagline': 'Search, filter, compare, and connect.',
  'new.added': 'Added {date} · {n} cards',
  'new.all': 'Card list',
  'new.count': '{n} cards',
  'new.next': 'Next',
  'new.prev': 'Previous',
  'new.title': 'New cards',
  'songs.all': 'Music list',
  'songs.opened': 'Opened {date} · {n} songs',
  'songs.recent': 'Opened in the last 7 days · {n} songs',
  'songs.title': 'New songs',
};

const messages: Record<SiteLocale, Record<HomeMessageKey, string>> = {
  en,
  ja,
  'zh-TW': zhTW,
};

export function translateHome(
  locale: SiteLocale,
  key: HomeMessageKey,
  params: Record<string, number | string> = {},
): string {
  return messages[locale][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params[name] ?? `{${name}}`),
  );
}
