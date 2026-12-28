import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { issueSession, SESSION_COOKIE } from '../src/panel-auth.js';

const origin = 'https://test', url = origin + '/api/update';
const { outputFiles } = await build({
  entryPoints: [new URL('../src/worker.js', import.meta.url).pathname],
  bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:*'],
});

async function updateWorker(t, env, outboundService) {
  const bindings = { STATE_KEY: btoa('k'.repeat(32)), LIVE_ENABLED: 'false', CONFIG_JSON: JSON.stringify({
    to: 'student@example.com', smtp: { username: 'student@gmail.com', password: 'abcdefghijklmnop' }, platforms: {},
  }), ...env };
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: outputFiles[0].text, compatibilityDate: '2026-11-01', bindings, outboundService,
    durableObjects: { MONITOR: { className: 'Monitor', useSQLite: true } },
  }));
  t.after(() => mf.dispose());
  const headers = { Origin: origin, Cookie: `${SESSION_COOKIE}=${await issueSession(bindings.STATE_KEY)}` };
  const post = (body, h = headers) => mf.dispatchFetch(url, {
    method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { mf, headers, post };
}

test('the Worker protects update checks and makes no external requests when updates are disabled', async t => {
  const outbound = [];
  const { mf, headers, post } = await updateWorker(t, {}, async request => {
    outbound.push(request.url);
    return new Response(null, { status: 503 });
  });
  const check = { action: 'check' };
  assert.equal((await mf.dispatchFetch(url)).status, 401);
  assert.equal((await post(check, { Origin: origin })).status, 401);
  assert.equal((await post(check, { ...headers, Origin: 'https://other.test' })).status, 403);

  const status = await mf.dispatchFetch(url, { headers });
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), { enabled: false, current: null, repository: null });
  assert.equal((await post(check)).status, 409);

  assert.equal((await mf.dispatchFetch(origin + '/auth/logout', { method: 'POST', headers })).status, 200);
  assert.equal((await mf.dispatchFetch(url, { headers })).status, 401);
  assert.equal((await post(check)).status, 401);
  assert.deepEqual(outbound, []);
});

test('the Worker dispatches one confirmed revision and retains its pending run across panel requests', async t => {
  const current = 'a'.repeat(40), latest = 'b'.repeat(40), repository = 'example/kadran';
  const api = `https://api.github.com/repos/${repository}/`, dispatches = [];
  const { mf, headers, post } = await updateWorker(t, {
    KADRAN_REVISION: current, KADRAN_GITHUB_REPO: repository, KADRAN_GITHUB_TOKEN: 'synthetic-token',
  }, async request => {
    if (request.headers.get('Authorization') !== 'Bearer synthetic-token') return new Response(null, { status: 401 });
    if (request.method === 'POST') {
      dispatches.push([request.url, await request.json()]);
      return Response.json({ workflow_run_id: 123 });
    }
    if (request.url === api + 'git/ref/heads/main') return Response.json({ object: { type: 'commit', sha: latest } });
    if (request.url.startsWith(api + `compare/${current}...${latest}?`)) {
      return Response.json({ status: 'ahead', merge_base_commit: { sha: current } });
    }
    if (request.url === api + 'actions/runs/123') return Response.json({ head_sha: latest, status: 'in_progress' });
    return new Response(null, { status: 404 });
  });
  const info = { enabled: true, current, repository };
  assert.deepEqual(await (await post({ action: 'check' })).json(), { ...info, state: 'available', latest });
  const install = { action: 'install', current, revision: latest, confirm: true };
  assert.equal((await post({ ...install, confirm: false })).status, 409);
  assert.deepEqual(dispatches, []);

  const pending = { ...info, state: 'pending', latest, runUrl: `https://github.com/${repository}/actions/runs/123` };
  assert.deepEqual(await (await post(install)).json(), pending);
  assert.deepEqual(await (await mf.dispatchFetch(url, { headers })).json(), pending);
  assert.deepEqual(await (await post({ action: 'status' })).json(), pending);
  assert.equal((await post(install)).status, 409);
  assert.deepEqual(dispatches, [[api + 'actions/workflows/kadran-update.yml/dispatches', {
    ref: 'main', inputs: { revision: latest, previous: current },
  }]]);
});

test('the Worker does not follow a redirect from the update API', async t => {
  const seen = [];
  const { post } = await updateWorker(t, {
    KADRAN_REVISION: 'a'.repeat(40), KADRAN_GITHUB_REPO: 'example/kadran', KADRAN_GITHUB_TOKEN: 'synthetic-token',
  }, async request => {
    seen.push(request.url);
    return new Response(null, { status: 302, headers: { Location: 'https://other.test/redirect' } });
  });
  assert.equal((await post({ action: 'check' })).status, 502);
  assert.deepEqual(seen, ['https://api.github.com/repos/example/kadran/git/ref/heads/main']);
});

test('the panel discovers an official release without any fork sync, preserving its existing session and settings', async t => {
  const current = 'a'.repeat(40), latest = 'b'.repeat(40), installer = 'c'.repeat(40);
  const repo = 'example/zip-installer', source = 'BerkDrmz/unitakip-public', calls = [];
  const { mf, headers, post } = await updateWorker(t, {
    KADRAN_REVISION: current, KADRAN_GITHUB_REPO: repo, KADRAN_GITHUB_TOKEN: 'synthetic-token', KADRAN_UPDATE_SOURCE: 'official',
  }, async request => {
    const path = new URL(request.url).pathname;
    calls.push([path, request.headers.get('Authorization')]);
    if (path === '/repos/' + source + '/git/ref/heads/main') return Response.json({ object: { type: 'commit', sha: latest } });
    if (path === '/repos/' + source + '/compare/' + current + '...' + latest)
      return Response.json({ status: 'ahead', merge_base_commit: { sha: current } });
    if (path === '/repos/' + repo + '/git/ref/heads/main') return Response.json({ object: { type: 'commit', sha: installer } });
    if (path === '/repos/' + repo + '/actions/workflows/kadran-update.yml/dispatches')
      return Response.json({ workflow_run_id: 567 });
    return new Response(null, { status: 404 });
  });
  const dashboard = async () => {
    const response = await mf.dispatchFetch(origin + '/api/dashboard', { headers });
    assert.equal(response.status, 200);
    const data = await response.json();
    return [data.settings, data.sites, data.tasks, data.calendar];
  };
  const before = await dashboard();
  const discover = { action: 'discover' };
  assert.equal((await post(discover, { ...headers, Origin: 'https://other.test' })).status, 403);
  assert.equal((await (await post(discover)).json()).state, 'available');
  assert.equal((await (await post(discover)).json()).latest, latest);
  assert.equal(calls.length, 2);
  const install = { action: 'install', current, revision: latest, confirm: true };
  assert.equal((await (await post(install)).json()).state, 'pending');
  assert.equal((await post(install)).status, 409);
  assert.deepEqual(calls.map(c => c[1]), [null, null, null, null, 'Bearer synthetic-token', 'Bearer synthetic-token']);
  assert.deepEqual(await dashboard(), before);
});
