import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

function checkClientUrl(clientUrl, overrides = {}) {
  return spawnSync(
    process.execPath,
    ['--input-type=module', '-e', "import './src/config/env.js';"],
    {
      cwd: new URL('..', import.meta.url),
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'test',
        MONGO_URI: 'mongodb://127.0.0.1:27017/config-tests',
        JWT_SECRET: 'configuration-test-key-only',
        CLIENT_URL: clientUrl,
        COOKIE_DOMAIN: '',
        ...overrides,
      },
    },
  );
}

test('malformed client URLs produce configuration errors without uncaught exceptions', () => {
  for (const value of [
    '"https://eventdesk1.vercel.app"',
    'not-a-url',
    'ftp://example.test',
  ]) {
    const result = checkClientUrl(value);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid environment configuration/);
    assert.match(result.stderr, /CLIENT_URL/);
    assert.doesNotMatch(
      result.stderr,
      /TypeError|ERR_INVALID_URL|configuration-test-key-only/,
    );
  }
});

test('empty imported cookie domains are accepted and malformed domains are rejected', () => {
  for (const domain of ['', '""', "''", '   ', 'example.test']) {
    const result = checkClientUrl('https://eventdesk1.vercel.app', {
      COOKIE_DOMAIN: domain,
    });
    assert.equal(result.status, 0);
  }

  for (const domain of ['"example.test"', 'https://example.test', 'example.test/path']) {
    const result = checkClientUrl('https://eventdesk1.vercel.app', {
      COOKIE_DOMAIN: domain,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /COOKIE_DOMAIN/);
  }
});

test('valid HTTP and HTTPS client URLs pass configuration validation', () => {
  for (const value of ['https://eventdesk1.vercel.app', 'http://localhost:3000']) {
    const result = checkClientUrl(value);
    assert.equal(result.status, 0);
  }
});
