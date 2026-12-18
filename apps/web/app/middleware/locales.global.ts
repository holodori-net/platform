import { isGameLocale, isSiteLocale } from '~/utils/locales';

// /{siteLocale}/{gameLocale}/…: unknown locales are a 404.
export default defineNuxtRouteMiddleware((to) => {
  const { game, site } = to.params;
  if (site === undefined) return;
  if (!isSiteLocale(String(site)) || !isGameLocale(String(game ?? '')))
    return abortNavigation(
      createError({ statusCode: 404, statusMessage: 'Not found' }),
    );
});
