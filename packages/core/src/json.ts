/**
 * JSON with keys in sorted order, two-space indent and a final newline, so
 * the same data always serializes to the same bytes (and the same hash).
 */
export function stableJson(value: unknown): string {
  return `${JSON.stringify(
    value,
    (_key, inner: unknown) =>
      inner && typeof inner === 'object' && !Array.isArray(inner)
        ? Object.fromEntries(
            Object.entries(inner).sort(([a], [b]) =>
              a < b ? -1 : a > b ? 1 : 0,
            ),
          )
        : inner,
    2,
  )}\n`;
}
