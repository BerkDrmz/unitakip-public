import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';

const { outputFiles } = await build({
  entryPoints: [new URL('../src/worker.js', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:*'],
});

test('the panel address is never served over plain http, while https and local previews work as before', async t => {
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: outputFiles[0].text, compatibilityDate: '2026-11-01',
    bindings: { STATE_KEY: btoa('k'.repeat(32)), LIVE_ENABLED: 'false', PANEL_URL: 'https://panel.ornek.workers.dev' },
    durableObjects: { MONITOR: { className: 'Monitor', useSQLite: true } },
  }));
  t.after(() => mf.dispose());
  const ask = (url, init) => mf.dispatchFetch(url, { redirect: 'manual', ...init });

  const page = await ask('http://panel.ornek.workers.dev/auth/me?x=1');
  assert.equal(page.status, 308);
  assert.equal(page.headers.get('location'), 'https://panel.ornek.workers.dev/auth/me?x=1');
  const code = await ask('http://panel.ornek.workers.dev/auth/verify', { method: 'POST', body: '{"code":"12345678"}' });
  assert.equal(code.status, 403);
  assert.equal(code.headers.get('set-cookie'), null);
  for (const url of ['https://panel.ornek.workers.dev/health', 'http://127.0.0.1:8787/health', 'http://localhost:8787/health'])
    assert.equal((await ask(url)).status, 200);
});
