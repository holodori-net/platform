import type { MembersResponse } from '~/utils/api-types';

export interface MemberFace {
  icon: null | string;
  name: string;
}

/**
 * The members' names and icons by id, for the oshi of a game account. They
 * load once per game language, in the browser, when a component first asks.
 */
export function useMemberFaces() {
  const { game } = useSite();
  const assetUrl = useAssetUrl();
  const faces = useState<Record<string, Record<string, MemberFace>>>(
    'member-faces',
    () => ({}),
  );
  const pending = useState<Record<string, boolean>>(
    'member-faces-pending',
    () => ({}),
  );
  async function load() {
    const key = game.value;
    if (faces.value[key] || pending.value[key]) return;
    pending.value[key] = true;
    try {
      const { members } = await $fetch<MembersResponse>('/members', {
        baseURL: apiBase(),
        query: { game: key },
      });
      faces.value = {
        ...faces.value,
        [key]: Object.fromEntries(
          members.map((member) => [
            member.id,
            { icon: member.images?.icon ?? null, name: member.name },
          ]),
        ),
      };
    } catch {
      // The account shows without its member's name and picture.
    } finally {
      pending.value[key] = false;
    }
  }
  onMounted(load);
  watch(game, load);
  return (id: null | string | undefined) => {
    const face = id ? faces.value[game.value]?.[id] : undefined;
    return face
      ? { icon: assetUrl(face.icon) ?? null, name: face.name }
      : { icon: null, name: null };
  };
}
