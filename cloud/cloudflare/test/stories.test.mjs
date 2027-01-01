import test from 'node:test';
import assert from 'node:assert/strict';
import { digest, emptyState, flushQueue, mergeSnapshot, webSnapshot } from '../src/core.js';
import { dashboard, siteAction } from '../src/panel.js';
import { effectiveSites } from '../src/sites.js';
import { storyIdentity, linkStories } from '../src/stories.js';
import { combinedRecords } from '../ui/src/lib/deadlines.js';

const config = { platforms: {}, smtp: { username: 'mock@example.org' }, to: 'mock@example.org' };
const headline = 'Üniversiteler arası proje yarışmasının sonuçları açıklandı';
const now = Date.parse('2026-10-21T14:00:00Z');
function mock() {
  const state = emptyState(), names = ['Kaynak A', 'Kaynak B', 'Kaynak C'];
  const ids = names.map((name, i) => siteAction('save', { name, base_url: 'https://gazete' + i + '.example.org/', trackingMode: 'news' }, state, config).site);
  const feed = (title, slug) => '<item><title>' + title + '</title><link>/haber/' + slug + '</link><pubDate>2026-10-21T07:30:00Z</pubDate></item>';
  const scan = async (index, time, title) => {
    const id = ids[index], previous = state.platforms[id];
    const text = '<rss version="2.0"><channel>' + feed('İlk haber', 'ilk') + (title ? feed(title, 'yeni') : '') + '</channel></rss>';
    const snapshot = await webSnapshot(effectiveSites(state, config).active[id], { request: async url => ({ url, text }) }, null, previous?.formats, previous);
    mergeSnapshot(state, id, snapshot, time);
  };
  const groups = [];
  const io = { quota: () => 5, save: async () => {}, send: async (name, changes) => groups.push(digest(name, changes, String)) };
  return { ids, state, groups, io, scan };
}

test('two feeds produce a single mail with both names and keep both original links', async () => {
  const { state, groups, io, scan } = mock();
  for (const index of [0, 1]) { await scan(index, now); await scan(index, now+1, headline); }
  assert.equal(Object.keys(state.pending).length, 2);
  assert.equal(await flushQueue(state, io, now+2), 1);
  assert.equal(groups.length, 1);
  assert.match(groups[0].body, /Kaynak A · Kaynak B/);
  assert.match(groups[0].html, /Kaynak A · Kaynak B/);
  const panel = dashboard(config, state);
  const rows = panel.sites.slice(0,2).map(site => site.updates.find(row => row.title === headline));
  assert.ok(rows[0].story && rows[0].story === rows[1].story);
  assert.notEqual(rows[0].url, rows[1].url);
  assert.equal(panel.activity.length, 1);
  assert.match(panel.activity[0].detail, /Kaynak A · Kaynak B/);
  assert.deepEqual(state.pending, {});
});

test('failed mail retains both jobs with backoff, later source enriches activity without resending', async () => {
  const { state, groups, io, scan } = mock();
  for (const i of [0,1,2]) await scan(i, now);
  for (const i of [0,1]) await scan(i, now+1, headline);
  await flushQueue(state, { ...io, send: async () => {throw Error('offline');} }, now+2);
  assert.deepEqual(Object.values(state.pending).map(job => job.attempts), [1,1]);
  const retry = Object.values(state.pending)[0].nextAttempt;
  await flushQueue(state, io, retry);
  await scan(2, retry+1, headline);
  await flushQueue(state, io, retry+2);
  assert.equal(groups.length, 1);
  assert.deepEqual(state.pending, {});
  assert.match(dashboard(config, state).activity[0].detail, /Kaynak A · Kaynak B · Kaynak C/);
});

test('a story is not suppressed after 48h, or when a score, task or private attachment resembles it', async () => {
  const { state, groups, io, scan } = mock();
  for (const i of [0,1]) await scan(i, now);
  for (const i of [0,1]) {
    const time = now + 1 + i * 49 * 3600000;
    await scan(i, time, headline);
    await flushQueue(state, io, time);
  }
  assert.equal(groups.length, 2);
  const row = { title: headline, url: 'https://example.org/a', kind: 'announcement' };
  for (const change of [{ kind: 'grade' }, { kind: 'assignment' }, { course: 'Türkçe' }, { files: [{}] }, { dueAt: now }, { links: [{}] }]) {
    assert.deepEqual(storyIdentity({ ...row, ...change }), {});
  }
});

test('public announcement list preserves other source, private notices and dissimilar dates stay independent', () => {
  const sites = [0,1,2,3,4].map(i => ({ id: 's'+i, name: 'Site '+i, login: i === 3 ? 'ok' : 'not_needed', type: 'webpages',
    announcements: [{ id: 'n', title: i === 4 ? 'Duyuru' : headline, date: i === 2 ? '01.01.2026' : '02.01.2026',
      url: 'https://site' + i + '.example.org/duyuru/1' }] }));
  linkStories(sites);
  const items = combinedRecords(sites, [{ id: 's1/n', kind: 'announcement' }]);
  assert.equal(items.length, 4);
  assert.equal(items[0].siteName, 'Site 0 · Site 1');
  assert.equal(items[0].links[0].url, sites[1].announcements[0].url);
  assert.equal(combinedRecords([sites[1]])[0].siteName, 'Site 1');
});
