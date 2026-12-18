import { memberThemeRule } from '~/utils/member-theme';
import { themeName } from '~/utils/prefs';

/**
 * Which theme the page wears: the visitor's chosen member, or the member of
 * the page being read, in the light or dark variant of the color mode.
 *
 * A member's tokens come from the API as a stylesheet, fetched once per
 * member and kept as rules for the `html` element. Until a member's rules
 * are in, and for members without a theme, the site's own theme applies.
 */
export function useTheme() {
  const { prefs } = usePrefs();
  /** The rules of each member fetched so far; null for one without a theme. */
  const rules = useState<Record<string, null | string>>(
    'theme-rules',
    () => ({}),
  );
  /** The member whose page is open, when it asks for its own theme. */
  const pageMember = useState<null | string>('theme-page-member', () => null);
  /** Whether the system prefers dark; only the browser knows. */
  const systemDark = useState('theme-system-dark', () => false);

  const baseURL = apiBase();
  async function load(id: string) {
    if (id in rules.value) return;
    const css = await $fetch<string>(`/themes/${encodeURIComponent(id)}.css`, {
      baseURL,
      responseType: 'text',
    }).catch(() => null);
    const both = css
      ? [`${id}-light`, `${id}-dark`]
          .map((theme) => memberThemeRule(css, theme))
          .filter((rule) => rule !== null)
      : [];
    rules.value = {
      ...rules.value,
      [id]: both.length === 2 ? both.join('') : null,
    };
  }

  const wanted = computed(
    () =>
      (prefs.value.memberAuto ? pageMember.value : null) ??
      prefs.value.theme?.id ??
      null,
  );
  /** The member whose theme shows: the wanted one once its rules are in. */
  const member = computed(() =>
    wanted.value && rules.value[wanted.value] ? wanted.value : null,
  );
  const dark = computed(() =>
    prefs.value.mode === 'system'
      ? systemDark.value
      : prefs.value.mode === 'dark',
  );
  const name = computed(() => themeName(member.value, dark.value));
  const rule = computed(() =>
    member.value ? (rules.value[member.value] ?? null) : null,
  );

  return { dark, load, member, name, pageMember, rule, systemDark, wanted };
}
