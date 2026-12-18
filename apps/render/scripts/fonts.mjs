// Downloads the fonts the images are drawn with into a folder (the image
// build runs it; `corepack pnpm --filter @holodori/render fonts` for local
// runs): static Noto Sans, Noto Sans JP and Noto Sans TC instances from
// Google Fonts, checked against pinned hashes, with their licence (SIL Open
// Font License 1.1). Usage: node scripts/fonts.mjs <folder>
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const gstatic = 'https://fonts.gstatic.com/s';
/** The file names src/fonts.ts reads, from Google Fonts' static instances. */
const fonts = {
  'NotoSans-400.ttf': [
    `${gstatic}/notosans/v42/o-0mIpQlx3QUlC5A4PNB6Ryti20_6n1iPHjcz6L1SoM-jCpoiyD9A99d.ttf`,
    '5be701a9511117e73603bdab95947feef4f18bd1851dbddc30659370b26c69f1',
  ],
  'NotoSans-700.ttf': [
    `${gstatic}/notosans/v42/o-0mIpQlx3QUlC5A4PNB6Ryti20_6n1iPHjcz6L1SoM-jCpoiyAaBN9d.ttf`,
    '9f0ce911354e554bbac00c399dcea71c785962cebfd86e965656f0bd011dfca9',
  ],
  'NotoSans-700-italic.ttf': [
    `${gstatic}/notosans/v42/o-0kIpQlx3QUlC5A4PNr4C5OaxRsfNNlKbCePevHtVtX57DGjDU1QNAZ6Vc.ttf`,
    '7816e05d1be6cf199044c307bd20fe8a87ce1c306c1168bf6f820f809b128bb1',
  ],
  'NotoSansJP-400.ttf': [
    `${gstatic}/notosansjp/v57/-F6jfjtqLzI2JPCgQBnw7HFyzSD-AsregP8VFBEj75s.ttf`,
    'f037d714109f22d57ce75fd9a6b9d23439c903061fb11106c070b2dcc03f2021',
  ],
  'NotoSansJP-700.ttf': [
    `${gstatic}/notosansjp/v57/-F6jfjtqLzI2JPCgQBnw7HFyzSD-AsregP8VFPYk75s.ttf`,
    '59bb5d2915bba3a256950116e7a48a810bd8cde63793d5111b9e5726eec1e799',
  ],
  'NotoSansTC-400.ttf': [
    `${gstatic}/notosanstc/v40/-nFuOG829Oofr2wohFbTp9ifNAn722rq0MXz76Cy_Co.ttf`,
    '619662a0583f38311e92666927e5edbfd30f2a1fbe8593685660bd11bdd46a10',
  ],
  'NotoSansTC-700.ttf': [
    `${gstatic}/notosanstc/v40/-nFuOG829Oofr2wohFbTp9ifNAn722rq0MXz70e1_Co.ttf`,
    '33e8464f3432fd9eba5fa6ff74f5fb9ee612cad703877bd71c36e6f167c0a7e3',
  ],
};
const licences = ['notosans', 'notosansjp', 'notosanstc'];

const folder = process.argv[2];
if (!folder) throw new Error('Usage: node scripts/fonts.mjs <folder>');
await mkdir(folder, { recursive: true });

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

for (const [name, [url, hash]] of Object.entries(fonts)) {
  const path = join(folder, name);
  const existing = await readFile(path).catch(() => null);
  if (existing && sha256(existing) === hash) continue;
  const bytes = await download(url);
  if (sha256(bytes) !== hash) throw new Error(`${name}: unexpected content`);
  await writeFile(path, bytes);
}
for (const family of licences)
  await writeFile(
    join(folder, `${family}-OFL.txt`),
    await download(
      `https://raw.githubusercontent.com/google/fonts/main/ofl/${family}/OFL.txt`,
    ),
  );
