// Fails when a website component or page writes a colour as a literal
// (`#b7113a`, `rgb(…)`, `hsl(…)`) instead of a theme token
// (`var(--text-brand)`, see packages/ui/styles/tokens.css). A literal shows
// the default theme's colour under every member theme, so it is only right
// for colours that must not follow the theme: pictures and video overlays,
// game colours, shadows. Mark those with a comment that gives the reason:
//
//   /* fixed-colour: drawn over the video, the same in every theme */
//
// The comment covers its own line and the lines after it, up to a blank line
// or a line that starts with `}`, `]` or `</` (the end of the CSS rule, the
// list or the element).
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

export const roots = ['apps/web/app'];
const ignoredDirs = new Set(['node_modules', '.nuxt', '.output', 'dist']);
const marker = /fixed-colour:\s*(?!\*\/|-->)\S/;
// `&#8203;` is a character reference and `#fade-in` an id, not colours.
const literal =
  /(?<![&\w#-])#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})(?![\w-])|\b(?:rgba?|hsla?)\(\s*[\d.]/gi;
const comment = /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g;
const scopeEnd = /^(?:$|[}\]]|<\/)/;

/** The colour literals of `text` that no `fixed-colour:` comment covers. */
export function findColours(text) {
  const lines = text.split('\n');
  // Comments are blanked (line breaks kept) so a colour named in prose is
  // not a finding; a comment that carries the marker opens a covered scope.
  const opens = new Set();
  const code = text.replace(comment, (match, offset) => {
    if (marker.test(match))
      opens.add(text.slice(0, offset).split('\n').length - 1);
    return match.replace(/[^\n]/g, ' ');
  });
  const findings = [];
  let covered = false;
  code.split('\n').forEach((line, index) => {
    if (opens.has(index)) covered = true;
    else if (covered && scopeEnd.test(lines[index].trim())) covered = false;
    if (covered) return;
    for (const match of line.matchAll(literal))
      findings.push({
        column: match.index + 1,
        line: index + 1,
        value: match[0],
      });
  });
  return findings;
}

function* vueFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (ignoredDirs.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* vueFiles(path);
    else if (entry.name.endsWith('.vue')) yield path;
  }
}

export function checkColours(cwd) {
  const findings = [];
  for (const root of roots)
    for (const path of vueFiles(join(cwd, root)))
      for (const finding of findColours(readFileSync(path, 'utf8')))
        findings.push({ ...finding, file: relative(cwd, path) });
  return findings;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const findings = checkColours(process.cwd());
  for (const { column, file, line, value } of findings)
    console.error(
      `${file}:${line}:${column} colour literal ${value}: use a theme token, or mark a colour that must not follow the theme with /* fixed-colour: <reason> */`,
    );
  if (findings.length) {
    console.error(`\n${findings.length} colour literal(s) found.`);
    process.exitCode = 1;
  }
}
