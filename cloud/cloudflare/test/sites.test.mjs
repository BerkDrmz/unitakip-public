import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, recordUsage, usageStatus } from '../src/core.js';
import { ensureSites, effectiveSites, saveSite, removeSite, setPaused, capabilities, publicSiteURL, validId, MAX_SITES } from '../src/sites.js';
import { baseline, tick, testSite, configuration, siteSetup } from '../src/runtime.js';
import { dashboard, siteAction } from '../src/panel.js';

const mail = { to: 'owner@example.org', smtp: { username: 'owner@gmail.com', password: 'abcdefghijklmnop' } };
const fast = { pause: async () => {}, clock: Date.now };
const bartin = {
  sanal: { display_name: 'Sanal Öğrenme', base_url: 'https://sanalogrenme.bartin.edu.tr', type: 'moodle', token: 'moodle-token-secret' },
  ogreniyorum: { display_name: 'Öğreniyorum.net', base_url: 'https://ogreniyorum.net/mooc/', type: 'webpages', cookies: [{ name: 'PHPSESSID', value: 'cookie-secret', domain: 'ogreniyorum.net' }],
    pages: [{ id: 'derskayitol', url: 'https://ogreniyorum.net/mooc/index.php?do=derskayitol', kind: 'page' }], logged_out_markers: ['name="sifre"'] },
  ubys: { display_name: 'ÜBYS', base_url: 'https://ubys.bartin.edu.tr/', type: 'webpages', cookies: [{ name: 'ASP.NET_SessionId', value: 'ubys-secret', domain: 'ubys.bartin.edu.tr' }],
    pages: [{ id: 'notlar', url: 'https://ubys.bartin.edu.tr/AIS/Student/Class/Index?sapid=private-query', kind: 'grade' }] },
};
const memoryStore = (initial) => { let state = initial; return { load: async () => structuredClone(state), save: async (s) => { state = structuredClone(s); }, get state() { return state; } }; };

test('existing three-site installation migrates in place: same ids, records, scopes and pending kept', () => {
  const state = emptyState();
  for (const id of Object.keys(bartin)) state.platforms[id] = { items: { [`${id}-item`]: { scope: 's', fingerprint: 'f', item: { id: `${id}-item`, kind: 'file', title: 'Eski kayıt' } } }, scopes: { s: 1 }, guards: {}, lastSuccess: 1000 };
  state.pending['sanal/1'] = { id: 'sanal/1', platform: 'sanal', type: 'new', item: { title: 'Bekleyen' }, attempts: 0, nextAttempt: 0 };
  const before = structuredClone(state.platforms);
  assert.equal(ensureSites(state, { ...mail, platforms: bartin }, 5000), true);
  assert.deepEqual(state.sites.map((s) => [s.id, s.preset, s.origin]), [['sanal', 'bartin-sanal', 'migrated'], ['ogreniyorum', 'bartin-ogreniyorum', 'migrated'], ['ubys', 'bartin-ubys', 'migrated']]);
  assert.deepEqual(state.platforms, before);
  assert.ok(state.pending['sanal/1']);
  assert.equal(state.sites[2].pages[0].id, 'notlar'); // kapsam anahtarları değişmez → eski kayıtlar "silinmiş" sayılmaz
  assert.equal(ensureSites(state, { ...mail, platforms: bartin }, 6000), false);
  const { active, problems } = effectiveSites(state, { ...mail, platforms: bartin });
  assert.deepEqual(Object.keys(active), ['sanal', 'ogreniyorum', 'ubys']);
  assert.deepEqual(problems, {});
  assert.equal(active.sanal.token, 'moodle-token-secret');
});

test('configuration accepts any number of sites but keeps security rules strict', () => {
  assert.ok(configuration(JSON.stringify({ ...mail, platforms: {} })));
  assert.ok(configuration(JSON.stringify({ ...mail, platforms: { duyurular: { base_url: 'https://www.uni.edu.tr/duyurular', type: 'webpages' } } })));
  const many = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`s${i}`, { base_url: `https://s${i}.uni.edu.tr/`, type: 'webpages' }]));
  assert.throws(() => configuration(JSON.stringify({ ...mail, platforms: many })), (e) => e.code === 'config');
  const leak = { x: { base_url: 'https://lms.uni.edu.tr/', type: 'webpages', cookies: [{ domain: 'turkiye.gov.tr' }] } };
  assert.throws(() => configuration(JSON.stringify({ ...mail, platforms: leak })), (e) => e.code === 'config');
  assert.throws(() => configuration(JSON.stringify({ ...mail, platforms: { x: { base_url: 'http://lms.uni.edu.tr/', type: 'moodle' } } })), (e) => e.code === 'config');
});

test('panel site input is validated against private hosts, credentials in URL and foreign pages', () => {
  const state = emptyState(); state.sites = [];
  for (const url of ['http://lms.uni.edu.tr', 'https://127.0.0.1/', 'https://localhost/', 'https://user:pw@lms.uni.edu.tr/', 'https://lms.uni.edu.tr:8443/', 'https://intranet/', 'not a url'])
    assert.throws(() => saveSite(state, { name: 'Deneme', base_url: url, type: 'webpages' }), (e) => e.code === 'config', url);
  assert.throws(() => saveSite(state, { name: 'Deneme', base_url: 'https://lms.uni.edu.tr/', type: 'webpages', pages: ['https://evil.example.org/'] }), (e) => e.code === 'config');
  assert.throws(() => saveSite(state, { name: 'x', base_url: 'https://lms.uni.edu.tr/', type: 'webpages' }), (e) => e.code === 'config');
  assert.throws(() => saveSite(state, { name: 'Deneme', base_url: 'https://lms.uni.edu.tr/', type: 'ftp' }), (e) => e.code === 'config');
  const site = saveSite(state, { name: 'Bölüm Duyuruları', base_url: 'https://www.uni.edu.tr/duyurular', type: 'webpages', wants: ['announcements', 'hack'] }, 1);
  assert.equal(site.id, 'bolum-duyurulari'); assert.deepEqual(site.wants, ['announcements']);
  assert.equal(site.pages[0].url, 'https://www.uni.edu.tr/duyurular');
  assert.equal(saveSite(state, { name: 'Bölüm Duyuruları', base_url: 'https://www.uni.edu.tr/a', type: 'webpages' }).id, 'bolum-duyurulari-2');
  saveSite(state, { preset: 'bartin-sanal' });
  assert.throws(() => saveSite(state, { preset: 'bartin-sanal' }), (e) => e.code === 'config');
  while (state.sites.length < MAX_SITES) saveSite(state, { name: `Site ${state.sites.length}`, base_url: `https://www.uni.edu.tr/site-${state.sites.length}`, type: 'webpages' });
  assert.throws(() => saveSite(state, { name: 'Fazla', base_url: 'https://www.uni.edu.tr/', type: 'webpages' }), (e) => e.code === 'config');
});

test('custom site ids must be strings and remain usable across storage round trips', () => {
  const state = emptyState(), input = { name: 'Örnek', base_url: 'https://portal.example.org/' };
  for (const slug of [42, ['portal'], true, null, {}, 'bad id']) {
    assert.equal(validId(slug), false);
    assert.throws(() => saveSite(state, { ...input, slug }), { code: 'config' });
    assert.equal(state.sites.length, 0);
  }
  assert.equal(saveSite(state, { ...input, slug: 'portal-42' }).id, 'portal-42');
  const loaded = JSON.parse(JSON.stringify(state));
  removeSite(loaded, 'portal-42');
  assert.equal(loaded.sites.length, 0);
});

test('moving or deleting a site discards only its pending SMS step and keeps rate limits', () => {
  const state = emptyState();
  const first = saveSite(state, { name: 'First', base_url: 'https://first.example.org/' });
  const other = saveSite(state, { name: 'Other', base_url: 'https://other.example.org/' });
  state.loginPending = { first: { at: 10 }, other: { at: 20 } };
  state.loginAttempts = { first: [10], other: [20] };
  saveSite(state, { id: first.id, name: 'Renamed' });
  assert.ok(state.loginPending.first);
  saveSite(state, { id: first.id, base_url: 'https://changed.example.org/' });
  assert.deepEqual(state.loginPending, { other: { at: 20 } });
  removeSite(state, other.id);
  assert.equal(state.loginPending, undefined);
  assert.deepEqual(state.loginAttempts, { first: [10], other: [20] });
});

test('capabilities are honest: a generic page monitor never claims grades, assignments or exams', () => {
  const page = (kind) => ({ type: 'webpages', pages: [{ url: 'https://x.edu.tr/', kind }] });
  const generic = capabilities(page('page'));
  for (const key of ['announcements', 'assignments', 'exams', 'grades']) assert.equal(generic[key].level, 'none', key);
  assert.equal(generic.files.level, 'partial'); assert.equal(generic.pageChanges.level, 'full');
  assert.equal(capabilities(page('grade')).grades.level, 'partial');
  assert.equal(capabilities({ ...page('grade'), preset: 'bartin-ubys' }).grades.level, 'full');
  const moodle = capabilities({ type: 'moodle' });
  for (const key of ['announcements', 'files', 'assignments', 'exams', 'grades']) assert.equal(moodle[key].level, 'full');
});

test('variable site count end to end: public page added from panel, then removed, others untouched', async () => {
  const pages = { 'https://www.uni.edu.tr/duyurular': '<main><p>Final programı açıklandı.</p><a href="/dosya/program.pdf">Program</a></main>',
    'https://www.ogr.edu.tr/': '<main><p>Ders kaydı başladı.</p></main>' };
  const seen = [];
  const fetcher = async (url) => { seen.push(new URL(url).hostname); return new Response(pages[url] || '<p>yok</p>'); };
  const config = { ...mail, platforms: {} };
  const initial = emptyState(); siteAction('save', { name: 'Bölüm Duyuruları', base_url: 'https://www.uni.edu.tr/duyurular', type: 'webpages', wants: ['announcements', 'files'] }, initial, config, 1);
  const store = memoryStore(initial);
  await baseline(config, store, { ...fast, fetcher });
  assert.equal(store.state.armed, true);
  assert.ok(Object.keys(store.state.platforms['bolum-duyurulari'].items).length >= 2);
  // İkinci site sonradan eklenir: ilk taraması sessiz başlangıçtır (eski içerik için toplu e-posta yok).
  const s = await store.load(); siteAction('save', { name: 'Öğrenci İşleri', base_url: 'https://www.ogr.edu.tr/', type: 'webpages' }, s, config, 2); await store.save(s);
  await tick(config, store, () => { throw new Error('mail'); }, { ...fast, fetcher, force: true });
  assert.ok(Object.keys(store.state.platforms['ogrenci-isleri'].items).length >= 1);
  assert.equal(Object.values(store.state.pending).filter((c) => c.platform === 'ogrenci-isleri').length, 0);
  // Duraklatılan site taranmaz.
  const paused = await store.load(); setPaused(paused, 'ogrenci-isleri', true); await store.save(paused);
  seen.length = 0; await tick(config, store, () => { throw new Error('mail'); }, { ...fast, fetcher, force: true });
  assert.ok(!seen.includes('www.ogr.edu.tr')); assert.ok(seen.includes('www.uni.edu.tr'));
  // Kaldırma: kayıtlar, bekleyenler ve dosya işleri gider; diğer site etkilenmez.
  const removed = await store.load(); removed.pending.x = { id: 'x', platform: 'ogrenci-isleri', type: 'new', item: {}, attempts: 0, nextAttempt: 0 };
  removeSite(removed, 'ogrenci-isleri', 3);
  assert.equal(removed.platforms['ogrenci-isleri'], undefined); assert.equal(removed.pending.x, undefined);
  assert.ok(removed.platforms['bolum-duyurulari']); assert.ok(removed.removedSites['ogrenci-isleri']);
});

test('sites prepared locally appear automatically, but a site removed in the panel is not resurrected', () => {
  const state = emptyState(); ensureSites(state, { ...mail, platforms: { sanal: bartin.sanal } });
  ensureSites(state, { ...mail, platforms: { sanal: bartin.sanal, yeni: { display_name: 'Yeni LMS', base_url: 'https://lms.uni.edu.tr', type: 'moodle', token: 't' } } });
  assert.deepEqual(state.sites.map((s) => [s.id, s.origin]), [['sanal', 'migrated'], ['yeni', 'local']]);
  removeSite(state, 'yeni');
  ensureSites(state, { ...mail, platforms: { sanal: bartin.sanal, yeni: { display_name: 'Yeni LMS', base_url: 'https://lms.uni.edu.tr', type: 'moodle', token: 't' } } });
  assert.deepEqual(state.sites.map((s) => s.id), ['sanal']);
});

test('connection test classifies network, expired session, missing credentials and unsupported structure without saving records', async () => {
  const config = { ...mail, platforms: { ogreniyorum: bartin.ogreniyorum, sanal: { ...bartin.sanal, token: undefined } } };
  const state = emptyState(); ensureSites(state, config);
  siteAction('save', { name: 'Kulüp', base_url: 'https://kulup.uni.edu.tr/', type: 'webpages' }, state, config);
  siteAction('save', { name: 'Seçicili', base_url: 'https://sec.uni.edu.tr/', type: 'webpages' }, state, config);
  state.sites.find((s) => s.id === 'secicili').pages[0].content_selector = '#yok';
  const network = await testSite(config, state, 'kulup', { ...fast, fetcher: async () => { throw new TypeError('fetch failed'); } });
  assert.equal(network.ok, false); assert.equal(network.code, 'network');
  const expired = await testSite(config, state, 'ogreniyorum', { ...fast, fetcher: async () => new Response('<form><input name="sifre" type="password"></form>') });
  assert.equal(expired.code, 'auth');
  let called = false;
  const missing = await testSite(config, state, 'sanal', { ...fast, fetcher: async () => { called = true; return new Response('{}'); } });
  assert.equal(missing.code, 'auth'); assert.equal(called, false);
  const unsupported = await testSite(config, state, 'secicili', { ...fast, fetcher: async () => new Response('<main>Farklı yapı</main>') });
  assert.equal(unsupported.code, 'site');
  const ok = await testSite(config, state, 'kulup', { ...fast, fetcher: async () => new Response('<main><p>Etkinlik takvimi yayımlandı</p><a href="/a.pdf">Takvim</a></main>') });
  assert.equal(ok.ok, true); assert.equal(ok.counts.files, 1); assert.ok(ok.preview.some((p) => p.title === 'Takvim'));
  assert.ok(!JSON.stringify(ok).includes('<main>'));
  assert.equal(Object.keys(state.platforms).length, 0); // test kaydı birleştirmez
  assert.equal(state.siteTests.kulup.ok, true);
});

test('dashboard lists sites without credentials or private local page URLs', () => {
  const config = { ...mail, platforms: bartin };
  const state = emptyState();
  siteAction('save', { name: 'Kulüp', base_url: 'https://kulup.uni.edu.tr/', type: 'webpages', pages: ['https://kulup.uni.edu.tr/etkinlik'] }, state, config);
  const view = dashboard(config, state);
  assert.deepEqual(view.sites.map((s) => s.id), ['sanal', 'ogreniyorum', 'ubys', 'kulup']);
  const json = JSON.stringify(view);
  for (const secret of ['moodle-token-secret', 'cookie-secret', 'ubys-secret', 'private-query', 'abcdefghijklmnop']) assert.ok(!json.includes(secret), secret);
  assert.deepEqual(view.sites[3].pages, ['https://kulup.uni.edu.tr/etkinlik']);
  assert.equal(view.sites[0].login, 'ok'); assert.equal(view.sites[3].login, 'not_needed');
  assert.ok(view.presets.find((p) => p.id === 'bartin-sanal').added);
  const noToken = dashboard({ ...mail, platforms: { sanal: { ...bartin.sanal, token: undefined } } }, emptyState());
  assert.equal(noToken.sites[0].login, 'missing'); assert.equal(noToken.sites[0].error, 'auth');
});

test('siteSetup marks missing preset sessions before any request', () => {
  const state = emptyState(); siteAction('save', { preset: 'bartin-ogreniyorum' }, state, { ...mail, platforms: {} });
  const { active, problems } = siteSetup({ ...mail, platforms: {} }, state);
  assert.deepEqual(active, {}); assert.equal(problems.ogreniyorum, 'auth');
});

test('public URL validation helper', () => {
  assert.equal(publicSiteURL('https://lms.uni.edu.tr/moodle').hostname, 'lms.uni.edu.tr');
  assert.throws(() => publicSiteURL('https://10.0.0.1/'), (e) => e.code === 'config');
});

test('fresh GitHub install with zero sites can start; a panel-added public site then starts silently', async () => {
  const config = { ...mail, platforms: {} };
  const store = memoryStore(emptyState());
  const started = await baseline(config, store, { ...fast, fetcher: async () => { throw new Error('ağ çağrısı beklenmiyordu'); } });
  assert.equal(store.state.armed, true);
  assert.ok(store.state.startedAt);
  assert.ok(started);
  // Siteler panelden eklenir; ilk kontrolde mevcut içerik bildirim üretmez (sessiz başlangıç).
  const state = store.state;
  siteAction('save', { name: 'Bölüm Duyuruları', base_url: 'https://www.ornek-universite.edu.tr/duyurular', type: 'webpages' }, state, config, 1000);
  assert.deepEqual(state.sites.map((s) => s.id), ['bolum-duyurulari']);
  // Bir site varken hiçbiri okunamazsa başlatma reddedilir (eski davranış korunur).
  const blocked = memoryStore(emptyState());
  await assert.rejects(baseline({ ...mail, platforms: { ders: { display_name: 'Ders', base_url: 'https://lms.ornek-universite.edu.tr', type: 'moodle' } } }, blocked, { ...fast }),
    (e) => e.code === 'auth');
  assert.ok(!blocked.state.armed);
});

test('editing a panel site to another address or type resets its records so the next check is a silent baseline', async () => {
  const pages = { 'https://www.uni.edu.tr/duyurular': '<main><p>Eski sitenin duyurusu.</p><a href="/dosya/eski.pdf">Eski</a></main>',
    'https://yeni.uni.edu.tr/haberler': '<main><p>Yeni sitenin haberi.</p><a href="/dosya/yeni.pdf">Yeni</a></main>' };
  const fetcher = async (url) => new Response(pages[url] || '<p>yok</p>');
  const config = { ...mail, platforms: {} };
  const initial = emptyState(); siteAction('save', { name: 'Duyurular', base_url: 'https://www.uni.edu.tr/duyurular', type: 'webpages' }, initial, config, 1);
  const store = memoryStore(initial);
  await baseline(config, store, { ...fast, fetcher });
  const before = Object.keys(store.state.platforms.duyurular.items);
  assert.ok(before.length >= 2);
  // Yalnızca ad değişirse kayıtlar korunur.
  const renamed = await store.load(); renamed.siteTests = { duyurular: { at: 1, ok: true } };
  siteAction('save', { id: 'duyurular', name: 'Bölüm Duyuruları', base_url: 'https://www.uni.edu.tr/duyurular', type: 'webpages' }, renamed, config, 2);
  assert.deepEqual(Object.keys(renamed.platforms.duyurular.items), before);
  assert.ok(renamed.siteTests.duyurular);
  // Adres değişirse eski kayıtlar, bekleyenler ve test sonucu silinir; kimlik aynı kalır.
  renamed.pending.x = { id: 'x', platform: 'duyurular', type: 'new', item: {}, attempts: 0, nextAttempt: 0 };
  siteAction('save', { id: 'duyurular', name: 'Bölüm Duyuruları', base_url: 'https://yeni.uni.edu.tr/haberler', type: 'webpages', pages: [] }, renamed, config, 3);
  assert.equal(renamed.platforms.duyurular, undefined); assert.equal(renamed.pending.x, undefined); assert.equal(renamed.siteTests.duyurular, undefined);
  assert.equal(renamed.sites[0].pages[0].url, 'https://yeni.uni.edu.tr/haberler');
  await store.save(renamed);
  // Yeni adresin ilk taraması sessizdir: eski sitenin içeriği "kaldırıldı", yenisi "yeni" diye bildirilmez.
  await tick(config, store, () => { throw new Error('mail'); }, { ...fast, fetcher, force: true });
  assert.ok(Object.keys(store.state.platforms.duyurular.items).length >= 2);
  assert.equal(Object.values(store.state.pending).filter((c) => c.platform === 'duyurular' && c.type !== 'notice').length, 0);
  // Tür değişikliği kayda işlenir (önceden yok sayılıyor, site "sayfa yok" hatasına düşüyordu).
  const typed = await store.load();
  siteAction('save', { id: 'duyurular', name: 'Bölüm Duyuruları', base_url: 'https://yeni.uni.edu.tr/haberler', type: 'moodle' }, typed, config, 4);
  assert.equal(typed.sites[0].type, 'moodle'); assert.deepEqual(typed.sites[0].pages, []); assert.equal(typed.platforms.duyurular, undefined);
  assert.equal(dashboard(config, typed).sites[0].error, 'auth');
});

test('connection alert subject uses the site name for sites added in the panel', async () => {
  const config = { ...mail, platforms: {} };
  const state = emptyState(); siteAction('save', { name: 'Bölüm Duyuruları', base_url: 'https://www.uni.edu.tr/duyurular', type: 'webpages' }, state, config, 1);
  let sent;
  const { sendGroup } = await import('../src/runtime.js');
  const original = globalThis.fetch;
  const group = [{ id: 'notice/1', noticeKey: 'incident/bolum-duyurulari/1', platform: 'bolum-duyurulari', type: 'notice', item: { title: 'Bağlantı sorunu', body: '', kind: 'notice', url: '' }, detectedAt: 1 }];
  // SMTP'ye bağlanmadan konu satırını yakala: bağlantı kurulmaya çalışıldığı an posta nesnesi hazırdır.
  const connect = () => { throw new Error('offline'); };
  const subjectOf = async (name) => { try { await sendGroup(connect, config, state, { read: async () => null }, name, group); } catch (error) { sent = error; } };
  await subjectOf('bolum-duyurulari');
  assert.ok(sent);
  const { digest } = await import('../src/core.js'); const { siteName } = await import('../src/runtime.js');
  assert.equal(siteName(state, 'bolum-duyurulari'), 'Bölüm Duyuruları'); assert.equal(siteName(state, 'system'), 'Sistem');
  assert.ok(digest(siteName(state, 'bolum-duyurulari'), group, String).subject.includes('Bölüm Duyuruları'));
  globalThis.fetch = original;
});

test('a tracked Moodle file is downloaded through the panel with the cloud token; nothing else can be fetched', async () => {
  const { fileDownload, tick } = await import('../src/runtime.js'); const { mergeSnapshot, makeItem } = await import('../src/core.js');
  const config = { ...mail, platforms: { sanal: { type: 'moodle', base_url: 'https://moodle.uni.edu.tr', token: 'TOKEN1234567890abcdef' } } };
  const state = emptyState(); ensureSites(state, config, 1);
  const raw = 'https://moodle.uni.edu.tr/webservice/pluginfile.php?forcedownload=1&amp;file=%2F12%2Fmod_resource%2Fcontent%2F1%2Fders.pdf';
  mergeSnapshot(state, 'sanal', { complete: ['contents/1'], errors: [], items: [makeItem('contents/1', 'file/7', 'file', 'Ders notu', { course: 'Ağlar', files: [{ url: raw, name: 'ders notu.pdf', version: 'v' }] })] }, 1);
  const material = dashboard(config, state).materials[0];
  assert.equal(material.url, 'https://moodle.uni.edu.tr/pluginfile.php?forcedownload=1&file=%2F12%2Fmod_resource%2Fcontent%2F1%2Fders.pdf');
  assert.match(material.download, /^\/api\/file\?id=/); assert.ok(!JSON.stringify(material).includes('TOKEN'));
  const id = new URLSearchParams(material.download.split('?')[1]).get('id'); let asked;
  const ok = async (url, options) => { asked = { url, options }; return new Response('%PDF-1.7', { headers: { 'Content-Type': 'application/pdf', 'Content-Length': '8' } }); };
  const file = await fileDownload(config, state, id, ok);
  assert.equal(asked.url, 'https://moodle.uni.edu.tr/webservice/pluginfile.php?forcedownload=1&file=%2F12%2Fmod_resource%2Fcontent%2F1%2Fders.pdf&token=TOKEN1234567890abcdef');
  assert.equal(asked.options.redirect, 'manual'); assert.equal(file.name, 'ders notu.pdf'); assert.equal(file.type, 'application/pdf');
  assert.equal(await new Response(file.body).text(), '%PDF-1.7');
  // Serbest adres ya da bilinmeyen kimlik kabul edilmez; anahtar reddedilirse ve yönlendirmede içerik dönmez.
  await assert.rejects(fileDownload(config, state, 'https://evil.test/x', ok), (e) => e.code === 'not_found');
  await assert.rejects(fileDownload(config, state, `${id}x`, ok), (e) => e.code === 'not_found');
  await assert.rejects(fileDownload(config, state, id, async () => Response.json({ errorcode: 'invalidtoken' })), (e) => e.code === 'auth');
  await assert.rejects(fileDownload(config, state, id, async () => new Response(null, { status: 302, headers: { Location: 'https://evil.test/' } })), (e) => e.code === 'site');
  await assert.rejects(fileDownload(config, state, id, async () => { throw new Error('offline'); }), (e) => e.code === 'network');
});

test('a manual check rereads every site from the start and continues without waiting for the timer; an open problem shortens the next scan', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { tick } = await import('../src/runtime.js'); const { panelAction } = await import('../src/panel.js');
  const config = { ...mail, platforms: Object.fromEntries(['a', 'b', 'c'].map((id) => [id, { type: 'webpages', base_url: `https://${id}.uni.edu.tr/`, download_files: false,
    pages: Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, url: `https://${id}.uni.edu.tr/p${i}` })) }])) };
  let current = Object.assign(emptyState(), { armed: true, startedAt: 1, nextFullAt: Date.now() - 1, lastDailySummary: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(Date.now()) });
  const store = { load: async () => structuredClone(current), save: async (s) => { current = structuredClone(s); } }, hits = [];
  let broken = false;
  const run = () => tick(config, store, () => { throw new Error('no mail expected'); }, { pause: async () => {},
    fetcher: async (url) => { hits.push(new URL(url).hostname[0]); return broken && url.includes('c.uni') && !url.endsWith('/p0') ? new Response('x', { status: 500 }) : new Response(`<main><p>İçerik ${new URL(url).pathname}</p></main>`); } });
  assert.equal((await run()).manualPending, false);                       // zamanlanmış tur: 10 dakikalık ritimle sürer
  assert.deepEqual(current.fullRound.done, ['a', 'b']);
  const storage = { alarm: null, setAlarm: async (at) => { storage.alarm = at; }, deleteAlarm: async () => {} };
  const state = await store.load(); await panelAction('check', {}, state, store, storage);
  assert.equal(current.fullRound, undefined); assert.ok(storage.alarm);  // yarım tur atılır: a ve b de yeniden okunur
  hits.length = 0;
  assert.equal((await run()).manualPending, true);                        // sığmadı: birkaç saniye sonra sürdürülür
  assert.ok(hits.filter((host) => host === 'a').length >= 20);
  const done = await run();
  assert.equal(done.manualPending, false); assert.equal(current.manualRequestedAt, null); assert.equal(current.fullRound, undefined);
  assert.equal(current.nextFullAt - current.lastFullAt, 60 * 60000);
  // Bir sitede okuma sorunu sürerken sonraki tam tarama 20 dakikaya çekilir.
  broken = true; current.nextFullAt = Date.now() - 1;
  for (let i = 0; i < 4 && (i === 0 || current.fullRound); i++) await run();
  assert.equal(current.platforms.c.error, null);
  assert.ok(current.platforms.c.partial.every(error => error.code === 'network'));
  assert.ok(!Object.values(current.pending).some(change => change.noticeKey?.startsWith('incident/c/')));
  assert.equal(current.nextFullAt - current.lastFullAt, 20 * 60000);
  now += 5 * 60000;
  current.nextFullAt = Date.now() - 1;
  for (let i = 0; i < 4 && (i === 0 || current.fullRound); i++) await run();
  assert.equal(current.platforms.c.error, 'partial');
  assert.equal(Object.values(current.pending).filter(change => change.noticeKey?.startsWith('incident/c/')).length, 1);
  broken = false;
  current.nextFullAt = Date.now() - 1;
  for (let i = 0; i < 4 && (i === 0 || current.fullRound); i++) await run();
  assert.equal(current.platforms.c.error, null);
  assert.deepEqual(current.platforms.c.partial, []);
  assert.ok(!Object.values(current.pending).some(change => change.noticeKey?.startsWith('incident/c/')));
});

test('site edits retain course queries, history and preset parsing rules', () => {
  const state = emptyState(), config = { ...mail, platforms: {} };
  const base = 'https://ders.uni.edu.tr/view?course=56';
  const site = saveSite(state, { base_url: base, pages: ['/pdf?course=56&name=' + 'x'.repeat(320)] });
  state.platforms[site.id] = { items: {}, scopes: {}, lastSuccess: 123 };
  const view = dashboard(config, state).sites[0];
  assert.equal(view.editURL, base);
  assert.equal(view.pages[0], site.pages[0].url);
  saveSite(state, { id: site.id, name: 'Yeni isim' });
  assert.equal(site.base_url, base);
  assert.equal(state.platforms[site.id].lastSuccess, 123);
  const school = saveSite(state, { base_url: 'ogreniyorum.net' });
  const original = structuredClone(school.pages);
  saveSite(state, { id: school.id, name: 'Dersler', base_url: school.base_url, pages: school.pages.map(page => page.url) });
  assert.deepEqual(school.pages, original);
  saveSite(state, { id: school.id, base_url: 'other.uni.edu.tr/course' });
  assert.equal(school.preset, null);
  assert.deepEqual(school.pages.map(p => p.url), ['https://other.uni.edu.tr/course']);
});

test('duplicate websites and duplicate Classroom edits cannot overwrite an existing connection', () => {
  const state = emptyState();
  const first = saveSite(state, { base_url: 'DEPT.uni.edu.tr/list?id=1#news' });
  const other = saveSite(state, { base_url: 'dept.uni.edu.tr/list?id=2' });
  assert.throws(() => saveSite(state, { base_url: 'https://dept.uni.edu.tr/list/?id=1' }), /zaten ekli/);
  assert.throws(() => saveSite(state, { id: other.id, base_url: first.base_url }), /zaten ekli/);
  assert.equal(other.base_url, 'https://dept.uni.edu.tr/list?id=2');
  saveSite(state, { base_url: 'fen.bartin.edu.tr' });
  assert.throws(() => saveSite(state, { base_url: 'fen.bartin.edu.tr/duyuru-arsiv.html' }), /zaten ekli/);
  saveSite(state, { base_url: 'classroom.google.com/c/123' });
  assert.throws(() => saveSite(state, { id: other.id, base_url: 'classroom.google.com/u/1/h' }), /zaten ekli/);
  assert.equal(state.sites.length, 4);
});

test('page paths use the selected host, deduplicate links and retain their identities across a reorder', () => {
  const state = emptyState();
  const site = saveSite(state, { base_url: 'uni.edu.tr', pages: ['/news', 'uni.edu.tr/docs', '/news#items'] });
  const [news, docs] = structuredClone(site.pages);
  assert.deepEqual(site.pages.map(p => p.url), ['https://uni.edu.tr/news', 'https://uni.edu.tr/docs']);
  saveSite(state, { id: site.id, pages: ['/docs', '/notices', '/news'] });
  assert.deepEqual(site.pages[0], docs);
  assert.deepEqual(site.pages[2], news);
  assert.equal(new Set(site.pages.map(p => p.id)).size, 3);
  assert.throws(() => saveSite(state, { id: site.id, pages: ['//foreign.edu.tr/news'] }), /alan adında/);
  assert.equal(site.pages.length, 3);
  saveSite(state, { id: site.id, pages: [] });
  assert.deepEqual(site.pages.map(p => p.url), ['https://uni.edu.tr/']);
  assert.notEqual(site.pages[0].id, news.id);
});

test('removing one monitored page retires only its records and queued work, leaving history and the other page intact', () => {
  const state = emptyState();
  const site = saveSite(state, { base_url: 'uni.edu.tr', pages: ['/news', '/docs'] });
  const [news, docs] = site.pages.map(page => page.id);
  const record = state.platforms[site.id] = {
    scopes: { [news]: 10, [docs]: 10 }, items: { old: { scope: news }, keep: { scope: docs } }
  };
  state.siteTests = { [site.id]: { ok: true } };
  for (const queue of [state.pending, state.fileJobs]) {
    queue.old = { platform: site.id, item: { scope: news } };
    queue.keep = { platform: site.id, item: { scope: docs } };
    queue.other = { platform: 'other', item: { scope: news } };
  }
  saveSite(state, { id: site.id, pages: ['/docs'] }, 30);
  assert.equal(record.items.old.missingSince, 30);
  assert.equal(record.items.keep.missingSince, undefined);
  assert.deepEqual(record.scopes, { [docs]: 10 });
  assert.equal(state.siteTests[site.id], undefined);
  for (const queue of [state.pending, state.fileJobs]) assert.deepEqual(Object.keys(queue), ['keep', 'other']);
});

test('changing a source drops its old session check URL and filters, and malformed old pages do not block another site', () => {
  const state = emptyState();
  const site = saveSite(state, { base_url: 'old.uni.edu.tr' });
  site.session_check_url = 'https://old.uni.edu.tr/login';
  site.include_course_ids = [1];
  site.pages[0].url = 'broken';
  saveSite(state, { base_url: 'other.uni.edu.tr' });
  saveSite(state, { id: site.id, base_url: 'new.uni.edu.tr' });
  assert.equal(site.session_check_url, undefined);
  assert.equal(site.include_course_ids, undefined);
  assert.equal(site.pages[0].url, 'https://new.uni.edu.tr/');
});

test('saving or resuming a site schedules a real read even during a split scan', () => {
  const state = { ...emptyState(), armed: true, nextFullAt: 9999999 };
  const config = { ...mail, platforms: {} };
  const { site } = siteAction('save', { base_url: 'https://news.uni.edu.tr/' }, state, config, 100);
  assert.equal(state.nextFullAt, 100);
  state.nextFullAt = 9999999;
  state.fullRound = { startedAt: 200, done: ['other', site] };
  siteAction('pause', { id: site }, state, config, 300);
  assert.equal(state.nextFullAt, 9999999);
  siteAction('resume', { id: site }, state, config, 400);
  assert.deepEqual(state.fullRound.done, ['other']);
  assert.equal(state.nextFullAt, 400);
});

test('a pending public file downloads between full scans without extra page requests', async () => {
  const base_url = 'https://news.uni.edu.tr/';
  const config = { ...mail, platforms: { news: { type: 'webpages', base_url, download_files: true,
    pages: [{ id: 'p', url: base_url }] } } };
  const state = { ...emptyState(), armed: true, nextFullAt: Date.now() + 3600000 };
  const file = { name: 'test.pdf', url: base_url + 'test.pdf' };
  state.fileJobs.test = { key: 'test', file, platform: 'news', item: { id: 'pdf' }, baseline: true, attempts: 0, nextAttempt: 0 };
  const store = memoryStore(state);
  let saved;
  store.archive = async (_, bytes) => { saved = new TextDecoder().decode(bytes); };
  const hits = [];
  await tick(config, store, () => { throw Error('SMTP offline'); }, { ...fast, fetcher: async url => {
    hits.push(url);
    return new Response('%PDF-1.4 test', { headers: { 'Content-Type': 'application/pdf' } });
  } });
  assert.deepEqual(hits, [file.url]);
  assert.equal(saved, '%PDF-1.4 test');
  assert.equal(store.state.archive.test.name, file.name);
  assert.deepEqual(store.state.fileJobs, {});
});

test('first launch reports an unavailable server accurately and observes the chosen interval', async () => {
  const base_url = 'https://news.uni.edu.tr/';
  const config = { ...mail, platforms: { news: { type: 'webpages', base_url, pages: [{ id: 'p', url: base_url }] } } };
  const store = memoryStore({ ...emptyState(), intervalMinutes: 10 });
  await assert.rejects(baseline(config, store, { ...fast, fetcher: async () => new Response('', { status: 503 }) }), { code: 'network' });
  assert.ok(!store.state.armed);
  await baseline(config, store, { ...fast, fetcher: async () => new Response('<main>News</main>') });
  assert.equal(store.state.nextFullAt - store.state.lastTick, 600000);
});

test('section failures require a timed retry of the same section, preserve data and recover without a false incident', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const base_url = 'https://school.uni.edu.tr/';
  const pages = ['one', 'two', 'three'].map(id => ({ id, url: base_url + id }));
  const config = { ...mail, platforms: { school: { type: 'webpages', base_url, pages } } };
  const store = memoryStore({ ...emptyState(), armed: true, intervalMinutes: 60 });
  const record = () => store.state.platforms.school;
  const incidents = () => Object.values(store.state.pending).filter(c => c.noticeKey?.startsWith('incident/school/'));
  const check = (fail, force = false) => tick(config, store, () => { throw Error('no SMTP'); }, {
    ...fast, force, scheduled: 'alarm', fetcher: async url => fail && url.endsWith(fail)
      ? new Response('', { status: 503 }) : new Response('<main>Faculty news</main>'),
  });
  await check(null, true);
  const initial = record();
  now += 600000;
  const first = await check('one', true);
  const due = record().networkRetryAt;
  assert.equal(first.retryAt, due);
  assert.ok(due > now);
  assert.equal(dashboard(config, store.state).sites[0].retrying, true);
  assert.equal(record().lastSuccess, initial.lastSuccess);
  assert.deepEqual(record().items, initial.items);
  now += 1000;
  await check('one', true);
  assert.equal(record().networkRetryAt, due);
  assert.equal(incidents().length, 0);
  now = due;
  const next = await check('two');
  assert.ok(next.retryAt > now);
  assert.equal(record().error, null);
  assert.equal(incidents().length, 0);
  now = next.retryAt;
  assert.equal((await check(null)).retryAt, null);
  assert.equal(record().lastSuccess, now);
  assert.equal(record().networkRetryAt, undefined);
  assert.deepEqual(record().partial, []);
  assert.equal(incidents().length, 0);
  now += 600000;
  now = (await check('three', true)).retryAt;
  assert.equal((await check('three')).retryAt, null);
  assert.equal(record().error, 'partial');
  assert.equal(incidents().length, 1);
  await check('three', true);
  assert.equal(incidents().length, 1);
  await check(null, true);
  assert.equal(incidents().length, 0);
});

test('retry costs are a subset of daily usage, including upgrades and UTC rollover', () => {
  const now = Date.parse('2026-12-16T23:59:59Z');
  const state = { usage: { day: '2026-12-16', runs: 35, requests: 480, peak: 30, deferred: 1, mails: 0 } };
  recordUsage(state, now, { requests: 5, retryRequests: 3 });
  recordUsage(state, now, { run: false, mails: 1 });
  const usage = usageStatus(state, now);
  assert.equal(usage.retryRuns, 1);
  assert.equal(usage.retryRequests, 3);
  assert.equal(usage.requests, 485);
  assert.equal(usage.runs, 36);
  recordUsage(state, now + 1000, { requests: 1 });
  const next = usageStatus(state, now + 1000);
  assert.equal(next.retryRuns, 0);
  assert.equal(next.retryRequests, 0);
  assert.equal(next.requests, 1);
});

test('faculty archive retries stay within budget and use the next regular scan to confirm a short outage', async t => {
  let now = Date.parse('2026-12-16T10:27:46Z');
  t.mock.method(Date, 'now', () => now);
  const base = 'https://fen.bartin.edu.tr/';
  const config = { ...mail, platforms: {} };
  const state = { ...emptyState(), armed: true, intervalMinutes: 10 };
  const { id } = saveSite(state, { base_url: base });
  saveSite(state, { base_url: 'other.uni.edu.tr' });
  const store = memoryStore(state);
  let offline = false;
  const hits = [];
  const incidents = () => Object.values(store.state.pending).filter(c => c.noticeKey?.startsWith('incident/' + id + '/'));
  const run = (scheduled = 'cron') => tick(config, store, () => { throw Error('no SMTP'); }, {
    pause: async () => {}, clock: () => now, scheduled, fetcher: async url => {
      if (!url.startsWith(base)) return new Response('<main>Other university</main>');
      hits.push(url);
      return offline ? new Response('', { status: 503 })
        : new Response('<main><article><time>16/12/2026</time><a href="/duyurular/a.html">Duyuru</a></article></main>');
    },
  });
  await run();
  const original = store.state.platforms[id];
  for (const persists of [false, true]) {
    now += 600000;
    offline = true;
    const first = await run();
    assert.equal(first.retryAt, now + 300000);
    now = first.retryAt;
    hits.length = 0;
    const retry = await run('alarm');
    assert.equal(incidents().length, 0);
    assert.equal(retry.retryAt, null, 'no second alarm for the same outage');
    assert.equal(hits.length, 3);
    assert.deepEqual(store.state.platforms[id].items, original.items);
    assert.equal(dashboard(config, store.state).sites[0].retrying, true);
    assert.equal(retry.usage.retryRuns, persists ? 2 : 1);
    assert.equal(retry.usage.retryRequests, persists ? 6 : 3);
    now += 300000;
    offline = persists;
    const regular = await run();
    assert.equal(regular.usage.retryRequests, retry.usage.retryRequests);
    assert.equal(incidents().length, persists ? 1 : 0);
    assert.equal(store.state.platforms[id].error, persists ? 'network' : null);
  }
});

test('a transient outage retries only the failed content, preserves history and reports a persistent outage once', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const config = { ...mail, platforms: {} };
  for (const id of ['public', 'other']) {
    const base_url = `https://${id}.uni.edu.tr/`;
    config.platforms[id] = { type: 'webpages', base_url, pages: [{ id: 'p', url: base_url + 'news' }] };
  }
  const store = memoryStore({ ...emptyState(), armed: true, intervalMinutes: 60 });
  const hits = [];
  let offline = false;
  const run = (force = false) => tick(config, store, () => { throw Error('SMTP offline'); }, {
    ...fast, force, scheduled: 'cron', fetcher: async url => {
      hits.push(url);
      if (offline && url.includes('public.uni')) return new Response('', { status: 503 });
      return new Response('<main>University announcements</main>');
    },
  });
  const publicRecord = () => store.state.platforms.public;
  const incidents = () => Object.values(store.state.pending).filter(c => c.noticeKey?.startsWith('incident/public/'));
  await run(true);
  const before = publicRecord();
  now += 600000;
  offline = true;
  await run(true);
  assert.deepEqual(publicRecord().items, before.items);
  assert.equal(publicRecord().lastSuccess, before.lastSuccess);
  assert.ok(publicRecord().networkRetryAt > now);
  assert.equal(incidents().length, 0);
  hits.length = 0;
  await run();
  assert.deepEqual(hits, []);
  now += 600000;
  offline = false;
  await run();
  assert.deepEqual(hits, ['https://public.uni.edu.tr/news']);
  assert.equal(publicRecord().lastSuccess, now);
  assert.equal(publicRecord().networkRetryAt, undefined);
  assert.equal(incidents().length, 0);
  offline = true;
  await run(true);
  await run(true);
  assert.equal(incidents().length, 0);
  now += 600000;
  await run();
  assert.equal(publicRecord().error, 'network');
  assert.equal(incidents().length, 1);
  now += 600000;
  await run();
  assert.equal(incidents().length, 1);
  offline = false;
  now += 600000;
  await run();
  assert.equal(publicRecord().error, null);
  assert.equal(incidents().length, 0);
  assert.deepEqual(store.state.connectionLog.map(entry => entry.code), ['network', 'ok']);
});

test('an address alone selects a known preset or an announcement archive, and generic websites still work', () => {
  const state = { sites: [] };
  const fen = saveSite(state, { base_url: 'fen.bartin.edu.tr' });
  assert.equal(fen.base_url, 'https://fen.bartin.edu.tr/');
  assert.equal(fen.pages[0].url, 'https://fen.bartin.edu.tr/duyuru-arsiv.html');
  assert.equal(capabilities(fen).announcements.level, 'full');
  const moodle = saveSite(state, { base_url: 'https://sanalogrenme.bartin.edu.tr/login/index.php' });
  assert.equal(moodle.id, 'sanal');
  assert.equal(moodle.type, 'moodle');
  assert.equal(moodle.base_url, 'https://sanalogrenme.bartin.edu.tr');
  const generic = saveSite(state, { base_url: 'https://www.baska.edu.tr/etkinlikler' });
  assert.equal(generic.name, 'www.baska.edu.tr');
  assert.equal(generic.pages[0].url, 'https://www.baska.edu.tr/etkinlikler');
  assert.equal(capabilities(generic).pageChanges.level, 'full');
  assert.throws(() => saveSite(state, { base_url: 'http://fen.bartin.edu.tr' }), /https/);
});

test('tracked ÜBYS PDFs use the visible class download action and return only a PDF', async () => {
  const { fileDownload } = await import('../src/runtime.js');
  const { parseUbysCourse } = await import('../src/core.js');
  const base = 'https://ubys.bartin.edu.tr';
  const url = base + '/AIS/Student/Class/ClassDetail?classId=class-demo';
  const config = { ...mail, platforms: { ubys: { ...bartin.ubys } } };
  const state = emptyState();
  const file = { Name: 'Ders notu.pdf', FileExtension: '.pdf', EncryptedFileArchiveId: 'private-demo-archive' };
  const model = { UserId: 17, StudentClassInfo: { CourseName: 'Ağlar', ClassContents: [
    { Id: 1, IsDownloadableStudents: true, Files: [{ Id: 3, File: file }] },
  ] } };
  const embed = (name, value) => `<script>${name} = JSON.parse(Base64.decode("${Buffer.from(JSON.stringify(value)).toString('base64')}"));</script>`;
  const detail = () => embed('_jsm', model) + embed('EncryptedClassId', 'class-demo');
  const material = parseUbysCourse(detail(), url, { id: 'p' })[0];
  state.platforms.ubys = { items: { [material.id]: { item: material } } };

  const display = dashboard(config, state).materials[0];
  assert.equal(display.sourceUrl, url);
  assert.doesNotMatch(JSON.stringify(display), /private-demo-archive/);
  const id = new URL(display.download, base).searchParams.get('id');
  const posts = [];
  let valid = true, listed = true, callback = true;
  const fetcher = async (target, options) => {
    const address = new URL(target);
    assert.equal(address.origin, base);
    assert.equal(options.redirect, 'manual');
    assert.match(options.headers.Cookie, /ASP.NET_SessionId=ubys-secret/);
    if (options.method === 'GET' && address.pathname.endsWith('/ClassDetail')) return new Response(detail());
    if (options.method === 'GET' && address.pathname.endsWith('/GetClassDetailPartial')) {
      assert.equal(address.searchParams.get('ClassDetailPartial'), '2');
      assert.equal(address.searchParams.get('UserId'), '17');
      const action = callback ? 'downloadClassContentFile(this, saveClassContentDownloadLog)' : 'downloadClassContentFile(this);saveClassContentDownloadLog(this)';
      return new Response(listed ? `<a onclick="${action}" data-class-content-file-id="log-demo" data-file='{"id":"private-demo-archive","name":"Ders notu.pdf"}'>İndir</a>` : '<main>Dosya yok</main>');
    }
    posts.push(address.pathname);
    if (address.pathname.endsWith('/DownloadClassContentFile')) {
      assert.equal(options.headers.Origin, base);
      assert.equal(JSON.parse(options.body.get('file')).id, 'private-demo-archive');
      return new Response(valid ? '%PDF-1.7' : 'server error', { headers: { 'Content-Type': 'application/octet-stream' } });
    }
    assert.ok(address.pathname.endsWith('/SaveClassSyllabusContentDownloadLog'));
    assert.deepEqual(JSON.parse(options.body), { classContentFileId: 'log-demo' });
    return new Response(null, { status: 204 });
  };
  const result = await fileDownload(config, state, id, fetcher);
  assert.equal(result.name, file.Name);
  assert.equal(result.type, 'application/pdf');
  assert.equal(await new Response(result.body).text(), '%PDF-1.7');
  assert.deepEqual(posts, ['/AIS/Common/File/DownloadClassContentFile']);
  callback = false;
  assert.equal(await new Response((await fileDownload(config, state, id, fetcher)).body).text(), '%PDF-1.7');
  assert.deepEqual(posts.slice(1), [
    '/AIS/Common/File/DownloadClassContentFile',
    '/AIS/Student/Class/SaveClassSyllabusContentDownloadLog',
  ]);
  valid = false;
  await assert.rejects(fileDownload(config, state, id, fetcher), { code: 'site' });
  assert.equal(posts.length, 4);
  listed = false;
  await assert.rejects(fileDownload(config, state, id, fetcher), { code: 'not_found' });
  model.StudentClassInfo.ClassContents[0].IsDownloadableStudents = false;
  await assert.rejects(fileDownload(config, state, id, fetcher), { code: 'not_found' });
  await assert.rejects(fileDownload(config, state, 'https://elsewhere.test/', fetcher), { code: 'not_found' });
  assert.equal(posts.length, 4);
});

test('Öğreniyorum uses its current site session and Classroom attachments open through the document owner', async () => {
  const { fileDownload } = await import('../src/runtime.js');
  const { makeItem } = await import('../src/core.js');
  const { classroomItem } = await import('../src/classroom.js');
  const config = { ...mail, platforms: { ogreniyorum: bartin.ogreniyorum } };
  const state = emptyState();
  const link = 'https://ogreniyorum.net/mooc/index.php?do=icerikpdf&konu=opaque-id';
  const ogren = makeItem('learning', 'pdf/1', 'material', 'Konu özeti', {
    url: bartin.ogreniyorum.base_url, material: { url: link, extension: 'pdf', opensSource: false },
  });
  state.platforms.ogreniyorum = { items: { [ogren.id]: { item: ogren } } };
  const classroom = saveSite(state, { base_url: 'https://classroom.google.com/' });
  const item = classroomItem({ name: 'Ders' }, 'assignment', 'scope', {
    id: '1', title: 'Ödev', materials: [
      { driveFile: { driveFile: { title: 'Konu.pdf', alternateLink: 'https://drive.google.com/file/d/demo/view' } } },
      { link: { title: 'Yönetim.pdf', url: 'https://169.254.169.254/latest/' } },
    ],
  });
  state.platforms[classroom.id] = { items: { [item.id]: { item } } };
  const materials = dashboard(config, state).materials;
  assert.equal(materials.length, 2);
  assert.equal(materials.find(file => file.title === 'Konu.pdf').download, null);
  const material = materials.find(file => file.title === 'Konu özeti');
  const id = new URL(material.download, link).searchParams.get('id');
  const document = `%PDF-1.7\n${'x'.repeat(80000)}\nstartxref\n0\n%%EOF\n`;
  const file = await fileDownload(config, state, id, async (url, options) => {
    assert.equal(url, link);
    assert.equal(options.headers.Cookie, 'PHPSESSID=cookie-secret');
    const parts = [document.slice(0, -3), document.slice(-3) + '<!DOC', 'TYPE html><div>' + 'x'.repeat(6050)];
    return new Response(new ReadableStream({
      pull(controller) {
        const next = parts.shift();
        if (next) controller.enqueue(new TextEncoder().encode(next));
        else controller.close();
      },
    }), { headers: { 'Content-Type': 'application/pdf' } });
  });
  assert.equal(file.name, 'Konu özeti.pdf');
  assert.equal(await new Response(file.body).text(), document);
});

test('ÜBYS announcement files are archived, listed beside the notice, and downloadable after source login expires', async () => {
  const { fileDownload } = await import('../src/runtime.js');
  const { emptyState, mergeSnapshot, parseUbysAnnouncements } = await import('../src/core.js');
  const base = 'https://ubys.bartin.edu.tr';
  const url = base + '/AIS/Student/Class/ClassDetail?classId=example';
  const page = { id: 'ders', url, kind: 'announcement' };
  const tab = `<table id="announcementTable"><tbody><tr><td>1</td><td>10.12.2026</td><td>1. Ödev</td>
    <td>Yönerge için <a href="/files/odev.pdf">buraya</a>, <a href="/homework/42">Ödev teslimi</a>
    ve <a href="https://docs.school.edu/files/ornek.zip">örnek</a>.
    <a href="/Account/Logout?file=odev.pdf">yoksay</a>
    <a hidden href="/files/gizli.pdf">gizli</a></td>
    <td><a href="/files/odev.docx">Yönerge</a><a href="/files/odev.pdf">Tekrar</a></td></tr></tbody></table>`;
  const [notice] = parseUbysAnnouncements(tab, url, page, 'Örnek Ders');
  assert.deepEqual(notice.files.map(file => file.name), ['odev.pdf', 'ornek.zip', 'odev.docx']);
  assert.deepEqual(notice.links.map(link => link.title), ['Ödev teslimi']);
  const config = { ...mail, platforms: { ubys: { ...bartin.ubys, pages: [page], download_files: false } } };
  const state = emptyState(); ensureSites(state, config); state.armed = true;
  const { files, links, ...previous } = notice;
  const now = Date.now();
  mergeSnapshot(state, 'ubys', { items: [previous], complete: [notice.scope], errors: [] }, now - 1000);
  mergeSnapshot(state, 'ubys', { items: [notice], complete: [notice.scope], errors: [] }, now);
  assert.equal(Object.values(state.fileJobs).length, 2);
  assert.deepEqual(state.pending, {}, 'discovering the attachments of an older notice does not send it again');
  state.intervalMinutes = 60; state.nextFullAt = Date.now() + 600000;
  state.lastDailySummary = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(Date.now());
  const data = new Map();
  const store = { ...memoryStore(state), archive: async (sha, bytes) => data.set(sha, bytes),
    read: async name => data.get(name.split('/').at(-1)) };
  const pdf = '%PDF-1.7\n1 0 obj\nendobj\nstartxref\n0\n%%EOF\n';
  const requested = [];
  const fetcher = async (target, request) => {
    const u = new URL(target);
    requested.push(u.pathname);
    assert.equal(u.origin, base);
    if (u.pathname === '/files/odev.pdf') return new Response(pdf + '<html>Portal layout</html>', { headers: { 'Content-Type': 'application/pdf' } });
    if (u.pathname === '/files/odev.docx') return new Response(new Uint8Array([80,75,3,4]), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } });
    return Response.json(0);
  };
  await tick(config, store, () => { throw new Error('No mail expected'); }, { ...fast, fetcher });
  const current = await store.load();
  const projected = dashboard(config, current);
  const [view] = projected.sites[0].announcements;
  assert.equal(view.course, 'Örnek Ders');
  assert.equal(view.assignment, undefined);
  assert.deepEqual(projected.materials, []);
  assert.deepEqual(projected.tasks, []);
  assert.deepEqual(view.files.map(file => [file.title, file.archived, Boolean(file.download)]),
    [['odev.pdf', true, true], ['ornek.zip', false, false], ['odev.docx', true, true]]);
  assert.equal(view.links[0].url, base + '/homework/42');
  assert.ok(requested.includes('/files/odev.docx'));
  const id = new URLSearchParams(view.files[0].download.split('?')[1]).get('id');
  const cached = await fileDownload(config, current, id, async () => { assert.fail('archived file should not request the source'); }, store);
  assert.equal(await new Response(cached.body).text(), pdf);
  assert.deepEqual(current.pending, {});
});

test('plain-text ÜBYS Yandex links download through the public file API and never receive school cookies', async () => {
  const { fileDownload } = await import('../src/runtime.js');
  const { mergeSnapshot, parseUbysAnnouncements } = await import('../src/core.js');
  const base = 'https://ubys.bartin.edu.tr';
  const share = 'https://disk.yandex.com.tr/i/Example_share';
  const page = { id: 'ders', url: base + '/AIS/Student/Class/ClassDetail?classId=example', kind: 'announcement' };
  const markup = `<table id="announcementTable"><tbody><tr><td>1</td><td>11.12.2026</td><td>Ödev</td>
    <td><p>Dosyayı bu adresten açın: (${share}).</p><span hidden>https://disk.yandex.com.tr/i/Hidden_share</span>
    <a href="${share}">Aynı dosya</a><div>https://disk.yandex.com.tr/i/Other_share</div></td><td></td></tr></tbody></table>`;
  const [item] = parseUbysAnnouncements(markup, page.url, page);
  assert.deepEqual(item.files.map(file => file.url), [share, 'https://disk.yandex.com.tr/i/Other_share']);
  const config = { ...mail, platforms: { ubys: { ...bartin.ubys, pages: [page] } } }, state = emptyState();
  ensureSites(state, config);
  mergeSnapshot(state, 'ubys', { items: [item], errors: [], complete: [item.scope] }, Date.now());
  const file = dashboard(config, state).sites[0].announcements[0].files[0];
  assert.ok(file.download);
  const id = new URL(file.download, base).searchParams.get('id');
  const pdf = '%PDF-1.7\nbody\nstartxref\n0\n%%EOF\n', routes = [];
  const fetcher = async (target, request) => {
    const u = new URL(target);
    routes.push(u.origin);
    assert.ok(!request.headers.Cookie);
    assert.ok(!request.headers.Authorization);
    if (u.hostname === 'cloud-api.yandex.net') {
      assert.equal(u.pathname, '/v1/disk/public/resources');
      assert.equal(u.searchParams.get('public_key'), share);
      return Response.json({ type: 'file', name: 'Ödev.pdf', size: pdf.length, file: 'https://downloader.disk.yandex.ru/disk/signed?token=test' });
    }
    if (u.hostname === 'downloader.disk.yandex.ru') {
      assert.equal(u.search, '?token=test');
      return new Response(null, { status: 302, headers: { Location: 'https://mds.storage.yandex.net/rdisk/signed?token=storage' } });
    }
    assert.equal(u.search, '?token=storage');
    return new Response(pdf, { headers: { 'Content-Type': 'application/pdf' } });
  };
  const fetched = await fileDownload(config, state, id, fetcher);
  assert.equal(fetched.name, 'Ödev.pdf');
  assert.equal(await new Response(fetched.body).text(), pdf);
  assert.deepEqual(routes, ['https://cloud-api.yandex.net', 'https://downloader.disk.yandex.ru', 'https://mds.storage.yandex.net']);
  await assert.rejects(fileDownload(config, state, id, async target => {
    assert.equal(new URL(target).hostname, 'cloud-api.yandex.net');
    return Response.json({ type: 'file', name: 'Ödev.pdf', size: pdf.length, file: 'https://downloader.disk.yandex.ru.evil.example/disk/signed' });
  }), { code: 'unsafe' });
});
