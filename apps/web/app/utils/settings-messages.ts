import type { SiteLocale } from './locales';

// The texts of the display settings panel, kept apart from `messages.ts`.
const zhTW = {
  'button.current': '顯示設定（目前布景：{name}）',
  'button.label': '顯示設定',
  'language.game': '遊戲資料語言',
  'language.site': '介面語言',
  'mode.dark': '深色',
  'mode.label': '顏色模式',
  'mode.light': '淺色',
  'mode.system': '跟隨系統',
  'theme.all': '全部 {n}',
  'theme.current': '目前：',
  'theme.failed': '成員資料載入失敗',
  'theme.failedHint': '目前的布景照常使用',
  'theme.label': '成員布景',
  'theme.loading': '成員載入中…',
  'theme.members': '成員',
  'theme.none': '沒有符合的成員',
  'theme.search': '搜尋成員',
};

export type SettingsMessageKey = keyof typeof zhTW;

const ja: Record<SettingsMessageKey, string> = {
  'button.current': '表示設定（現在のテーマ：{name}）',
  'button.label': '表示設定',
  'language.game': 'ゲームデータの言語',
  'language.site': '表示言語',
  'mode.dark': 'ダーク',
  'mode.label': 'カラーモード',
  'mode.light': 'ライト',
  'mode.system': 'システムに合わせる',
  'theme.all': 'すべて {n}',
  'theme.current': '現在：',
  'theme.failed': 'メンバーデータを読み込めません',
  'theme.failedHint': '今のテーマはそのまま使えます',
  'theme.label': 'メンバーテーマ',
  'theme.loading': 'メンバーを読み込み中…',
  'theme.members': 'メンバー',
  'theme.none': '該当するメンバーがいません',
  'theme.search': 'メンバーを検索',
};

const en: Record<SettingsMessageKey, string> = {
  'button.current': 'Display settings (current theme: {name})',
  'button.label': 'Display settings',
  'language.game': 'Game data language',
  'language.site': 'Interface language',
  'mode.dark': 'Dark',
  'mode.label': 'Color mode',
  'mode.light': 'Light',
  'mode.system': 'System',
  'theme.all': 'All {n}',
  'theme.current': 'Current: ',
  'theme.failed': 'The members could not be loaded',
  'theme.failedHint': 'Your current theme stays in use',
  'theme.label': 'Member theme',
  'theme.loading': 'Loading members…',
  'theme.members': 'Members',
  'theme.none': 'No matching members',
  'theme.search': 'Search members',
};

const messages: Record<SiteLocale, Record<SettingsMessageKey, string>> = {
  en,
  ja,
  'zh-TW': zhTW,
};

/** The name of each interface language, in that language. */
export const siteLocaleNames: Record<SiteLocale, string> = {
  en: 'English',
  ja: '日本語',
  'zh-TW': '繁體中文',
};

/** The name of each game data language, in that language. */
export const gameLocaleNames: Record<string, string> = {
  chs: '简体中文',
  cht: '繁體中文',
  eng: 'English',
  ind: 'Bahasa Indonesia',
  jpn: '日本語',
  kor: '한국어',
};

/**
 * Translates a display settings text.
 * @param locale - The site locale.
 * @param key - The message key.
 * @param params - Values for `{name}` placeholders.
 * @returns The text in that locale.
 */
export function translateSettings(
  locale: SiteLocale,
  key: SettingsMessageKey,
  params: Record<string, number | string> = {},
): string {
  return messages[locale][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params[name] ?? `{${name}}`),
  );
}
