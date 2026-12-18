import { useAssetUrl } from '~/utils/game-assets';
import {
  defaultIconMember,
  type ThemeIconImages,
  themeIcons,
} from '~/utils/site-icon';

/**
 * The site's icons (P1Icon) for the member whose theme shows, or the
 * default member: the header logo, the favicon and the Apple touch icon.
 * Each member's images are fetched once (`GET /members/{id}`, 2 KB).
 */
export function useSiteIcon() {
  const theme = useTheme();
  const { game } = useSite();
  const asset = useAssetUrl();
  /** The theme images of each member fetched so far; null when unknown. */
  const images = useState<Record<string, null | ThemeIconImages>>(
    'site-icons',
    () => ({}),
  );
  const member = computed(() => theme.member.value ?? defaultIconMember);
  /**
   * The member whose icons show: it follows `member` once that member's
   * images have loaded, so a theme change keeps the old icons meanwhile
   * instead of flashing the static default ones.
   */
  const shown = useState('site-icon-member', () => member.value);

  const baseURL = apiBase();
  async function load(id: string) {
    if (id in images.value) return;
    const detail = await $fetch<{
      theme?: null | { images?: ThemeIconImages };
    }>(`/members/${encodeURIComponent(id)}`, {
      baseURL,
      query: { game: game.value },
    }).catch(() => null);
    images.value = { ...images.value, [id]: detail?.theme?.images ?? null };
  }

  watchEffect(() => {
    if (member.value in images.value) shown.value = member.value;
  });
  const icons = computed(() => themeIcons(images.value[shown.value], asset));
  return { icons, load, member };
}
