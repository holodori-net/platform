// The link preview images (P1SharePreview) as element trees for satori:
// plain data in, layout out, so each can be tested without drawing.

import { autospace, autospaceCount, autospaceGap } from './autospace.ts';
import { defaultOgPalettes, type OgPalette, withAlpha } from './palette.ts';

/** An element as satori reads it (the shape of a React element). */
export interface OgNode {
  props: {
    [name: string]: unknown;
    children?: (OgNode | string)[] | OgNode | string;
    style?: Record<string, number | string>;
  };
  type: string;
}

/** A picture as a data URL, with its own size. */
export interface OgPicture {
  height: number;
  src: string;
  width: number;
}

/** The official colours, for the images no member's theme applies to. */
const official = defaultOgPalettes.light;
const ink = official.text;
const muted = official['text-muted'];
const brandRed = official['text-brand'];
const width = 1200;
const height = 630;

const spaced = (child: OgNode | string) =>
  typeof child === 'string' ? autospace(child) : child;

/** An element; its texts get the gaps between scripts here. */
function el(
  type: string,
  style: Record<string, number | string>,
  children?: (OgNode | string)[] | OgNode | string,
): OgNode {
  if (children === undefined) return { props: { style }, type };
  return {
    props: {
      children: Array.isArray(children)
        ? children.map(spaced)
        : spaced(children),
      style,
    },
    type,
  };
}

function img(
  src: string,
  size: { height: number; width: number },
  style: Record<string, number | string> = {},
): OgNode {
  return { props: { ...size, src, style }, type: 'img' };
}

/** "holodori-net" with the site icon, at the top left of every image. */
function brand(
  icon: string,
  pill: boolean,
  palette: OgPalette = official,
): OgNode {
  return el(
    'div',
    {
      alignItems: 'center',
      display: 'flex',
      fontSize: 24,
      gap: 9,
      left: 28,
      lineHeight: 1,
      position: 'absolute',
      top: 28,
      ...(pill
        ? {
            background: '#ffffff',
            borderRadius: 999,
            padding: '10px 16px 10px 10px',
          }
        : {}),
    },
    [
      img(icon, { height: 36, width: 36 }, { borderRadius: 14 }),
      wordmark(1, palette),
    ],
  );
}

function wordmark(gap: number, palette: OgPalette = official): OgNode {
  return el('div', { color: palette.text, display: 'flex' }, [
    el('span', {}, 'holodori'),
    el(
      'span',
      {
        color: palette['text-brand'],
        fontFamily: 'Noto Sans',
        fontStyle: 'italic',
        fontWeight: 700,
        paddingLeft: gap,
      },
      '-net',
    ),
  ]);
}

function frame(
  background: string,
  fontFamily: string,
  children: OgNode[],
  palette: OgPalette = official,
): OgNode {
  return el(
    'div',
    {
      background,
      color: palette.text,
      display: 'flex',
      fontFamily,
      height,
      overflow: 'hidden',
      position: 'relative',
      width,
    },
    children,
  );
}

export interface MemberOgInput {
  fontFamily: string;
  icon: string;
  /** "0期生・5 張卡片". */
  lead: string;
  motif: null | string;
  name: string;
  /** The member's light theme (P1OgMember 2). */
  palette: OgPalette;
  /** The member's 4★ card, else their icon. */
  picture: null | string;
}

/**
 * The member's card and name on their theme's brand-subtle colour, their
 * motif in two corners (P1OgMember).
 */
export function memberOg(input: MemberOgInput): OgNode {
  const palette = input.palette;
  const children: OgNode[] = [];
  if (input.motif)
    children.push(
      img(
        input.motif,
        { height: 360, width: 360 },
        { left: -60, opacity: 0.35, position: 'absolute', top: 330 },
      ),
      img(
        input.motif,
        { height: 320, width: 320 },
        { left: 930, opacity: 0.35, position: 'absolute', top: -70 },
      ),
    );
  children.push(
    el(
      'div',
      {
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        height,
        justifyContent: 'center',
        left: 0,
        position: 'absolute',
        top: 0,
        width,
      },
      [
        ...(input.picture
          ? [
              img(
                input.picture,
                { height: 240, width: 240 },
                {
                  border: '8px solid #ffffff',
                  borderRadius: 72,
                  boxShadow: `0 8px 24px ${withAlpha(palette['text-brand'], 0.15)}`,
                  objectFit: 'cover',
                },
              ),
            ]
          : []),
        el(
          'div',
          {
            fontSize: 64,
            fontWeight: 700,
            lineHeight: '72px',
            maxWidth: 1000,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          },
          input.name,
        ),
        el(
          'div',
          { color: palette['text-muted'], fontSize: 28, lineHeight: '36px' },
          input.lead,
        ),
      ],
    ),
    brand(input.icon, false, palette),
  );
  return frame(palette['brand-subtle'], input.fontFamily, children, palette);
}

export interface MembersOgInput {
  fontFamily: string;
  /** "54 位成員・15 個組合". */
  lead: string;
  /** The playable members in group order, each once. */
  members: { color: null | string; picture: null | string }[];
  title: string;
}

/** Icons in the wall of the members image: 15 to a row, 8 rows. */
const wallColumns = 15;
const wallRows = 8;
const wallIcon = 84;
const wallGap = 10;

/**
 * The members' icons in a tilted wall, ringed in their colors, around a
 * panel with the site name, the page title and the count (P1OgMembers).
 * The panel stays inside the square crop.
 */
export function membersOg(input: MembersOgInput): OgNode {
  const canvas = '#fff4f4';
  const tiles: OgNode[] = [];
  const count = input.members.length;
  for (let index = 0; count > 0 && index < wallColumns * wallRows; index++) {
    const member = input.members[index % count]!;
    const ring = /^[\da-f]{6}$/i.test(member.color ?? '')
      ? `#${member.color}`
      : '#ff909e';
    const ringStyle = (inset: number, background: string) => ({
      background,
      borderRadius: 999,
      height: wallIcon + inset * 2,
      left: -inset,
      position: 'absolute',
      top: -inset,
      width: wallIcon + inset * 2,
    });
    tiles.push(
      el(
        'div',
        {
          display: 'flex',
          height: wallIcon,
          position: 'relative',
          width: wallIcon,
        },
        [
          el('div', ringStyle(6, ring)),
          el('div', ringStyle(3, canvas)),
          member.picture
            ? img(
                member.picture,
                { height: wallIcon, width: wallIcon },
                {
                  background: ring,
                  borderRadius: 999,
                  left: 0,
                  objectFit: 'cover',
                  position: 'absolute',
                  top: 0,
                },
              )
            : el('div', { ...ringStyle(0, ring) }),
        ],
      ),
    );
  }
  return frame(canvas, input.fontFamily, [
    el(
      'div',
      {
        display: 'flex',
        flexWrap: 'wrap',
        gap: wallGap,
        left: -40,
        position: 'absolute',
        top: -28,
        transform: 'rotate(-4deg)',
        width: wallColumns * wallIcon + (wallColumns - 1) * wallGap,
      },
      tiles,
    ),
    el(
      'div',
      {
        alignItems: 'center',
        display: 'flex',
        height,
        justifyContent: 'center',
        left: 0,
        position: 'absolute',
        top: 0,
        width,
      },
      el(
        'div',
        {
          alignItems: 'center',
          background: '#fff4f4f2',
          borderRadius: 40,
          boxShadow: '0 12px 40px #2a161a33',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          maxWidth: 620,
          padding: '40px 64px 44px',
          textAlign: 'center',
        },
        [
          el('div', { display: 'flex', fontSize: 40, lineHeight: 1 }, [
            wordmark(2),
          ]),
          el(
            'div',
            { fontSize: 108, fontWeight: 700, lineHeight: 1.05 },
            input.title,
          ),
          el(
            'div',
            { color: muted, fontSize: 34, lineHeight: '42px' },
            input.lead,
          ),
        ],
      ),
    ),
    el('div', {
      background: '#d6324f',
      bottom: 0,
      height: 16,
      left: 0,
      position: 'absolute',
      right: 0,
    }),
  ]);
}

export interface CompareOgInput {
  fontFamily: string;
  icon: string;
  /** The first cards' thumbnails (null where one is missing). */
  pictures: (null | string)[];
  title: string;
  /** How many cards the comparison has in all. */
  total: number;
}

/** The title and the first cards in a 2×2 grid, the fourth "+N" when more. */
export function compareOg(input: CompareOgInput): OgNode {
  const tile = { height: 158, width: 252 };
  const tileStyle = {
    border: '4px solid #ffffff',
    boxSizing: 'border-box',
    borderRadius: 16,
    boxShadow: '0 4px 12px #2a161a1f',
  };
  const more = input.total > 4 ? input.total - 3 : 0;
  const shown = input.pictures.slice(0, more ? 3 : 4);
  const tiles: OgNode[] = shown.map((src) =>
    src
      ? img(src, tile, { ...tileStyle, objectFit: 'cover' })
      : el('div', { ...tile, ...tileStyle, background: '#efe3e4' }),
  );
  if (more)
    tiles.push(
      el(
        'div',
        {
          ...tile,
          ...tileStyle,
          alignItems: 'center',
          background: '#ffffff',
          color: muted,
          display: 'flex',
          fontSize: 48,
          fontWeight: 700,
          justifyContent: 'center',
        },
        `+${more}`,
      ),
    );
  return frame('#fff4f4', input.fontFamily, [
    el(
      'div',
      {
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        gap: 28,
        height,
        justifyContent: 'center',
        left: 0,
        position: 'absolute',
        top: 0,
        width,
      },
      [
        el(
          'div',
          { fontSize: 56, fontWeight: 700, lineHeight: '64px' },
          input.title,
        ),
        el(
          'div',
          { display: 'flex', flexDirection: 'column', gap: 20 },
          [tiles.slice(0, 2), tiles.slice(2)]
            .filter((row) => row.length > 0)
            .map((row) =>
              el(
                'div',
                { display: 'flex', gap: 20, justifyContent: 'center' },
                row,
              ),
            ),
        ),
      ],
    ),
    brand(input.icon, false),
  ]);
}

export interface SiteOgInput {
  fontFamily: string;
  icon: string;
  tagline: string;
}

/** The site's icon, name and tagline, for every other page. */
export function siteOg(input: SiteOgInput): OgNode {
  return frame('#fff4f4', input.fontFamily, [
    el(
      'div',
      {
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        gap: 28,
        height,
        justifyContent: 'center',
        left: 0,
        position: 'absolute',
        top: 0,
        width,
      },
      [
        img(input.icon, { height: 160, width: 160 }, { borderRadius: 60 }),
        el('div', { display: 'flex', fontSize: 84, lineHeight: 1 }, [
          wordmark(2),
        ]),
        el(
          'div',
          { color: muted, fontSize: 36, lineHeight: '44px' },
          input.tagline,
        ),
      ],
    ),
    el('div', {
      background: '#d6324f',
      bottom: 0,
      height: 16,
      left: 0,
      position: 'absolute',
      right: 0,
    }),
  ]);
}

/** A run of skill text: plain, or an attribute name drawn with its icon. */
export interface OgTextRun {
  /** The attribute's icon, for an attribute name. */
  attribute?: null | string;
  /** An attribute name's colour; the type ink of the light images when none. */
  color?: string;
  text: string;
}

/** What stands before a row of the card image's right column. */
export type OgRowIcon =
  | { kind: 'connect'; src: string }
  | { kind: 'costume'; src: null | string }
  | {
      /** The label's width over its height (the kinds' letters differ). */
      aspect: number;
      base: null | string;
      effect: null | string;
      kind: 'skill';
      label: null | string;
    };

export interface CardOgRow {
  icon: OgRowIcon;
  /** "Lv.2"; none for the leader outfit skill. */
  level: null | string;
  text: OgTextRun[];
  title: string;
}

export interface CardOgInput {
  /** The card art, 16:9. */
  art: null | string;
  /** The attribute: the game's icon and its name. */
  attribute: { icon: null | string; name: string };
  fontFamily: string;
  icon: string;
  member: string;
  name: string;
  /** "取得方式：…"; none leaves the line out. */
  obtain: null | string;
  /** The theme the image is drawn in (P1OgDetail 3, P1OgDetailThemes). */
  palette: OgPalette;
  rows: CardOgRow[];
  /** The specializations: the circle's colour, the white stat icon, "技巧特化". */
  specs: { color: string; icon: null | string; label: string }[];
  star: null | string;
  stars: number;
  stats: { icon: null | string; label: string; value: string }[];
  total: { label: string; value: string };
}

/** Attribute names in skill text on a light image (P1OgDetail). */
export const attributeInk = '#c2185b';
/** The member and spec row on a light image (P1OgDetail). */
const factInk = '#62628e';

/** Full-width characters (Han, kana, full-width forms) take about 1em. */
const wide = /[⺀-鿿가-힯豈-﫿︰-﹏＀-｠￠-￦]/;

/** A rough width of bold text, to pick the card name's size. */
export function ogTextWidth(text: string, size: number): number {
  let em = autospaceCount(text) * autospaceGap;
  for (const char of text) em += wide.test(char) ? 1 : 0.62;
  return em * size;
}

/** The card name's size: 32px, down to 26px for long names. */
export function cardNameSize(name: string, room: number): number {
  for (let size = 32; size > 26; size -= 1)
    if (ogTextWidth(name, size) <= room) return size;
  return 26;
}

/** Marks that may not open a line, and those that may not end one. */
const noStart = /^[、。，．,.！？!?）)」』】〕%％：:；;ー〜…・]$/u;
const noEnd = /^[（(「『【〔]$/u;

/**
 * Text as flex items that wrap like a paragraph: satori has no inline
 * layout, so each Han or kana character, Latin word and space is an item,
 * with punctuation kept to its neighbour.
 */
export function ogTextPieces(text: string): string[] {
  const pieces: string[] = [];
  for (const match of text.matchAll(
    /[A-Za-z0-9][A-Za-z0-9.,%+\-/]*|\s+|./gsu,
  )) {
    const piece = match[0];
    const last = pieces.at(-1);
    if (last !== undefined && (noStart.test(piece) || noEnd.test(last.at(-1)!)))
      pieces[pieces.length - 1] = last + piece;
    else pieces.push(piece);
  }
  return pieces;
}

/** A rough width of regular text, on the wide side. */
function pieceWidth(text: string, size: number): number {
  let em = autospaceCount(text) * autospaceGap;
  for (const char of text)
    em += wide.test(char) ? 1 : /\s/.test(char) ? 0.26 : 0.58;
  return em * size;
}

interface OgTextItem {
  node: OgNode;
  /** What it says; an icon before it counts as a character of its own. */
  text: string;
  width: number;
}

/** Text runs as flex items with their estimated widths. */
function textItems(runs: OgTextRun[], size: number): OgTextItem[] {
  const icon = Math.round(size * 1.15);
  const items: OgTextItem[] = [];
  // Neighbouring plain runs ("45" and "%") are one text, so that
  // punctuation stays with the word before it.
  const merged: OgTextRun[] = [];
  for (const run of runs) {
    const last = merged.at(-1);
    if (run.attribute === undefined && last && last.attribute === undefined)
      merged[merged.length - 1] = { text: last.text + run.text };
    else merged.push(run);
  }
  for (const run of merged) {
    if (run.attribute !== undefined) {
      items.push({
        node: el(
          'div',
          {
            alignItems: 'center',
            color: run.color ?? attributeInk,
            display: 'flex',
            fontWeight: 700,
          },
          [
            ...(run.attribute
              ? [
                  img(
                    run.attribute,
                    { height: icon, width: icon },
                    { margin: '0 2px 0 1px' },
                  ),
                ]
              : []),
            run.text,
          ],
        ),
        text: (run.attribute ? '\ufffc' : '') + run.text,
        width: (run.attribute ? icon + 3 : 0) + ogTextWidth(run.text, size),
      });
      continue;
    }
    for (const piece of ogTextPieces(run.text))
      items.push({
        node: el('div', { whiteSpace: 'pre' }, piece),
        text: piece,
        width: pieceWidth(piece, size),
      });
  }
  // The gap between two items belongs to the first one, so that a line never
  // starts with it.
  for (const [index, item] of items.entries()) {
    const next = items[index + 1];
    if (!next) break;
    const pair = [...item.text].at(-1)! + [...next.text][0]!;
    if (!autospaceCount(pair)) continue;
    const gap = autospaceGap * size;
    item.node.props.style = { ...item.node.props.style, marginRight: gap };
    item.width += gap;
  }
  return items;
}

/**
 * Where the wrap breaks the items: the index each line starts at, laid
 * out as satori will (estimated: satori draws flex items, not lines).
 */
function lineStarts(items: OgTextItem[], width: number): number[] {
  const starts = [0];
  let x = 0;
  for (const [index, item] of items.entries()) {
    if (x > 0 && x + item.width > width) {
      starts.push(index);
      x = 0;
    }
    x += item.width;
  }
  return starts;
}

/** How many lines the text takes in `width` at `size`. */
export function ogTextLines(
  runs: OgTextRun[],
  size: number,
  width: number,
): number {
  return lineStarts(textItems(runs, size), width).length;
}

/** A paragraph that wraps in its box, never cut. */
function paragraph(
  runs: OgTextRun[],
  style: { fontSize: number; lineHeight: number },
): OgNode {
  return el(
    'div',
    {
      alignContent: 'flex-start',
      display: 'flex',
      flexWrap: 'wrap',
      fontSize: style.fontSize,
      lineHeight: `${style.lineHeight}px`,
    },
    textItems(runs, style.fontSize).map((item) => item.node),
  );
}

const skillIcon = 46;
const skillLabel = 19;

/**
 * The skill list's text size (P1OgDetail): 16px, or smaller where the
 * rows would run past the bottom of the column.
 */
export function cardSkillSize(
  rows: { text: OgTextRun[] }[],
  width: number,
  room: number,
): { fontSize: number; gap: number; lineHeight: number } {
  const sizes = [
    { fontSize: 16, gap: 14, lineHeight: 21 },
    { fontSize: 15, gap: 12, lineHeight: 20 },
    { fontSize: 14, gap: 12, lineHeight: 19 },
  ];
  for (const size of sizes) {
    const height = rows.reduce(
      (sum, row, index) =>
        sum +
        (index ? size.gap : 0) +
        Math.max(
          skillIcon,
          skillLabel +
            ogTextLines(row.text, size.fontSize, width) * size.lineHeight,
        ),
      0,
    );
    if (height <= room) return size;
  }
  return sizes.at(-1)!;
}

function rowIcon(icon: OgRowIcon, palette: OgPalette): OgNode {
  const size = { height: 46, width: 46 };
  if (icon.kind === 'connect') return img(icon.src, size);
  const tile = { background: palette['surface-raised'], borderRadius: 10 };
  if (icon.kind === 'costume')
    return icon.src
      ? img(icon.src, size, tile)
      : el('div', { ...size, ...tile });
  const layer = { left: 0, position: 'absolute', top: 0 } as const;
  const labelHeight = Math.round(46 * 0.43);
  return el(
    'div',
    { ...size, display: 'flex', flex: 'none', position: 'relative' },
    [
      ...(icon.base ? [img(icon.base, size, layer)] : []),
      ...(icon.effect
        ? [
            img(
              icon.effect,
              { height: 38, width: 38 },
              { left: 4, position: 'absolute', top: 4 },
            ),
          ]
        : []),
      ...(icon.label
        ? [
            img(
              icon.label,
              {
                height: labelHeight,
                width: Math.round(labelHeight * icon.aspect),
              },
              { bottom: 4, left: -2, position: 'absolute' },
            ),
          ]
        : []),
    ],
  );
}

/**
 * The card detail preview (P1OgDetail): the whole art at the top left,
 * the fully grown stats and where the card comes from below it, the name
 * and every skill on the right, the brand at the bottom left.
 */
export function cardOg(input: CardOgInput): OgNode {
  const palette = input.palette;
  const dark = palette.mode === 'dark';
  const left = 28;
  const artWidth = 656;
  const column = 1200 - 712 - 28;
  const statCell = (
    label: (OgNode | string)[],
    value: string,
    color: string,
    style = {},
  ) =>
    el('div', { display: 'flex', flexDirection: 'column', gap: 2, ...style }, [
      el(
        'div',
        {
          alignItems: 'center',
          color: palette['text-muted'],
          display: 'flex',
          fontSize: 15,
          gap: 6,
          lineHeight: '20px',
          whiteSpace: 'nowrap',
        },
        label,
      ),
      el(
        'div',
        { color, fontSize: 30, fontWeight: 700, lineHeight: '36px' },
        value,
      ),
    ]);
  // The grid of the design: three equal stat columns and a 1.3× total.
  const unit = (artWidth - 40 - 12 * 3) / 4.3;
  const nameSize = cardNameSize(input.name, column);
  // The member row: name, stars, attribute and specializations, which
  // wraps to a second line where they do not fit (P1OgDetail).
  const fact = (text: string) => 26 + 8 + ogTextWidth(text, 19);
  const factsWidth = [
    ogTextWidth(input.member, 20),
    ...(input.star ? [26 * input.stars - 7 * (input.stars - 1)] : []),
    fact(input.attribute.name),
    ...input.specs.map((spec) => fact(spec.label)),
  ].reduce((sum, width, index) => sum + (index ? 12 : 0) + width, 0);
  const factsExtra = factsWidth > column ? 28 + 4 : 0;
  // The column runs from 36 to 606; the name and member rows take 96px.
  const skillWidth = column - skillIcon - 12;
  const skill = cardSkillSize(
    input.rows,
    skillWidth,
    606 - 36 - 96 - factsExtra,
  );
  const factStyle = {
    alignItems: 'center',
    // On a dark image the light ink would not read (P1OgDetailThemes).
    color: dark ? palette.text : factInk,
    display: 'flex',
    fontSize: 19,
    fontWeight: 700,
    gap: 8,
  } as const;

  const children: OgNode[] = [
    input.art
      ? img(
          input.art,
          { height: 369, width: artWidth },
          {
            borderRadius: 16,
            boxShadow: `0 0 0 4px #ffffff, 0 4px 16px ${dark ? '#00000066' : '#2a161a1f'}`,
            left,
            objectFit: 'cover',
            position: 'absolute',
            top: 40,
          },
        )
      : el('div', {
          background: palette['surface-sunken'],
          borderRadius: 16,
          height: 369,
          left,
          position: 'absolute',
          top: 40,
          width: artWidth,
        }),
    el(
      'div',
      {
        background: palette['surface-raised'],
        borderRadius: 14,
        boxSizing: 'border-box',
        display: 'flex',
        gap: 12,
        left,
        padding: '14px 20px',
        position: 'absolute',
        top: 437,
        width: artWidth,
      },
      [
        ...input.stats.map((stat) =>
          statCell(
            [
              ...(stat.icon ? [img(stat.icon, { height: 17, width: 17 })] : []),
              stat.label,
            ],
            stat.value,
            palette.text,
            { width: unit },
          ),
        ),
        statCell(
          [input.total.label],
          input.total.value,
          palette['text-brand'],
          {
            borderLeft: `2px solid ${palette.border}`,
            boxSizing: 'border-box',
            paddingLeft: 14,
            width: unit * 1.3,
          },
        ),
      ],
    ),
  ];
  if (input.obtain)
    children.push(
      el(
        'div',
        {
          color: palette['text-muted'],
          fontSize: 14,
          left: 30,
          lineHeight: '17px',
          overflow: 'hidden',
          position: 'absolute',
          textOverflow: 'ellipsis',
          top: 540,
          whiteSpace: 'nowrap',
          width: artWidth - 4,
        },
        input.obtain,
      ),
    );
  children.push(
    el(
      'div',
      {
        alignItems: 'center',
        bottom: 22,
        display: 'flex',
        fontSize: 20,
        gap: 7,
        left,
        lineHeight: 1,
        position: 'absolute',
      },
      [
        img(input.icon, { height: 30, width: 30 }, { borderRadius: 11 }),
        wordmark(1, palette),
      ],
    ),
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        left: 712,
        position: 'absolute',
        top: 36,
        width: column,
      },
      [
        el(
          'div',
          {
            fontSize: nameSize,
            fontWeight: 700,
            lineHeight: '40px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            width: column,
          },
          input.name,
        ),
        el(
          'div',
          {
            alignItems: 'center',
            columnGap: 12,
            display: 'flex',
            flexWrap: 'wrap',
            fontSize: 20,
            lineHeight: '28px',
            marginTop: -6,
            rowGap: 4,
            whiteSpace: 'nowrap',
          },
          [
            el('div', { fontWeight: 700 }, input.member),
            ...(input.star
              ? [
                  el(
                    'div',
                    { display: 'flex' },
                    Array.from({ length: input.stars }, (_, index) =>
                      img(
                        input.star!,
                        { height: 26, width: 26 },
                        index ? { marginLeft: -7 } : {},
                      ),
                    ),
                  ),
                ]
              : []),
            el('div', factStyle, [
              ...(input.attribute.icon
                ? [img(input.attribute.icon, { height: 26, width: 26 })]
                : []),
              input.attribute.name,
            ]),
            ...input.specs.map((spec) =>
              el('div', factStyle, [
                el(
                  'div',
                  {
                    alignItems: 'center',
                    background: spec.color,
                    border: '2px solid #ffffff',
                    borderRadius: 13,
                    boxSizing: 'border-box',
                    display: 'flex',
                    height: 26,
                    justifyContent: 'center',
                    width: 26,
                  },
                  spec.icon ? [img(spec.icon, { height: 13, width: 13 })] : [],
                ),
                spec.label,
              ]),
            ),
          ],
        ),
        el(
          'div',
          {
            display: 'flex',
            flexDirection: 'column',
            gap: skill.gap,
            marginTop: 6,
          },
          input.rows.map((row) =>
            el('div', { display: 'flex', gap: 12 }, [
              rowIcon(row.icon, palette),
              el(
                'div',
                {
                  display: 'flex',
                  flex: 1,
                  flexDirection: 'column',
                  minWidth: 0,
                },
                [
                  el(
                    'div',
                    {
                      alignItems: 'center',
                      color: palette['text-muted'],
                      display: 'flex',
                      fontSize: 15,
                      fontWeight: 700,
                      gap: 8,
                      lineHeight: '19px',
                    },
                    [
                      row.title,
                      ...(row.level
                        ? [
                            el(
                              'div',
                              {
                                background: palette['surface-sunken'],
                                borderRadius: 6,
                                color: palette.text,
                                fontSize: 13,
                                lineHeight: '17px',
                                padding: '0 6px',
                              },
                              row.level,
                            ),
                          ]
                        : []),
                    ],
                  ),
                  paragraph(row.text, {
                    fontSize: skill.fontSize,
                    lineHeight: skill.lineHeight,
                  }),
                ],
              ),
            ]),
          ),
        ),
      ],
    ),
  );
  return frame(palette.surface, input.fontFamily, children, palette);
}

export interface CardsOgInput {
  /** "12/15 新增 4 張"; none leaves the badge out. */
  added: null | string;
  /** The newest cards' art, 16:9, and whether each is in the latest batch. */
  cards: { isNew: boolean; src: null | string }[];
  fontFamily: string;
  icon: string;
  /** "全部 219 張卡片". */
  lead: string;
  title: string;
}

/** Where a list preview puts its row of pictures. */
export interface ListOgLayout {
  gap: number;
  tile: { height: number; width: number };
  top: number;
}

/** The music list preview (P2OgMusic): five square jackets, 210px. */
export const musicOgLayout: ListOgLayout = {
  gap: 20,
  tile: { height: 210, width: 210 },
  top: 300,
};

/**
 * The cards list preview (P1OgCards): the newest cards in a row under the
 * title. The music list (P2OgMusic) is drawn the same way with its jackets.
 */
export function cardsOg(
  input: CardsOgInput,
  layout: ListOgLayout = {
    gap: 18,
    tile: { height: 191, width: 340 },
    top: 330,
  },
): OgNode {
  const { gap, tile } = layout;
  const row = input.cards.length * tile.width + (input.cards.length - 1) * gap;
  return frame('#fff4f4', input.fontFamily, [
    el(
      'div',
      {
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        left: 0,
        position: 'absolute',
        top: 110,
        width,
      },
      [
        el(
          'div',
          { fontSize: 64, fontWeight: 700, lineHeight: '72px' },
          input.title,
        ),
        el(
          'div',
          {
            alignItems: 'center',
            color: muted,
            display: 'flex',
            fontSize: 28,
            gap: 14,
            lineHeight: '36px',
          },
          [
            el('div', {}, input.lead),
            ...(input.added
              ? [
                  el(
                    'div',
                    {
                      alignItems: 'center',
                      background: '#ffe3e7',
                      borderRadius: 999,
                      color: brandRed,
                      display: 'flex',
                      fontSize: 22,
                      fontWeight: 700,
                      height: 36,
                      padding: '0 14px',
                    },
                    input.added,
                  ),
                ]
              : []),
          ],
        ),
      ],
    ),
    el(
      'div',
      {
        display: 'flex',
        gap,
        left: Math.round((width - row) / 2),
        position: 'absolute',
        top: layout.top,
      },
      input.cards.map((card) =>
        el(
          'div',
          {
            ...tile,
            background: '#efe3e4',
            borderRadius: 14,
            boxShadow: '0 0 0 4px #ffffff, 0 4px 12px #2a161a1f',
            display: 'flex',
            flex: 'none',
            justifyContent: 'center',
            overflow: 'hidden',
            position: 'relative',
          },
          [
            ...(card.src ? [img(card.src, tile, { objectFit: 'cover' })] : []),
            ...(card.isNew
              ? [
                  el(
                    'div',
                    {
                      background: '#d6324f',
                      borderRadius: 6,
                      bottom: 10,
                      color: '#ffffff',
                      fontFamily: 'Noto Sans',
                      fontSize: 14,
                      fontWeight: 700,
                      lineHeight: '20px',
                      padding: '2px 10px',
                      position: 'absolute',
                    },
                    'NEW',
                  ),
                ]
              : []),
          ],
        ),
      ),
    ),
    el(
      'div',
      {
        alignItems: 'center',
        display: 'flex',
        fontSize: 22,
        gap: 8,
        left: 28,
        lineHeight: 1,
        position: 'absolute',
        top: 28,
      },
      [
        img(input.icon, { height: 32, width: 32 }, { borderRadius: 12 }),
        wordmark(1),
      ],
    ),
    el('div', {
      background: '#d6324f',
      bottom: 0,
      height: 12,
      left: 0,
      position: 'absolute',
      right: 0,
    }),
  ]);
}

/** The connect range as a picture: the reached cells red, a star on the card's own. */
export function connectGridSvg(
  cells: readonly {
    affected: boolean;
    column: number;
    origin: boolean;
    row: number;
  }[],
  size: number,
  palette: OgPalette = official,
): string {
  const cell = 22;
  const step = 26;
  const at = (index: number) => 2 + index * step;
  const parts = cells.map((entry) => {
    const rect = `<rect x="${at(entry.column)}" y="${at(entry.row)}" width="${cell}" height="${cell}" rx="3" stroke-width="1.5" fill="${entry.affected ? palette.action : palette['surface-sunken']}" stroke="${entry.affected ? palette['text-brand'] : palette['border-control']}"/>`;
    if (!entry.origin) return rect;
    const cx = at(entry.column) + cell / 2;
    const cy = at(entry.row) + cell / 2;
    const points = Array.from({ length: 10 }, (_, i) => {
      const radius = i % 2 === 0 ? 9.2 : 3.9;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
    }).join(' ');
    return `${rect}<polygon points="${points}" fill="${palette.text}"/>`;
  });
  const box = size * step;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="46" height="46" viewBox="0 0 ${box} ${box}">${parts.join('')}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** Every text in a tree, for loading only the glyphs it uses. */
export function ogText(node: OgNode | string): string {
  if (typeof node === 'string') return node;
  const { children } = node.props;
  if (children === undefined) return '';
  return (Array.isArray(children) ? children : [children]).map(ogText).join('');
}

export interface SongOgInput {
  /** "BPM 180" as its label and value; null leaves it out. */
  bpm: null | { label: string; value: string };
  /** The category pill: its label, colours and the tinted disc icon. */
  category: {
    background: string;
    color: string;
    icon: null | string;
    label: string;
  };
  /** Credits rows, "作詞" and the name; rows without a name are left out. */
  credits: { label: string; value: string }[];
  /** EASY to EXPERT. */
  difficulties: {
    color: string;
    level: number;
    name: string;
    notes: string;
    nps: null | string;
  }[];
  fontFamily: string;
  icon: string;
  jacket: null | string;
  /** "1:57". */
  length: string;
  /** The word before the note count: "音符", "ノーツ", "notes". */
  notesLabel: string;
  reading: null | string;
  /** The singers' avatars (at most five) and the line beside them. */
  singers: {
    avatars: { color: null | string; src: null | string }[];
    name: string;
  };
  title: string;
}

const clockSvg = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#3e3536" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
).toString('base64')}`;

/**
 * One song (P2OgMusicDetail): the jacket on the left, and on the right,
 * from the top, the reading, title, singers, category, length and BPM,
 * the four difficulties and the credits; the brand at the bottom right
 * over a brand-colour strip.
 */
/**
 * Width of bold text, a little tighter for Latin than ogTextWidth: the
 * song titles are mostly Latin and fit better than its estimate says.
 */
function songTextWidth(text: string, size: number): number {
  let em = autospaceCount(text) * autospaceGap;
  for (const char of text) em += wide.test(char) ? 1 : 0.56;
  return em * size;
}

/** Cuts text to fit with an ellipsis (satori's own draws a missing glyph). */
function cutText(text: string, size: number, room: number): string {
  if (songTextWidth(text, size) <= room) return text;
  const chars = [...text];
  while (chars.length && songTextWidth(`${chars.join('')}…`, size) > room)
    chars.pop();
  return `${chars.join('').trimEnd()}…`;
}

/** The song title's size: 46px, down to 34px for long titles, then cut. */
function fitTitle(title: string, room: number) {
  for (let size = 46; size > 34; size -= 2)
    if (songTextWidth(title, size) <= room) return { size, text: title };
  return { size: 34, text: cutText(title, 34, room) };
}

export function songOg(input: SongOgInput): OgNode {
  const pill = (background: string, color: string, children: OgNode[]) =>
    el(
      'div',
      {
        alignItems: 'center',
        background,
        borderRadius: 999,
        color,
        display: 'flex',
        fontSize: 18,
        fontWeight: 700,
        gap: 7,
        height: 36,
        padding: '0 14px',
      },
      children,
    );
  const avatars = input.singers.avatars.slice(0, 5);
  const title = fitTitle(input.title, 568);
  const nameRoom =
    568 - (avatars.length ? 38 + (avatars.length - 1) * 28 + 10 : 0);
  const right: OgNode[] = [];
  if (input.reading)
    right.push(
      el(
        'div',
        { color: muted, fontSize: 17, lineHeight: '24px' },
        input.reading,
      ),
    );
  right.push(
    el(
      'div',
      {
        fontSize: title.size,
        fontWeight: 700,
        lineHeight: '54px',
        marginTop: input.reading ? -6 : 0,
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        width: 568,
      },
      title.text,
    ),
    el(
      'div',
      {
        alignItems: 'center',
        display: 'flex',
        fontSize: 22,
        fontWeight: 700,
        gap: 10,
        lineHeight: '38px',
      },
      [
        ...(avatars.length
          ? [
              el(
                'div',
                { display: 'flex', flex: 'none' },
                avatars.map((avatar, index) =>
                  avatar.src
                    ? img(
                        avatar.src,
                        { height: 38, width: 38 },
                        {
                          background: avatar.color ?? '#f5eaea',
                          border: avatars.length > 1 ? '2px solid #ffffff' : 0,
                          borderRadius: 999,
                          marginLeft: index ? -10 : 0,
                        },
                      )
                    : el('div', {
                        background: avatar.color ?? '#f5eaea',
                        borderRadius: 999,
                        height: 38,
                        marginLeft: index ? -10 : 0,
                        width: 38,
                      }),
                ),
              ),
            ]
          : []),
        el(
          'div',
          { overflow: 'hidden', whiteSpace: 'nowrap', width: nameRoom },
          cutText(input.singers.name, 22, nameRoom),
        ),
      ],
    ),
    el('div', { alignItems: 'center', display: 'flex', gap: 10 }, [
      pill(input.category.background, input.category.color, [
        ...(input.category.icon
          ? [img(input.category.icon, { height: 18, width: 18 })]
          : []),
        el('span', {}, input.category.label),
      ]),
      pill('#f5eaea', ink, [
        img(clockSvg, { height: 18, width: 18 }),
        el('span', {}, input.length),
      ]),
      ...(input.bpm
        ? [
            el('div', { color: muted, display: 'flex', fontSize: 18, gap: 5 }, [
              el('span', {}, input.bpm.label),
              el('span', { color: ink, fontWeight: 700 }, input.bpm.value),
            ]),
          ]
        : []),
    ]),
    el(
      'div',
      { display: 'flex', flexDirection: 'column', gap: 7, marginTop: 6 },
      input.difficulties.map((row) =>
        el(
          'div',
          {
            alignItems: 'center',
            background: '#ffffff',
            border: '1px solid #e2d8d8',
            borderLeft: `6px solid ${row.color}`,
            borderRadius: 10,
            display: 'flex',
            gap: 14,
            height: 40,
            padding: '0 16px',
          },
          [
            el(
              'div',
              { fontSize: 15, fontWeight: 700, letterSpacing: 0.9, width: 92 },
              row.name,
            ),
            el(
              'div',
              { fontSize: 26, fontWeight: 700, width: 44 },
              String(row.level),
            ),
            el('div', { color: muted, display: 'flex', fontSize: 16, gap: 5 }, [
              el('span', {}, input.notesLabel),
              el('span', { color: ink, fontWeight: 700 }, row.notes),
            ]),
            ...(row.nps
              ? [
                  el(
                    'div',
                    { color: muted, fontSize: 16, marginLeft: 'auto' },
                    `NPS ${row.nps}`,
                  ),
                ]
              : []),
          ],
        ),
      ),
    ),
  );
  if (input.credits.length)
    right.push(
      el(
        'div',
        {
          display: 'flex',
          fontSize: 15,
          gap: 12,
          lineHeight: '23px',
          marginTop: 6,
        },
        [
          el(
            'div',
            { color: muted, display: 'flex', flexDirection: 'column' },
            input.credits.map((row) => el('div', {}, row.label)),
          ),
          el(
            'div',
            { display: 'flex', flex: 1, flexDirection: 'column', minWidth: 0 },
            input.credits.map((row) =>
              el(
                'div',
                {
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                },
                row.value,
              ),
            ),
          ),
        ],
      ),
    );
  return frame('#ffffff', input.fontFamily, [
    input.jacket
      ? img(
          input.jacket,
          { height: 508, width: 508 },
          {
            borderRadius: 20,
            boxShadow: '0 0 0 4px #ffffff, 0 8px 24px #2a161a29',
            left: 44,
            objectFit: 'cover',
            position: 'absolute',
            top: 55,
          },
        )
      : el('div', {
          background: '#f5eaea',
          borderRadius: 20,
          height: 508,
          left: 44,
          position: 'absolute',
          top: 55,
          width: 508,
        }),
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        left: 592,
        position: 'absolute',
        top: 48,
        width: 568,
      },
      right,
    ),
    el(
      'div',
      {
        alignItems: 'center',
        bottom: 30,
        display: 'flex',
        fontSize: 20,
        gap: 7,
        lineHeight: 1,
        position: 'absolute',
        right: 40,
      },
      [
        img(input.icon, { height: 30, width: 30 }, { borderRadius: 11 }),
        wordmark(1),
      ],
    ),
    el('div', {
      background: '#d6324f',
      bottom: 0,
      height: 12,
      left: 0,
      position: 'absolute',
      width,
    }),
  ]);
}
