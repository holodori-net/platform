import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { mirrorArgs, toolDeps } from '../src/command.ts';
import { ArchiveStaleError } from '../src/orchestrate.ts';
import { createToolRun, ToolError } from '../src/tools.ts';

/** A stand-in for the tools' `hd` that answers as `hd --output` does. */
async function fakeHd(t: { after: (fn: () => Promise<void>) => void }) {
  const dir = await mkdtemp(join(tmpdir(), 'holodori-fake-hd-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const calls = join(dir, 'calls.jsonl');
  const script = join(dir, 'hd.cjs');
  await writeFile(
    script,
    `const fs = require('node:fs');
const [flag, file, ...args] = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({
  args, env: Object.keys(process.env).sort(), flag,
}) + '\\n');
if (args[0] === 'crash') process.exit(3);
if (args[0] === 'stale') {
  fs.writeFileSync(file, JSON.stringify({ ok: false, error: {
    name: 'ArchiveStaleError', message: 'no collection since yesterday' } }));
  process.exit(1);
}
fs.writeFileSync(file, JSON.stringify({ ok: true, result: { args } }));
`,
  );
  await chmod(script, 0o755);
  const read = async () =>
    (await readFile(calls, 'utf8'))
      .trim()
      .split('\n')
      .map(
        (line) =>
          JSON.parse(line) as { args: string[]; env: string[]; flag: string },
      );
  return { read, script };
}

test('a tool runs with --output and the environment less the orchestrator secrets', async (t) => {
  const hd = await fakeHd(t);
  const run = createToolRun({
    command: [process.execPath, hd.script],
    env: {
      CLOUDFLARE_API_TOKEN: 'cf',
      HANGAR_TOKEN: 'hgr_x',
      PLAY_AAS_TOKEN: 'aas',
      S3_REGION: 'garage',
      UNSET: undefined,
    },
    timeoutMs: 10_000,
  });
  assert.deepEqual(await run(['probe', '--version-code', '100']), {
    args: ['probe', '--version-code', '100'],
  });
  const [call] = await hd.read();
  assert.equal(call?.flag, '--output');
  assert.deepEqual(
    call?.env.filter((name) => !name.startsWith('__CF')),
    ['PLAY_AAS_TOKEN', 'S3_REGION'],
  );
});

test('a failing tool rejects with its error name, or its exit without a result', async (t) => {
  const hd = await fakeHd(t);
  const run = createToolRun({
    command: [process.execPath, hd.script],
    env: {},
    timeoutMs: 10_000,
  });
  await assert.rejects(run(['stale']), (error: unknown) => {
    assert.ok(error instanceof ToolError);
    assert.equal(error.errorName, 'ArchiveStaleError');
    assert.equal(error.message, 'no collection since yesterday');
    return true;
  });
  await assert.rejects(
    run(['crash']),
    /hd crash exited with code 3 without a result/,
  );
});

test('the archive step maps a stale archive to ArchiveStaleError', async () => {
  const calls: (readonly string[])[] = [];
  const result = {
    gachaRevision: 'abcdef012345',
    imported: 0,
    newGachaIds: [],
    reason: 'recent',
    status: 'skipped',
    written: 0,
  };
  const deps = toolDeps(async (args) => {
    calls.push(args);
    if (calls.length === 2)
      throw new ToolError('stale since yesterday', 'ArchiveStaleError');
    return result;
  });
  assert.deepEqual(await deps.archive(100, 'mv'), result);
  assert.deepEqual(calls[0], [
    'archive',
    'collect',
    '--version-code',
    '100',
    '--master-version',
    'mv',
  ]);
  await assert.rejects(deps.archive(undefined, undefined), ArchiveStaleError);
  assert.deepEqual(calls[1], ['archive', 'collect']);
});

test('mirror targets become hd mirror arguments', async () => {
  assert.deepEqual(mirrorArgs({ kind: 'archive' }), ['mirror', 'archive']);
  assert.deepEqual(mirrorArgs({ kind: 'contract', versionCode: 100 }), [
    'mirror',
    'contract',
    '100',
  ]);
  assert.deepEqual(mirrorArgs({ kind: 'master', masterVersion: 'mv' }), [
    'mirror',
    'master',
    'mv',
  ]);
  const deps = toolDeps(async () => ({ repo: 'archive', skipped: true }));
  assert.deepEqual(await deps.mirror({ kind: 'archive' }), {
    repo: 'archive',
    skipped: true,
  });
});
