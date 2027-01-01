import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyState } from '../src/core.js';
import { platformFailure } from '../src/health.js';
import { keepUbysSession, siteLogin, tick, testSite } from '../src/runtime.js';
import { dashboard } from '../src/panel.js';

const base = 'https://ubys.bartin.edu.tr/';
const endpoint = base + 'conversation/GetMyNewMessagesCount';
const page = { id: 'p', url: base + 'p' };
const cookie = { name: 'sid', value: 'trusted', path: '/', expires: -1 };
const payload = { id: 'ubys', ubysBrowser: [{ ...cookie, value: 'new' }] };
const expired = JSON.stringify({ error: 'session_expired' });
const response = (text, sid) => new Response(text, {
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Set-Cookie': `sid=${sid}; Path=/` },
});

function fixture(session_check_url) {
  const now = Date.now();
  const cookies = [{ ...cookie, domain: 'ubys.bartin.edu.tr' }];
  const ubys = { type: 'webpages', base_url: base, pages: [page], session_check_url };
  const config = { platforms: { ubys: { ...ubys, cookies } } };
  const state = { ...emptyState(), armed: true, nextFullAt: now + 3600000,
    lastDailySummary: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(now),
    sites: [{ id: 'ubys', preset: 'bartin-ubys', name: 'ÜBYS', ...ubys }] };
  const record = state.platforms.ubys = { items: {}, scopes: {}, guards: {}, lastSuccess: now - 60000, cookies };
  platformFailure(state, 'ubys', 'auth', now - 1000);
  const [warning] = Object.values(state.pending);
  warning.nextAttempt = now + 3600000;
  const store = { load: async () => state, save: async () => {} };
  return { config, state, record, store, warning };
}

test('manual ÜBYS verification after a Mac upload retires only the old auth warning, not the previous scan', async () => {
  const { config, state, record, warning } = fixture();
  const last = record.lastSuccess;
  const result = await testSite(config, state, 'ubys', { pause: async () => {}, fetcher: async url =>
    url === endpoint ? response('0', 'verified') : new Response('<main>Öğrenci bilgileri</main>') });
  assert.equal(result.ok, true);
  assert.equal(result.ubysSession, 'verified');
  assert.equal(record.error, null);
  assert.equal(record.lastSuccess, last);
  assert.equal(record.lastConnectivityAt, result.at);
  assert.equal(state.pending[warning.id], undefined);
  assert.equal(dashboard(config, state).sites[0].lastTest.ubysSession, 'verified');
});

test('manual ÜBYS checks never confirm an anonymous, blocked or malformed response', async () => {
  for (const [status, body, expected] of [[403, '', 'blocked'], [401, '', 'login'], [200, expired, 'unknown']]) {
    const { config, state, record, warning } = fixture();
    const before = structuredClone(record);
    const result = await testSite(config, state, 'ubys', { pause: async () => {}, fetcher: async () =>
      new Response(body, { status, headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'sid=anonymous; Path=/' } }) });
    assert.equal(result.ok, false);
    assert.equal(result.ubysSession, expected);
    assert.deepEqual(record, before);
    assert.ok(state.pending[warning.id]);
    if (status === 403) assert.equal(dashboard(config, state).platforms[0].error, 'blocked');
  }
});

for (const mode of ['halfway', 'cron']) {
  test(`ÜBYS ${mode} keeps the session and auth warning until the protected count is valid`, async () => {
    for (const check of [undefined, base, endpoint, '/conversation/GetMyNewMessagesCount?view=1']) {
      const { config, state, record, store, warning } = fixture(check);
      const seen = [];
      const run = async (text, sid) => {
        const options = { pause: async () => {}, fetcher: async (url, init) => {
          seen.push([url, init.headers.Cookie]);
          return response(text, sid);
        } };
        if (mode === 'halfway') await keepUbysSession(config, store, options);
        else await tick(config, store, undefined, { ...options, scheduled: 'cron' });
      };
      const rejected = [expired, '{', 'null', 'false', '[]', '-1', '1.2', '"1x"', '""'];
      for (const body of rejected) {
        await run(body, 'anonymous');
        assert.equal(record.cookies[0].value, 'trusted');
        assert.equal(record.healthIncident?.key, warning.noticeKey);
        assert.equal(record.error, 'auth');
        assert.equal(record.lastConnectivityAt, undefined);
        assert.ok(state.pending[warning.id]);
      }
      await run(check === endpoint ? '"12"' : '0', 'rotated');
      const target = check && check !== base ? new URL(check, base).href : endpoint;
      assert.deepEqual(seen, Array(rejected.length + 1).fill([target, 'sid=trusted']));
      assert.equal(record.cookies[0].value, 'rotated');
      assert.equal(record.healthIncident, null);
      assert.equal(state.pending[warning.id], undefined);
    }
  });
}

test('a malformed ÜBYS recovery check cannot override an existing auth incident during a full scan', async () => {
  const { config, state, record, store, warning } = fixture();
  state.fullRound = { startedAt: Date.now() - 1000, done: [] };
  const seen = [];
  await tick(config, store, undefined, { scheduled: 'alarm', pause: async () => {}, fetcher: async (url, init) => {
    seen.push([url, init.headers.Cookie]);
    if (url === endpoint) return response(expired, 'anonymous');
    return new Response('<form id="loginForm"></form>', { headers: { 'Set-Cookie': 'sid=anonymous; Path=/' } });
  } });
  assert.deepEqual(seen, [[page.url, 'sid=trusted'], [endpoint, 'sid=trusted']]);
  assert.equal(record.cookies[0].value, 'trusted');
  assert.equal(record.healthIncident?.key, warning.noticeKey);
  assert.ok(state.pending[warning.id]);
});

test('a failed web session ping discards anonymous cookies, a readable section can still rotate them', async () => {
  const now = Date.now(), root = 'https://portal.uni.edu.tr/';
  const cookies = [{ ...cookie, domain: 'portal.uni.edu.tr' }];
  const portal = { type: 'webpages', base_url: root, cookies,
    pages: [{ id: 'one', url: root + 'one' }, { id: 'two', url: root + 'two', content_selector: '#missing' }] };
  const config = { platforms: { portal } };
  const state = { ...emptyState(), armed: true, nextFullAt: now + 3600000,
    lastDailySummary: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(now) };
  const record = state.platforms.portal = { items: {}, scopes: {}, guards: {}, lastSuccess: now - 60000, cookies };
  const store = { load: async () => state, save: async () => {} };
  const run = (force, fetcher) => tick(config, store, undefined, { force, pause: async () => {}, fetcher });
  await run(false, async () => new Response('<main>Maintenance mode</main>', {
    headers: { 'Set-Cookie': 'sid=anonymous; Path=/' },
  }));
  assert.equal(record.cookies[0].value, 'trusted');
  assert.equal(record.error, 'maintenance');
  await run(true, async url => url === root + 'one'
    ? new Response('<main>Content</main>', { headers: { 'Set-Cookie': 'sid=rotated; Path=/' } })
    : new Response('<main>Unavailable</main>'));
  assert.equal(record.cookies[0].value, 'rotated');
  assert.ok(record.partial.some(error => error.scope === 'two'));
});

test('only verified login reopens the affected site for the resumed full scan', async () => {
  const { config, state, record, store } = fixture();
  const startedAt = Date.now() - 60000;
  state.fullRound = { startedAt, done: ['other', 'ubys'] };
  const login = body => siteLogin(config, state, 'ubys', payload, new Map(), Date.now(), async () => response(body, 'verified'));
  await assert.rejects(login(expired), { code: 'credentials' });
  assert.deepEqual(state.fullRound.done, ['other', 'ubys']);
  assert.equal(record.error, 'auth');
  assert.deepEqual(await login('"0"'), { ok: true, step: 'done' });
  assert.deepEqual(state.fullRound, { startedAt, done: ['other'] });
  const seen = [];
  await tick(config, store, undefined, { scheduled: 'alarm', pause: async () => {}, fetcher: async (url, init) => {
    seen.push([url, init.headers.Cookie]);
    return new Response('<main>Duyuru</main>');
  } });
  assert.deepEqual(seen, [[page.url, 'sid=verified']]);
  assert.equal(state.fullRound, undefined);
  assert.ok(record.lastSuccess > startedAt);
});
