/** A picture the shared viewer shows (PictureViewer). */
export interface ViewerPicture {
  /** Cut out of its background: it keeps a margin and gets a soft light. */
  cutout?: boolean;
  /** The original file: the viewer never makes do with a smaller copy. */
  image: null | string;
  /** Drawn on top of it, such as what a shared package holds. */
  item?: { image: null | string; preview: null | string };
  key: string;
  /** The language of the name, when it is the game's. */
  lang?: string;
  name: string;
  /** What the page shows of it: stands in until the original is there. */
  preview: null | string;
  /** Width over height where the file is stored in other proportions. */
  ratio?: number;
  /** The original's usual size, to lay it out before it has come. */
  size?: readonly [width: number, height: number];
  /** What it is or where it is from, under the name. */
  source: string;
}

interface Point {
  x: number;
  y: number;
}
interface Size {
  height: number;
  width: number;
}
export interface Rect extends Point, Size {}

/** Drawn at most at twice its own size: larger only shows its pixels. */
const MAX_ENLARGED = 2;

/**
 * The picture as large as the space allows, whole and in the middle.
 * @param picture - Its own size, or its proportions when `known` is false.
 * @param space - Where it may be.
 * @param known - Whether the size is the original's.
 */
export function fitPicture(picture: Size, space: Rect, known = true): Rect {
  const scale = Math.max(
    0,
    Math.min(
      space.width / picture.width,
      space.height / picture.height,
      known ? MAX_ENLARGED : Infinity,
    ),
  );
  const width = picture.width * scale;
  const height = picture.height * scale;
  return {
    height,
    width,
    x: space.x + (space.width - width) / 2,
    y: space.y + (space.height - height) / 2,
  };
}

/** How the picture is enlarged further: its size over the fitted one, and how far its middle moved. */
export interface Zoom extends Point {
  scale: number;
}
export const noZoom: Zoom = { scale: 1, x: 0, y: 0 };

/** How many times the fitted size the original is. */
export const originalScale = (picture: Size, fitted: Rect) =>
  fitted.width ? picture.width / fitted.width : 1;

/** The most it zooms to: the original's size or twice the fitted one. */
export const maxScale = (picture: Size, fitted: Rect) =>
  Math.max(originalScale(picture, fitted), MAX_ENLARGED);

/**
 * Keeps the edges of a zoomed picture at or beyond the window's; along a side
 * that is shorter than the window's it stays in the middle.
 */
export function clampZoom(zoom: Zoom, fitted: Rect, view: Size): Zoom {
  if (zoom.scale <= 1) return noZoom;
  const along = (moved: number, start: number, size: number, room: number) => {
    const middle = start + size / 2;
    const half = (size * zoom.scale) / 2;
    if (half * 2 <= room) return room / 2 - middle;
    return Math.min(half - middle, Math.max(room - half - middle, moved));
  };
  return {
    scale: zoom.scale,
    x: along(zoom.x, fitted.x, fitted.width, view.width),
    y: along(zoom.y, fitted.y, fitted.height, view.height),
  };
}

/** Zooms to a scale while what lies under the point stays under it. */
export function zoomAt(
  zoom: Zoom,
  scale: number,
  point: Point,
  fitted: Rect,
): Zoom {
  const by = scale / zoom.scale;
  const middleX = fitted.x + fitted.width / 2;
  const middleY = fitted.y + fitted.height / 2;
  return {
    scale,
    x: point.x - middleX - (point.x - middleX - zoom.x) * by,
    y: point.y - middleY - (point.y - middleY - zoom.y) * by,
  };
}
