import type { SiteLocale } from './locales';

// The texts of the member page, kept apart from `messages.ts` so the page
// loads them alone.
const zhTW = {
  'banner.after': '的布景瀏覽這一頁。',
  'banner.before': '正在以 ',
  'banner.keep': '設為我的布景',
  'banner.off': '成員頁目前不會自動換成該成員的布景。',
  'banner.resume': '恢復自動套用',
  'banner.returnAfter': '）。',
  'banner.returnBefore': '離開此頁會回到你的布景（',
  'banner.stop': '不要自動套用',
  'birthday.label': '生日',
  'cards.count': '{n} 張',
  'cards.empty': '這位成員目前沒有卡片。',
  'cards.inList': '在卡片列表中篩選',
  'cards.label': '卡片',
  'cards.title': '卡片（{n}）',
  'palette.accent1': '副色 1',
  'palette.accent2': '副色 2',
  'palette.button': '按鈕色',
  'palette.main': '主色',
  'palette.note':
    '這一頁的布景由這四色自動產生：背景、按鈕與文字顏色都經過對比檢查。',
  'palette.title': '官方色票',
  'songs.count': '{n} 首',
  'songs.inList': '在音樂列表中篩選',
  'songs.label': '歌曲',
  'songs.title': '歌曲（{n}）',
};

export type MemberMessageKey = keyof typeof zhTW;

const ja: Record<MemberMessageKey, string> = {
  'banner.after': ' のテーマで表示しています。',
  'banner.before': '',
  'banner.keep': '自分のテーマにする',
  'banner.off':
    'メンバーページでテーマを自動で切り替えない設定になっています。',
  'banner.resume': '自動で切り替える',
  'banner.returnAfter': '）に戻ります。',
  'banner.returnBefore': 'ページを離れると自分のテーマ（',
  'banner.stop': '自動で切り替えない',
  'birthday.label': '誕生日',
  'cards.count': '{n} 枚',
  'cards.empty': 'このメンバーのカードはまだありません。',
  'cards.inList': 'カード一覧で絞り込む',
  'cards.label': 'カード',
  'cards.title': 'カード（{n}）',
  'palette.accent1': 'サブ 1',
  'palette.accent2': 'サブ 2',
  'palette.button': 'ボタン',
  'palette.main': 'メイン',
  'palette.note':
    'このページのテーマはこの 4 色から自動で作られ、背景・ボタン・文字の色はコントラストを確認しています。',
  'palette.title': '公式カラー',
  'songs.count': '{n} 曲',
  'songs.inList': '楽曲一覧で絞り込む',
  'songs.label': '楽曲',
  'songs.title': '楽曲（{n}）',
};

const en: Record<MemberMessageKey, string> = {
  'banner.after': '’s theme.',
  'banner.before': 'You are viewing this page in ',
  'banner.keep': 'Use as my theme',
  'banner.off': 'Member pages no longer switch to the member’s theme.',
  'banner.resume': 'Switch automatically again',
  'banner.returnAfter': ').',
  'banner.returnBefore': ' Leaving it returns to your theme (',
  'banner.stop': 'Don’t switch automatically',
  'birthday.label': 'Birthday',
  'cards.count': '{n}',
  'cards.empty': 'This member has no cards yet.',
  'cards.inList': 'Filter in the card list',
  'cards.label': 'Cards',
  'cards.title': 'Cards ({n})',
  'palette.accent1': 'Accent 1',
  'palette.accent2': 'Accent 2',
  'palette.button': 'Button',
  'palette.main': 'Main',
  'palette.note':
    'This page’s theme is generated from these four colors; background, button and text colors are checked for contrast.',
  'palette.title': 'Official colors',
  'songs.count': '{n}',
  'songs.inList': 'Filter in the music list',
  'songs.label': 'Songs',
  'songs.title': 'Songs ({n})',
};

const messages: Record<SiteLocale, Record<MemberMessageKey, string>> = {
  en,
  ja,
  'zh-TW': zhTW,
};

export function translateMember(
  locale: SiteLocale,
  key: MemberMessageKey,
  params: Record<string, number | string> = {},
): string {
  return messages[locale][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params[name] ?? `{${name}}`),
  );
}
