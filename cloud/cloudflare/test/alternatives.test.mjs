import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/core.js';
import { load } from '../src/html.js';
import { dashboard, siteAction } from '../src/panel.js';
import { testSite, tick } from '../src/runtime.js';
import { advertisedLinks, alternativeSources, searchHomepage } from '../src/alternatives.js';

const root = 'https://gazete.ornek.org/';
const index = root + 'spor/basketbol';
const config = { platforms: {}, smtp: { username: 'test@example.org' }, to: 'test@example.org' };
const directory = '<head><link rel="alternate" type="application/rss+xml" href="/spor.xml"></head>' +
  '<main>Haftalık spor haberlerini takip edin. <a href="/news">Haberler</a>' +
  '<a href="https://veri.ornek.org/developers">API belgeleri</a><a href="https://bulten.ornek.org/hafta">Asıl kaynak</a></main>';
const denied = (headers = {}) => new Response('no', { status: 403, headers });
const feed = '<rss><channel><item><title>Yeni turnuva takvimi</title><link>https://gazete.ornek.org/yeni</link></item></channel></rss>';
function fixture(url = index, extra = {}) {
  const state = { ...emptyState(), armed: true };
  state.lastDailySummary = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(Date.now());
  const store = { load: async () => state, save: async () => {} };
  const add = (base_url, input) => siteAction('save', { base_url, ...input }, state, config).site;
  const id = add(url, extra);
  const site = key => dashboard(config, state).sites.find(s => s.id === (key || id));
  const scan = async fetcher => tick(config, store, undefined, { force: true, fetcher, pause: async () => {} });
  return { state, id, site, add, scan };
}

test('new anonymous sites remember published alternatives and preserve them when the page later fails', async () => {
  const { state, id, site, scan } = fixture(index, { trackingMode: 'page' });
  const calls = [];
  await testSite(config, state, id, { initial: true, fetcher: async url => {
    calls.push(url); return new Response(directory);
  } });
  assert.deepEqual(calls, [index]);
  const before = site().alternatives.links;
  assert.deepEqual(before.map(x => x.kind), ['feed', 'archive', 'source', 'docs']);
  assert.deepEqual(before.map(x => x.addable), [true, true, false, false]);
  await scan(async url => { calls.push(url); return denied(); });
  assert.deepEqual(calls, [index, index]);
  assert.deepEqual(site().alternatives.links, before);
  assert.deepEqual(state.pending, {});
  assert.equal(state.sites.length, 1);
  assert.equal(site().updates.length, 1);
  assert.equal(alternativeSources(state, state.sites[0], Date.now() + 31 * 86400000).links.length, 0);
});

test('a previously saved deep link discovers the public index after a denial, once, with no cookie or follow', async () => {
  const { state, id, site, add, scan } = fixture();
  const seen = [];
  const fetcher = async (url, init) => {
    seen.push(url);
    if (url === index) return denied({ 'set-cookie': 'session=untrusted' });
    assert.equal(url, root);
    assert.equal(init.redirect, 'manual');
    for (const name of ['authorization', 'cookie', 'referer']) assert.ok(!new Headers(init.headers).has(name));
    return new Response(directory);
  };
  await scan(fetcher);
  assert.deepEqual(seen, [index, root]);
  assert.equal(state.usage.requests, 2);
  assert.equal(state.usage.peak, 2);
  assert.equal(site().error, 'blocked');
  assert.equal(site().lastSuccess, null);
  assert.equal(site().alternatives.links[0].via, 'home');
  assert.ok(site().alternatives.checkedAt);
  await scan(fetcher);
  assert.deepEqual(seen, [index, root, index]);
  const source = site().alternatives.links[0];
  assert.equal(state.sites.length, 1);
  const added = add(source.url);
  await testSite(config, state, added, { initial: true, fetcher: async () => new Response(feed) });
  assert.equal(site(added).updates.length, 1);
  assert.equal(site().error, 'blocked');
  assert.equal(site().alternatives.links.some(x => x.url === source.url), false);
  assert.throws(() => add(source.url), { code: 'config' });
  assert.equal(state.sites.length, 2);
  siteAction('save', { id, base_url: 'https://yeni.ornek.org/bilim' }, state, config);
  assert.deepEqual(site().alternatives.links, []);
  assert.ok(!state.sourceHints[id]);
});

test('a denied homepage can publish an HTTP feed link, untrusted error-page HTML is ignored', async () => {
  const { state, id, site } = fixture(root);
  await testSite(config, state, id, { initial: true, fetcher: async () => new Response(directory, {
    status: 403, headers: { Link: '</bulletin>; rel="alternate"; type="application/atom+xml"' },
  }) });
  assert.equal(site().error, 'blocked');
  assert.deepEqual(site().alternatives.links.map(l => l.url), [root + 'bulletin']);
  siteAction('remove', { id }, state, config);
  assert.equal(state.sourceHints[id], undefined);
});

test('neither protected pages, sign-in forms nor private URLs become source suggestions', async () => {
  const { state, id, site } = fixture();
  const privateConfig = { ...config, platforms: { [id]: { base_url: index, type: 'webpages',
    cookies: [{ name: 'sid', value: 'fake', domain: 'gazete.ornek.org', path: '/' }] } } };
  await testSite(privateConfig, state, id, { fetcher: async () => new Response('<main>Private <a href="/student/rss">RSS</a></main>') });
  assert.deepEqual(site().alternatives.links, []);
  await testSite(config, state, id, { fetcher: async () => new Response('<input type=password>' + directory) });
  assert.deepEqual(site().alternatives.links, []);
  const bad = ['http://unsafe.org/rss', 'https://127.0.0.1/feed', '//localhost/a', 'https://admin:pwd@other.org/',
    '/admin/feed', '/%64elete/feed', '/logout', '/a?token=private', '/foo#secret', '/rss?email=name', 'javascript:alert(1)',
    '/comments/feed', '/login', '/a%2fb%2freset-password/rss', 'https://service.internal/test'];
  assert.deepEqual(advertisedLinks(load(bad.map(h => '<a href="' + h + '">RSS</a>').join('')), index), []);
  assert.equal(advertisedLinks(load('<link rel="alternate" type="application/rss+xml" href="https://other.org/feed">'), index)[0].kind, 'feed');
});

test('one public request per round, no redirects, no request after throttling or while paused', async () => {
  const { state, scan, add, id } = fixture();
  const second = add('https://other.ornek.org/dergi');
  const seen = [];
  await scan(async url => {
    seen.push(url);
    if (url === root) return new Response(null, { status: 302, headers: { Location: 'https://other.org/feed' } });
    return denied();
  });
  assert.deepEqual(seen, [index, 'https://other.ornek.org/dergi', root]);
  assert.ok(state.sourceHints[id]?.homeAt);
  assert.ok(!state.sourceHints[second]);
  const later = [];
  await scan(async url => { later.push(url); return new Response('', { status: 429, headers: { 'retry-after': '60' } }); });
  assert.equal(later.length, 2);
  siteAction('pause', { id: second }, state, config);
  let tries = 0;
  await searchHomepage(state, new Set([id, second]), Date.now(), async () => { tries++; });
  assert.equal(tries, 0);
});

test('two failed paths share a single anonymous index and a failed homepage is not retried', async () => {
  const { scan, add, site } = fixture();
  const sibling = add(root + 'spor/futbol');
  const seen = [];
  await scan(async url => {
    seen.push(url);
    return url === root ? new Response(directory) : denied();
  });
  assert.equal(seen.filter(url => url === root).length, 1);
  assert.equal(site(sibling).alternatives.links[0].url, root + 'spor.xml');
  assert.deepEqual(site().alternatives, site(sibling).alternatives);
  const second = fixture(root);
  second.add(index);
  const attempted = [];
  await second.scan(async url => { attempted.push(url); return denied(); });
  assert.deepEqual(attempted, [root, index]);
});

test('links from another host remain manual, the index body is capped and no fake recovery occurs', async () => {
  const { scan, site, state, id } = fixture();
  await scan(async url => url === root ? new Response('<a href="https://second.ornek.org/feed">RSS</a>') : denied());
  assert.equal(site().alternatives.links[0].addable, false);
  assert.equal(site().lastSuccess, null);
  state.sourceHints[id].homeAt -= 86400001;
  await scan(async url => url === root ? new Response(directory, { headers: { 'content-length': '600000' } }) : denied());
  assert.equal(site().alternatives.links.length, 1);
  assert.equal(site().error, 'blocked');
});

test('OpenTheRank attribution is a reference only and applies just to the matching page', () => {
  const { site } = fixture('https://opentherank.com/tr/codex-reset/');
  assert.deepEqual(site().alternatives.links, [{ kind: 'source', url: 'https://x.com/thsottiaux', via: 'reference', addable: false }]);
  for (const url of ['https://opentherank.com/tr/', 'https://opentherank.com.ornek.org/tr/codex-reset/']) {
    assert.deepEqual(fixture(url).site().alternatives.links, []);
  }
});
