import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  contentSecurityPolicy,
  firstTime,
  reportLine,
} from '../server/utils/security-headers.ts';

const config = {
  accountApiBase: 'https://account.example',
  apiBase: 'https://api.example/api/v1',
  assetsBase: 'https://assets.example',
  ogBase: 'https://og.example',
};

test('the policy names origins, not paths', () => {
  const policy = contentSecurityPolicy(config);
  assert.match(policy, /connect-src [^;]*https:\/\/api\.example /);
  assert.match(policy, /img-src [^;]*https:\/\/assets\.example/);
  assert.doesNotMatch(policy, /\/api\/v1/);
});

test('hosts that are not set are left out', () => {
  assert.match(
    contentSecurityPolicy({ ...config, apiBase: '/api/v1', assetsBase: '' }),
    /media-src 'self' blob:;/,
  );
});

const report = (blocked: unknown, directive: unknown = 'img-src') => ({
  'csp-report': {
    'blocked-uri': blocked,
    'document-uri': 'https://site.example/account?private=1',
    'effective-directive': directive,
  },
});

test('a report is logged without paths and pages', () => {
  assert.equal(
    reportLine(report('https://other.example/a/b?c=d')),
    'csp: img-src https://other.example',
  );
  assert.equal(
    reportLine(report('inline', 'script-src-elem')),
    'csp: script-src-elem inline',
  );
  assert.equal(reportLine(report('data')), 'csp: img-src data');
});

test('extensions and malformed reports are left out', () => {
  assert.equal(reportLine(report('chrome-extension://abc/x.js')), null);
  assert.equal(reportLine(report('not\na url')), null);
  assert.equal(reportLine(report('data', 'x\ny'))?.includes('\n'), false);
  assert.equal(reportLine(null), null);
  assert.equal(reportLine([]), null);
  assert.equal(reportLine({ 'csp-report': 1 }), null);
});

test('each kind of report is logged once, up to a limit', () => {
  const seen = new Set<string>();
  assert.equal(firstTime('a', seen), true);
  assert.equal(firstTime('a', seen), false);
  for (let i = 0; i < 500; i += 1) firstTime(String(i), seen);
  assert.equal(seen.size, 200);
});
