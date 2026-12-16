import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveness, livenessRecord } from '../src/liveness.js';
import { oldestDeliverable } from '../src/runtime.js';

const HOUR = 3600000, NOW = Date.parse('2026-12-01T09:00:00Z');

test('liveness: ok, stale scheduler, stuck mail, paused tracking and no record', () => {
  const ok = livenessRecord({ armed: true, lastTick: NOW - 5 * 60000, oldestPendingAt: NOW - HOUR }, NOW - 5 * 60000);
  assert.deepEqual(liveness(ok, NOW), { ok: true, armed: true, lastCheckMinutes: 5, mailBacklogHours: 1 });
  assert.equal(liveness(ok, NOW + 40 * 60000).reason, 'stale');
  assert.equal(liveness({ ...ok, lastTick: NOW - 2 * HOUR }, NOW).reason, 'stale', 'zamanlayıcı çalışıyor ama içerik kontrolü yapılmıyor');
  assert.equal(liveness({ ...ok, oldestPendingAt: NOW - 4 * HOUR }, NOW).reason, 'mail');
  assert.equal(liveness({ ...ok, lastTick: null }, NOW).reason, 'stale');
  assert.equal(liveness({ ...ok, armed: false, oldestPendingAt: NOW - 4 * HOUR }, NOW).ok, true);
  assert.equal(liveness({ at: NOW, armed: false, lastTick: NOW - 5 * 86400000 }, NOW).ok, true, 'duraklatılmış takip alarm üretmez');
  assert.deepEqual(liveness(undefined, NOW), { ok: false, reason: 'no_check' });
  assert.doesNotMatch(JSON.stringify(liveness(ok, NOW)), /@|sanal|ubys/i);
});

test('mail backlog ignores notices intentionally held for paused sites', () => {
  const state = { sites: [{ id: 'ubys', paused: true }, { id: 'sanal' }], pending: {} };
  state.pending.a = { id: 'a', platform: 'ubys', detectedAt: NOW - 10 * HOUR };
  assert.equal(oldestDeliverable(state), null);
  state.pending.b = { id: 'b', platform: 'sanal', detectedAt: NOW - HOUR };
  assert.equal(oldestDeliverable(state), NOW - HOUR);
});
