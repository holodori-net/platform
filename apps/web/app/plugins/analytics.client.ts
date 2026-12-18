/**
 * Google Analytics (GA4), the same web data stream as the old site. Only the
 * public site counts: a local, preview or CI build (another origin) loads
 * nothing. The stream's enhanced measurement sends a page view for each
 * in-app navigation (browser history events), so none is sent here.
 */
export default defineNuxtPlugin(() => {
  const { gaId, siteUrl } = useRuntimeConfig().public;
  if (!gaId || window.location.origin !== new URL(siteUrl).origin) return;

  const layer = ((window as unknown as { dataLayer?: unknown[] }).dataLayer ??=
    []);
  // gtag.js only takes `arguments` objects, not arrays.
  const gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    layer.push(arguments);
  } as (...args: unknown[]) => void;
  gtag('js', new Date());
  gtag('config', gaId);

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
  document.head.append(script);
});
