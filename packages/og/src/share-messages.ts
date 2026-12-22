import type { SiteLocale } from '@holodori/game-data/language';

// The link preview texts (og:description and the words on the preview
// images, P1SharePreview), kept apart from `messages.ts`. Page titles come
// from the pages' own texts.
const zhTW = {
  'card.description':
    '{stars}★ {facts}｜三圍合計 {total}（Lv.{level}・綻放 {bloom}）。{member}的卡片，技能、綻放與取得方式。',
  'card.obtain': '取得方式：{gacha}（{when}）',
  'card.obtainSeparator': '，',
  'card.total': '合計（Lv.{level}・綻放 {bloom}）',
  'cards.added': '{date} 新增 {n} 張',
  'cards.description':
    '全部 {cards} 張卡片，可依稀有度、類型、特化、角色、技能與協力範圍篩選。',
  'cards.total': '全部 {n} 張卡片',
  'changelog.description': '每次遊戲資料更新新增、變更與移除的卡片。',
  'compare.description': '{names}的三圍與技能並排比較。',
  'compare.title': '比較 {n} 張卡片',
  'home.description':
    'hololive Dreams 的非官方遊戲資料庫：{cards} 張卡片與成員的三圍、技能、綻放與協力範圍，可篩選與比較。',
  'list.more': '…',
  'list.separator': '、',
  'member.cards': '{n} 張卡片',
  'member.description': '{lead}。{member}在 hololive Dreams 的所有卡片。',
  'members.total': '{members} 位成員・{groups} 個組合',
  'members.description':
    'hololive Dreams 的 {members} 位成員，依期別分組，查看每位成員的卡片。',
  'music.added': '{date} 新增 {n} 首',
  'music.total': '全部 {n} 首歌曲',
  'song.notes': '音符',
  'about.description':
    '本站是 hololive Dreams 的非官方遊戲資料庫：資料來源、更新方式、著作權聲明與安裝方式。',
  'privacy.description':
    'holodori-net 如何蒐集、利用、保護及刪除您的個人資料。',
  'terms.description': '使用 holodori-net 前請詳閱的服務條款。',
  separator: '・',
};

export type ShareMessageKey = keyof typeof zhTW;

const ja: Record<ShareMessageKey, string> = {
  'card.description':
    '星{stars} {facts}｜合計 {total}（Lv.{level}・開花 {bloom}）。{member}のカードのスキル、開花、入手方法。',
  'card.obtain': '入手方法：{gacha}（{when}）',
  'card.obtainSeparator': '、',
  'card.total': '総合値（Lv.{level}・開花 {bloom}）',
  'music.added': '{date} に {n} 曲追加',
  'music.total': '全 {n} 曲',
  'song.notes': 'ノーツ',
  'about.description':
    'hololive Dreams の非公式ゲームデータベースについて：データの出典、更新、著作権、インストール方法。',
  'privacy.description':
    'holodori-net が個人データを収集・利用・保護・削除する方法（英語版）。',
  'terms.description':
    'holodori-net をご利用いただく前にお読みいただく利用規約（英語版）。',
  'cards.added': '{date} に {n} 枚追加',
  'cards.description':
    '全 {cards} 枚のカードを、レアリティ・タイプ・特化・メンバー・スキル・コネクト範囲で絞り込めます。',
  'cards.total': '全 {n} 枚のカード',
  'changelog.description':
    'ゲームデータ更新ごとに追加・変更・削除されたカード。',
  'compare.description': '{names}のステータスとスキルを並べて比較。',
  'compare.title': 'カード {n} 枚を比較',
  'home.description':
    'hololive Dreams の非公式データベース。{cards} 枚のカードとメンバーのステータス、スキル、開花、コネクト範囲を検索・比較できます。',
  'list.more': '…',
  'list.separator': '、',
  'member.cards': 'カード {n} 枚',
  'member.description': '{lead}。hololive Dreams の{member}のカード一覧。',
  'members.total': '{members} 人・{groups} グループ',
  'members.description':
    'hololive Dreams の {members} 人のメンバーを期別に一覧。各メンバーのカードを確認できます。',
  separator: '・',
};

const en: Record<ShareMessageKey, string> = {
  'card.description':
    '{stars}★ {facts} | Total {total} (Lv.{level}, Bloom {bloom}). Skills, bloom and how to get this {member} card.',
  'card.obtain': 'How to obtain: {gacha} ({when})',
  'card.obtainSeparator': ', ',
  'card.total': 'Total (Lv.{level} · Bloom {bloom})',
  'music.added': '{n} added on {date}',
  'music.total': 'All {n} songs',
  'song.notes': 'notes',
  'about.description':
    'About this unofficial hololive Dreams database: data sources, updates, copyright and installing the app.',
  'privacy.description':
    'How holodori-net collects, uses, protects and deletes your personal data.',
  'terms.description': 'The terms to read before using holodori-net.',
  'cards.added': '{n} added on {date}',
  'cards.description':
    'All {cards} cards, filterable by rarity, type, specialty, member, skill and connect range.',
  'cards.total': 'All {n} cards',
  'changelog.description':
    'Cards added, changed and removed in each game-data update.',
  'compare.description': 'Stats and skills of {names} side by side.',
  'compare.title': 'Comparing {n} cards',
  'home.description':
    'An unofficial hololive Dreams database: stats, skills, bloom and connect ranges for {cards} cards and every member, with filters and side-by-side compare.',
  'list.more': '…',
  'list.separator': ', ',
  'member.cards': '{n} cards',
  'member.description': '{lead}. Every {member} card in hololive Dreams.',
  'members.total': '{members} members · {groups} groups',
  'members.description':
    'All {members} hololive Dreams members by generation, with each member’s cards.',
  separator: ' · ',
};

const messages: Record<SiteLocale, Record<ShareMessageKey, string>> = {
  en,
  ja,
  'zh-TW': zhTW,
};

export function translateShare(
  locale: SiteLocale,
  key: ShareMessageKey,
  params: Record<string, number | string> = {},
): string {
  return messages[locale][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params[name] ?? `{${name}}`),
  );
}

/** Up to `max` names in the locale's list style, with "…" for the rest. */
export function shareNameList(
  locale: SiteLocale,
  names: string[],
  max = 4,
): string {
  const shown = names
    .slice(0, max)
    .join(translateShare(locale, 'list.separator'));
  return names.length > max
    ? shown + translateShare(locale, 'list.more')
    : shown;
}
