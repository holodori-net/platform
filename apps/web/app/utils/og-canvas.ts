import type { OgNode } from '@holodori/og/templates';

import { canvasBlob, imageLoaded } from './image-export.ts';

/**
 * Draws an image tree of `@holodori/og`, made for the rendering service, in
 * the browser: the browser lays the tree out as hidden elements, and what it
 * laid out is painted on a canvas. So the image has one template, wherever it
 * is drawn. It knows the styles the card's tree uses and throws on others.
 */

/** Style numbers that are not pixels. */
const unitless = new Set(['flex', 'fontWeight', 'lineHeight', 'opacity']);

function element(node: OgNode | string): Node {
  if (typeof node === 'string') return document.createTextNode(node);
  const { children, height, src, style, width } = node.props;
  const made = document.createElement(node.type);
  if (made instanceof HTMLImageElement) {
    made.src = String(src);
    made.style.width = `${Number(width)}px`;
    made.style.height = `${Number(height)}px`;
    made.style.flexShrink = '0';
  }
  for (const [name, value] of Object.entries(style ?? {}))
    made.style.setProperty(
      name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`),
      typeof value === 'number' && !unitless.has(name)
        ? `${value}px`
        : String(value),
    );
  for (const child of Array.isArray(children) ? children : [children])
    if (child !== undefined) made.append(element(child));
  return made;
}

export interface Shadow {
  blur: number;
  color: string;
  spread: number;
  x: number;
  y: number;
}

/** The outer shadows of a computed `box-shadow`, the topmost first. */
export function parseShadows(value: string): Shadow[] {
  if (value === 'none') return [];
  return value.split(/,(?![^(]*\))/).map((part) => {
    const color = /[a-z]+\([^)]*\)/.exec(part)?.[0];
    const lengths = part
      .replace(color ?? '', '')
      .match(/-?[\d.]+(?=px)/g)
      ?.map(Number);
    if (!color || lengths?.length !== 4 || part.includes('inset'))
      throw new Error(`box-shadow ${part}`);
    const [x, y, blur, spread] = lengths as [number, number, number, number];
    return { blur, color, spread, x, y };
  });
}

/** The longest start of a text that fits with "…" after it. */
export function ellipsize(
  text: string,
  room: number,
  widthOf: (text: string) => number,
): string {
  if (widthOf(text) <= room) return text;
  const characters = [...text];
  while (characters.length && widthOf(`${characters.join('')}…`) > room)
    characters.pop();
  return `${characters.join('').trimEnd()}…`;
}

const clear = (color: string) =>
  color === 'transparent' || /^rgba\(.*, 0\)$/.test(color);

function paint(
  ctx: CanvasRenderingContext2D,
  target: HTMLElement,
  origin: DOMRect,
  scale: number,
) {
  const style = getComputedStyle(target);
  const box = target.getBoundingClientRect();
  const x = box.x - origin.x;
  const y = box.y - origin.y;
  const { height, width } = box;
  const radius = Math.min(
    parseFloat(style.borderTopLeftRadius) || 0,
    height / 2,
    width / 2,
  );
  const shape = (grow = 0) => {
    ctx.beginPath();
    ctx.roundRect(
      x - grow,
      y - grow,
      width + 2 * grow,
      height + 2 * grow,
      Math.max(0, radius + (radius ? grow : 0)),
    );
  };

  for (const shadow of parseShadows(style.boxShadow).reverse()) {
    ctx.save();
    // The shape itself stays outside the canvas; only its shadow falls in.
    const away = ctx.canvas.width / scale + width;
    ctx.translate(-away, 0);
    ctx.shadowColor = shadow.color;
    ctx.shadowBlur = shadow.blur * scale;
    ctx.shadowOffsetX = (away + shadow.x) * scale;
    ctx.shadowOffsetY = shadow.y * scale;
    ctx.fillStyle = '#000';
    shape(shadow.spread);
    ctx.fill();
    ctx.restore();
  }
  if (style.backgroundImage !== 'none')
    throw new Error(`background ${style.backgroundImage}`);
  if (!clear(style.backgroundColor)) {
    ctx.fillStyle = style.backgroundColor;
    shape();
    ctx.fill();
  }

  const left = parseFloat(style.borderLeftWidth);
  if (left) {
    ctx.save();
    if (parseFloat(style.borderTopWidth) === left) {
      ctx.strokeStyle = style.borderLeftColor;
      ctx.lineWidth = left;
      shape(-left / 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = style.borderLeftColor;
      ctx.fillRect(x, y, left, height);
    }
    ctx.restore();
  }

  ctx.save();
  if (target instanceof HTMLImageElement) {
    if (radius) {
      shape();
      ctx.clip();
    }
    const { naturalHeight, naturalWidth } = target;
    // An SVG may name no size of its own; it fills its box.
    const cover = style.objectFit === 'cover' && naturalWidth > 0;
    const fit = cover
      ? Math.max(width / naturalWidth, height / naturalHeight)
      : 1;
    const drawn = cover
      ? { height: naturalHeight * fit, width: naturalWidth * fit }
      : { height, width };
    if (cover) {
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, radius);
      ctx.clip();
    }
    ctx.drawImage(
      target,
      x + (width - drawn.width) / 2,
      y + (height - drawn.height) / 2,
      drawn.width,
      drawn.height,
    );
  } else {
    if (style.overflowX !== 'visible') {
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
    }
    for (const child of target.childNodes)
      if (child instanceof HTMLElement) paint(ctx, child, origin, scale);
      else if (child instanceof Text)
        paintText(ctx, child, style, origin, {
          right: x + width,
          shorten:
            style.textOverflow === 'ellipsis' &&
            target.scrollWidth > target.clientWidth,
        });
  }
  ctx.restore();
}

/** The lines the browser broke a text into, with where each one starts. */
function textLines(node: Text): { left: number; text: string; top: number }[] {
  const range = document.createRange();
  range.selectNodeContents(node);
  const rects = range.getClientRects();
  if (!rects.length) return [];
  if (rects.length === 1)
    return [{ left: rects[0]!.left, text: node.data, top: rects[0]!.top }];
  const lines: { left: number; text: string; top: number }[] = [];
  let index = 0;
  for (const character of node.data) {
    range.setStart(node, index);
    index += character.length;
    range.setEnd(node, index);
    const rect = range.getBoundingClientRect();
    const line = lines.at(-1);
    // A space at the end of a line takes no room, and belongs to it.
    if (line && (!rect.width || Math.abs(rect.top - line.top) < 2))
      line.text += character;
    else lines.push({ left: rect.left, text: character, top: rect.top });
  }
  return lines;
}

function paintText(
  ctx: CanvasRenderingContext2D,
  node: Text,
  style: CSSStyleDeclaration,
  origin: DOMRect,
  box: { right: number; shorten: boolean },
) {
  ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.fillStyle = style.color;
  const ascent = ctx.measureText('x').fontBoundingBoxAscent;
  for (const line of textLines(node)) {
    const x = line.left - origin.x;
    const text = box.shorten
      ? ellipsize(
          line.text,
          box.right - x,
          (part) => ctx.measureText(part).width,
        )
      : line.text;
    ctx.fillText(text, x, line.top - origin.y + ascent);
  }
}

/**
 * Waits for the fonts the laid out text uses. A character its first font
 * lacks asks for the next one only once that font is there, hence the turns.
 */
async function fontsReady(root: HTMLElement) {
  for (let turn = 0; turn < 4; turn++) {
    root.getBoundingClientRect();
    if (document.fonts.status === 'loaded') return;
    await document.fonts.ready;
  }
}

/** Draws a tree as a JPEG, `scale` times as many pixels each way. */
export async function drawTree(
  tree: OgNode,
  options: { height: number; quality: number; scale: number; width: number },
): Promise<Blob> {
  const host = document.createElement('div');
  host.inert = true;
  host.style.cssText =
    'all:initial;contain:strict;height:0;left:0;position:fixed;top:0;visibility:hidden;width:0';
  // In a shadow tree, so that the page's styles do not reach it. The tree's
  // texts carry the gaps between scripts themselves (autospace).
  const root = element(tree) as HTMLElement;
  const reset = document.createElement('style');
  reset.textContent =
    '*{box-sizing:border-box;min-width:0;text-autospace:no-autospace}';
  host.attachShadow({ mode: 'open' }).append(reset, root);
  document.body.append(host);
  try {
    await Promise.all([
      fontsReady(root),
      ...[...root.querySelectorAll('img')].map(imageLoaded),
    ]);
    const canvas = document.createElement('canvas');
    canvas.width = options.width * options.scale;
    canvas.height = options.height * options.scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2D canvas');
    ctx.scale(options.scale, options.scale);
    ctx.imageSmoothingQuality = 'high';
    paint(ctx, root, root.getBoundingClientRect(), options.scale);
    return await canvasBlob(canvas, 'image/jpeg', options.quality / 100);
  } finally {
    host.remove();
  }
}
