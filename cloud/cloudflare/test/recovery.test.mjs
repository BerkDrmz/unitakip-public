import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cookieHeader, updateCookies, emptyState, webSnapshot, mergeSnapshot } from '../src/core.js';
import { saveSite } from '../src/sites.js';
import { dashboard } from '../src/panel.js';
import { tick } from '../src/runtime.js';
import { readPublicAnnouncements } from '../src/web-announcements.js';

const base = 'https://portal.uni.edu.tr/';
const now = Date.parse('2026-12-16T10:00:00Z');
const sid = { name: 'sid', value: 'original', domain: 'portal.uni.edu.tr', path: '/' };
const platform = { type: 'webpages', base_url: base, cookies: [sid], pages: [{ id: 'p', url: base + 'tasks', content_selector: '#tasks' }] };

test('cookie rotation replaces old variants and explicit expiry wins over a later date', () => {
  const rotated = updateCookies([sid, { ...sid, domain: '.portal.uni.edu.tr' }, { ...sid, path: '/files' }],
    { 'set-cookie': 'sid=new; Domain=.portal.uni.edu.tr; Path=/; Max-Age=300; Expires=Thu, 01 Jan 1970 00:00:00 GMT' }, base, now);
  assert.equal(cookieHeader(rotated, base, now), 'sid=new');
  assert.equal(cookieHeader(rotated, base, now + 301000), '');
  const expired = updateCookies(rotated, { 'set-cookie': 'sid=gone; Path=/; Max-Age=0; Expires=Wed, 01 Jan 2031 00:00:00 GMT' }, base, now);
  assert.equal(cookieHeader(expired, base, now), '');
  assert.equal(cookieHeader(expired, base + 'files', now), 'sid=original');
});

function setup(t, config) {
  let time = now;
  t.mock.method(Date, 'now', () => time);
  let state = { ...emptyState(), armed: true, intervalMinutes: 10 };
  const store = { load: async () => structuredClone(state), save: async value => { state = structuredClone(value); } };
  return {
    get state() { return state; },
    advance: ms => { time += ms; },
    run: (fetcher, force = false) => tick(config, store, () => { throw Error('no SMTP'); },
      { scheduled: 'alarm', force, pause: async () => {}, clock: () => time, fetcher }),
    incidents: () => Object.values(state.pending).filter(e => e.noticeKey?.startsWith('incident/')),
  };
}

test('a previously healthy cookie session survives a temporary sign-in page and a persistent rejection warns once', async t => {
  const config = { platforms: { custom: platform } };
  const f = setup(t, config);
  const ok = () => new Response('<main id="tasks">Ders içerikleri</main>');
  const denied = (url, init) => {
    assert.equal(init.headers.Cookie, 'sid=original');
    return new Response('<input type="password">', { headers: { 'Set-Cookie': 'sid=anonymous; Path=/' } });
  };
  await f.run(ok, true);
  const before = f.state.platforms.custom;
  f.advance(600000);
  const first = await f.run(denied, true);
  assert.equal(first.retryAt, now + 900000);
  assert.equal(f.incidents().length, 0);
  assert.deepEqual(f.state.platforms.custom.items, before.items);
  assert.equal(dashboard(config, f.state).sites[0].retryReason, 'session');
  assert.equal((await f.run(denied, true)).retryAt, first.retryAt);
  f.advance(300000);
  await f.run(ok);
  assert.equal(f.state.platforms.custom.readRetry, undefined);
  assert.equal(f.incidents().length, 0);
  f.advance(600000);
  await f.run(denied, true);
  f.advance(300000);
  await f.run(denied);
  assert.equal(f.state.platforms.custom.error, 'auth');
  assert.equal(f.incidents().length, 1);
  await f.run(denied, true);
  assert.equal(f.incidents().length, 1);
  await f.run(ok, true);
  assert.equal(f.incidents().length, 0);
});

test('a new panel site retries missing content without losing history or masking persistent changes', async t => {
  const config = { platforms: {} }, f = setup(t, config);
  const site = saveSite(f.state, { base_url: base });
  site.pages[0].content_selector = '#news';
  const good = () => new Response('<main id="news">School news</main>');
  const wrong = () => new Response('<aside>Unrelated menu</aside>');
  await f.run(good, true);
  const before = f.state.platforms[site.id];
  f.advance(600000);
  const first = await f.run(wrong, true);
  assert.equal(first.retryAt, now + 900000);
  assert.equal(dashboard(config, f.state).platforms[0].retryReason, 'structure');
  assert.deepEqual(f.state.platforms[site.id].items, before.items);
  assert.equal(f.state.platforms[site.id].lastSuccess, before.lastSuccess);
  assert.equal(f.incidents().length, 0);
  f.advance(300000);
  await f.run(wrong);
  assert.equal(f.state.platforms[site.id].error, 'site');
  assert.equal(f.incidents().length, 1);
  await f.run(good, true);
  assert.equal(f.incidents().length, 0);
  assert.equal(f.state.platforms[site.id].readRetry, undefined);
});

test('only a uniquely identifiable replacement table keeps old row ids after a layout change', async () => {
  const page = { ...platform.pages[0], kind: 'assignment', track_text: false, key_columns: [0] };
  const site = { ...platform, pages: [page] }, state = emptyState();
  const table = (id, status, title = 'Ödev 1') => '<table id="' + id + '"><tr><th>Ödev</th><th>Durum</th></tr><tr><td>' + title + '</td><td>' + status + '</td></tr></table>';
  const read = text => webSnapshot(site, { request: async url => ({ url, text }) }, null, {}, state.platforms.custom);
  const initial = await read(table('tasks', 'Bekliyor'));
  mergeSnapshot(state, 'custom', initial, now);
  const replacement = table('updated', 'Teslim edildi');
  for (const invalid of [table('other', 'Bekliyor', 'Alakasız'), replacement + table('other', 'Bekliyor'),
    '<nav>' + replacement + '</nav>', replacement.replace('Durum', 'Kredi')]) {
    assert.equal((await read(invalid)).errors[0]?.code, 'site');
  }
  const moved = await read(replacement);
  assert.deepEqual(moved.errors, []);
  assert.equal(moved.items[0].id, initial.items[0].id);
  mergeSnapshot(state, 'custom', moved, now + 60000);
  assert.deepEqual(Object.values(state.pending).map(x => x.type), ['updated']);
});

test('renamed announcement classes still work with labelled, dated entries outside navigation', () => {
  const row = id => '<div role="listitem"><time datetime="2026-12-16"></time><a href="/posts/' + id + '">Yeni ilan ' + id + '</a></div>';
  const html = '<section class="changed"><h2>Duyurular</h2>' + row(1) + row(2) +
    '<nav>' + row(3) + '</nav><div hidden>' + row(4) + '</div></section>';
  assert.deepEqual(readPublicAnnouncements(html, base).entries.map(e => e.url), [base + 'posts/1', base + 'posts/2']);
  assert.equal(readPublicAnnouncements(html.replace('Duyurular', 'Hızlı bağlantılar'), base).entries, null);
});

test('Moodle access is rechecked after a transient rejection and a real revoked token still warns', async t => {
  const f = setup(t, { platforms: { school: { type: 'moodle', token: 'demo', base_url: base,
    features: { contents: false, assignments: false, quizzes: false, calendar: false, grades: false, announcements: false } } } });
  const ok = (url, init) => Response.json(new URLSearchParams(init.body).get('wsfunction') === 'core_webservice_get_site_info'
    ? { userid: 1 } : { courses: [{ id: 1, fullname: 'Course' }] });
  const denied = () => Response.json({ errorcode: 'invalidtoken' });
  await f.run(ok, true);
  f.advance(600000);
  assert.equal((await f.run(denied, true)).retryAt, now + 900000);
  f.advance(300000);
  await f.run(ok);
  assert.equal(f.state.platforms.school.error, null);
  assert.equal(f.incidents().length, 0);
  f.advance(600000);
  await f.run(denied, true);
  f.advance(300000);
  await f.run(denied);
  assert.equal(f.state.platforms.school.error, 'auth');
  assert.equal(f.incidents().length, 1);
});

test('a changed section still allows readable sections to update and retries recover without a false alarm', async t => {
  const pages = [...platform.pages, { id: 'other', url: base + 'other', content_selector: '#other' }];
  const f = setup(t, { platforms: { custom: { ...platform, pages } } });
  let phase = 0;
  const fetcher = url => new Response(url.endsWith('tasks')
    ? phase === 1 ? '<aside>Temporarily missing</aside>' : '<main id="tasks">Tasks</main>'
    : '<main id="other">' + (phase ? 'Updated bulletin' : 'Bulletin') + '</main>');
  await f.run(fetcher, true);
  f.advance(600000);
  phase++;
  assert.equal((await f.run(fetcher, true)).retryAt, now + 900000);
  const record = f.state.platforms.custom;
  assert.equal(record.items['other/text'].item.body, 'Updated bulletin');
  assert.equal(record.items['p/text'].item.body, 'Tasks');
  assert.equal(record.lastSuccess, now);
  assert.equal(f.incidents().length, 0);
  phase++;
  f.advance(300000);
  await f.run(fetcher);
  assert.equal(f.state.platforms.custom.lastSuccess, now + 900000);
  assert.equal(f.incidents().length, 0);
});
