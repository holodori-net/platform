import {
  type MemberMessageKey,
  translateMember,
} from '~/utils/member-messages';

/** The member page's texts in the current site locale. */
export function useMemberText() {
  const { site } = useSite();
  return (key: MemberMessageKey, params?: Record<string, number | string>) =>
    translateMember(site.value, key, params);
}
