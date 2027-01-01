import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digest, emptyState, mergeSnapshot, webSnapshot } from '../src/core.js';
import { load } from '../src/html.js';
import { dashboard, siteAction } from '../src/panel.js';
import { pointSuggestions, readPoint } from '../src/point.js';
import { siteLogin, testSite as probe } from '../src/runtime.js';
import { effectiveSites, saveSite } from '../src/sites.js';

const address = 'https://ornek.org/urun';
const point = { base_url: address, trackingMode: 'point', point: 'Fiyat' };
const config = { platforms: {}, smtp: { username: 'mock@example.org' }, to: 'mock@example.org' };
function fixture(options = {}) {
  const state = emptyState();
  const { site: id } = siteAction('save', { ...point, ...options }, state, config);
  const view = () => dashboard(config, state).sites.find(site => site.id === id);
  const edit = payload => siteAction('save', { id, ...payload }, state, config);
  const scan = async text => {
    const previous = state.platforms[id], site = effectiveSites(state, config).active[id];
    const snapshot = await webSnapshot(site, { request: async url => ({ text, url }) }, null, previous?.formats, previous);
    mergeSnapshot(state, id, snapshot, Date.now());
    return snapshot;
  };
  return { state, id, view, edit, scan };
}

test('point finds a single literal row, ignoring hidden, script, form and unrelated text', () => {
  const extract = (html, label = 'Fiyat') => readPoint(load(html), label);
  assert.equal(extract('<script>Fiyat: 200</script><form>Fiyat: 300</form><div hidden>Fiyat: 400</div>' +
    '<p style="display:none">Fiyat 500</p><div><span>FİYAT</span>\n <b>350&nbsp;TL</b></div><p>Fiyatlar değişebilir.</p>'), 'FİYAT 350 TL');
  assert.equal(extract('<dl><dt>Fiyat</dt><dd>80 TL</dd><dt>Stok</dt><dd>5</dd></dl>'), 'Fiyat 80 TL');
  assert.equal(extract('<div class="product-row"><div>Fiyat</div><div>260 TL</div></div><div>Stok: 5</div>'), 'Fiyat 260 TL');
  assert.equal(extract('<table><tr><td><p>Ders (A+B)</p></td><td>14 Ocak</td></tr></table>', 'Ders (A+B)'), 'Ders (A+B) 14 Ocak');
  assert.equal(extract('Haber\nFiyat: 390 TL\nSaat 15'), 'Fiyat: 390 TL');
  for (const html of ['<p>Fiyatlar güncellendi.</p>', '<p>Fiyat:</p><p>Başka alan 15</p>',
    '<p>Fiyat 300</p><p>Fiyat 400</p>', '<p>Fiyat ' + 'x'.repeat(401) + '</p>', '<rss><item>Fiyat: 190</item></rss>']) {
    assert.equal(extract(html), null);
  }
  assert.equal(extract('<div>Fiyat 700</div>', 'Fiy.*'), null);
});

test('one anonymous request establishes a silent point, retaining advertised alternative sources', async () => {
  const { state, id, view } = fixture();
  state.armed = true;
  const requests = [];
  const result = await probe(config, state, id, { initial: true, fetcher: async (url, init) => {
    requests.push(url);
    assert.equal(init.headers.Cookie, '');
    return new Response('<link rel="alternate" type="application/rss+xml" href="/rss">' +
      '<p>Fiyat: 350 TL</p><a href="/dosya.pdf">PDF</a><p>Hava açık</p>');
  } });
  assert.equal(result.ok, true);
  assert.deepEqual(requests, [address]);
  assert.equal(view().point, 'Fiyat');
  assert.equal(view().trackingMode, 'point');
  assert.deepEqual(view().updates.map(item => item.body), ['Fiyat: 350 TL']);
  assert.ok(view().alternatives.links.some(item => item.url === 'https://ornek.org/rss'));
  assert.deepEqual(state.pending, {});
});

test('unrelated edits and missing or ambiguous selections never replace the point or generate a change', async () => {
  const { state, view, scan } = fixture();
  await scan('<p>Fiyat: 350 TL</p><p>Stok 30</p>');
  await scan('<p>Fiyat: 350 TL</p><p>Stok 35</p>');
  for (const html of ['<p>Stok 40</p>', '<p>Fiyat: 500 TL</p><p>Fiyat: 400 TL</p>']) {
    const failed = await scan(html);
    assert.equal(failed.errors[0].code, 'site');
    assert.deepEqual(failed.complete, []);
    assert.equal(view().updates[0].body, 'Fiyat: 350 TL');
  }
  assert.deepEqual(state.pending, {});
  await scan('<p>Fiyat: 360 TL</p><p>Stok 60</p>');
  const changes = Object.values(state.pending);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].type, 'updated');
  assert.equal(view().updates[0].body, 'Fiyat: 350 TL → Fiyat: 360 TL');
  const message = digest(view().name, changes, String);
  assert.match(message.body, /350 TL → Fiyat: 360 TL/);
  assert.doesNotMatch(message.body, /Stok/);
});

test('switching the expression, URL or mode starts a clean baseline. Muting mail keeps the matching row', async () => {
  const { state, id, view, edit, scan } = fixture();
  const rows = '<p>Fiyat: 30 TL</p><p>Stok: 10 adet</p>';
  await scan(rows);
  await scan('<p>Fiyat: 40 TL</p>');
  assert.equal(Object.keys(state.pending).length, 1);
  edit({ point: '  Stok   ' });
  assert.equal(view().point, 'Stok');
  assert.deepEqual(view().updates, []);
  await scan(rows);
  assert.deepEqual(state.pending, {});
  edit({ updatesMail: false });
  await scan('<p>Stok: 8 adet</p>');
  assert.match(view().updates[0].body, /10 adet → Stok: 8 adet/);
  assert.deepEqual(state.pending, {});
  edit({ base_url: address + '-yeni', point: 'Stok', trackingMode: 'point', updatesMail: true });
  assert.equal(state.platforms[id], undefined);
  await scan('<p>Stok: 20 adet</p>');
  assert.deepEqual(state.pending, {});
  edit({ trackingMode: 'page' });
  assert.equal(view().point, undefined);
  await scan(rows);
  assert.deepEqual(view().pointSuggestions, ['Fiyat', 'Stok']);
  assert.deepEqual(state.pending, {});
  edit({ trackingMode: 'point', point: 'Fiyat' });
  await scan(rows);
  assert.deepEqual(state.pending, {});
  edit({ base_url: address + '-baska' });
  assert.equal(view().trackingMode, 'auto');
  assert.equal(view().point, undefined);
});

test('point suggestions omit private data, duplicate labels and long lists', () => {
  const items = [{ body: 'Üyelik: yok' }, { publicPage: true, body: 'Stok: 2\nStok: 3\nFiyat: 280 TL' },
    { publicPage: true, kind: 'table_row', fields: { Ürün: 'Defter', Değer: '300 TL' } }];
  assert.deepEqual(pointSuggestions(items), ['Fiyat', 'Defter']);
  assert.equal(pointSuggestions([{ publicPage: true, body: 'Defter: 2\nSilgi: 3\nKitap: 5\nÇanta: 2\nMasa: 1\nKalem: 2' }]).length, 5);
});

test('point cannot receive local credentials or monitor multiple pages, presets or a file', async () => {
  for (const invalid of [{ pages: ['/a', '/b'] }, { base_url: address + '.pdf' }, { base_url: 'https://ubys.bartin.edu.tr/', type: 'webpages' },
    { base_url: 'https://fen.bartin.edu.tr/' }, { type: 'moodle' }, { point: '<script>' }, { point: ' ' }, { point: 'Fiyat\nStok' },
    { point: 'a'.repeat(81) }, { point: ['Fiyat'] }, { point: 'https://ornek.org' }, { point: null }]) {
    assert.throws(() => saveSite(emptyState(), { ...point, ...invalid }), { code: 'config' });
  }
  const { id, state, edit } = fixture();
  assert.throws(() => edit({ pages: ['/baska-sayfa'] }), { code: 'config' });
  const privateConfig = { ...config, platforms: { [id]: { base_url: address, cookies: [{ domain: 'ornek.org' }] } } };
  assert.equal(effectiveSites(state, privateConfig).problems[id], 'config');
  assert.throws(() => siteAction('save', { id, point: 'Stok' }, state, privateConfig), { code: 'config' });
  const active = effectiveSites(state, config).active[id];
  let calls = 0;
  await assert.rejects(siteLogin(config, state, id, {}, new Map(), Date.now(), () => { calls++; }), { code: 'unsupported' });
  await assert.rejects(webSnapshot({ ...active, token: 'x' }, { request: () => { calls++; } }), { code: 'config' });
  assert.equal(calls, 0);
  const pdf = await webSnapshot(active, { request: async url => ({ url, pdf: true }) });
  assert.deepEqual(pdf.items, []);
  assert.equal(pdf.errors[0].code, 'site');
});
