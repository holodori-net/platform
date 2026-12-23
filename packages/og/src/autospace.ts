// The website sets `text-autospace: normal`: a small gap where Chinese or
// Japanese meets Latin letters or digits. satori does not know the property,
// so the images get the gap as a hair space in the text they draw.

/** Drawn at each change of script; Noto Sans has it, 0.1em wide. */
const hairSpace = '\u200a';
/** The width of that gap, in em. */
export const autospaceGap = 0.1;

/** Han and kana, without their punctuation (CSS Text 4, "ideographs"). */
const ideograph = String.raw`[\p{Script=Han}\u3041-\u309f\u30a1-\u30fa\u30fc-\u30ff\u31f0-\u31ff]`;
/** Letters, marks and digits of other scripts; not Hangul or full-width forms. */
const letter = String.raw`[[\p{L}\p{M}\p{Nd}]--[\p{Script=Han}\p{Script=Hangul}\p{Script=Bopomofo}\u3000-\u31ff\uff00-\uffef]]`;
const boundary = new RegExp(
  `(?<=${ideograph})(?=${letter})|(?<=${letter})(?=${ideograph})`,
  'gv',
);

/** The text with its gaps. Where it already has a space, nothing is added. */
export const autospace = (text: string): string =>
  text.replace(boundary, hairSpace);

/** How many gaps `autospace` adds. */
export const autospaceCount = (text: string): number =>
  [...text.matchAll(boundary)].length;
