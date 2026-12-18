import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { createHangarRun } from '../src/command.ts';
import { createHangarClient, HangarError } from '../src/hangar.ts';

/** A stand-in `hangar` executable that records how it was called. */
async function fakeCli(t: { after: (fn: () => Promise<void>) => void }) {
  const dir = await mkdtemp(join(tmpdir(), 'holodori-fake-hangar-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const calls = join(dir, 'calls.jsonl');
  const command = join(dir, 'hangar');
  await writeFile(
    command,
    `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify({
  args,
  env: Object.keys(process.env).sort(),
  stdin: fs.readFileSync(0, 'utf8'),
  token: process.env.HANGAR_TOKEN,
}) + '\\n');
if (args[0] === 'config') {
  fs.writeFileSync(process.env.HANGAR_CONFIG, 'context');
  process.exit(0);
}
if (!fs.existsSync(process.env.HANGAR_CONFIG)) {
  console.error('error: no context');
  process.exit(2);
}
if (args.includes('missing')) {
  console.error('error: not_found: store: object not found');
  process.exit(3);
}
if (args.includes('broken')) {
  console.error('error: unavailable');
  process.exit(1);
}
process.stdout.write(args.includes('apply') ? '' : JSON.stringify({ items: [] }));
`,
  );
  await chmod(command, 0o755);
  const read = async () =>
    (await readFile(calls, 'utf8'))
      .trim()
      .split('\n')
      .map(
        (line) =>
          JSON.parse(line) as {
            args: string[];
            env: string[];
            stdin: string;
            token: string;
          },
      );
  return { command, read };
}

test('hangar runs with its own context and the token only in its environment', async (t) => {
  const cli = await fakeCli(t);
  const run = createHangarRun({
    command: cli.command,
    endpoint: 'https://hangar.example',
    token: 'hgr_test',
  });
  const client = createHangarClient({ hangar: run }, { project: 'p' });
  assert.deepEqual(await client.list(), []);
  assert.equal(await client.get('missing'), undefined);
  await run(['-p', 'p', 'apply', '--create-only', '-f', '-'], '{"kind":"x"}');
  const calls = await cli.read();
  assert.deepEqual(calls[0]?.args, [
    'config',
    'set-context',
    'orchestrator',
    '--endpoint',
    'https://hangar.example',
    '--use',
  ]);
  assert.deepEqual(
    calls.slice(1).map((c) => c.args),
    [
      ['-p', 'p', 'get', 'ct', '-o', 'json'],
      ['-p', 'p', 'get', 'ct', 'missing', '-o', 'json'],
      ['-p', 'p', 'apply', '--create-only', '-f', '-'],
    ],
  );
  assert.equal(calls.length, 4, 'the context is set up once');
  assert.equal(calls[3]?.stdin, '{"kind":"x"}');
  for (const call of calls) {
    assert.deepEqual(call.env, [
      'HANGAR_CONFIG',
      'HANGAR_TOKEN',
      'HOME',
      'PATH',
    ]);
    assert.equal(call.token, 'hgr_test');
    assert.ok(!call.args.join(' ').includes('hgr_test'));
  }
});

test('a failing hangar call rejects with its exit code and message', async (t) => {
  const cli = await fakeCli(t);
  const run = createHangarRun({
    command: cli.command,
    endpoint: 'https://hangar.example',
    token: 'hgr_test',
  });
  await assert.rejects(run(['get', 'ct', 'broken']), (error: unknown) => {
    assert.ok(error instanceof HangarError);
    assert.equal(error.exitCode, 1);
    assert.equal(
      error.message,
      'hangar get ct broken exited with code 1: error: unavailable',
    );
    return true;
  });
});

test('a missing hangar CLI is reported by name', async () => {
  const run = createHangarRun({
    command: '/nonexistent/hangar',
    endpoint: 'https://hangar.example',
    token: 'hgr_test',
  });
  await assert.rejects(
    run(['get', 'ct']),
    /required tool is unavailable: \/nonexistent\/hangar/,
  );
});
