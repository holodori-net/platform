<script setup lang="ts">
import { accountHintScript } from '~/composables/useAccount';
import { ogLocales, siteLanguageTags, siteLocales } from '~/utils/locales';
import { headerColors } from '~/utils/member-theme';

const { site } = useSite();
const { prefs } = usePrefs();
const theme = useTheme();
const siteIcon = useSiteIcon();
const nav = useNavProgress();
useNavProgressTracking();

// The visitor's own theme is fetched before the first render, so the page
// arrives already wearing it.
if (theme.wanted.value) await theme.load(theme.wanted.value);
watch(theme.wanted, (id) => {
  if (id) void theme.load(id);
});
// The icons of the member whose theme shows: in the header, the tab and
// the home screen, switched with the theme.
await siteIcon.load(siteIcon.member.value);
watch(siteIcon.member, (id) => void siteIcon.load(id));

// Only the browser knows whether the system prefers dark. The server renders
// the light variant; `followSystem` below corrects it before the first
// paint, and this keeps the page in step from then on.
if (import.meta.client) {
  const query = matchMedia('(prefers-color-scheme: dark)');
  theme.systemDark.value = query.matches;
  const follow = (event: MediaQueryListEvent) => {
    theme.systemDark.value = event.matches;
  };
  onMounted(() => query.addEventListener('change', follow));
  onBeforeUnmount(() => query.removeEventListener('change', follow));
}
const followSystem =
  "(function(e){if(e.dataset.mode==='system'&&matchMedia('(prefers-color-scheme: dark)').matches)e.dataset.theme=e.dataset.theme.replace(/light$/,'dark')})(document.documentElement)";

// The browser's own bars take the header's color: both variants when the
// page follows the system, else the one in effect.
const themeColors = computed(() => {
  const colors = headerColors(theme.rule.value);
  if (prefs.value.mode !== 'system')
    return [{ content: colors[prefs.value.mode], name: 'theme-color' }];
  return (['light', 'dark'] as const).map((variant) => ({
    content: colors[variant],
    media: `(prefers-color-scheme: ${variant})`,
    name: 'theme-color',
  }));
});

// Link previews: what every page shares. Pages add their own title,
// description, address and image (useShareMeta).
useSeoMeta({
  ogLocale: () => ogLocales[site.value],
  ogLocaleAlternate: () =>
    siteLocales
      .filter((locale) => locale !== site.value)
      .map((locale) => ogLocales[locale]),
  ogSiteName: 'holodori-net',
  ogType: 'website',
  twitterCard: 'summary_large_image',
});

useHead(() => ({
  htmlAttrs: {
    'data-mode': prefs.value.mode,
    'data-theme': theme.name.value,
    lang: siteLanguageTags[site.value],
  },
  link: [
    {
      // The only icon declared: search engines ask for more than 48px and
      // keep one icon per site, and browsers scale it down for the tab.
      href: siteIcon.icons.value.icon192,
      key: 'site-icon',
      rel: 'icon',
      sizes: '192x192',
      type: 'image/png',
    },
    {
      href: siteIcon.icons.value.apple,
      key: 'site-apple-icon',
      rel: 'apple-touch-icon',
    },
  ],
  meta: themeColors.value,
  script: [
    {
      innerHTML: followSystem,
      key: 'theme-follow-system',
      tagPriority: 'high',
    },
    { innerHTML: accountHintScript, key: 'account-hint', tagPriority: 'high' },
  ],
  style: theme.rule.value
    ? [{ innerHTML: theme.rule.value, key: 'member-theme' }]
    : [],
  titleTemplate: (title?: string) =>
    title ? `${title} | holodori-net` : 'holodori-net',
}));
</script>

<template>
  <div class="site-layout">
    <SiteNavProgress />
    <SiteHeader />
    <SiteOffline />
    <main
      class="site-main"
      :aria-busy="nav.phase.value === 'waiting' || undefined"
    >
      <slot />
    </main>
    <SiteFooter />
    <SiteUpdate />
    <SiteToast />
  </div>
</template>
