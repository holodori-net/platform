/** The browser's install prompt, which only Chromium browsers have. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Keeps `useAppState` current and registers the service worker
 * (`public/sw.js`). Provides `$app.install()` and `$app.update()`.
 */
export default defineNuxtPlugin(() => {
  const { installable, online, updateWaiting } = useAppState();
  const config = useRuntimeConfig().public;

  // --- Online ---
  onNuxtReady(() => {
    online.value = navigator.onLine;
  });
  window.addEventListener('offline', () => {
    online.value = false;
  });
  window.addEventListener('online', () => {
    online.value = true;
    // What was drawn from stored copies is read again.
    void refreshNuxtData();
  });

  // --- Install ---
  let prompt: InstallPromptEvent | undefined;
  window.addEventListener('beforeinstallprompt', (event) => {
    // The header's button opens the prompt instead of the browser's own bar.
    event.preventDefault();
    prompt = event as InstallPromptEvent;
    installable.value = true;
  });
  window.addEventListener('appinstalled', () => {
    prompt = undefined;
    installable.value = false;
  });
  /** Opens the browser's install dialog; true when the visitor accepts. */
  async function install(): Promise<boolean> {
    if (!prompt) return false;
    const asked = prompt;
    // A prompt can be used once.
    prompt = undefined;
    installable.value = false;
    await asked.prompt();
    return (await asked.userChoice).outcome === 'accepted';
  }

  // --- Service worker ---
  // Every page is read from the network when online, so a page is always
  // the latest version as it loads; a worker waits until a page of its own
  // version takes it. A page of an older version (one left open, or opened
  // offline) shows the notice instead.
  let registration: ServiceWorkerRegistration | undefined;
  let reloading = false;
  /** The app version a worker serves, from its address. */
  const versionOf = (worker: null | ServiceWorker | undefined) =>
    worker ? new URL(worker.scriptURL).searchParams.get('v') : null;
  /** Moves this page onto the latest version. */
  function update() {
    const waiting = registration?.waiting;
    // Online, a reload reads the latest page, which takes the worker of its
    // own version itself: one press lands on the latest version, however
    // many were missed. Offline, the waiting worker is the newest there is.
    if (!waiting || navigator.onLine) {
      window.location.reload();
      return;
    }
    reloading = true;
    waiting.postMessage({ type: 'activate' });
  }
  // A page of cards loads more than the browser lists by default (250), and
  // what falls off the list is not handed to the first worker.
  performance.setResourceTimingBufferSize?.(2000);
  // Not in development, where the files of a build change under it.
  if (!import.meta.dev && 'serviceWorker' in navigator) {
    const container = navigator.serviceWorker;
    const controlled = Boolean(container.controller);
    container.addEventListener('controllerchange', () => {
      if (reloading) {
        window.location.reload();
      } else if (versionOf(container.controller) !== config.appVersion) {
        // A page of a newer version took over: this one is behind.
        updateWaiting.value = true;
      } else if (controlled) {
        // This page took the worker of its own version.
        updateWaiting.value = false;
      } else {
        // The first worker has just taken this page: hand it what the page
        // loaded without it, so this page too opens offline.
        const seen = performance
          .getEntriesByType('resource')
          .map((entry) => entry.name);
        container.controller?.postMessage({
          page: window.location.href,
          type: 'seen',
          urls: [window.location.href, ...seen],
        });
        handFonts();
      }
    });
    // Font files mostly come from the browser's memory, past the worker: it
    // is told which ones the page uses whenever more of them have loaded.
    function handFonts() {
      const urls = loadedFonts();
      if (urls.length)
        container.controller?.postMessage({ type: 'seen', urls });
    }
    document.fonts.addEventListener('loadingdone', handFonts);
    void document.fonts.ready.then(handFonts);
    const query = new URLSearchParams({
      api: new URL(config.apiBase).origin,
      assets: new URL(config.assetsBase).origin,
      v: config.appVersion,
    });
    onNuxtReady(async () => {
      try {
        registration = await container.register(`/sw.js?${query}`);
      } catch {
        // Without a worker the site works as before, only not offline.
        return;
      }
      // Some browsers answer without a registration when workers are off.
      if (!registration) return;
      // Chromium can leave a worker waiting for good when it is asked to take
      // over while a page it would control is still loading, so the page
      // asks only once it has loaded and settled.
      const afterLoad = (run: () => void) => {
        const later = () => setTimeout(run, 1000);
        if (document.readyState === 'complete') later();
        else window.addEventListener('load', later, { once: true });
      };
      /** A worker that finished installing: taken if it is this version. */
      const installed = (worker: ServiceWorker) => {
        if (!container.controller) return;
        if (versionOf(worker) === config.appVersion)
          afterLoad(() => worker.postMessage({ type: 'activate' }));
        // One left waiting from an earlier visit is replaced by the worker
        // this page is installing; a worker of another version that waits
        // with none coming is newer than this page.
        else if (!registration?.installing) updateWaiting.value = true;
      };
      const found = (worker: null | ServiceWorker) => {
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed') installed(worker);
        });
      };
      if (registration.waiting) installed(registration.waiting);
      found(registration.installing);
      registration.addEventListener('updatefound', () =>
        found(registration?.installing ?? null),
      );
    });
  }

  return { provide: { app: { install, update } } };
});

/**
 * The files of the web fonts this page has loaded. The font stylesheet
 * splits each font into many files by character range, and the timing list
 * can miss them, so they are read from the stylesheet's rules instead.
 */
function loadedFonts(): string[] {
  const key = (family: string, weight: string, range: string) =>
    [family.replaceAll(/["']/g, ''), weight, range.replaceAll(/\s/g, '')]
      .join('|')
      .toLowerCase();
  const loaded = new Set<string>();
  for (const face of document.fonts)
    if (face.status === 'loaded')
      loaded.add(key(face.family, face.weight, face.unicodeRange));
  const urls: string[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const style = rule.style;
      const face = key(
        style.getPropertyValue('font-family'),
        style.getPropertyValue('font-weight') || 'normal',
        style.getPropertyValue('unicode-range') || 'U+0-10FFFF',
      );
      const url = /url\(["']?([^"')]+)/.exec(
        style.getPropertyValue('src'),
      )?.[1];
      if (url && loaded.has(face))
        urls.push(new URL(url, sheet.href ?? location.href).href);
    }
  }
  return urls;
}
