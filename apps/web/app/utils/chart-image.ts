import { formatDate } from '@holodori/og/date-format';
import { translateMusic } from '@holodori/og/music-messages';

import type { SiteLocale } from './locales';

import {
  chartColors,
  chartColumns,
  type ChartModel,
  chartPresence,
  type ChartShow,
  type ChartToggle,
  COLUMN_GAP,
  columnSvg,
  TRACK_HEIGHT,
} from './chart-layout.ts';
import { type ChartMessageKey, translateChart } from './chart-messages.ts';
import { gameIcons } from './game-assets.ts';
import {
  type Difficulty,
  difficultyName,
  formatBpm,
  formatClock,
  formatLength,
  type MusicItem,
} from './music.ts';

/**
 * The saved chart image (P2MusicChartDownload): the song on the left, the
 * whole chart in columns on the right and the legend under it, drawn at 2× in
 * the browser in the theme the page shows (P2MusicChartDownloadThemes).
 */

/** `{title}_{DIFFICULTY}.png`, with characters no file system takes as `_`. */
export function chartImageFileName(title: string, difficulty: Difficulty) {
  const safe = title

    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_')
    .replace(/[. ]+$/, '')
    .trim();
  return `${safe || 'chart'}_${difficultyName(difficulty)}.png`;
}

const PAD_X = 40;
const PAD_TOP = 32;
const PAD_BOTTOM = 28;
const ASIDE = 232;
const ASIDE_GAP = 40;
const SCALE = 2;
const FONT = "'Noto Sans TC','Noto Sans JP','Noto Sans',system-ui,sans-serif";
const difficulties = ['easy', 'normal', 'hard', 'expert'] as const;

/**
 * The image's colours, from the page's theme tokens: the page (`canvas`),
 * text, small print (`text-muted`), the "-net" of the wordmark
 * (`text-brand`) and the lines between the figures (`border`); the
 * difficulty and category pills as the page draws them. The chart track,
 * the notes and the legend swatches keep their own colours.
 */
export interface ChartImageColors {
  border: string;
  canvas: string;
  category: Record<'cover' | 'original', { bg: string; fg: string }>;
  /** The level chip (site.css `--diff-*-tint`, `-line` and `-ink`). */
  difficulty: Record<Difficulty, { ink: string; line: string; tint: string }>;
  text: string;
  textBrand: string;
  textMuted: string;
}

/** The site's own light theme, for when the page's cannot be read. */
export const lightChartImageColors: ChartImageColors = {
  border: '#e2d8d8',
  canvas: '#fff8f9',
  category: {
    cover: { bg: '#ffe8c1', fg: '#86560a' },
    original: { bg: '#d6f4ff', fg: '#1d6a86' },
  },
  difficulty: {
    easy: { ink: '#197a4a', line: '#4fdb95', tint: '#d8f2e3' },
    expert: { ink: '#5246ff', line: '#9a93ff', tint: '#e9e2fa' },
    hard: { ink: '#cf0447', line: '#fd93b6', tint: '#ffe2ea' },
    normal: { ink: '#9b5e00', line: '#ffbb54', tint: '#ffebd5' },
  },
  text: '#3e3536',
  textBrand: '#b7113a',
  textMuted: '#6a6161',
};

/**
 * The colours of the theme the page shows now, read from its tokens (the
 * member's light or dark theme, or the site's own).
 */
export function pageChartImageColors(): ChartImageColors {
  const root = document.documentElement;
  const dark = (root.dataset.theme ?? '').endsWith('dark');
  // A hidden probe resolves var() and color-mix() to colours a canvas takes.
  const probe = document.createElement('span');
  probe.style.display = 'none';
  document.body.append(probe);
  const read = (token: string, fallback: string) => {
    probe.style.color = '';
    probe.style.color = `var(--${token}, ${fallback})`;
    return getComputedStyle(probe).color || fallback;
  };
  const base = lightChartImageColors;
  try {
    return {
      border: read('border', base.border),
      canvas: read('canvas', base.canvas),
      // MusicCategoryPill: in dark a see-through tint of the song colour.
      category: dark
        ? {
            cover: { bg: '#ffcd752e', fg: read('song-cover', '#ffcd75') },
            original: { bg: '#a4e6ff2e', fg: read('song-original', '#a4e6ff') },
          }
        : base.category,
      difficulty: Object.fromEntries(
        difficulties.map((key) => {
          const light = base.difficulty[key];
          return [
            key,
            {
              ink: read(`diff-${key}-ink`, light.ink),
              line: read(`diff-${key}-line`, light.line),
              tint: read(`diff-${key}-tint`, light.tint),
            },
          ];
        }),
      ) as ChartImageColors['difficulty'],
      text: read('text', base.text),
      textBrand: read('text-brand', base.textBrand),
      textMuted: read('text-muted', base.textMuted),
    };
  } finally {
    probe.remove();
  }
}

type Swatch =
  | { color: string; kind: 'bar' | 'line' | 'strip' | 'tint' }
  | { kind: 'ghost' | 'speed' }
  | { kind: 'signature'; text: string };
const legendItems: {
  key: ChartToggle;
  swatch: Swatch;
  title?: ChartMessageKey;
}[] = [
  { key: 'tap', swatch: { color: chartColors.tap, kind: 'bar' } },
  { key: 'gold', swatch: { color: chartColors.gold, kind: 'bar' } },
  { key: 'flick', swatch: { color: chartColors.flick, kind: 'bar' } },
  { key: 'hold', swatch: { color: chartColors.hold, kind: 'bar' } },
  { key: 'bpm', swatch: { color: chartColors.bpm, kind: 'line' } },
  {
    key: 'skill',
    swatch: { color: chartColors.skill, kind: 'line' },
    title: 'toggle.skillTitle',
  },
  { key: 'speed', swatch: { kind: 'speed' }, title: 'toggle.speedTitle' },
  { key: 'ghost', swatch: { kind: 'ghost' }, title: 'toggle.ghostTitle' },
  {
    key: 'feverCharge',
    swatch: { color: chartColors.feverCharge, kind: 'strip' },
  },
  { key: 'fever', swatch: { color: chartColors.fever, kind: 'strip' } },
  {
    key: 'signature',
    swatch: { kind: 'signature', text: '2/4' },
    title: 'toggle.signatureTitle',
  },
  {
    key: 'stop',
    swatch: { color: '#6fb6ff47', kind: 'tint' },
    title: 'toggle.stopTitle',
  },
  {
    key: 'almostStop',
    swatch: { color: '#6fb6ff21', kind: 'tint' },
    title: 'toggle.almostStopTitle',
  },
];

export interface ChartImageInput {
  builtAt: null | string;
  /** The theme's colours; the site's light theme when none. */
  colors?: ChartImageColors;
  difficulty: Difficulty;
  /** URLs; null draws a placeholder. */
  jacket: null | string;
  locale: SiteLocale;
  logo: null | string;
  model: ChartModel;
  music: MusicItem;
  show: ChartShow;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`image ${src}`));
    image.src = src;
  });
}
/**
 * A picture from another origin, for the canvas. The page may already hold
 * it from an `<img>` without CORS (the header logo), and the browser can
 * answer the CORS request from that cached copy, which has no
 * `Access-Control-Allow-Origin` and fails; then it is fetched again past
 * the cache.
 */
async function corsImage(src: string): Promise<HTMLImageElement> {
  try {
    return await loadImage(src);
  } catch (error) {
    if (src.startsWith('data:')) throw error;
    const response = await fetch(src, { cache: 'reload', mode: 'cors' });
    if (!response.ok) throw error;
    const url = URL.createObjectURL(await response.blob());
    try {
      return await loadImage(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
const optionalImage = (src: null | string) =>
  src ? corsImage(src).catch(() => null) : Promise.resolve(null);

function svgImage(svg: string) {
  return loadImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Splits text into lines of at most `width` (by character, for CJK). */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(
    /(?<=\s)|(?=[(（])|(?<![(（「『【])(?=[\u3000-\u9fff\uff00-\uffef])(?![、。，）」』】ー])/u,
  )) {
    const next = line + word;
    if (line && ctx.measureText(next.trimEnd()).width > width) {
      lines.push(line.trimEnd());
      line = word.trimStart();
    } else line = next;
    // A single word wider than the line breaks by character.
    while (ctx.measureText(line.trimEnd()).width > width) {
      let cut = line.length - 1;
      while (cut > 1 && ctx.measureText(line.slice(0, cut)).width > width) {
        cut -= 1;
      }
      lines.push(line.slice(0, cut));
      line = line.slice(cut);
    }
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

/** Wraps a list such as "A, B, C", keeping each name whole when it fits. */
function wrapList(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const item of text.split(/(?<=[,、]\s*)/u)) {
    const next = line + item;
    if (line && ctx.measureText(next.trimEnd()).width > width) {
      lines.push(line.trimEnd());
      line = item;
    } else line = next;
    if (ctx.measureText(line.trimEnd()).width > width) {
      const parts = wrap(ctx, line, width);
      line = parts.pop() ?? '';
      lines.push(...parts);
    }
  }
  if (line) lines.push(line.trimEnd());
  return lines;
}

/** Fits text on one line, ending it with "…" when it is too long. */
function fitLine(ctx: CanvasRenderingContext2D, text: string, width: number) {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text.length;
  while (
    cut > 0 &&
    ctx.measureText(`${text.slice(0, cut).trimEnd()}…`).width > width
  ) {
    cut -= 1;
  }
  return `${text.slice(0, cut).trimEnd()}…`;
}

/** Draws the image and returns it as a PNG blob. */
export async function renderChartImage(input: ChartImageInput): Promise<Blob> {
  const { difficulty, locale, model, music, show } = input;
  const colors = input.colors ?? lightChartImageColors;
  const ink = colors.text;
  const muted = colors.textMuted;
  const rule = colors.border;
  const tc = (key: ChartMessageKey, params?: Record<string, number | string>) =>
    translateChart(locale, key, params);
  const columns = chartColumns(model, show);
  const chartWidth =
    columns.reduce((sum, column) => sum + column.width, 0) +
    COLUMN_GAP * (columns.length - 1);
  const chartX = PAD_X + ASIDE + ASIDE_GAP;
  const width = chartX + chartWidth + PAD_X;

  const [jacket, logo, disc, ...columnImages] = await Promise.all([
    optionalImage(input.jacket),
    optionalImage(input.logo),
    optionalImage(gameIcons.disc),
    ...columns.map((column) =>
      svgImage(
        columnSvg(
          model,
          column,
          show,
          {
            labelColor: muted,
            trackBorder: null,
            trackFill: chartColors.track,
          },
          formatClock,
        ),
      ),
    ),
  ]);
  await document.fonts?.ready;

  // Legend layout first: it decides the height.
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = `12px ${FONT}`;
  // Only what is on, and only what this chart has (no 拍號 without a change).
  const present = chartPresence(model);
  const legend = legendItems
    .filter((item) => show[item.key] && present[item.key])
    .map((item) => {
      const label = tc(`toggle.${item.key}` as ChartMessageKey);
      const text = item.title ? `${label}（${tc(item.title)}）` : label;
      const swatchWidth =
        item.swatch.kind === 'strip'
          ? 4
          : item.swatch.kind === 'speed'
            ? 16
            : item.swatch.kind === 'signature'
              ? 24
              : 18;
      return {
        ...item,
        swatchWidth,
        text,
        width: swatchWidth + 6 + measure.measureText(text).width,
      };
    });
  const legendRows: (typeof legend)[] = [[]];
  let rowWidth = 0;
  for (const item of legend) {
    const add = (rowWidth ? 16 : 0) + item.width;
    if (rowWidth && rowWidth + add > chartWidth) {
      legendRows.push([]);
      rowWidth = 0;
    }
    rowWidth += rowWidth ? 16 + item.width : item.width;
    legendRows.at(-1)!.push(item);
  }
  const chartBlock = 4 + TRACK_HEIGHT + 20 + 8;
  const legendHeight = legend.length ? legendRows.length * 18 - 6 + 16 : 0;

  // Aside layout.
  measure.font = `700 24px ${FONT}`;
  const titleLines = wrap(measure, music.title, ASIDE);
  const reading = music.titleJa !== music.title ? music.titleJa : null;
  // Singer, category pill, length and BPM: laid out now, as they set the aside height.
  measure.font = `13px ${FONT}`;
  const metaParts: {
    draw: (x: number, top: number) => void;
    singer?: boolean;
    width: number;
  }[] = [];
  // Long singer lists wrap by name so they stay inside the aside.
  for (const text of music.singer
    ? wrapList(measure, music.singer, ASIDE)
    : []) {
    metaParts.push({
      draw: (x, top) => {
        ctx.font = `13px ${FONT}`;
        ctx.fillStyle = muted;
        ctx.fillText(text, x, top + 16);
      },
      singer: true,
      width: measure.measureText(text).width,
    });
  }
  {
    const pill = colors.category[music.category];
    const text = translateMusic(locale, `category.${music.category}`);
    measure.font = `700 12px ${FONT}`;
    const pillWidth = 8 + 13 + 4 + measure.measureText(text).width + 8;
    metaParts.push({
      draw: (x, top) => {
        ctx.fillStyle = pill.bg;
        roundRect(ctx, x, top, pillWidth, 22, 11);
        ctx.fill();
        if (disc) {
          const tint = document.createElement('canvas');
          tint.width = 13 * SCALE;
          tint.height = 13 * SCALE;
          const t = tint.getContext('2d')!;
          t.drawImage(disc, 0, 0, tint.width, tint.height);
          t.globalCompositeOperation = 'source-in';
          t.fillStyle = pill.fg;
          t.fillRect(0, 0, tint.width, tint.height);
          ctx.drawImage(tint, x + 8, top + 4.5, 13, 13);
        }
        ctx.font = `700 12px ${FONT}`;
        ctx.fillStyle = pill.fg;
        ctx.fillText(text, x + 8 + 13 + 4, top + 15.5);
      },
      width: pillWidth,
    });
  }
  {
    const bpm = formatBpm(music.bpm);
    const text = [
      `${translateMusic(locale, 'length.label')} ${formatLength(music.length)}`,
      bpm,
    ]
      .filter(Boolean)
      .join('・');
    measure.font = `13px ${FONT}`;
    metaParts.push({
      draw: (x, top) => {
        ctx.font = `13px ${FONT}`;
        ctx.fillStyle = muted;
        ctx.fillText(text, x, top + 16);
      },
      width: measure.measureText(text).width,
    });
  }
  let metaX = PAD_X;
  let metaTop = 0;
  const metaLayout: {
    part: (typeof metaParts)[number];
    top: number;
    x: number;
  }[] = [];
  for (const part of metaParts) {
    // Wrapped singer lines sit closer together than the rows of pills.
    if (part.singer && metaLayout.at(-1)?.part.singer) {
      metaX = PAD_X;
      metaTop += 20;
    } else if (metaX > PAD_X && metaX + part.width > PAD_X + ASIDE) {
      metaX = PAD_X;
      metaTop += 28;
    }
    metaLayout.push({ part, top: metaTop, x: metaX });
    metaX += part.width + 10;
  }
  const metaHeight = metaTop + 22;
  const asideMin =
    ASIDE +
    12 +
    (reading ? 22 : 0) +
    titleLines.length * 30 +
    12 +
    metaHeight +
    12 +
    36 +
    12 +
    5 * 39 +
    24 +
    56;
  const bodyHeight = Math.max(asideMin, chartBlock + legendHeight);
  const height = PAD_TOP + bodyHeight + PAD_BOTTOM;

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * SCALE);
  canvas.height = Math.ceil(height * SCALE);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = colors.canvas;
  ctx.fillRect(0, 0, width, height);
  ctx.textBaseline = 'alphabetic';

  // ——— Aside ———
  let y = PAD_TOP;
  ctx.save();
  roundRect(ctx, PAD_X, y, ASIDE, ASIDE, 14);
  ctx.clip();
  if (jacket) ctx.drawImage(jacket, PAD_X, y, ASIDE, ASIDE);
  else {
    ctx.fillStyle = rule;
    ctx.fillRect(PAD_X, y, ASIDE, ASIDE);
  }
  ctx.restore();
  y += ASIDE + 12;
  if (reading) {
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = muted;
    ctx.fillText(fitLine(ctx, reading, ASIDE), PAD_X, y + 14);
    y += 22;
  }
  ctx.font = `700 24px ${FONT}`;
  ctx.fillStyle = ink;
  for (const line of titleLines) {
    ctx.fillText(line, PAD_X, y + 23);
    y += 30;
  }
  y += 12;

  // Singer, category pill, length and BPM, wrapping like the board.
  for (const placed of metaLayout) placed.part.draw(placed.x, y + placed.top);
  y += metaHeight + 12;

  // Difficulty pill.
  ctx.font = `700 13px ${FONT}`;
  const name = difficultyName(difficulty);
  const level = String(music.difficulties[difficulty].level);
  const nameWidth = ctx.measureText(name).width + name.length * 0.78;
  ctx.font = `700 22px ${FONT}`;
  const levelWidth = ctx.measureText(level).width;
  const pillWidth = 14 + nameWidth + 8 + levelWidth + 14;
  const chip = colors.difficulty[difficulty];
  ctx.fillStyle = chip.tint;
  roundRect(ctx, PAD_X, y, pillWidth, 36, 9);
  ctx.fill();
  // The 1px line inside the edge.
  ctx.strokeStyle = chip.line;
  ctx.lineWidth = 1;
  roundRect(ctx, PAD_X + 0.5, y + 0.5, pillWidth - 1, 35, 8.5);
  ctx.stroke();
  ctx.fillStyle = chip.ink;
  ctx.font = `700 13px ${FONT}`;
  ctx.letterSpacing = '0.78px';
  ctx.fillText(name, PAD_X + 14, y + 23);
  ctx.letterSpacing = '0px';
  ctx.font = `700 22px ${FONT}`;
  ctx.fillText(level, PAD_X + 14 + nameWidth + 8, y + 26);
  y += 36 + 12;

  // Stats.
  const data = music.difficulties[difficulty];
  const stats = data.stats;
  const rows: [ChartMessageKey, string][] = [
    ['image.notes', String(data.notes)],
    ['image.nps', stats ? stats.averageNps.toFixed(2) : '—'],
    ['image.peak', stats ? String(Number(stats.peakNps.toFixed(2))) : '—'],
    ['image.gold', stats ? String(stats.criticalNotes) : '—'],
    [
      'image.chartLength',
      formatClock(stats ? stats.lastNote * 1000 : model.lastNote),
    ],
  ];
  for (const [key, value] of rows) {
    ctx.fillStyle = rule;
    ctx.fillRect(PAD_X, y, ASIDE, 1);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = muted;
    ctx.fillText(tc(key), PAD_X, y + 25);
    ctx.font = `700 17px ${FONT}`;
    ctx.fillStyle = ink;
    ctx.textAlign = 'right';
    ctx.fillText(value, PAD_X + ASIDE, y + 25);
    ctx.textAlign = 'left';
    y += 39;
  }
  ctx.fillStyle = rule;
  ctx.fillRect(PAD_X, y, ASIDE, 1);

  // Wordmark and data version at the bottom of the aside.
  const bottom = PAD_TOP + bodyHeight;
  const markTop = bottom - 48;
  let markX = PAD_X;
  if (logo) {
    ctx.save();
    roundRect(ctx, markX, markTop, 24, 24, 9);
    ctx.clip();
    ctx.drawImage(logo, markX, markTop, 24, 24);
    ctx.restore();
    markX += 32;
  }
  ctx.font = `700 18px ${FONT}`;
  ctx.fillStyle = ink;
  ctx.fillText('holodori', markX, markTop + 18);
  markX += ctx.measureText('holodori').width + 1;
  ctx.font = `italic 600 18px ${FONT}`;
  ctx.fillStyle = colors.textBrand;
  ctx.fillText('-net', markX, markTop + 18);
  if (input.builtAt) {
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = muted;
    ctx.fillText(
      tc('image.dataVersion', { date: formatDate(input.builtAt) }),
      PAD_X,
      bottom - 4,
    );
  }

  // ——— Chart columns ———
  let x = chartX;
  columns.forEach((column, i) => {
    const image = columnImages[i]!;
    ctx.drawImage(image, x, PAD_TOP + 4, column.width, TRACK_HEIGHT + 20);
    x += column.width + COLUMN_GAP;
  });

  // ——— Legend ———
  let legendTop = PAD_TOP + chartBlock + 16;
  ctx.font = `12px ${FONT}`;
  for (const row of legendRows) {
    let lx = chartX;
    for (const item of row) {
      const mid = legendTop + 9;
      const s = item.swatch;
      if (s.kind === 'bar') {
        ctx.fillStyle = s.color;
        roundRect(ctx, lx, mid - 1.5, 18, 3, 1);
        ctx.fill();
        ctx.strokeStyle = '#0000001f';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (s.kind === 'line') {
        ctx.fillStyle = s.color;
        ctx.fillRect(lx, mid - 1, 18, 2);
      } else if (s.kind === 'strip') {
        ctx.fillStyle = s.color;
        ctx.fillRect(lx, mid - 7, 4, 14);
      } else if (s.kind === 'tint') {
        ctx.fillStyle = s.color;
        ctx.fillRect(lx, mid - 5, 18, 10);
      } else if (s.kind === 'ghost') {
        ctx.fillStyle = '#FF95C833';
        ctx.strokeStyle = '#FF95C880';
        roundRect(ctx, lx, mid - 5, 18, 10, 2);
        ctx.fill();
        ctx.stroke();
      } else if (s.kind === 'speed') {
        ctx.fillStyle = chartColors.track;
        roundRect(ctx, lx, mid - 7, 16, 14, 3);
        ctx.fill();
        ctx.fillStyle = chartColors.speed;
        ctx.fillRect(lx, mid - 7, 8, 14);
      } else if (s.kind === 'signature') {
        ctx.fillStyle = chartColors.signature;
        roundRect(ctx, lx, mid - 6.5, 24, 13, 3);
        ctx.fill();
        ctx.font = `700 10px ${FONT}`;
        ctx.fillStyle = chartColors.tagText;
        ctx.textAlign = 'center';
        ctx.fillText(s.text, lx + 12, mid + 3.5);
        ctx.textAlign = 'left';
        ctx.font = `12px ${FONT}`;
      }
      ctx.fillStyle = muted;
      ctx.fillText(item.text, lx + item.swatchWidth + 6, mid + 4);
      lx += item.width + 16;
    }
    legendTop += 18;
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob'))),
      'image/png',
    ),
  );
}

/** Draws the image and saves it under its file name. */
export async function saveChartImage(input: ChartImageInput) {
  const blob = await renderChartImage(input);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = chartImageFileName(input.music.title, input.difficulty);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
