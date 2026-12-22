import type { SiteLocale } from './locales';

// The texts of the home page, kept apart from `messages.ts` so the page
// loads them alone.
const zhTW = {
  'about.body':
    '非官方的 hololive Dreams 資料庫，可以查成員、卡片與歌曲，還能篩選、比較卡片。',
  'about.title': '關於 holodori-net',
  'birthdays.left': '{n} 天後',
  'birthdays.range': '30 天內',
  'birthdays.title': '即將生日',
  'birthdays.today': '今天生日',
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
  'quick.label': '快速篩選',
  'quick.rarity5': '5★ 卡片',
  'search.label': '搜尋全站',
  'search.placeholder': '成員、卡片、歌曲、技能效果',
};

export type HomeMessageKey = keyof typeof zhTW;

const ja: Record<HomeMessageKey, string> = {
  'about.body':
    'hololive Dreams の非公式データベースです。メンバー・カード・楽曲を調べたり、カードを絞り込んで比較したりできます。',
  'about.title': 'holodori-net について',
  'birthdays.left': 'あと {n} 日',
  'birthdays.range': '30 日以内',
  'birthdays.title': 'もうすぐ誕生日',
  'birthdays.today': '今日が誕生日',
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
  'quick.label': 'クイックフィルター',
  'quick.rarity5': '5★ カード',
  'search.label': 'サイト内を検索',
  'search.placeholder': 'メンバー、カード、楽曲、スキル効果',
};

const en: Record<HomeMessageKey, string> = {
  'about.body':
    'An unofficial hololive Dreams database. Look up members, cards and songs, and filter and compare cards.',
  'about.title': 'About holodori-net',
  'birthdays.left': 'in {n} days',
  'birthdays.range': 'Next 30 days',
  'birthdays.title': 'Upcoming birthdays',
  'birthdays.today': 'Birthday today',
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
  'quick.label': 'Quick filters',
  'quick.rarity5': '5★ cards',
  'search.label': 'Search the site',
  'search.placeholder': 'Members, cards, songs, skill effects',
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
