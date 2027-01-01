import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digest, emptyState, mergeSnapshot, webSnapshot } from '../src/core.js';
import { SiteClient } from '../src/http.js';
import { dashboard, siteAction } from '../src/panel.js';
import { baseline, testSite as probeSite, tick } from '../src/runtime.js';
import { effectiveSites, saveSite } from '../src/sites.js';

const root = 'https://gazete.ornek.org/';
const feed = root + 'son-dakika';
const config = { platforms: {}, smtp: { username: 'mock@example.org' }, to: 'mock@example.org' };

test('anonymous denial, challenge, login and optional sign-in stay distinct during enrollment', async () => {
  for (const [status, body, headers, code] of [
    [403, 'Access denied', {}, 'blocked'],
    [200, 'challenge', { 'cf-mitigated': 'challenge' }, 'blocked'],
    [200, '<title>Attention Required! | Cloudflare</title><div id="cf-error-details">Stop</div>', {}, 'blocked'],
    [401, '', {}, 'auth'],
    [200, '<form><input type=password></form>', {}, 'auth'],
    [200, '<h1>Oturum aç</h1><form><input type=email></form>', {}, 'auth'],
    [200, '<h1>GİRİŞ YAP</h1><form><input autocomplete="username"></form>', {}, 'auth'],
    [429, '', { 'Retry-After': '120' }, 'network'],
    [503, '', { 'Retry-After': '120' }, 'network'],
    [200, '<header><input type=password></header><main>Yaz okulu dersleri açıklandı.</main>', {}, null],
  ]) {
    const { id, state, view } = mockSite();
    state.armed = true;
    let calls = 0;
    const check = await probeSite(config, state, id, { initial: true, pause: async () => {}, fetcher: async () => {
      calls++;
      return new Response(body, { status, headers });
    } });
    assert.equal(calls, 1);
    assert.equal(check.code, code);
    assert.equal(view().error, code);
    assert.equal(Boolean(view().lastSuccess), !code);
    assert.equal(view().updates.length, code ? 0 : 1);
    assert.deepEqual(state.pending, {});
  }
});

test('first denial keeps the last good content and schedules confirmation without a login email', async () => {
  const { id, state, scan, view } = mockSite('page');
  state.armed = true;
  state.lastDailySummary = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(Date.now());
  await scan('<main>Bilim etkinlikleri başladı</main>', Date.now() - 1000);
  const updates = view().updates;
  const store = { load: async () => state, save: async () => {} };
  const options = { force: true, pause: async () => {}, fetcher: async () => new Response('Denied', { status: 403 }) };
  await tick(config, store, undefined, options);
  assert.equal(view().retryReason, 'access');
  assert.deepEqual(view().updates, updates);
  assert.deepEqual(state.pending, {});
  state.platforms[id].readRetry.at = Date.now() - 1;
  await tick(config, store, undefined, options);
  assert.equal(view().error, 'blocked');
  assert.deepEqual(view().updates, updates);
  assert.doesNotMatch(JSON.stringify(state.pending), /Yeniden giriş|baglan\//);
  await tick(config, store, undefined, { ...options, fetcher: async () => new Response('<main>Bilim etkinlikleri başladı</main>') });
  assert.equal(view().error, null);
  assert.equal(state.platforms[id].healthIncident, null);
  assert.ok(!Object.values(state.pending).some(entry => entry.noticeKey?.startsWith('incident/')));
  assert.equal(view().updates.length, updates.length);
});
const declaration = '<link type="application/rss+xml; charset=utf-8" rel="alternate" href="/son-dakika">';
const rss = rows => '<rss version="2.0"><channel>' + rows + '</channel></rss>';
const row = (url, title, date = '2026-11-01T07:30:00Z') =>
  '<item><title>' + title + '</title><link>' + url + '</link><pubDate>' + date +
  '</pubDate><description><![CDATA[<p>Haber özeti</p><script>secret()</script>]]></description></item>';
const mockSite = (trackingMode, pages) => {
  const state = emptyState();
  const { site: id } = siteAction('save', { base_url: root, trackingMode, pages }, state, config);
  const scan = async (text, time, client = { request: async url => ({ url, text }) }) => {
    const previous = state.platforms[id];
    const data = await webSnapshot(effectiveSites(state, config).active[id], client, null, previous?.formats, previous);
    mergeSnapshot(state, id, data, time);
    return data;
  };
  return { id, state, scan, view: () => dashboard(config, state).sites[0] };
};

test('automatic RSS detection, panel, cron and mail queue share one public feed without sending the initial import', async () => {
  const { state, id } = mockSite();
  const store = { state, load: async () => structuredClone(store.state), save: async value => { store.state = structuredClone(value); } };
  let rows = row('/haber/eski?utm_source=web', 'İlk haber');
  const requests = [];
  const options = { pause: async () => {}, fetcher: async (url, init) => {
    requests.push(url);
    assert.equal(init.headers.Cookie, '');
    assert.equal(init.redirect, 'manual');
    return new Response(url === root ? declaration : rss(rows));
  } };
  const probe = await probeSite(config, state, id, options);
  assert.equal(probe.ok, true);
  assert.equal(probe.counts.news, 1);
  assert.equal(probe.preview[0].kind, 'news');
  assert.deepEqual(state.platforms, {});
  await baseline(config, store, options);
  assert.deepEqual(store.state.pending, {});
  const site = () => dashboard(config, store.state).sites[0];
  const [old] = site().updates;
  assert.equal(site().trackingMode, 'auto');
  assert.deepEqual(old, { id: old.id, title: 'İlk haber', body: 'Haber özeti', kind: 'news', url: root + 'haber/eski',
    publishedAt: Date.parse('2026-11-01T07:30:00Z'), detectedAt: old.detectedAt });
  assert.ok(old.detectedAt > 0);
  rows = row('/haber/yeni', 'Final ödevi duyurusu', '2026-11-02T07:30:00Z') +
    row('/haber/eski?utm_source=app', 'İlk haber', '2026-11-01T07:45:00Z') + row('/haber/yeni', 'Yinelenen kayıt');
  // Failing offline transport leaves inspectable, durable mail without contacting Gmail.
  const offline = () => { throw Error('offline'); };
  await tick(config, store, offline, { ...options, force: true });
  assert.deepEqual(requests, [root, feed, root, feed, root, feed]);
  assert.equal(site().updates.length, 2);
  assert.equal(site().updates[1].detectedAt, old.detectedAt);
  const view = dashboard(config, store.state);
  assert.deepEqual(view.tasks, []);
  assert.deepEqual(view.exams, []);
  assert.deepEqual(view.materials, []);
  assert.equal(site().announcements, undefined);
  const pending = Object.values(store.state.pending).filter(change => change.platform === id);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].attempts, 1);
  const result = digest(site().name, pending, String, undefined, { panelURL: 'https://panel.ornek.org' });
  assert.match(result.subject, /Yeni haber: Final ödevi duyurusu/);
  assert.ok(result.body.includes(root + 'haber/yeni'));
  assert.ok(result.html.includes('https://panel.ornek.org/#/akis'));
  assert.doesNotMatch(result.html, /secret\(\)|utm_source/i);
});

test('mail switches only affect future public updates and never reset the current baseline or old queue', async () => {
  for (const mode of ['news', 'page']) {
    const { state, id, scan, view } = mockSite(mode);
    const body = n => mode === 'news' ? rss(row('/story/' + n, 'Haber ' + n)) : '<main><p>Fiyat ' + n + '</p></main>';
    assert.equal(view().updatesMail, true);
    await scan(body(1), 1);
    await scan(body(2), 2);
    const queued = structuredClone(state.pending);
    assert.equal(Object.keys(queued).length, 1);
    siteAction('save', { id, updatesMail: false }, state, config, 3);
    saveSite(state, { id, name: 'Yeni isim' });
    assert.equal(view().updatesMail, false);
    await scan(body(3), 4);
    assert.equal(view().updates[0].detectedAt, 4);
    assert.deepEqual(state.pending, queued);
    siteAction('save', { id, updatesMail: true }, state, config, 5);
    await scan(body(3), 6);
    assert.deepEqual(state.pending, queued);
    await scan(body(4), 7);
    assert.equal(Object.keys(state.pending).length, 2);
    assert.throws(() => saveSite(state, { id, updatesMail: 'false' }), { code: 'config' });
  }
  const state = emptyState();
  const muted = saveSite(state, { base_url: root, updatesMail: false });
  const enabled = saveSite(state, { base_url: root + 'other' });
  const school = saveSite(state, { preset: 'bartin-ubys', updatesMail: false });
  assert.equal(school.updatesMail, true);
  for (const site of [muted, enabled]) for (const n of [1, 2]) {
    const items = ['news', 'assignment'].map(kind => ({ kind, id: kind + n, scope: 'p', title: kind + n }));
    mergeSnapshot(state, site.id, { items, errors: [], complete: ['p'] }, n);
  }
  assert.deepEqual(Object.values(state.pending).map(entry => [entry.platform, entry.item.kind]),
    [[muted.id, 'assignment'], [enabled.id, 'news'], [enabled.id, 'assignment']]);
});

test('direct Atom links are resolved, deduplicated and validated, never followed by the Worker', async () => {
  const { scan, view } = mockSite('news');
  const urls = ['/haber/1?utm_medium=a#fragment', '/haber/1', 'https://publisher.ornek.org/data', 'https://127.0.0.1/',
    'https://169.254.169.254/', 'https://internal.local/path', 'https://x:y@other.ornek.org/', 'javascript:alert(1)',
    '/article?access_token=private', '/logout', '/%64elete', '/story?api_key=secret'];
  const atom = '<feed xmlns="http://www.w3.org/2005/Atom">' + urls.map((url, i) =>
    '<entry><title>Haber ' + i + '</title><link rel="self" href="/ignore"/><link rel="alternate" href="' + url +
    '"/><updated>2026-12-18T00:00:00Z</updated><summary>Güncel</summary></entry>').join('') + '</feed>';
  const requests = [];
  await scan(null, 10, { request: async url => { requests.push(url); return { url, text: atom }; } });
  assert.deepEqual(requests, [root]);
  assert.deepEqual(view().updates.map(item => item.url), [root + 'haber/1', 'https://publisher.ornek.org/data']);
  assert.ok(view().updates.every(item => item.publishedAt === Date.parse('2026-12-18T00:00:00Z')));
});

test('news cards work without a feed and are not replaced by a temporary error page', async () => {
  const { scan, view, state } = mockSite();
  const cards = '<nav><a href="/haber/menu">Ana sayfa</a></nav>' +
    '<article><h2><a href="/one">Birinci haber</a></h2><p>Özet</p><time datetime="2026-12-18"></time></article>' +
    '<article><a href="/two"><h2>İkinci haber</h2></a></article>';
  await scan(cards, 1);
  assert.deepEqual(view().updates.map(item => item.title), ['Birinci haber', 'İkinci haber']);
  assert.equal(view().updates[0].body, 'Özet');
  const error = await scan('<main>Geçici erişim hatası</main>', 2);
  assert.equal(error.errors[0].code, 'site');
  assert.equal(view().updates.length, 2);
  await scan(cards, 3);
  assert.deepEqual(state.pending, {});
  await scan(cards.replace('İkinci haber', 'Düzeltilmiş haber'), 4);
  assert.deepEqual(Object.values(state.pending).map(change => change.type), ['updated']);
  assert.equal(view().updates.find(update => update.title === 'Düzeltilmiş haber').detectedAt, 4);
});

test('plain page mode suppresses feed discovery and volatile noise, tracks text and tables and rebaselines after mode switches', async () => {
  const { id, scan, view, state } = mockSite('page');
  const body = n => '<head><title>Döviz kurları</title>' + declaration + '</head><main><div role="timer">' + n +
    '</div><div hidden>Gizli ' + n + '</div><p>Son fiyat</p><table><tr><th>Para</th><th>TL</th></tr><tr><td>Euro</td><td>55</td></tr></table></main>';
  await scan(body(1), 10);
  assert.equal(view().updates.length, 2);
  assert.ok(view().updates.every(item => item.kind === 'page'));
  assert.ok(view().updates.some(item => item.title === 'Döviz kurları'));
  await scan(body(2), 20);
  assert.deepEqual(state.pending, {});
  await scan(body(3).replace('55', '56').replace('Son fiyat', 'Yeni fiyat'), 30);
  assert.equal(Object.keys(state.pending).length, 2);
  assert.ok(view().updates.every(item => item.detectedAt === 30));
  assert.ok(view().updates.some(item => item.body === 'Son fiyat → Yeni fiyat'));
  assert.ok(view().updates.some(item => item.body === 'TL: 55 → 56'));
  saveSite(state, { id, trackingMode: 'news' }, 40);
  await scan('<main><h2><a href="/story">Manşet haberi</a></h2></main>', 50);
  assert.equal(view().updates.length, 1);
  assert.equal(view().updates[0].kind, 'news');
  assert.deepEqual(state.pending, {});
  const fallback = mockSite('news');
  await fallback.scan('<main><h1>Ürün stoku</h1><p>Ürün mevcut</p></main>', 1);
  assert.equal(fallback.view().updates[0].kind, 'page');
  assert.equal(fallback.view().updates[0].title, 'Ürün stoku');
  const blank = await fallback.scan('<div id="app"></div><script>render()</script>', 2);
  assert.equal(blank.errors[0].code, 'site');
  assert.equal(fallback.view().updates.length, 1);
});

test('public source restrictions, bounded auxiliary requests, unreachable-feed recovery and quota enforcement', async () => {
  const { scan, view, state, id } = mockSite('news');
  for (const url of ['/?token=secret', '/?api_key=secret', '/logout', '/delete'])
    assert.throws(() => saveSite(state, { base_url: root + url.slice(1) }), { code: 'config' });
  assert.throws(() => saveSite(state, { id, trackingMode: 'private' }), { code: 'config' });
  assert.equal(saveSite(state, { preset: 'bartin-ubys', trackingMode: 'news' }).trackingMode, 'auto');
  const unsafe = ['https://elsewhere.ornek.org/rss', 'http://gazete.ornek.org/feed', '/rss?token=x', '/comments', '/delete']
    .map(url => declaration.replace('/son-dakika', url)).join('');
  let unavailable = false;
  const requests = [];
  const client = { request: async url => {
    requests.push(url);
    if (url === feed && unavailable) throw Error('offline');
    return { url, text: url === root ? unsafe + declaration + '<main>Özet</main>' : rss(row('/story', 'İlk haber')) };
  } };
  await scan(null, 10, client);
  unavailable = true;
  await scan(null, 20, client);
  assert.deepEqual(requests, [root, feed, root, feed]);
  assert.equal(view().updates[0].title, 'İlk haber');
  assert.deepEqual(state.pending, {});
  const limited = new SiteClient(effectiveSites(state, config).active[id], { budget: { limit: 1, used: 0 },
    pause: async () => {}, fetcher: async () => new Response(declaration) });
  await assert.rejects(scan(null, 30, limited), { code: 'quota' });
  assert.equal(limited.budget.used, 1);
  for (const location of ['https://foreign.ornek.org/', '/logout', '/redirect?access_token=private']) {
    let count = 0;
    const redirect = new SiteClient(effectiveSites(state, config).active[id], {
      pause: async () => {}, fetcher: async () => { count++; return new Response(null, { status: 302, headers: { location } }); },
    });
    const result = await scan(null, 31, redirect);
    assert.equal(result.errors[0].code, 'unsafe');
    assert.equal(count, 1);
  }
  const multi = mockSite('news', ['/a', '/b']);
  const hits = [];
  await multi.scan(null, 40, { request: async url => {
    hits.push(url);
    return { url, text: url === feed ? rss(row('/story', 'İlk haber')) : declaration + '<main>Özet</main>' };
  } });
  assert.deepEqual(hits, [root + 'a', feed, root + 'b']);
});

test('binary responses, login walls and truncated feeds never replace public updates', async () => {
  const { scan, view, state, id } = mockSite('news');
  await scan(rss(row('/story', 'Mevcut haber')), 1);
  const saved = view().updates;
  for (const [type, body] of [['application/octet-stream', 'garbled'], ['application/rss+xml', '<rss><channel>']]) {
    const client = new SiteClient(effectiveSites(state, config).active[id], {
      pause: async () => {}, fetcher: async () => new Response(body, { headers: { 'Content-Type': type } }),
    });
    const result = await scan(null, 2, client);
    assert.equal(result.errors[0].code, 'site');
  }
  await assert.rejects(scan('<input type="password">', 3), { code: 'auth' });
  assert.deepEqual(view().updates, saved);
  assert.deepEqual(state.pending, {});
});

test('a busy rolling news feed has bounded history and mail backlog even when the feed shrinks every scan', async () => {
  const { state, id, scan, view } = mockSite('news');
  state.pending.school = { id: 'school', platform: id, item: { kind: 'grade', scope: 'sayfa-1' } };
  for (let n = 0; n <= 20; n++) {
    await scan(rss(Array.from({ length: n ? 10 : 42 }, (_, i) => row('/' + n + '/' + i, 'Manşet ' + n + ' ' + i)).join('')), n + 1);
    assert.equal(view().updates.length, n ? 10 : 30);
  }
  assert.equal(Object.keys(state.platforms[id].items).length, 10 + 128);
  assert.deepEqual(state.platforms[id].recent, {});
  assert.equal(state.pending.school.item.kind, 'grade');
  const stories = Object.values(state.pending).filter(entry => entry.item.kind === 'news');
  const summaries = Object.values(state.pending).filter(entry => entry.newsCount);
  assert.ok(stories.length <= 60 && stories.length >= 30);
  assert.equal(summaries.length, 1);
  assert.equal(stories.length + summaries[0].newsCount, 200);
  assert.ok(stories.some(change => change.item.title === 'Manşet 20 0'));
  assert.equal((await scan(rss(''), 22)).errors[0].code, 'site');
  assert.equal(view().updates.length, 10);
});

test('optional login widgets, article metadata and maintenance stories do not affect public site health, files or notifications', async () => {
  const { state, scan, view } = mockSite();
  const cards = n => '<header><form hidden><input type="password"></form></header><main><a href="/rapor.pdf">Rapor</a>' +
    '<a href="/sensitive.pdf?api_key=DEMO">Özel erişim</a>' +
    '<article><a href="/kategori/teknoloji">Teknoloji</a><h2><a href="/haber/sayfa' + n + '">Günün haberi ' + n +
    '</a></h2><p>Özet ' + n + '</p><a href="/author/yazar">Haber Editörü</a></article>' +
    '<article><h2><a href="/haber/yol">Şehirde yol bakım çalışması başladı</a></h2></article></main>';
  await scan(cards(1), 1);
  assert.equal(view().updates.length, 2);
  assert.equal(dashboard(config, state).materials[0].title, 'Rapor');
  assert.doesNotMatch(JSON.stringify(state), /api_key|DEMO/);
  await scan(cards(2), 2);
  assert.deepEqual(Object.values(state.pending).map(change => change.item.title), ['Günün haberi 2']);
  const failure = await scan('<main><h1>Bakım modu</h1></main>', 3);
  assert.equal(failure.errors[0].code, 'maintenance');
});
