import type { ApiTransport } from '@holodori-net/apis/transports';

import { HolodoriApiError } from '@holodori-net/apis';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type BotOptions, createBot, GameUnavailable } from '../src/bot.ts';
import { createContractSource } from '../src/contract.ts';
import { gameResponse } from './helpers.ts';

const refusal = (grpcStatus: number, message = 'refused') =>
  new HolodoriApiError(message, { grpcStatus, kind: 'grpc', rpcPath: '/x' });

function setUp(answers: (Error | string)[]) {
  const state = { sessionEnded: false, signIns: 0, versionCode: 1 };
  const seen: Parameters<NonNullable<BotOptions['createApi']>>[0][] = [];
  const logs: string[] = [];
  const bot = createBot({
    baseUrl: 'https://game.example',
    contract: async () => ({
      apiSecret: 'api-secret',
      versionCode: state.versionCode,
      versionName: `1.${state.versionCode}`,
    }),
    createApi: async (options) => {
      seen.push(options);
      state.signIns += 1;
      const ended = () => state.sessionEnded && state.signIns === 1;
      return {
        close: () => undefined,
        home: {
          login: async () => {
            if (ended()) throw refusal(3);
          },
        },
        profile: {
          getUserProfileDetail: async () => {
            const answer = answers.shift()!;
            if (typeof answer !== 'string') throw answer;
            return gameResponse(answer);
          },
        },
      };
    },
    createTransport: () => ({}) as ApiTransport,
    credential: 'the-credential',
    log: (_level, msg, fields) => {
      logs.push(JSON.stringify({ msg, ...fields }));
    },
    name: 'bot-1',
  });
  return { bot, logs, seen, state };
}

test('signs in once, and again for a new game version', async () => {
  const { bot, seen, state } = setUp(['A', 'B', 'C']);
  assert.equal((await bot.profile('A'))?.playerId, 'A');
  await bot.profile('B');
  assert.equal(state.signIns, 1);
  state.versionCode = 2;
  await bot.profile('C');
  assert.deepEqual(
    seen.map(({ appVersion }) => appVersion),
    ['1.1', '1.2'],
  );
  await bot.close();
});

test('an ended session is renewed once', async () => {
  const { bot, logs, state } = setUp([refusal(9, 'DATE_CHANGED'), 'A']);
  assert.equal((await bot.profile('A'))?.playerId, 'A');
  assert.equal(state.signIns, 2);
  assert.doesNotMatch(logs.join(), /the-credential|api-secret/);
  await bot.close();
});

test('unknown players are not a failure of the game', async () => {
  const { bot, state } = setUp([refusal(5), refusal(3, 'USER_NOT_FOUND'), '']);
  for (let n = 0; n < 3; n += 1) assert.equal(await bot.profile('A'), null);
  assert.equal(state.signIns, 1);
  await bot.close();
});

test('an ID refused in a working session costs no new sign-in', async () => {
  const { bot, state } = setUp([refusal(3), 'A']);
  assert.equal(await bot.profile('ZZZZZZZZ'), null);
  assert.equal((await bot.profile('A'))?.playerId, 'A');
  assert.equal(state.signIns, 1);
  await bot.close();
});

test('the same refusal in an ended session renews it', async () => {
  const { bot, state } = setUp(['A', refusal(3), 'B']);
  await bot.profile('A');
  state.sessionEnded = true;
  assert.equal((await bot.profile('B'))?.playerId, 'B');
  assert.equal(state.signIns, 2);
  await bot.close();
});

test('a refusal that new sessions do not change is about the player', async () => {
  const { bot } = setUp([refusal(9), refusal(9)]);
  assert.equal(await bot.profile('A'), null);
  await bot.close();
});

test('maintenance and network trouble make the game unavailable', async () => {
  for (const error of [
    refusal(14),
    new HolodoriApiError('x', {
      httpStatus: 503,
      kind: 'http',
      rpcPath: '/x',
    }),
    new HolodoriApiError('x', { kind: 'transport', rpcPath: '/x' }),
  ]) {
    const { bot } = setUp([error, error]);
    await assert.rejects(bot.profile('A'), GameUnavailable);
    await bot.close();
  }
});

test('the newest finished contract is used, and kept when storage fails', async () => {
  let time = 0;
  let broken = false;
  const files = new Map<string, unknown>([
    ['contract/100/_done.json', {}],
    ['contract/100/manifest.json', manifest(100)],
    ['contract/90/_done.json', {}],
    ['contract/110/manifest.json', manifest(110)],
  ]);
  const current = createContractSource({
    bucket: 'pipeline',
    now: () => new Date(time),
    s3: {
      get: async (_bucket: string, key: string) => ({
        body: new TextEncoder().encode(JSON.stringify(files.get(key))),
      }),
      async *list() {
        if (broken) throw new Error('storage is down');
        for (const key of files.keys())
          yield { key, lastModified: new Date(0), size: 1 };
      },
    } as unknown as Parameters<typeof createContractSource>[0]['s3'],
  });
  assert.equal((await current()).versionName, '1.100');
  files.set('contract/110/_done.json', {});
  assert.equal((await current()).versionCode, 100);
  time += 10 * 60_000;
  assert.equal((await current()).versionCode, 110);
  broken = true;
  time += 10 * 60_000;
  assert.equal((await current()).versionCode, 110);
});

const manifest = (versionCode: number) => ({
  app: { versionCode, versionName: `1.${versionCode}` },
  keys: { apiSecret: 's' },
  schemaVersion: 1,
});
