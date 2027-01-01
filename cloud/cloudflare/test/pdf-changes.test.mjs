import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { emptyState } from '../src/core.js';
import { SiteClient } from '../src/http.js';
import { hash } from '../src/hash.js';
import { nextPdf, observePdf, pdfChanges, PDF_INTERVAL, PDF_LIMIT } from '../src/pdf-changes.js';
import { baseline, recheckPdf, tick } from '../src/runtime.js';
import { dashboard, siteAction } from '../src/panel.js';

// A tiny local one-page PDF, including a real cross-reference table so that
// changes in extracted text are checked using the production parser.
function document(text) {
  const content = `BT /F1 12 Tf 30 740 Td (${text}) Tj ET\n`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`];
  let pdf = '%PDF-1.4\n', table = 'xref\n0 6\n0000000000 65535 f \n';
  for (const [i, obj] of objects.entries()) {
    table += `${String(pdf.length).padStart(10, '0')} 00000 n \n`;
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  }
  return new TextEncoder().encode(`${pdf}${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`);
}

const base = 'https://ders.uni.edu.tr';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const first = document('Teslim 12 Mart'), updated = document('Teslim 15 Mart');
const pdfResponse = (bytes, tag) => new Response(bytes, { headers: { 'Content-Type': 'application/pdf', ...(tag && { ETag: tag }) } });

function setup() {
  const now = Date.UTC(2027, 0, 1);
  const state = { ...emptyState(), armed: true, startedAt: now - PDF_INTERVAL };
  const site = 'school', platform = { type: 'webpages', base_url: base }, active = { [site]: platform };
  const file = { name: 'odev.pdf', url: base + '/files/odev.pdf', version: 'constant' };
  const item = { id: 'a', title: 'Ödev', course: 'Ders', kind: 'file', files: [file] };
  const key = hash(`${site}/${file.url}/${file.version}`);
  const record = state.platforms[site] = { items: { a: { item } }, lastSuccess: now };
  const requests = [], archive = new Map(), saves = [];
  const store = { archive: async (id, bytes) => archive.set(id, bytes), read: async path => archive.get(path.slice(5)),
    save: async value => saves.push(structuredClone(value)) };
  const run = async (at, respond, spare = 5, time = 120000) => {
    record.lastSuccess = at;
    const budget = { used: 10, limit: 10 + spare };
    const client = new SiteClient(platform, { budget, pause: async () => {}, fetcher: async (url, options) => {
      requests.push({ url, options });
      return respond();
    } });
    await recheckPdf(state, active, () => client, store, at, Date.now() + time, budget);
    return budget.used;
  };
  return { now, state, record, file, active, requests, run, archive, saves, store, key, platform, item };
}

test('unchanged PDF URL and metadata: baseline is silent, 304 is cheap, only new bytes get a local text diff and one queued mail', async () => {
  const { now, run, state, requests, archive, saves } = setup();
  assert.equal(await run(now, () => pdfResponse(first, '"one"')), 11);
  assert.deepEqual(pdfChanges(state), []);
  assert.deepEqual(state.pending, {});
  await run(now + PDF_INTERVAL, () => new Response(null, { status: 304 }));
  assert.equal(requests[1].options.headers['If-None-Match'], '"one"');
  await run(now + 2 * PDF_INTERVAL, () => pdfResponse(first, '"new-metadata"'));
  assert.deepEqual(pdfChanges(state), []);
  await run(now + 3 * PDF_INTERVAL, () => pdfResponse(updated, '"two"'));
  await run(now + 4 * PDF_INTERVAL, () => pdfResponse(updated, '"two"'));
  assert.equal(requests[3].options.headers['If-None-Match'], '"new-metadata"');
  assert.equal(requests.length, 5);
  const changes = pdfChanges(saves.at(-1));
  assert.equal(changes.length, 1);
  assert.equal(changes[0].title, 'odev.pdf');
  assert.match(changes[0].summary, /Teslim 12 Mart → Teslim 15 Mart/);
  assert.equal(Object.keys(state.pending).length, 1);
  assert.equal(archive.size, 0, 'checking an unarchived link does not opt it into archiving');
  assert.doesNotMatch(JSON.stringify(changes), /https:|new-metadata|etag|sha/);
});

test('archived announcement replacement updates the cached download after successful storage, not after a failed probe', async () => {
  const { now, run, state, key, file, archive, store } = setup();
  Object.assign(file, { announcement: true, extension: 'pdf' });
  state.archive[key] = { name: file.name, sha: sha(first), size: first.length };
  archive.set(sha(first), first);
  const write = store.archive;
  store.archive = async () => { throw new Error('storage'); };
  await run(now, () => pdfResponse(updated));
  assert.equal(state.archive[key].sha, sha(first));
  assert.equal(pdfChanges(state).length, 0);
  store.archive = write;
  await run(now + PDF_INTERVAL, () => pdfResponse(new Blob([updated, '<html>portal</html>'])));
  assert.equal(state.archive[key].sha, sha(updated));
  assert.deepEqual(archive.get(sha(updated)), updated);
  assert.match(pdfChanges(state)[0].summary, /12 Mart → .*15 Mart/);
});

test('failed polls rotate too, never retry or follow a redirect, and use no more than four requests/day across files', async () => {
  const { now, run, state, item, file, requests } = setup();
  item.files.push({ ...file, url: base + '/files/second.pdf' });
  for (let hour = 0; hour < 24; hour++) {
    await run(now + hour * 3600000, () => new Response(null, { status: 302, headers: { Location: base + '/login' } }));
  }
  assert.equal(requests.length, 4);
  assert.equal(state.usage.requests, 4);
  assert.equal(state.usage.peak, 11);
  assert.equal(requests[0].options.redirect, 'manual');
  assert.deepEqual(requests.map(req => req.url), [file.url, item.files[1].url, file.url, item.files[1].url]);
  assert.deepEqual(state.pending, {});
});

test('spare capacity, state eligibility and direct same-origin file policy are enforced before network access', async () => {
  const { now, run, state, record, active, file, requests } = setup();
  await run(now, () => pdfResponse(first), 2);
  await run(now, () => pdfResponse(first), 5, 30000);
  assert.equal(requests.length, 0);
  for (const changes of [{ readRetry: {} }, { error: 'auth' }, { partial: ['files'] }, { lastSuccess: null }]) {
    const copy = structuredClone(state);
    Object.assign(copy.platforms.school, changes);
    assert.equal(nextPdf(copy, active, now), undefined);
  }
  assert.equal(nextPdf({ ...state, startedAt: null }, active, now), undefined);
  for (const url of ['https://drive.google.com/f.pdf', 'https://127.0.0.1/f.pdf', base + '/delete/x.pdf',
    base + '/x.pdf?token=secret', base + '/home', 'https://a:b@ders.uni.edu.tr/x.pdf']) {
    file.url = url;
    assert.equal(nextPdf(state, active, now), undefined);
  }
  file.url = base + '/x.pdf';
  file.browserOnly = true;
  assert.equal(nextPdf(state, active, now), undefined);
  file.browserOnly = false;
  record.items.a.missingSince = now;
  assert.equal(nextPdf(state, active, now), undefined);
});

test('invalid bytes, incomplete or oversized replies preserve the known PDF, with no spurious login or update notices', async () => {
  const { now, run, state, requests, key, record } = setup();
  state.archive[key] = { sha: sha(first), size: first.length };
  const invalid = [() => pdfResponse('%PDF-1.4\ntruncated'), () => new Response(updated, { status: 206 }),
    () => new Response(updated, { headers: { 'content-type': 'text/html' } }), () => new Response(null, { status: 401 }),
    () => pdfResponse(new Blob([updated, new Uint8Array(PDF_LIMIT)])), () => new Response(null, { status: 503 })];
  for (const [i, response] of invalid.entries()) await run(now + i * PDF_INTERVAL, response);
  assert.equal(requests.length, invalid.length);
  assert.equal(state.archive[key].sha, sha(first));
  assert.deepEqual(state.pending, {});
  assert.equal(record.error, undefined);
});

test('ordinary downloads can seed a later silent change and existing mail for the file is not duplicated', async () => {
  const { now, state, key, file, platform, item, store, archive } = setup();
  const job = { item, key, file, platform: 'school' };
  archive.set(sha(first), first);
  await observePdf(state, platform, job, store, now, { bytes: first, sha: sha(first), archived: true });
  state.pending.one = { platform: 'school', item, type: 'updated' };
  await observePdf(state, platform, job, store, now + 1000, { bytes: updated, sha: sha(updated), archived: true });
  assert.equal(Object.keys(state.pending).length, 1);
  assert.equal(pdfChanges(state).length, 1);
});

test('a stale validator is bypassed after a day without an extra request and a second site shares the account interval', async () => {
  const { now, run, state, record, active, requests } = setup();
  await run(now, () => pdfResponse(first, '"stuck"'));
  active.second = structuredClone(active.school);
  state.platforms.second = { items: structuredClone(record.items), lastSuccess: now + PDF_INTERVAL };
  await run(now + 1, () => pdfResponse(first));
  assert.equal(requests.length, 1);
  await run(now + PDF_INTERVAL, () => pdfResponse(first));
  assert.equal(state.platforms.second.pdfCheckedAt, now + PDF_INTERVAL);
  await run(now + 4 * PDF_INTERVAL, () => pdfResponse(updated, '"stuck"'));
  assert.equal(requests.length, 3);
  assert.equal(requests.at(-1).options.headers['If-None-Match'], undefined);
  assert.equal(pdfChanges(state)[0].site, 'school');
});

test('full scan integrates a silent change after ordinary checks and exposes only the result on the panel', async () => {
  let state = emptyState(), version = first;
  const config = { to: 'demo@example.org', smtp: {}, platforms: {} };
  const store = { load: async () => structuredClone(state), save: async next => { state = structuredClone(next); } };
  const url = base + '/indirme?id=42', requests = [];
  siteAction('save', { name: 'Takvim', base_url: url }, state, config, 1);
  const options = { force: true, pause: async () => {}, fetcher: async target => {
    requests.push(target);
    return pdfResponse(version, '"constant"');
  } };
  await baseline(config, store, options);
  state.startedAt -= PDF_INTERVAL;
  state.lastDailySummary = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(Date.now());
  const connect = () => { throw new Error('Unexpected mail'); };
  await tick(config, store, connect, options);
  assert.deepEqual(requests, [url, url, url]);
  assert.deepEqual(state.pending, {});
  state.pdfCheckAt -= PDF_INTERVAL;
  const record = Object.values(state.platforms)[0];
  Object.values(record.pdfWatch)[0].at -= PDF_INTERVAL;
  version = updated;
  await tick(config, store, connect, options);
  assert.equal(requests.length, 5);
  const view = dashboard(config, state);
  assert.match(view.pdfChanges[0].summary, /12 Mart → .*15 Mart/);
  assert.doesNotMatch(JSON.stringify(view), /pdfWatch|verifiedAt|constant/);
  assert.equal(Object.keys(state.pending).length, 1);
});
