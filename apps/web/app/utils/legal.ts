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

/** The languages the documents are written in; Chinese prevails. */
export type LegalLocale = 'en' | 'zh-TW';

export interface LegalDocument {
  texts: Record<LegalLocale, LegalText>;
  /** The day the current text went live, `yyyy/MM/dd`. */
  updated: string;
}

/** The language a site locale reads the documents in: no Japanese version. */
export function legalLocale(site: SiteLocale): LegalLocale {
  return site === 'zh-TW' ? 'zh-TW' : 'en';
}

/** The words around the text, in the document's own language. */
export const legalLabels = {
  en: {
    breadcrumb: 'Breadcrumb',
    home: 'Home',
    toc: 'On this page',
    updated: 'Last updated: ',
  },
  'zh-TW': {
    breadcrumb: '麵包屑',
    home: '首頁',
    toc: '本頁內容',
    updated: '最後更新：',
  },
} satisfies Record<LegalLocale, Record<string, string>>;
