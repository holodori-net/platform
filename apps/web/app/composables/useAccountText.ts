import {
  type AccountMessageKey,
  separators,
  translateAccount,
} from '~/utils/account-messages';

/** The sign-in, account and notification texts in the current site locale. */
export function useAccountText() {
  const { site } = useSite();
  const a = (
    key: AccountMessageKey,
    params?: Record<string, number | string>,
  ) => translateAccount(site.value, key, params);
  /** Facts on one line, as the language separates them. */
  const facts = (...parts: (null | string | undefined)[]) =>
    parts.filter(Boolean).join(separators[site.value]);
  return { a, facts };
}
