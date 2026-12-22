import type { SiteLocale } from './locales';

/** A run of a clause: plain text, a bold term or a link. */
export type LegalInline =
  string | { bold: string } | { href: string; text: string };

/** A paragraph, or a list of them. */
export type LegalBlock = LegalInline[] | { list: LegalInline[][] };

export interface LegalText {
  intro: string;
  sections: { blocks: LegalBlock[]; id: string; title: string }[];
  title: string;
}

export interface LegalDocument {
  /** The text for each site language; the Traditional Chinese one prevails. */
  texts: Record<SiteLocale, LegalText>;
  /** The day the current text went live, `yyyy/MM/dd`. */
  updated: string;
}

/** The words around the text. */
export const legalLabels = {
  en: {
    breadcrumb: 'Breadcrumb',
    home: 'Home',
    toc: 'On this page',
    updated: 'Last updated: ',
  },
  ja: {
    breadcrumb: 'パンくずリスト',
    home: 'ホーム',
    toc: 'このページの内容',
    updated: '最終更新日：',
  },
  'zh-TW': {
    breadcrumb: '麵包屑',
    home: '首頁',
    toc: '本頁內容',
    updated: '最後更新：',
  },
} satisfies Record<SiteLocale, Record<string, string>>;
