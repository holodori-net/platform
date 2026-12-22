import type { SiteLocale } from './locales';

// The texts of the about and changelog pages, kept apart from `messages.ts`
// so these pages load them alone.
const zhTW = {
  'about.data.changelog.after': '，頁尾顯示目前的資料版本。',
  'about.data.changelog.before': '每次更新的內容列在',
  'about.data.fetch':
    '資料於遊戲更新後自動擷取、整理並上線，通常在更新後一小時內反映。',
  'about.data.languages': '資料提供繁體中文、日文、英文等遊戲語言。',
  'about.data.removed':
    '已從遊戲中移除的卡片會保留並加上標示，不會從本站消失。',
  'about.data.title': '資料來源與更新',
  'about.disclaimer.rights':
    '遊戲中的圖片、文字、角色與其他素材，著作權皆屬於其權利人；本站只為介紹與查詢而引用。權利人如希望移除特定內容，本站會儘速處理。',
  'about.disclaimer.title': '非官方聲明與著作權',
  'about.disclaimer.unofficial': '本站與遊戲營運方沒有關係，也沒有受其委託。',
  'about.install.body':
    '本站可以像 App 一樣安裝，安裝後看過的頁面在離線時也能開啟。',
  'about.install.chrome':
    '按頁首的「安裝」按鈕，或瀏覽器選單中的「安裝應用程式」。',
  'about.install.chrome.title': 'Android、電腦版 Chrome／Edge',
  'about.install.ios.after': '，再選「加入主畫面」。',
  'about.install.ios.before': '點分享按鈕',
  'about.install.ios.title': 'iPhone、iPad（Safari）',
  'about.install.title': '加到主畫面',
  'about.intro.body':
    '本站是 hololive Dreams（ホロドリ）的非官方遊戲資料庫，收錄遊戲內的各項資料，方便查詢、篩選與比較；遊戲更新後資料會自動補上。',
  'about.intro.title': '這個網站是什麼',
  'about.toc': '本頁內容',
  'breadcrumb.label': '麵包屑',
  'changelog.added': '新增卡片',
  'changelog.colon': '：',
  'changelog.comma': '、',
  'changelog.changed': '數值調整',
  'changelog.empty': '還沒有更新紀錄。',
  'changelog.end': '已經是最早的版本',
  'changelog.intro': '每次遊戲資料更新後自動產生。時間為你的時區。',
  'changelog.more': '載入更多版本',
  'changelog.moreFailed': '更早的版本載入失敗',
  'changelog.removed': '移除',
  'changelog.songsAdded': '新增歌曲',
  'changelog.songsRemoved': '移除歌曲',
  'changelog.songUnit': '首',
  'changelog.songUnit.one': '首',
  'changelog.total': '總數',
  'changelog.totalCards': '卡片 {n} 張',
  'changelog.totalSongs': '歌曲 {n} 首',
  'changelog.unit': '張',
  'changelog.unit.one': '張',
};

export type AboutMessageKey = keyof typeof zhTW;

const ja: Record<AboutMessageKey, string> = {
  'about.data.changelog.after':
    'に載せています。フッターには現在のデータバージョンを表示しています。',
  'about.data.changelog.before': '更新ごとの内容は',
  'about.data.fetch':
    'データはゲームの更新後に自動で取得・整理して公開します。通常は更新から 1 時間以内に反映されます。',
  'about.data.languages':
    'データは繁体字中国語・日本語・英語などのゲーム言語で提供しています。',
  'about.data.removed':
    'ゲームから削除されたカードは印を付けて残し、サイトからは消えません。',
  'about.data.title': 'データの取得元と更新',
  'about.disclaimer.rights':
    'ゲーム内の画像・テキスト・キャラクターなどの素材の著作権は各権利者に帰属します。当サイトは紹介と検索のために引用しています。権利者の方が特定の内容の削除をご希望の場合は、速やかに対応します。',
  'about.disclaimer.title': '非公式であることと著作権',
  'about.disclaimer.unofficial':
    '当サイトはゲームの運営とは関係がなく、委託も受けていません。',
  'about.install.body':
    'このサイトはアプリのようにインストールできます。インストールすると、開いたことのあるページはオフラインでも開けます。',
  'about.install.chrome':
    'ヘッダーの「インストール」ボタン、またはブラウザのメニューの「アプリをインストール」を押します。',
  'about.install.chrome.title': 'Android、パソコンの Chrome／Edge',
  'about.install.ios.after': 'を押し、「ホーム画面に追加」を選びます。',
  'about.install.ios.before': '共有ボタン',
  'about.install.ios.title': 'iPhone、iPad（Safari）',
  'about.install.title': 'ホーム画面に追加',
  'about.intro.body':
    '当サイトは hololive Dreams（ホロドリ）の非公式データベースです。ゲーム内の各種データを収録し、検索・絞り込み・比較ができます。ゲームの更新後、データは自動で追加されます。',
  'about.intro.title': 'このサイトについて',
  'about.toc': 'このページの内容',
  'breadcrumb.label': 'パンくずリスト',
  'changelog.added': '追加カード',
  'changelog.colon': '：',
  'changelog.comma': '、',
  'changelog.changed': '数値調整',
  'changelog.empty': '更新履歴はまだありません。',
  'changelog.end': 'これが最初のバージョンです',
  'changelog.intro':
    'ゲームデータの更新ごとに自動で作成されます。時刻はお使いのタイムゾーンです。',
  'changelog.more': 'さらにバージョンを読み込む',
  'changelog.moreFailed': '以前のバージョンを読み込めません',
  'changelog.removed': '削除',
  'changelog.songsAdded': '追加楽曲',
  'changelog.songsRemoved': '削除楽曲',
  'changelog.songUnit': '曲',
  'changelog.songUnit.one': '曲',
  'changelog.total': '総数',
  'changelog.totalCards': 'カード {n} 枚',
  'changelog.totalSongs': '楽曲 {n} 曲',
  'changelog.unit': '枚',
  'changelog.unit.one': '枚',
};

const en: Record<AboutMessageKey, string> = {
  'about.data.changelog.after':
    ', and the footer shows the current data version.',
  'about.data.changelog.before': 'What each update changed is listed in the ',
  'about.data.fetch':
    'Data is fetched, processed and published automatically after the game updates, usually within an hour.',
  'about.data.languages':
    'Data is available in the game languages, including Traditional Chinese, Japanese and English.',
  'about.data.removed':
    'Cards removed from the game are kept and marked; they do not disappear from this site.',
  'about.data.title': 'Data source and updates',
  'about.disclaimer.rights':
    'Images, text, characters and other material from the game belong to their rights holders; this site quotes them only to describe and look up the game. If a rights holder wants specific content removed, it will be handled promptly.',
  'about.disclaimer.title': 'Unofficial site and copyright',
  'about.disclaimer.unofficial':
    'This site is not affiliated with, or commissioned by, the operators of the game.',
  'about.install.body':
    'This site can be installed like an app. Once installed, pages you have opened before also open offline.',
  'about.install.chrome':
    'Press the Install button in the header, or “Install app” in the browser menu.',
  'about.install.chrome.title': 'Android, and Chrome or Edge on a computer',
  'about.install.ios.after': ', then choose “Add to Home Screen”.',
  'about.install.ios.before': 'Tap the share button',
  'about.install.ios.title': 'iPhone and iPad (Safari)',
  'about.install.title': 'Add to the home screen',
  'about.intro.body':
    'This site is an unofficial database for hololive Dreams. It collects the game’s data so you can look it up, filter it and compare it; new data is added automatically after the game updates.',
  'about.intro.title': 'What this site is',
  'about.toc': 'On this page',
  'breadcrumb.label': 'Breadcrumb',
  'changelog.added': 'Added',
  'changelog.colon': ': ',
  'changelog.comma': ', ',
  'changelog.changed': 'Changed',
  'changelog.empty': 'There are no updates yet.',
  'changelog.end': 'This is the earliest version',
  'changelog.intro':
    'Generated automatically after each game data update. Times are in your time zone.',
  'changelog.more': 'Load more versions',
  'changelog.moreFailed': 'The earlier versions could not be loaded',
  'changelog.removed': 'Removed',
  'changelog.songsAdded': 'Added',
  'changelog.songsRemoved': 'Removed',
  'changelog.songUnit': 'songs',
  'changelog.songUnit.one': 'song',
  'changelog.total': 'Total',
  'changelog.totalCards': '{n} cards',
  'changelog.totalSongs': '{n} songs',
  'changelog.unit': 'cards',
  'changelog.unit.one': 'card',
};

const messages: Record<SiteLocale, Record<AboutMessageKey, string>> = {
  en,
  ja,
  'zh-TW': zhTW,
};

/**
 * Translates an about or changelog page text.
 * @param locale - The site locale.
 * @param key - The message key.
 * @param params - Values for `{name}` placeholders.
 * @returns The text in that locale.
 */
export function translateAbout(
  locale: SiteLocale,
  key: AboutMessageKey,
  params: Record<string, number | string> = {},
): string {
  return messages[locale][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params[name] ?? `{${name}}`),
  );
}
