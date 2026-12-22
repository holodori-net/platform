import { accountHintKey } from '~/composables/useAccount';
import { translateAccount } from '~/utils/account-messages';

/**
 * Finds out who is signed in once the page runs, and again when its tab comes
 * back (another tab may have signed in or out, and the number of unread
 * notifications moves). `signed_in=1` in the address means Google just sent
 * the visitor back here.
 */
export default defineNuxtPlugin(() => {
  const { check, clear, refresh, status } = useAccount();
  const { site } = useSite();
  const { show } = useToast();
  const router = useRouter();

  onNuxtReady(async () => {
    const { signed_in: signedIn, ...query } = router.currentRoute.value.query;
    if (signedIn === undefined) return check();
    void router.replace({ hash: router.currentRoute.value.hash, query });
    await refresh();
    if (status.value === 'in')
      show(translateAccount(site.value, 'toast.loggedIn'));
  });
  function checkAgain() {
    if (document.visibilityState === 'visible' && status.value !== 'unknown')
      void check();
  }
  document.addEventListener('visibilitychange', checkAgain);
  // Signing in or out in another window shows here at once, and a page the
  // browser kept from before is not trusted to be current.
  window.addEventListener('storage', ({ key, newValue }) => {
    if (key === accountHintKey && newValue === null) clear();
    else if (key === accountHintKey || key === null) void check();
  });
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted) checkAgain();
  });
});
