import type { AccountUser, MeResponse } from '~/utils/account-types';

import { accountError, sessionOver } from '~/utils/account';

/**
 * Whether this browser signed in before. The session cookie itself is out of
 * a page's reach, and asking the account service about every visitor would
 * send it a request for each page view, so only these browsers ask.
 */
export const accountHintKey = 'hd_account';
function readHint(): boolean {
  try {
    return localStorage.getItem(accountHintKey) !== null;
  } catch {
    return false;
  }
}
function writeHint(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem(accountHintKey, '1');
    else localStorage.removeItem(accountHintKey);
  } catch {
    // Storage is off: the header knows the account on its own pages only.
  }
}
/**
 * Marks the page of a signed-in browser before its first paint, so the
 * header's sign-in button of the server's page does not flash.
 */
export const accountHintScript = `try{if(localStorage.getItem('${accountHintKey}'))document.documentElement.dataset.account=''}catch{}`;

let loading: null | Promise<boolean> = null;
/**
 * Goes up whenever the page stops showing a person. An answer that was asked
 * for before that is about someone who is gone, so it is never used.
 */
let era = 0;

/**
 * The visitor's account, known in the browser only: the server never asks
 * for it, so no page it renders (and the service worker stores) holds
 * personal data.
 */
export function useAccount() {
  const base = useRuntimeConfig().public.accountApiBase;
  /** `unknown` until the first answer. */
  const status = useState<'error' | 'in' | 'out' | 'unknown'>(
    'account-status',
    () => 'unknown',
  );
  const user = useState<AccountUser | null>('account-user', () => null);

  /** The account is gone from this browser. */
  function clear() {
    era += 1;
    loading = null;
    user.value = null;
    status.value = 'out';
    writeHint(false);
  }

  /**
   * Calls the account service; a refused session signs the page out. The
   * answer to a call that outlived its person fails like a refused session.
   */
  async function call<T>(
    path: string,
    options: {
      body?: Record<string, unknown>;
      method?: 'DELETE' | 'GET' | 'POST' | 'PUT';
      responseType?: 'blob';
      timeout?: number;
    } = {},
  ): Promise<T> {
    const mine = era;
    try {
      const answer = await $fetch<T>(path, {
        baseURL: base,
        credentials: 'include',
        retry: 0,
        timeout: 20_000,
        ...options,
      } as Parameters<typeof $fetch<T>>[1]);
      if (mine !== era) throw sessionOver();
      return answer;
    } catch (error) {
      if (mine !== era) throw sessionOver();
      if (accountError(error).code === 'unauthorized') clear();
      throw error;
    }
  }

  async function fetchUser(): Promise<boolean> {
    try {
      const response = await call<MeResponse>('/v1/me');
      if (response.user) {
        // Another tab signed in with another account.
        if (user.value && user.value.id !== response.user.id) era += 1;
        user.value = response.user;
        status.value = 'in';
        writeHint(true);
      } else clear();
      return true;
    } catch (error) {
      if (accountError(error).code === 'unauthorized') return true;
      // Whom the page shows stays; without anyone it is an error.
      if (!user.value) status.value = 'error';
      return false;
    }
  }
  /**
   * Reads the account again; calls at the same time share one request.
   * Resolves to whether the service answered.
   */
  function refresh(): Promise<boolean> {
    if (loading) return loading;
    const mine = fetchUser().finally(() => {
      if (loading === mine) loading = null;
    });
    loading = mine;
    return mine;
  }
  /**
   * Reads the account in a browser that signed in before, and in a page that
   * still shows one (another tab may have signed out).
   */
  async function check() {
    if (readHint() || user.value) await refresh();
    else if (status.value === 'unknown' && !loading) status.value = 'out';
  }

  async function logout() {
    await call('/auth/logout', { method: 'POST' });
  }

  return { base, call, check, clear, logout, refresh, status, user };
}
