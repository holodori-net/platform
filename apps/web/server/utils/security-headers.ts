/** The sources a page of the site loads from, by the deployment's settings. */
export function contentSecurityPolicy(config: {
  accountApiBase: string;
  apiBase: string;
  assetsBase: string;
  ogBase: string;
}): string {
  // A setting can be empty or a path, when the site itself answers for it.
  const origins = (...urls: string[]) => [
    ...new Set(urls.flatMap((url) => URL.parse(url)?.origin ?? [])),
  ];
  // Google Analytics, as its documentation lists them.
  const analytics = [
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://*.googletagmanager.com',
  ];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'base-uri': ["'self'"],
    'connect-src': [
      "'self'",
      ...origins(
        config.apiBase,
        config.accountApiBase,
        config.assetsBase,
        config.ogBase,
      ),
      // The page reads the font stylesheet with CORS and stores its files.
      'https://fonts.googleapis.com',
      'https://fonts.gstatic.com',
      ...analytics,
      // The Google tag sends part of its measurement here.
      'https://www.google.com',
    ],
    'font-src': ["'self'", 'https://fonts.gstatic.com'],
    'form-action': ["'self'", ...origins(config.accountApiBase)],
    'frame-ancestors': ["'self'"],
    'img-src': [
      "'self'",
      'data:',
      'blob:',
      ...origins(config.assetsBase, config.ogBase),
      ...analytics,
    ],
    'media-src': ["'self'", 'blob:', ...origins(config.assetsBase)],
    'object-src': ["'none'"],
    // Nuxt writes its state and the theme script into the page.
    'script-src': ["'self'", "'unsafe-inline'", ...analytics.slice(2)],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'worker-src': ["'self'", 'blob:'],
    'report-uri': ['/csp-report'],
  };
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ');
}

/** The most different lines one process writes; reports come from anyone. */
const MAX_LINES = 200;

/**
 * The log line of a browser's report: only which rule and which origin, not
 * the page or anything about the visitor. Null for what is not a report and
 * for browser extensions.
 */
export function reportLine(body: unknown): null | string {
  const report = (body as { 'csp-report'?: Record<string, unknown> } | null)?.[
    'csp-report'
  ];
  if (typeof report !== 'object' || report === null) return null;
  const directive =
    report['effective-directive'] ?? report['violated-directive'];
  const blocked = report['blocked-uri'];
  if (typeof directive !== 'string' || typeof blocked !== 'string') return null;
  if (!/^[a-z-]{1,40}/.test(directive)) return null;
  let source: string;
  if (/^[a-z-]{1,40}$/.test(blocked)) source = blocked;
  else {
    const url = URL.parse(blocked);
    if (!url) return null;
    if (url.protocol.endsWith('-extension:')) return null;
    source = url.host ? `${url.protocol}//${url.host}` : url.protocol;
  }
  return `csp: ${/^[a-z-]{1,40}/.exec(directive)![0]} ${source.slice(0, 120)}`;
}

/** Whether a line is new to this process and still fits. */
export function firstTime(line: string, seen: Set<string>): boolean {
  if (seen.has(line) || seen.size >= MAX_LINES) return false;
  seen.add(line);
  return true;
}
