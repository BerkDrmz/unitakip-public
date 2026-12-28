import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classroomSnapshot } from '../src/classroom.js';
import { importClassroomScriptSnapshot, readClassroomScriptSnapshot } from '../src/classroom-script.js';
import { emptyState, mergeSnapshot } from '../src/core.js';
import { effectiveSites, saveSite } from '../src/sites.js';

const oauth = { id: 'synthetic-client', secret: 'synthetic-secret' };
const connection = () => ({ clientId: oauth.id, refreshToken: 'offline' });
const course = { id: '1', name: 'A' };

test('Classroom uses Workers manual redirects and never follows a redirected token request', async () => {
  const platform = { oauth, connection: connection() };
  let calls = 0, redirect;
  await assert.rejects(classroomSnapshot(platform, { fetcher: async (url, init) => {
    calls++;
    redirect = init.redirect;
    return Response.json({ error: 'invalid_grant' }, { status: 307, headers: { Location: 'https://other.example' } });
  } }), { code: 'network' });
  assert.equal(redirect, 'manual');
  assert.equal(calls, 1);
  assert.deepEqual(platform.connection, connection());
});

test('a transient refresh failure never reuses the rejected token and preserves successful sections', async () => {
  const platform = { oauth, connection: connection() };
  const budget = { used: 0, limit: 10 }, requests = [];
  const snapshot = await classroomSnapshot(platform, { budget, fetcher: async url => {
    const path = new URL(url).pathname;
    requests.push(path);
    if (path === '/token') return requests.length === 1 ? Response.json({ access_token: 'first' }) : new Response('', { status: 503 });
    if (path === '/v1/courses') return Response.json({ courses: [course, { id: '2', name: 'B' }] });
    if (path === '/v1/courses/1/courseWork') return Response.json({ courseWork: [{ id: '3', title: 'Ödev' }] });
    return Response.json({}, { status: 401 });
  } });
  assert.deepEqual(requests, ['/token', '/v1/courses', '/v1/courses/1/courseWork', '/v1/courses/1/announcements', '/token']);
  assert.equal(budget.used, requests.length);
  assert.deepEqual(snapshot.complete, ['classroom/courses', 'classroom/1/courseWork']);
  assert.deepEqual(snapshot.items.map(item => item.title), ['Ödev']);
  assert.deepEqual(snapshot.errors, [
    { scope: 'classroom/1/announcements', code: 'network' },
    { scope: 'classroom/2/courseWork', code: 'network', deferred: true },
    { scope: 'classroom/2/announcements', code: 'network', deferred: true },
  ]);
  assert.deepEqual(platform.connection, connection());
  const recovered = await classroomSnapshot(platform, { budget, fetcher: async url =>
    new URL(url).pathname === '/token' ? Response.json({ access_token: 'new', refresh_token: ' ' }) : Response.json({ courses: [] }) });
  assert.deepEqual(recovered.errors, []);
  assert.equal(budget.used, 7);
  assert.deepEqual(platform.connection, connection());
});

test('a rejected refresh or a second 401 terminates the section read without another retry', async () => {
  for (const rejected of [true, false]) {
    const platform = { oauth, connection: connection() };
    const budget = { used: 0, limit: 6 };
    await assert.rejects(classroomSnapshot(platform, { budget, fetcher: async url => {
      const path = new URL(url).pathname;
      if (path === '/token') {
        if (rejected && budget.used > 1) return Response.json({ error: 'invalid_grant' }, { status: 400 });
        return Response.json({ access_token: 'token-' + budget.used });
      }
      if (path === '/v1/courses') return Response.json({ courses: [course] });
      return Response.json({}, { status: 401 });
    } }), { code: 'auth' });
    assert.equal(budget.used, rejected ? 4 : 5);
  }
});

test('an incomplete refresh response is transient, but rejected credentials still require sign-in', async () => {
  for (const [body, status, code] of [
    [{}, 200, 'network'],
    [{ access_token: ' ', refresh_token: 'unexpected' }, 200, 'network'],
    [{ error: 'invalid_grant' }, 400, 'auth'],
  ]) {
    const platform = { oauth, connection: connection() };
    let calls = 0;
    await assert.rejects(classroomSnapshot(platform, { fetcher: async () => {
      calls++;
      return Response.json(body, { status });
    } }), { code });
    assert.equal(calls, 1);
    assert.deepEqual(platform.connection, connection());
  }
});

test('an incomplete first Apps Script transfer keeps OAuth and pending work until a complete handover', () => {
  const state = emptyState(), config = { platforms: {}, classroomOAuth: oauth };
  const site = saveSite(state, { base_url: 'https://classroom.google.com/' });
  const bridge = { allowNewSource: true };
  state.classroomBridges = { [site.id]: bridge };
  const update = (capturedAt, fields) => readClassroomScriptSnapshot({
    source: '11111111-1111-4111-8111-111111111111', capturedAt, courses: [{ ...course, ...fields }],
  }, capturedAt);
  const work = { id: '5', title: 'Mevcut ödev' };
  mergeSnapshot(state, site.id, update(1000, { courseWork: [], announcements: [] }), 1000);
  mergeSnapshot(state, site.id, update(2000, { courseWork: [work], announcements: [] }), 2000);
  state.platforms[site.id].classroom = connection();
  assert.equal(Object.keys(state.pending).length, 1);
  const before = structuredClone(state);
  const partial = update(3000, { failed: ['courseWork'], announcements: [] });
  assert.equal(importClassroomScriptSnapshot(state, site, bridge, partial, 3000).partial, true);
  assert.deepEqual(state, before);
  assert.deepEqual(effectiveSites(state, config).active[site.id].connection, connection());
  const full = update(4000, { courseWork: [work], announcements: [] });
  assert.deepEqual(importClassroomScriptSnapshot(state, site, bridge, full, 4000), { ok: true, items: 1 });
  assert.equal(bridge.receivedAt, 4000);
  assert.equal(state.platforms[site.id].classroom, undefined);
  assert.equal(effectiveSites(state, config).active[site.id], undefined);
});

test('an incomplete first Apps Script transfer also preserves an active broker connection', () => {
  const state = emptyState(), config = { platforms: {}, classroomBroker: 'https://classroom-broker.example.org' };
  const site = saveSite(state, { base_url: 'https://classroom.google.com/' });
  const live = { broker: config.classroomBroker, key: 'a'.repeat(43), ticket: 'b'.repeat(43) };
  state.platforms[site.id] = { classroom: live };
  const bridge = { allowNewSource: true };
  state.classroomBridges = { [site.id]: bridge };
  const update = readClassroomScriptSnapshot({
    source: '11111111-1111-4111-8111-111111111111', capturedAt: 1000,
    courses: [{ ...course, failed: ['courseWork'], announcements: [] }],
  }, 1000);
  const before = structuredClone(state);
  assert.deepEqual(importClassroomScriptSnapshot(state, site, bridge, update, 1000), { ok: true, items: 0, partial: true });
  assert.deepEqual(state, before);
  assert.deepEqual(effectiveSites(state, config).active[site.id].connection, live);
});

test('an unreadable course or assignment does not mark the corresponding list complete', async () => {
  const platform = { oauth, connection: connection() };
  const snapshot = await classroomSnapshot(platform, { fetcher: async url => {
    const path = new URL(url).pathname;
    if (path === '/token') return Response.json({ access_token: 'synthetic' });
    if (path === '/v1/courses') return Response.json({ courses: [course, null] });
    if (path === '/v1/courses/1/courseWork') return Response.json({ courseWork: [{ id: '3', title: 'Rapor' }, {}] });
    return Response.json({ announcements: [] });
  } });
  assert.deepEqual(snapshot.complete, ['classroom/1/announcements']);
  assert.deepEqual(snapshot.items.map(item => item.title), ['Rapor']);
  assert.deepEqual(snapshot.errors, [
    { scope: 'classroom/courses', code: 'partial' },
    { scope: 'classroom/1/courseWork', code: 'partial', readable: true },
  ]);
});
