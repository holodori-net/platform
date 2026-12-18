import type { SiteLocale } from './locales';

// The texts of the header search and the search page, kept apart from
// `messages.ts` so they load with the search alone.
const zhTW = {
  'count.cards': '卡片 {n}',
  'count.members': '成員 {n}',
  'count.songs': '歌曲 {n}',
  failed: '搜尋暫時無法使用',
  failedHint: '搜尋資料下載失敗，請確認網路連線後再試一次',
  filter: '在卡片列表中篩選',
  filterSongs: '在音樂列表中篩選',
  'group.cards': '卡片',
  'group.members': '成員',
  'group.songs': '歌曲',
  loading: '搜尋中…',
  'member.page': '成員頁',
  'none.cards': '卡片列表',
  'none.hint': '換個關鍵字，或試試成員名、卡名、歌名、技能文字',
  'none.members': '成員列表',
  'none.page':
    '換個關鍵字，或試試成員名、卡名、歌名、技能文字。也可以切換遊戲資料語言再試。',
  'none.music': '音樂列表',
  'none.title': '找不到「{q}」',
  open: '開啟搜尋',
  rarity: '{n}★',
  'results.cards': '卡片（{n}）',
  'results.songs': '歌曲（{n}）',
  'results.title': '「{q}」的搜尋結果',
  suggestions: '搜尋建議',
  viewAll: '查看全部 {n} 筆結果',
};

export type SearchMessageKey = keyof typeof zhTW;

const ja: Record<SearchMessageKey, string> = {
  'count.cards': 'カード {n}',
  'count.members': 'メンバー {n}',
  'count.songs': '楽曲 {n}',
  failed: '検索を利用できません',
  failedHint:
    '検索データを読み込めませんでした。接続を確認して、もう一度お試しください',
  filter: 'カード一覧で絞り込む',
  filterSongs: '楽曲一覧で絞り込む',
  'group.cards': 'カード',
  'group.members': 'メンバー',
  'group.songs': '楽曲',
  loading: '検索中…',
  'member.page': 'メンバーページ',
  'none.cards': 'カード一覧',
  'none.hint':
    '別のキーワードか、メンバー名・カード名・曲名・スキルの文章で試してみてください',
  'none.members': 'メンバー一覧',
  'none.page':
    '別のキーワードか、メンバー名・カード名・曲名・スキルの文章で試してみてください。ゲームデータの言語を切り替えて試すこともできます。',
  'none.music': '楽曲一覧',
  'none.title': '「{q}」は見つかりません',
  open: '検索を開く',
  rarity: '{n}★',
  'results.cards': 'カード（{n}）',
  'results.songs': '楽曲（{n}）',
  'results.title': '「{q}」の検索結果',
  suggestions: '検索候補',
  viewAll: '{n} 件の結果をすべて見る',
};

const en: Record<SearchMessageKey, string> = {
  'count.cards': 'Cards {n}',
  'count.members': 'Members {n}',
  'count.songs': 'Songs {n}',
  failed: 'Search is unavailable',
  failedHint: "Couldn't load search data. Check your connection and try again.",
  filter: 'Filter in the card list',
  filterSongs: 'Filter in the music list',
  'group.cards': 'Cards',
  'group.members': 'Members',
  'group.songs': 'Songs',
  loading: 'Searching…',
  'member.page': 'Member page',
  'none.cards': 'Card list',
  'none.hint':
    'Try another keyword, or a member name, card name, song title or skill text',
  'none.members': 'Member list',
  'none.page':
    'Try another keyword, or a member name, card name, song title or skill text. You can also switch the game data language.',
  'none.music': 'Music list',
  'none.title': 'Nothing found for “{q}”',
  open: 'Open search',
  rarity: '{n}★',
  'results.cards': 'Cards ({n})',
  'results.songs': 'Songs ({n})',
  'results.title': 'Search results for “{q}”',
  suggestions: 'Search suggestions',
  viewAll: 'See all {n} results',
};

const messages: Record<SiteLocale, Record<SearchMessageKey, string>> = {
  en,
  ja,
  'zh-TW': zhTW,
};

export function translateSearch(
  locale: SiteLocale,
  key: SearchMessageKey,
  params: Record<string, number | string> = {},
): string {
  return messages[locale][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params[name] ?? `{${name}}`),
  );
}
