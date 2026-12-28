import assert from 'node:assert/strict';
import test from 'node:test';
import { cookieHeader, updateCookies } from '../src/core.js';
import { SiteClient } from '../src/http.js';

const now = Date.UTC(2026, 10, 1);
const base = 'https://portal.uni.edu.tr/';
const page = base + 'mooc/index.php?next=/another/page';
const root = { domain: 'portal.uni.edu.tr', path: '/', name: 'sid', value: 'root', expires: -1 };
const original = [root, { ...root, path: '/mooc', value: 'old' }];

test('a directory-scoped login rotates across a redirect without a stale cookie or extra requests', async () => {
  const budget = { used: 0, limit: 2 }, seen = [];
  const client = new SiteClient({ base_url: base, cookies: original }, {
    clock: () => now, deadline: now + 60000, pause: async () => {}, budget,
    fetcher: async (url, init) => {
      seen.push(init.headers.Cookie);
      if (url === page) return new Response(null, {
        status: 302, headers: { Location: '/mooc/grades', 'Set-Cookie': 'sid=fresh; Secure; HttpOnly' },
      });
      return new Response('grades');
    },
  });
  await client.request(page);
  assert.deepEqual(seen, ['sid=old; sid=root', 'sid=fresh; sid=root']);
  assert.equal(budget.used, 2);
  assert.equal(cookieHeader(client.cookies, base + 'mooc2', now), 'sid=root');
  assert.equal(cookieHeader(client.cookies, base + 'mooc', now), 'sid=fresh; sid=root');
});

test('missing, empty and relative Path expire only the cookie for the requesting directory', () => {
  for (const path of ['', '; Path=', '; Path=relative']) {
    const cookies = updateCookies(original, { 'Set-Cookie': 'sid=gone; Max-Age=0' + path }, base + 'mooc/', now);
    assert.deepEqual(cookies, [root]);
  }
});

test('explicit paths, whitespace and Max-Age take precedence over directory and Expires', () => {
  const cookies = updateCookies(original, { 'Set-Cookie': [
    'sid = renewed== ; Path = / ; Domain = .portal.uni.edu.tr ; Max-Age = 30 ; Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'sid=other; Path=/mooc; Domain=unrelated.edu.tr',
  ] }, page, now);
  assert.equal(cookieHeader(cookies, page, now), 'sid=old; sid=renewed==');
  assert.equal(cookieHeader(cookies, page, now + 30000), 'sid=old');
});

test('default paths for top-level requests remain rooted, nested paths use only the last directory', () => {
  for (const [path, expected] of [['', '/'], ['index.php', '/'], ['AIS/Student/File.aspx', '/AIS/Student']]) {
    const [cookie] = updateCookies([], { 'set-cookie': 'sid=fresh' }, base + path, now);
    assert.equal(cookie.path, expected);
  }
});
