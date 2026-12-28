import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { SiteClient } from '../src/http.js';

const url = 'https://school.example.org/';
const site = { base_url: url, cookies: [{ name: 'session', value: 'original', domain: 'school.example.org', path: '/' }] };
const pause = async () => {};
const stalled = () => new Promise(() => {});

test('late headers are discarded after timeout without changing the recovered session', { timeout: 5000 }, async () => {
  const budget = { used: 0, limit: 2 };
  let resolveHeaders, signal, cancelled = false;
  const client = new SiteClient(site, { pause, budget, fetcher: (_, options) => {
    if (signal) return new Response('ok', { headers: { 'Set-Cookie': 'session=fresh; Path=/' } });
    signal = options.signal;
    return new Promise(resolve => { resolveHeaders = resolve; });
  } });
  assert.equal((await client.request(url, { timeoutMs: 10 })).text, 'ok');
  assert.equal(signal.aborted, true);
  resolveHeaders(new Response(new ReadableStream({ cancel() { cancelled = true; } }),
    { headers: { 'Set-Cookie': 'session=stale; Path=/' } }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(cancelled, true);
  assert.equal(client.cookies[0].value, 'fresh');
  assert.equal(budget.used, 2);
});

test('a stalled partial body is cancelled and never counted as a successful response', { timeout: 5000 }, async () => {
  const seen = [], budget = { used: 0, limit: 2 };
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('partial')); },
    cancel() { cancelled = true; return stalled(); },
  });
  const client = new SiteClient(site, { pause, budget, fetcher: (_, options) => {
    seen.push(options.headers.Cookie);
    if (seen.length === 1) return new Response(body, { headers: { 'Set-Cookie': 'session=expired; Max-Age=0; Path=/' } });
    return new Response('complete');
  } });
  assert.equal((await client.request(url, { timeoutMs: 10 })).text, 'complete');
  assert.equal(cancelled, true);
  assert.equal(body.locked, false);
  assert.deepEqual(seen, ['session=original', 'session=original']);
  assert.equal(budget.used, 2);
});

test('aborting an unresponsive transport respects retry and shared quota limits', { timeout: 5000 }, async () => {
  for (const [limit, code] of [[1, 'quota'], [2, 'network']]) {
    const budget = { used: 0, limit }, signals = [];
    const client = new SiteClient(site, { pause, budget, fetcher: (_, { signal }) => {
      signals.push(signal);
      return stalled();
    } });
    await assert.rejects(client.request(url, { attempts: 2, timeoutMs: 10 }), { code });
    assert.equal(budget.used, limit);
    assert.equal(signals.length, limit);
    assert.ok(signals.every(signal => signal.aborted));
  }
});

test('stalled cleanup preserves auth, size and cross-origin rejection without retries', { timeout: 5000 }, async () => {
  for (const [status, headers, code] of [
    [403, {}, 'auth'], [200, { 'Content-Length': '9000000' }, 'size'],
    [302, { Location: 'https://foreign.example.org/' }, 'unsafe'],
  ]) {
    let cancelled = 0;
    const budget = { used: 0, limit: 2 };
    const client = new SiteClient(site, { pause, budget, fetcher: () => new Response(
      new ReadableStream({ cancel() { cancelled++; return stalled(); } }), { status, headers }) });
    await assert.rejects(client.request(url, { timeoutMs: 10 }), { code });
    assert.equal(budget.used, 1);
    assert.equal(cancelled, 1);
  }
});

test('native Worker cancels and unlocks a stalled response body', { timeout: 15000 }, async () => {
  const entry = new URL('../src/http.js', import.meta.url).pathname;
  const source = `
    import { SiteClient } from ${JSON.stringify(entry)};
    export default { async fetch() {
      let cancelled = false;
      const body = new ReadableStream({
        start(controller) { controller.enqueue(new Uint8Array([65])); },
        cancel() { cancelled = true; return new Promise(() => {}); }
      });
      const url = 'https://school.example.org/';
      const client = new SiteClient({ base_url: url }, { pause: async () => {}, fetcher: async () => new Response(body) });
      try {
        await client.request(url, { timeoutMs: 10, attempts: 1 });
        return Response.json({ unexpected: true });
      } catch (error) { return Response.json({ code: error.code, cancelled, locked: body.locked }); }
    }};
  `;
  const result = await build({ stdin: { contents: source, resolveDir: process.cwd(), sourcefile: 'http-timeout-test.js' },
    bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:*'] });
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: result.outputFiles[0].text, compatibilityDate: '2026-11-01' }));
  try {
    const response = await mf.dispatchFetch('https://test/');
    assert.deepEqual(await response.json(), { code: 'network', cancelled: true, locked: false });
  } finally { await mf.dispose(); }
});
