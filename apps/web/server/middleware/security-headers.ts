import { contentSecurityPolicy } from '../utils/security-headers';

/**
 * What a page may load and where it may be shown. The policy only reports so
 * far (`/csp-report`), it blocks nothing; showing the site inside another
 * site's frame is refused. The headers without conditions are route rules
 * (nuxt.config.ts), as the build's files are answered before middleware runs.
 */
export default defineEventHandler((event) => {
  setHeader(event, 'Content-Security-Policy', "frame-ancestors 'self'");
  setHeader(
    event,
    'Content-Security-Policy-Report-Only',
    contentSecurityPolicy(useRuntimeConfig(event).public),
  );
});
