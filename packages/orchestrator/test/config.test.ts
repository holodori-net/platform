import { loadConfig } from '@holodori/core';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { jobSettings } from '../src/command.ts';
import { orchestratorEnvSchema } from '../src/config.ts';

const env = {
  AWS_ACCESS_KEY_ID: 'GKsecretaccesskeyid',
  AWS_SECRET_ACCESS_KEY: 'supersecretkeyvalue',
  HANGAR_PROJECT: 'example-project',
  HANGAR_S3_ENDPOINT: 'http://garage.internal:3900',
  HANGAR_TOKEN: 'hgr_supersecrettoken',
  IMAGE_TAG: '0123456789abcdef0123456789abcdef01234567',
  S3_BUCKET_PIPELINE: 'pipeline',
  S3_ENDPOINT: 'https://garage-s3.example',
  S3_REGION: 'garage',
  TOOLS_CLI: '/app/dist/main.js',
};

test('defaults the Hangar API endpoint and the tools timeout', () => {
  const config = loadConfig(orchestratorEnvSchema, env);
  assert.equal(config.HANGAR_ENDPOINT, 'https://api.hangarlab.cloud');
  assert.equal(config.TOOLS_CLI, '/app/dist/main.js');
  assert.equal(config.TOOLS_TIMEOUT_SECONDS, 300);
  assert.deepEqual(jobSettings(config), {
    imageTag: env.IMAGE_TAG,
    jobCpus: 9,
    project: 'example-project',
    s3: {
      bucket: 'pipeline',
      endpoint: 'http://garage.internal:3900',
      region: 'garage',
    },
    sweep: { deletes: false, maxObjects: 5000 },
  });
});

test('the sweep deletes only when it is turned on', () => {
  const config = loadConfig(orchestratorEnvSchema, {
    ...env,
    SWEEP_DELETE: 'on',
    SWEEP_MAX_OBJECTS: '6000',
  });
  assert.deepEqual(jobSettings(config).sweep, {
    deletes: true,
    maxObjects: 6000,
  });
  assert.throws(() =>
    loadConfig(orchestratorEnvSchema, { ...env, SWEEP_DELETE: 'true' }),
  );
});

test('job settings never carry a secret', () => {
  const secrets = { ...env, CLOUDFLARE_API_TOKEN: 'supersecretcftoken' };
  const settings = JSON.stringify(
    jobSettings(loadConfig(orchestratorEnvSchema, secrets)),
  );
  for (const name of [
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY',
    'CLOUDFLARE_API_TOKEN',
    'HANGAR_TOKEN',
  ] as const)
    assert.ok(!settings.includes(secrets[name]), name);
});

test('configuration errors name the variables without echoing values', () => {
  const bad = {
    ...env,
    HANGAR_PROJECT: 'Bad_Project hgr_supersecrettoken',
    IMAGE_TAG: 'latest-supersecrettag',
    S3_ENDPOINT: 'nope supersecretkeyvalue',
    TOOLS_TIMEOUT_SECONDS: 'never supersecret',
  };
  delete (bad as Partial<typeof bad>).HANGAR_TOKEN;
  assert.throws(
    () => loadConfig(orchestratorEnvSchema, bad),
    (error: Error) => {
      for (const name of [
        'HANGAR_TOKEN',
        'HANGAR_PROJECT',
        'IMAGE_TAG',
        'S3_ENDPOINT',
        'TOOLS_TIMEOUT_SECONDS',
      ])
        assert.match(error.message, new RegExp(name));
      assert.doesNotMatch(error.message, /supersecret/);
      return true;
    },
  );
});

test('log followers are off by default, and use the hangar Secret', () => {
  const config = loadConfig(orchestratorEnvSchema, env);
  assert.equal(config.JOB_LOGS, 'off');
  assert.equal(config.JOB_LOGS_OWNER, undefined);
  assert.equal(config.JOB_LOGS_TOKEN_SECRET, 'hangar');
});

test('log followers can be turned on with an owner CronJob', () => {
  const config = loadConfig(orchestratorEnvSchema, {
    ...env,
    JOB_LOGS: 'kubernetes',
    JOB_LOGS_OWNER: 'orchestrator',
  });
  assert.equal(config.JOB_LOGS, 'kubernetes');
  assert.equal(config.JOB_LOGS_OWNER, 'orchestrator');
  assert.throws(() =>
    loadConfig(orchestratorEnvSchema, { ...env, JOB_LOGS: 'stdout' }),
  );
});

test('needs the tools CLI', () => {
  const rest: Record<string, string | undefined> = { ...env };
  delete rest.TOOLS_CLI;
  assert.throws(() => loadConfig(orchestratorEnvSchema, rest), /TOOLS_CLI/);
});
