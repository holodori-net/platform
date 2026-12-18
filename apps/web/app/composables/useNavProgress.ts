import { createNavProgress, type NavProgressPhase } from '~/utils/nav-progress';

/**
 * Where a navigation is going while it waits for the new page, and the
 * phase of the bar that shows it (P1NavPending). Shared by the bar, the
 * header (whose link for the new page turns active at once) and the main
 * area (busy while it waits).
 */
export function useNavProgress() {
  const phase = useState<NavProgressPhase>('nav-progress', () => 'idle');
  /** The path the pending navigation goes to, or null. */
  const target = useState<null | string>('nav-progress-target', () => null);
  return { phase, target };
}

/** Follows the router; called once, by the layout. */
export function useNavProgressTracking() {
  const { phase, target } = useNavProgress();
  if (import.meta.server) return;
  const nuxtApp = useNuxtApp();
  const router = useRouter();
  const progress = createNavProgress({
    clearTimeout: (handle) => clearTimeout(handle),
    onChange: (next) => (phase.value = next),
    setTimeout: (run, ms) => setTimeout(run, ms),
  });
  // Only a change of path is a new page; a query change (filters, sort)
  // stays on the page and has its own feedback.
  const stopGuard = router.beforeEach((to, from) => {
    if (nuxtApp.isHydrating || to.path === from.path) return;
    target.value = to.path;
    progress.start();
  });
  // The link tapped for the navigation looks pressed until the new page
  // shows. The router hears of the navigation only after the click, so the
  // link is found from the click itself.
  let pressed: Element | null = null;
  const release = () => {
    pressed?.removeAttribute('data-nav-pressed');
    pressed = null;
  };
  const onClick = (event: MouseEvent) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = (event.target as Element | null)?.closest?.('a[href]');
    if (!(link instanceof HTMLAnchorElement)) return;
    if (link.target && link.target !== '_self') return;
    if (link.hasAttribute('download')) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname)
      return;
    release();
    // A card or song tile has more than one link to its page: the whole
    // tile looks pressed.
    pressed = link.closest('.card-tile, .music-tile') ?? link;
    pressed.setAttribute('data-nav-pressed', '');
  };
  document.addEventListener('click', onClick, true);
  const end = () => {
    target.value = null;
    release();
    progress.end();
  };
  const stopEnd = nuxtApp.hook('page:loading:end', end);
  const stopError = nuxtApp.hook('vue:error', end);
  const stopRouterError = router.onError(end);
  const stopAfter = router.afterEach((_to, _from, failure) => {
    if (failure) end();
  });
  onScopeDispose(() => {
    document.removeEventListener('click', onClick, true);
    release();
    stopGuard();
    stopEnd();
    stopError();
    stopRouterError();
    stopAfter();
    progress.dispose();
  });
}
