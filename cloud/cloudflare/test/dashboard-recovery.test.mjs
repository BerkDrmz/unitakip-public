import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDashboard } from '../ui/src/lib/api.js';
import { createDashboardRefresh, dashboardDelay, validDashboard } from '../ui/src/lib/dashboard-recovery.js';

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

test('retry and polling share a pending GET, writes always start a fresh read', async t => {
  const pending = [];
  t.mock.method(globalThis, 'fetch', url => {
    assert.equal(url, '/api/dashboard');
    const request = Promise.withResolvers();
    pending.push(request);
    return request.promise;
  });
  const refresh = createDashboardRefresh(loadDashboard);
  const first = refresh(new AbortController().signal);
  assert.equal(refresh(), first);
  assert.equal(refresh(), first);
  const saved = refresh(undefined, 'write');
  assert.notEqual(saved, first);
  pending[0].resolve(Response.json({ version: 1 }));
  await first;
  assert.equal(refresh(), saved, 'an old response cannot clear the fresh read');
  const updated = refresh(undefined, 'write');
  assert.notEqual(updated, saved);
  assert.equal(pending.length, 3);
  pending[2].resolve(Response.json({ version: 3 }));
  pending[1].resolve(Response.json({ version: 2 }));
  assert.deepEqual(await updated, { version: 3 });
  await saved;
});

test('simultaneous 401s verify the session once and never reuse a previous poll', async () => {
  const refresh = createDashboardRefresh(async () => {});
  const poll = refresh();
  const verify = refresh(undefined, 'session');
  assert.notEqual(verify, poll);
  assert.equal(refresh(undefined, 'session'), verify);
  assert.equal(refresh(), verify);
  await Promise.all([poll, verify]);
  assert.notEqual(refresh(), verify);
});

test('aborted and failed reads do not prevent the next GET', async () => {
  let calls = 0;
  const refresh = createDashboardRefresh(async () => {
    if (++calls === 2) throw Error('offline');
    return calls;
  });
  const controller = new AbortController();
  const first = refresh(controller.signal);
  controller.abort();
  refresh(controller.signal);
  assert.equal(calls, 1);
  await assert.rejects(refresh(), /offline/);
  await first;
  assert.equal(await refresh(), 3);
});
