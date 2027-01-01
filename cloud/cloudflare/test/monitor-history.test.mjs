import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, mergeSnapshot } from '../src/core.js';
import { catchUps, recordRead, siteReliability } from '../src/monitor-history.js';
import { dashboard, siteAction } from '../src/panel.js';
import { tick } from '../src/runtime.js';

const config = { platforms: {}, smtp: { username: 'monitor@example.org' }, to: 'monitor@example.org' };
const day = 86400000;
function create() {
  const state = emptyState();
  const { site } = siteAction('save', { base_url: 'https://example.org/', name: 'Örnek', trackingMode: 'page', updatesMail: false }, state, config);
  const scan = (body, now, errors = [], options = {}) => mergeSnapshot(state, site, {
    complete: ['a'], errors, items: [{ scope: 'a', kind: 'page', id: 'row', title: 'Son başvuru', body, publicPage: true }],
  }, now, options);
  return { state, site, scan };
}

test('30 Istanbul days of actual reads, no fictional coverage, errors grouped across midnight', () => {
  const record = {}, start = Date.parse('2026-01-01T20:59:00Z');
  assert.equal(siteReliability(record, start), null);
  recordRead(record, false, start);
  recordRead(record, false, start);
  recordRead(record, false, start + 60001);
  recordRead(record, true, start + 60002);
  recordRead(record, false, start + 60003);
  assert.deepEqual(siteReliability(record, start + 60003), { days: 2, success: 1, failed: 3, incidents: 2, since: start + 60003 });
  for (let i = 1; i <= 45; i++) recordRead(record, true, start + i * day);
  assert.equal(record.readHistory.length, 30);
  assert.deepEqual(siteReliability(record, start + 45 * day), { days: 30, success: 30, failed: 0, incidents: 0, since: null });
  assert.equal(siteReliability(record, start + 75 * day), null);
  assert.ok(JSON.stringify(record).length < 1024);
});

test('first scan is quiet, partial results accumulate and recovery appears even with mail off', () => {
  const { scan, state, site } = create();
  const t = Date.now() - 60000;
  scan('Pazartesi', t);
  const record = state.platforms[site];
  recordRead(record, false, t+1);
  scan('Salı', t+2, [{ scope: 'b', code: 'network' }]);
  scan('Salı', t+3, [], { scoped: true });
  assert.deepEqual(catchUps(state), []);
  scan('Çarşamba', t+4);
  scan('Çarşamba', t+5);
  const view = dashboard(config, state);
  assert.deepEqual(view.sites[0].reliability, { days: 1, success: 3, failed: 2, incidents: 1, since: null });
  assert.equal(view.catchups[0].site, site);
  assert.equal(view.catchups[0].count, 2);
  assert.equal(view.catchups[0].from, t);
  assert.equal(view.catchups[0].at, t+4);
  assert.deepEqual(Object.keys(state.pending), []);
  assert.deepEqual(catchUps(state, t + 31 * day), []);
});

test('a failed first import or an outage without changes never creates catchup noise', () => {
  const { scan, state, site } = create();
  const t = Date.now() - 60000;
  scan('İlk', t, [{ scope: 'a', code: 'network' }]);
  scan('İlk', t+1);
  recordRead(state.platforms[site], false, t+2);
  scan('İlk', t+3);
  assert.deepEqual(catchUps(state), []);
});

test('real tick records a failed read and subsequent catchup without extra HTTP calls', async () => {
  const { state, site } = create();
  state.armed = true;
  state.startedAt = Date.now();
  const store = { state, load: async () => structuredClone(store.state), save: async s => {store.state = structuredClone(s);} };
  let calls = 0;
  const read = async (status, body) => {
    await tick(config, store, null, { force: true, pause: async () => {}, fetcher: async () => {
      calls++;
      return new Response('<main><p>Başvuru bilgileri ve kayıt süresi ' + body + '</p></main>', { status });
    } });
    await new Promise(done => setTimeout(done, 5));
  };
  await read(200, 'Pazartesi');
  assert.equal(calls, 1);
  await read(403, 'Forbidden');
  assert.equal(store.state.platforms[site].readHistory.at(-1)[2], 1);
  const before = calls;
  await read(200, 'Perşembe');
  assert.equal(calls, before + 1);
  assert.equal(catchUps(store.state)[0].count, 1);
});
