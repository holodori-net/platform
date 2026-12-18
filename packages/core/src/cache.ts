/**
 * The Cloudflare `Cache-Tag` of every answer whose content follows the live
 * data version: API answers without `mv` and link preview images without
 * `v`. A data release purges this one tag (the orchestrator's release step),
 * which leaves the versioned, immutable answers alone. Cloudflare strips the
 * header before an answer reaches a browser.
 */
export const LATEST_CACHE_TAG = 'holodori-latest';
