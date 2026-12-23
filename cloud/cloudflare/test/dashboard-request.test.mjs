import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDashboard } from '../ui/src/lib/api.js';

test('a stalled dashboard times out, a subsequent read can recover, and cancellation stays distinct', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', (_, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  await assert.rejects(loadDashboard(undefined, 10), /Panel yanıt vermedi/);
  const controller = new AbortController();
  const cancelled = loadDashboard(controller.signal);
  controller.abort();
  await assert.rejects(cancelled, { name: 'AbortError' });
  fetch.mock.mockImplementation(async () => Response.json({ armed: true }));
  assert.deepEqual(await loadDashboard(), { armed: true });
  assert.equal(fetch.mock.callCount(), 3);
});

test('an expired dashboard session stays distinguishable from an outage', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'unauthorized' }, { status: 401 }));
  await assert.rejects(loadDashboard(), { code: 'unauthorized' });
});
