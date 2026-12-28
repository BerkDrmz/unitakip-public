import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDashboard } from '../ui/src/lib/api.js';
import { dashboardDelay, validDashboard } from '../ui/src/lib/dashboard-recovery.js';

test('an incomplete success cannot replace the last usable dashboard', () => {
  const panel = { armed: false, profile: { email: '' }, platforms: [], tasks: [], activity: [], sites: [] };
  assert.equal(validDashboard(panel), true);
  for (const key of Object.keys(panel)) {
    assert.equal(validDashboard({ ...panel, [key]: null }), false, key);
  }
  assert.equal(validDashboard(null), false);
});

test('dashboard failures back off without changing normal checking and idle polling', () => {
  assert.equal(dashboardDelay(0, true, false), 3000);
  assert.equal(dashboardDelay(0, false, false), 60000);
  assert.equal(dashboardDelay(0, false, true), 300000);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 100].map(n => dashboardDelay(n, true, false)),
    [8000, 16000, 32000, 64000, 128000, 256000, 300000, 300000]);
});

test('dashboard distinguishes gateway errors and honours Retry-After even for a non-JSON body', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'unauthorized' }, { status: 503 }));
  await assert.rejects(loadDashboard(), { code: 'unauthorized', status: 503 });
  fetch.mock.mockImplementation(async () =>
    new Response('Please wait', { status: 429, headers: { 'Retry-After': '90' } }));
  await assert.rejects(loadDashboard(), { status: 429, retryAfter: 90 });
  assert.equal(fetch.mock.callCount(), 2);
});
