// The rules of the sign-in and account pages that need no page: player IDs,
// return addresses, browsers inside apps and how times are written.
import { formatDate, formatDateTime } from '@holodori/og/date-format';

import type { AccountErrorResponse } from './account-types.ts';

/** What went wrong with a call to account-api. */
export interface AccountError {
  /** The API's code, or `network` when no answer came. */
  code: string;
  /** When the refused action works again (`too_many_attempts`, `sync_limit`). */
  retryAt: null | string;
  /** The in-game status just read (`code_not_in_status`). */
  status: null | string;
}

/**
 * The error of a failed `$fetch`: the API's own, or `network` for anything
 * else (no connection, a time-out, a proxy's error page).
 * @param error - What the call threw.
 */
export function accountError(error: unknown): AccountError {
  const body = (error as { data?: Partial<AccountErrorResponse> } | null)?.data
    ?.error;
  return {
    code: typeof body?.code === 'string' ? body.code : 'network',
    retryAt: body?.retryAt ?? null,
    status: body?.status ?? null,
  };
}

/** The error of a call whose person has signed out since. */
export function sessionOver(): Error {
  return Object.assign(new Error('The session is over.'), {
    data: { error: { code: 'unauthorized' } },
  });
}

/** How long a player ID is. */
export const playerIdLength = 8;

/**
 * A player ID as the game writes it: no spaces around or inside, capitals,
 * and plain letters for the full-width ones a Japanese keyboard gives.
 * @param text - What was typed or pasted.
 */
export function normalizePlayerId(text: string): string {
  return text.normalize('NFKC').replaceAll(/\s+/g, '').toUpperCase();
}

/** @param id - A normalised player ID. */
export function isPlayerId(id: string): boolean {
  return /^[\dA-Z]{8}$/.test(id);
}

/**
 * The page to go back to after signing in, when it is one of this site's:
 * its path, query and hash. Null for another site, or for the login page.
 * @param value - The `return_to` of the login page's address.
 * @param origin - The site's origin.
 */
export function returnPath(value: unknown, origin: string): null | string {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return null;
  }
  // `/.//example.com` is a path of this site that reads as another one.
  if (url.origin !== new URL(origin).origin || url.pathname.startsWith('//'))
    return null;
  if (/\/login\/?$/.test(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}

/** An app whose own browser Google refuses to sign in (P6AuthStates 5). */
export type AppBrowser = 'line' | 'other';

/**
 * The app whose built-in browser this is, or null in a browser of its own,
 * and in any that is not known: those get the normal button.
 * @param userAgent - `navigator.userAgent`.
 */
export function appBrowser(userAgent: string): AppBrowser | null {
  if (/\bLine\//i.test(userAgent)) return 'line';
  // Facebook and Messenger, Instagram, Threads, X, TikTok, WeChat, and any
  // Android web view.
  return /\bFBA[NV]\b|\bFB_IAB\b|Instagram|Barcelona|Twitter|musical_ly|BytedanceWebview|TikTok|MicroMessenger|; wv\)/.test(
    userAgent,
  )
    ? 'other'
    : null;
}

/** What makes LINE open a link in the phone's browser. */
export const lineParameter = 'openExternalBrowser';

/**
 * An address that opens in the phone's browser from inside an app, or null
 * where there is no way to ask for that (a desktop app).
 * @param href - The page's address.
 * @param app - The app the page is in.
 * @param userAgent - `navigator.userAgent`.
 */
export function browserUrl(
  href: string,
  app: AppBrowser,
  userAgent: string,
): null | string {
  const url = new URL(href);
  if (app === 'line') {
    url.searchParams.set(lineParameter, '1');
    return url.href;
  }
  if (/Android/.test(userAgent)) {
    url.hash = '';
    return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.slice(0, -1)};action=android.intent.action.VIEW;end`;
  }
  if (/iPhone|iPad|iPod/.test(userAgent)) return `x-safari-${url.href}`;
  return null;
}

/**
 * How long ago something was: null within the last minute (the page's own
 * "just now"), minutes, then hours, and from a day on the date and time.
 * @param time - An ISO time.
 * @param now - The current time in milliseconds.
 * @param language - The language tag of the page.
 */
export function timeAgo(
  time: string,
  now: number,
  language: string,
): null | string {
  const minutes = Math.floor((now - Date.parse(time)) / 60_000);
  if (minutes < 1) return null;
  if (minutes >= 24 * 60) return formatDateTime(time);
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'always' });
  return minutes < 60
    ? format.format(-minutes, 'minute')
    : format.format(-Math.floor(minutes / 60), 'hour');
}

/**
 * When something works again or ends: "23:40" today, with the date on any
 * other day.
 * @param time - An ISO time.
 * @param now - The current time in milliseconds.
 */
export function clockTime(time: string, now: number): string {
  const full = formatDateTime(time);
  return formatDate(time) === formatDate(now) ? full.split(' ')[1]! : full;
}

/**
 * The time left as "9:12", and "0:00" once it is over.
 * @param time - An ISO time.
 * @param now - The current time in milliseconds.
 */
export function timeLeft(time: string, now: number): string {
  const seconds = Math.max(0, Math.ceil((Date.parse(time) - now) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
