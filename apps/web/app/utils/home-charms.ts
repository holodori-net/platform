/** How many charms the introduction holds on the widest screens. */
export const charmCount = 6;

/** Up to `count` different entries of `all`, in random order. */
export function pickCharms(
  all: readonly string[],
  count = charmCount,
  random: () => number = Math.random,
): string[] {
  const pool = [...new Set(all)];
  const picked: string[] = [];
  while (picked.length < count && pool.length > 0)
    picked.push(...pool.splice(Math.floor(random() * pool.length), 1));
  return picked;
}
