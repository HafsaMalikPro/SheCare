import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findTrackers } from './check-no-trackers.mjs';

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'tracker-guard-'));
  for (const [p, content] of Object.entries(files)) {
    mkdirSync(join(root, p, '..'), { recursive: true });
    writeFileSync(join(root, p), content);
  }
  return root;
}

test('the real repository is clean', () => {
  assert.deepEqual(findTrackers(join(import.meta.dirname, '..')), []);
});

test('a tracking dependency is caught', () => {
  const root = fixture({ 'shecare-frontend/package.json': JSON.stringify({ dependencies: { 'posthog-js': '1.0.0', react: '19' } }) });
  assert.deepEqual(findTrackers(root), ['shecare-frontend/package.json: tracking package "posthog-js"']);
});

test('a tracker domain in source is caught', () => {
  const root = fixture({ 'shecare-frontend/src/app/layout.tsx': '<script src="https://www.googletagmanager.com/gtag/js" />' });
  assert.equal(findTrackers(root).length, 1);
  assert.match(findTrackers(root)[0], /googletagmanager\.com/);
});

test('first-party and error-reporting code is allowed', () => {
  const root = fixture({ 'shecare-backend/package.json': JSON.stringify({ dependencies: { '@sentry/node': '10', '@nestjs/core': '11' } }), 'shecare-backend/src/a.ts': 'fetch("/api/v1/me")' });
  assert.deepEqual(findTrackers(root), []);
});
