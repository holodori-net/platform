import { DATA_SCHEMA_VERSION } from '@holodori/game-data';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  dataJobName,
  dataJobSpec,
  jobCpus,
  jobManifest,
  renderJobSpec,
} from '../src/spec.ts';
import { settings, tag } from './fixtures/fakes.ts';

const secretLooking = /KEY|SECRET|TOKEN|PASSWORD|CREDENTIAL|EMAIL|PROXY|AUTH/i;

const contractSpec = {
  args: ['contract', '7'],
  env: [],
  image: `ghcr.io/holodori-net/holodori-contract:${tag}`,
  resources: { cpu: '4', disk: '16Gi', memory: '8Gi' },
};

test('a job spec of the tools becomes the Hangar template', () => {
  assert.deepEqual(
    jobManifest(settings, { name: 'contract-7', spec: contractSpec }),
    {
      apiVersion: 'compute.hangarlab.cloud/v1alpha1',
      kind: 'Container',
      metadata: { name: 'contract-7', project: 'example-project' },
      spec: {
        args: ['contract', '7'],
        env: [
          { name: 'S3_ENDPOINT', value: 'http://garage.internal:3900' },
          { name: 'S3_REGION', value: 'garage' },
          { name: 'S3_BUCKET_PIPELINE', value: 'pipeline' },
        ],
        image: `ghcr.io/holodori-net/holodori-contract:${tag}`,
        resources: { cpu: '4', disk: '16Gi', memory: '8Gi' },
        restartPolicy: 'RESTART_POLICY_NEVER',
        volumes: [
          {
            readOnly: true,
            source: 'secrets',
            sourceKind: 'FileShare',
            target: '/secrets',
            type: 'volume',
            volume: { subpath: 'jobs' },
          },
        ],
      },
    },
  );
});

test('the variables of a job spec follow the S3 settings', () => {
  const { spec } = jobManifest(settings, {
    name: 'master-x',
    spec: {
      ...contractSpec,
      env: [{ name: 'HOLODORI_BASE_URL', value: 'https://game.example' }],
    },
  });
  assert.deepEqual(
    spec.env.map((variable) => variable.name),
    ['S3_ENDPOINT', 'S3_REGION', 'S3_BUCKET_PIPELINE', 'HOLODORI_BASE_URL'],
  );
});

test('the data job runs the data image with the build arguments', () => {
  const spec = dataJobSpec(settings, {
    assetRevision: '100-7',
    gachaRevision: 'abcdef012345',
    masterVersion: 'mv',
  });
  assert.deepEqual(spec.args, [
    'mv',
    '--asset-revision',
    '100-7',
    '--gacha-revision',
    'abcdef012345',
  ]);
  assert.equal(spec.image, `ghcr.io/holodori-net/holodori-data:${tag}`);
  assert.deepEqual(
    dataJobSpec(settings, {
      assetRevision: '100-7',
      gachaRevision: undefined,
      masterVersion: 'mv',
    }).args,
    ['mv', '--asset-revision', '100-7'],
  );
});

test('the pregen job exists only with the render settings', () => {
  assert.equal(
    renderJobSpec(settings, { key: 'k', masterVersion: 'mv' }),
    undefined,
  );
  const spec = renderJobSpec(
    { ...settings, render: { apiBase: 'http://api:8080', tailnetSecret: 's' } },
    { key: 'k', masterVersion: 'mv' },
  );
  assert.deepEqual(spec?.args, ['pregen', '--master', 'mv', '--key', 'k']);
  assert.deepEqual(spec?.tailscale, { authSecret: 's' });
});

test('every job of this package asks for at least the 2Gi disk Hangar requires', () => {
  const build = {
    assetRevision: 'r',
    gachaRevision: undefined,
    masterVersion: 'mv',
  };
  const render = { apiBase: 'http://api:8080', tailnetSecret: 's' };
  for (const spec of [
    dataJobSpec(settings, build),
    renderJobSpec({ ...settings, render }, { key: 'k', masterVersion: 'mv' })!,
  ]) {
    const match = /^(\d+)(Gi|Ti)$/.exec(spec.resources.disk);
    assert.ok(
      match,
      `${spec.image} disk ${spec.resources.disk} is not in Gi or Ti`,
    );
    const gib = Number(match[1]) * (match[2] === 'Ti' ? 1024 : 1);
    assert.ok(
      gib >= 2,
      `${spec.image} disk ${spec.resources.disk} is below 2Gi`,
    );
  }
});

test('specs carry no secret-looking variables', () => {
  const build = {
    assetRevision: 'r',
    gachaRevision: undefined,
    masterVersion: 'mv',
  };
  for (const spec of [dataJobSpec(settings, build), contractSpec]) {
    const manifest = jobManifest(settings, { name: 'x', spec });
    for (const { name, value } of manifest.spec.env) {
      assert.doesNotMatch(name, secretLooking);
      assert.doesNotMatch(value, /@|hgr_/);
    }
  }
});

test('job CPUs come from this package for its steps and from the probe for the tools', () => {
  const tools = { 'assets-': 4, 'contract-': 4, 'data-': 8 };
  assert.equal(jobCpus('contract-100', tools), 4);
  assert.equal(jobCpus('assets-100-7', tools), 4);
  // The tools cannot change this package's own steps.
  assert.equal(jobCpus('data-x', tools), 1);
  assert.equal(jobCpus('render-x', tools), 3);
  // Unknown kinds, or the tools' kinds before any probe, count as 1.
  assert.equal(jobCpus('contract-100'), 1);
  assert.equal(jobCpus('mirror-x', tools), 1);
});

test('data job names are valid labels for every asset revision', () => {
  const format = `f${DATA_SCHEMA_VERSION}`;
  assert.equal(
    dataJobName('0123456789abcdef0123', '1795686214-124'),
    `data-0123456789abcdef-1795686214-124-${format}`,
  );
  assert.equal(
    dataJobName('0123456789abcdef0123', null),
    `data-0123456789abcdef-none-${format}`,
  );
  assert.match(
    dataJobName('not hex', 'A_B'),
    new RegExp(`^data-[0-9a-f]{16}-a-b-${format}$`),
  );
  // The key of the asset step names the export rules too.
  assert.equal(
    dataJobName('0123456789abcdef0123', '1795686214-124@5@rabcd1234'),
    `data-0123456789abcdef-1795686214-124-5-rabcd1234-${format}`,
  );
  // The longest name still fits a DNS-1123 label.
  assert.equal(
    dataJobName('0123456789abcdef0123', '1795686214-124', 'abcdef012345'),
    `data-0123456789abcdef-1795686214-124-${format}-gabcdef01`,
  );
  assert.ok(
    dataJobName('0123456789abcdef', 'x'.repeat(80), 'y'.repeat(80)).length <=
      63,
  );
});

test('a new data format gets a new data job name', () => {
  // A container left from the build of an earlier format has another name,
  // so it cannot be mistaken for the job of the current key.
  assert.match(dataJobName('0123456789abcdef', '100-7'), /-f\d+$/);
  assert.notEqual(
    dataJobName('0123456789abcdef', '100-7'),
    'data-0123456789abcdef-100-7',
  );
});
