import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateInfo } from '../src/update.js';

const current = 'a'.repeat(40), latest = 'b'.repeat(40);
const env = { KADRAN_GITHUB_REPO: 'sample/kadran', KADRAN_REVISION: current, KADRAN_GITHUB_TOKEN: 'synthetic-token' };
const install = { action: 'install', revision: latest, current, confirm: true };
const head = { object: { type: 'commit', sha: latest } };
const ahead = { status: 'ahead', merge_base_commit: { sha: current } };

function scenario(...replies) {
  const db = new Map(), calls = [];
  const storage = { get: key => db.get(key), put: (key, value) => db.set(key, structuredClone(value)), delete: key => db.delete(key) };
  const fetcher = async (url, options) => {
    calls.push({ url, ...options });
    const value = replies.shift();
    if (value instanceof Error) throw value;
    return value instanceof Response ? value : Response.json(value);
  };
  return { calls, request: (input, extra, now = 1) => updateInfo({ ...env, ...extra }, storage, input, fetcher, now) };
}

test('update info stays local and only accepts a fixed repository and installed revision', async () => {
  const { request, calls } = scenario();
  for (const bad of [{ KADRAN_GITHUB_REPO: 'user/../other' }, { KADRAN_REVISION: 'main' }, { KADRAN_GITHUB_TOKEN: '' }]) {
    assert.equal((await request({ action: 'info' }, bad)).enabled, false);
    await assert.rejects(request(install, bad), { code: 'update_setup' });
  }
  assert.deepEqual(await request({ action: 'info' }), { repository: 'sample/kadran', current, enabled: true });
  await assert.rejects(request({ action: 'deploy' }), { code: 'bad_request' });
  assert.equal(calls.length, 0);
});

test('checking only reads, and offers only a descendant of the installed revision', async () => {
  const { request, calls } = scenario({ object: { type: 'commit', sha: current } }, head, ahead, head,
    { ...ahead, status: 'diverged' }, head, { ...ahead, merge_base_commit: { sha: latest } }, {});
  assert.equal((await request({ action: 'check' })).state, 'current');
  assert.equal((await request({ action: 'check' })).state, 'available');
  await assert.rejects(request(install), { code: 'update_diverged' });
  await assert.rejects(request(install), { code: 'update_diverged' });
  await assert.rejects(request(install), { code: 'update_network' });
  assert.ok(calls.every(c => c.method === 'GET'));
});

test('approval is bound to both exact revisions and a changing main invalidates it', async () => {
  const { request, calls } = scenario({ object: { type: 'commit', sha: 'c'.repeat(40) } });
  for (const invalid of [{ confirm: false }, { confirm: 'true' }, { current: latest }, { revision: current }, { revision: [latest] }])
    await assert.rejects(request({ ...install, ...invalid }), { code: 'update_changed' });
  assert.equal(calls.length, 0);
  await assert.rejects(request(install), { code: 'update_changed' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'GET');
});

test('a green workflow still waits for the deployed revision and never exposes credentials', async () => {
  const { request, calls } = scenario(head, ahead, { workflow_run_id: 42 }, { status: 'completed', conclusion: 'success', head_sha: latest });
  const result = await request({ ...install, repository: 'other/repo', ref: 'other', workflow: 'other.yml' });
  assert.equal(result.state, 'pending');
  assert.equal(result.runUrl, 'https://github.com/sample/kadran/actions/runs/42');
  assert.ok(!JSON.stringify(result).includes(env.KADRAN_GITHUB_TOKEN));
  assert.equal(calls[2].url, 'https://api.github.com/repos/sample/kadran/actions/workflows/kadran-update.yml/dispatches');
  assert.deepEqual(JSON.parse(calls[2].body), { ref: 'main', inputs: { revision: latest, previous: current } });
  assert.equal((await request({ action: 'status' })).state, 'pending');
  assert.equal((await request({ action: 'status' }, { KADRAN_REVISION: latest })).state, 'installed');
  assert.equal(calls.length, 4);
});

test('a failed or mismatched workflow is reported and a new check is possible', async () => {
  for (const run of [{ status: 'completed', conclusion: 'failure', head_sha: latest }, { status: 'queued', head_sha: current }]) {
    const { request } = scenario(head, ahead, { workflow_run_id: 17 }, run, head, ahead);
    await request(install);
    assert.equal((await request({ action: 'status' })).state, 'failed');
    assert.equal((await request({ action: 'check' })).state, 'available');
  }
});

test('no replay after an ambiguous dispatch, even if GitHub returned no run identifier', async () => {
  for (const reply of [new Error('untrusted'), new Response(null, { status: 204 })]) {
    const { request, calls } = scenario(head, ahead, reply);
    if (reply instanceof Error) await assert.rejects(request(install), { code: 'update_network' });
    else await request(install);
    await assert.rejects(request(install), { code: 'update_pending' });
    assert.equal((await request({ action: 'info' })).state, reply instanceof Error ? 'unconfirmed' : 'pending');
    assert.equal((await request({ action: 'status' }, {}, 1800001)).state, 'unknown');
    assert.equal(calls.length, 3);
  }
});

test('access errors do not echo server bodies and permit a new check after permissions are fixed', async () => {
  const { request } = scenario(head, ahead, new Response('private data', { status: 403 }), head, ahead);
  await assert.rejects(request(install), { code: 'update_access', message: 'update_access' });
  assert.equal((await request({ action: 'check' })).state, 'available');
});

test('a run waiting on GitHub approval still blocks a second dispatch after 30 minutes', async () => {
  const waiting = { head_sha: latest, status: 'waiting', conclusion: null };
  const { request, calls } = scenario(head, ahead, { workflow_run_id: 10 }, waiting, waiting,
    { ...waiting, status: 'completed', conclusion: 'cancelled' }, head, ahead);
  await request(install);
  const later = (action) => request({ action }, {}, 3600001);
  assert.equal((await later('info')).state, 'pending');
  assert.equal((await later('check')).state, 'pending');
  await assert.rejects(request(install, {}, 3600001), { code: 'update_pending' });
  assert.equal((await later('status')).state, 'pending');
  assert.equal((await later('status')).state, 'failed');
  assert.equal((await later('check')).state, 'available');
  assert.equal(calls.filter(c => c.method === 'POST').length, 1);
});

test('a positive CI result without the new deployed revision eventually becomes unknown', async () => {
  const { request } = scenario(head, ahead, { workflow_run_id: 10 },
    { head_sha: latest, status: 'completed', conclusion: 'success' }, head, ahead);
  await request(install);
  assert.equal((await request({ action: 'status' }, {}, 3600001)).state, 'unknown');
  assert.equal((await request({ action: 'check' }, {}, 3600002)).state, 'available');
});

test('a rejected workflow dispatch does not leave a non-existent job pending', async () => {
  for (const status of [400, 409, 422, 429]) {
    const { request, calls } = scenario(head, ahead, new Response('sensitive', { status }), head, ahead);
    await assert.rejects(request(install), { code: 'update_rejected', message: 'update_rejected' });
    assert.equal((await request({ action: 'info' })).state, undefined);
    assert.equal((await request({ action: 'check' })).state, 'available');
    assert.equal(calls.filter(c => c.method === 'POST').length, 1);
  }
});

const official = { KADRAN_UPDATE_SOURCE: 'official' };
const source = 'BerkDrmz/unitakip-public';
const installer = 'c'.repeat(40);
const installerHead = { object: { type: 'commit', sha: installer } };
const discover = { action: 'discover' };

test('official release discovery is cached per installed version and never dispatches', async () => {
  const { request, calls } = scenario(head, ahead, head, ahead, head);
  assert.equal((await request(discover)).state, undefined);
  assert.equal((await request(discover, { ...official, KADRAN_GITHUB_TOKEN: '' })).enabled, false);
  assert.equal(calls.length, 0);
  const available = await request(discover, official);
  assert.equal(available.source, source);
  assert.equal(available.repository, env.KADRAN_GITHUB_REPO);
  assert.equal(available.state, 'available');
  assert.equal(available.latest, latest);
  assert.deepEqual(await request(discover, official, 3600000), available);
  assert.equal(calls.length, 2);
  assert.deepEqual(await request(discover, official, 3600001), available);
  assert.equal((await request(discover, { ...official, KADRAN_REVISION: latest }, 3600002)).state, 'current');
  assert.equal(calls.length, 5);
  assert.ok(calls.every(c => c.method === 'GET' && !c.headers.Authorization && c.redirect === 'manual'
    && c.url.startsWith('https://api.github.com/repos/' + source + '/')));
});

test('an unsynced installer runs the exact approved public commit and tracks its own workflow SHA', async () => {
  const { request, calls } = scenario(head, ahead, head, ahead, installerHead, { workflow_run_id: 42 },
    { head_sha: installer, status: 'completed', conclusion: 'success' });
  await request(discover, official);
  const job = await request({ ...install, source: 'other/repo', repository: 'other/repo', installer: latest }, official);
  assert.equal(job.runUrl, 'https://github.com/sample/kadran/actions/runs/42');
  assert.equal(job.latest, latest);
  assert.equal(calls[4].url, 'https://api.github.com/repos/sample/kadran/git/ref/heads/main');
  assert.equal(calls[5].url, 'https://api.github.com/repos/sample/kadran/actions/workflows/kadran-update.yml/dispatches');
  assert.deepEqual(JSON.parse(calls[5].body), { ref: 'main', inputs: { revision: latest, previous: current, installer } });
  assert.equal((await request(discover, official)).state, 'pending');
  assert.equal((await request({ action: 'status' }, official)).state, 'pending');
  assert.ok(calls.slice(0, 4).every(c => !c.headers.Authorization));
  assert.ok(calls.slice(4).every(c => c.headers.Authorization === 'Bearer synthetic-token'));
  assert.equal(calls.length, 7);
  assert.equal((await request({ action: 'status' }, { ...official, KADRAN_REVISION: latest })).state, 'installed');
});

test('official approvals cannot replay a cached release after the source changes or diverges', async () => {
  const { request, calls } = scenario(head, ahead, installerHead, head, { ...ahead, status: 'diverged' });
  await request(discover, official);
  await assert.rejects(request(install, official), { code: 'update_changed' });
  await assert.rejects(request(install, official), { code: 'update_diverged' });
  await assert.rejects(request(install, { KADRAN_UPDATE_SOURCE: 'attacker/repo' }), { code: 'update_setup' });
  assert.ok(calls.every(c => c.method === 'GET' && !c.headers.Authorization));
});

test('outages back off on discovery without disabling an explicit check or exposing a token', async () => {
  const { request, calls } = scenario(new Response(null, { status: 503 }), head, ahead);
  assert.equal((await request(discover, official)).state, undefined);
  assert.equal((await request(discover, official, 60000)).state, undefined);
  assert.equal(calls.length, 1);
  assert.equal((await request({ action: 'check' }, official)).state, 'available');
  assert.equal(calls.length, 3);
});
