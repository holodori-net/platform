import type { SiteLocale } from './locales';

// The texts of installing, updating, being offline and loading a page, kept apart from
// `messages.ts` so they load with those parts alone.
const zhTW = {
  install: '安裝',
  'missing.body': '離線時只能開啟看過的頁面。連線恢復後會自動重新載入。',
  'missing.cards': '看已存的卡片',
  'missing.title': '這一頁還沒有離線版本',
  navLoading: '頁面載入中',
  offline: '目前離線。連線恢復後自動更新。',
  'offline.dated': '目前離線，顯示的是 {date} 的資料。連線恢復後自動更新。',
  pictureLoading: '圖片載入中…',
  update: '有新版本',
  'update.later': '稍後',
  'update.reload': '重新整理',
  'viewer.close': '關閉',
  'viewer.failed': '圖片無法載入',
  'viewer.fit': '符合畫面',
  'viewer.next': '下一張',
  'viewer.nth': '第 {n} 張',
  'viewer.original': '原尺寸',
  'viewer.pause': '暫停自動播放',
  'viewer.play': '繼續自動播放',
  'viewer.prev': '上一張',
  'viewer.retry': '再試一次',
  'viewer.run': '同一組的圖片',
  'viewer.screen': '全螢幕',
  'viewer.window': '離開全螢幕',
};

export type AppMessageKey = keyof typeof zhTW;

const ja: Record<AppMessageKey, string> = {
  install: 'インストール',
  'missing.body':
    'オフラインでは、開いたことのあるページだけ表示できます。接続が戻ると自動で読み込み直します。',
  'missing.cards': '保存済みのカードを見る',
  'missing.title': 'このページはまだオフラインで開けません',
  navLoading: 'ページを読み込み中',
  offline: 'オフラインです。接続が戻ると自動で更新します。',
  'offline.dated':
    'オフラインです。{date} 時点のデータを表示しています。接続が戻ると自動で更新します。',
  pictureLoading: '画像を読み込み中…',
  update: '新しいバージョンがあります',
  'update.later': 'あとで',
  'update.reload': '再読み込み',
  'viewer.close': '閉じる',
  'viewer.failed': '画像を読み込めません',
  'viewer.fit': '画面に合わせる',
  'viewer.next': '次へ',
  'viewer.nth': '{n} 枚目',
  'viewer.original': '原寸',
  'viewer.pause': '自動再生を一時停止',
  'viewer.play': '自動再生を再開',
  'viewer.prev': '前へ',
  'viewer.retry': '再試行',
  'viewer.run': '同じグループの画像',
  'viewer.screen': '全画面',
  'viewer.window': '全画面を終了',
};

const en: Record<AppMessageKey, string> = {
  install: 'Install',
  'missing.body':
    'Offline, only pages you have opened before are available. This page reloads by itself once you are back online.',
  'missing.cards': 'See the saved cards',
  'missing.title': 'This page has no offline copy yet',
  navLoading: 'Loading the page',
  offline: 'You are offline. This updates by itself once you are back online.',
  'offline.dated':
    'You are offline and seeing the data of {date}. This updates by itself once you are back online.',
  pictureLoading: 'Loading the image…',
  update: 'A new version is available',
  'update.later': 'Later',
  'update.reload': 'Reload',
  'viewer.close': 'Close',
  'viewer.failed': "Can't load the image",
  'viewer.fit': 'Fit to screen',
  'viewer.next': 'Next',
  'viewer.nth': 'Image {n}',
  'viewer.original': 'Original size',
  'viewer.pause': 'Pause the slideshow',
  'viewer.play': 'Play the slideshow',
  'viewer.prev': 'Previous',
  'viewer.retry': 'Try again',
  'viewer.run': 'Images of this group',
  'viewer.screen': 'Full screen',
  'viewer.window': 'Leave full screen',
};

const messages: Record<SiteLocale, Record<AppMessageKey, string>> = {
  en,
  ja,
  'zh-TW': zhTW,
};

export function translateApp(
  locale: SiteLocale,
  key: AppMessageKey,
  params: Record<string, number | string> = {},
): string {
  return messages[locale][key].replace(/\{(\w+)\}/g, (_, name: string) =>
    String(params[name] ?? `{${name}}`),
  );
}
