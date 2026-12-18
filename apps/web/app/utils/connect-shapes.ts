/**
 * The connect-effect ranges (`skill_tree_connect_effect_extent-*`), in the
 * order of the connect-range filter (P1ConnectFilter). A range has no name:
 * it is shown as a picture of its cells.
 */
const shapes = [
  'center_area-005',
  'center_area-002',
  'center_area-001',
  'center_area-003',
  'general_purpose_area-002',
  'general_purpose_area-001',
  'card_area-001',
  'content_area-001',
  'card_area-005',
  'content_area-005',
  'card_area-002',
  'content_area-002',
  'card_area-003',
  'content_area-003',
  'leader_area-002',
  'leader_area-001',
  'center_area-004',
  'content_area-004',
  'card_area-004',
  'leader_area-003',
];

const prefix = 'skill_tree_connect_effect_extent-';

/** `skill_tree_connect_effect_extent-card_area-004` → `card_area-004`, the URL form. */
export const shapeKey = (extentId: string) =>
  extentId.startsWith(prefix) ? extentId.slice(prefix.length) : extentId;

const order = new Map(shapes.map((short, index) => [short, index]));

/** Sorts shape keys in the filter's order; unknown ones go last, by id. */
export const shapeOrder = (a: string, b: string) =>
  (order.get(a) ?? shapes.length) - (order.get(b) ?? shapes.length) ||
  (a < b ? -1 : a > b ? 1 : 0);

/**
 * The cells of a 5×5 picture of the range: the card's own cell (`origin`)
 * and the reached ones, centred (an odd leftover goes before the shape).
 */
export function shapeCells(positions: readonly { x: number; y: number }[]) {
  const xs = [0, ...positions.map((p) => p.x)];
  const ys = [0, ...positions.map((p) => p.y)];
  const size = Math.max(
    5,
    Math.max(...xs) - Math.min(...xs) + 1,
    Math.max(...ys) - Math.min(...ys) + 1,
  );
  const left =
    Math.min(...xs) -
    Math.ceil((size - (Math.max(...xs) - Math.min(...xs) + 1)) / 2);
  const top =
    Math.min(...ys) -
    Math.ceil((size - (Math.max(...ys) - Math.min(...ys) + 1)) / 2);
  const reached = new Set(positions.map((p) => `${p.x},${p.y}`));
  return {
    cells: Array.from({ length: size * size }, (_, index) => {
      const column = index % size;
      const row = Math.floor(index / size);
      const x = left + column;
      const y = top + row;
      return {
        column,
        on: reached.has(`${x},${y}`),
        origin: x === 0 && y === 0,
        row,
      };
    }),
    size,
  };
}
