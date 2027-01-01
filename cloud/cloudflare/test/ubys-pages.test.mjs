import test from 'node:test';
import assert from 'node:assert/strict';
import { siteLogin } from '../src/runtime.js';
import { saveSite, effectiveSites } from '../src/sites.js';
import { ubysPageList } from '../src/ubys-pages.js';
import { emptyState } from '../src/core.js';

const origin = 'https://ubys.bartin.edu.tr', password = 'deneme-sifre-1';
const course = (code, name, id) => `<tr><td><a data-class-id="${id}" href="/AIS/Student/Class/ClassDetail?classId=${id}">${code}</a></td><td>${name}</td></tr>`;
const classes = (term, rows) => `<table id="${term}table"><tr><th>Ders Kodu</th><th>Ders Adı</th></tr>${rows}</table>`;
const html = (text, headers = {}) => new Response(text, { headers: { 'content-type': 'text/html', ...headers } });
const home = '<form id="loginForm" data-ajax-url="/Account/Login"><input name="__RequestVerificationToken" value="t"><input name="username"><input name="password" type="password"></form>';

function school(pages) {
  const seen = [];
  return { seen, fetcher: async (address, init) => {
    const url = new URL(address), signed = (init.headers.Cookie || '').includes('auth=ok');
    seen.push(url.pathname + url.search);
    if (url.pathname === '/Account/Login') return Response.json({ direct: true }, { headers: { 'Set-Cookie': 'auth=ok; Path=/; Secure' } });
    if (!signed) return html(home, { 'Set-Cookie': 'ASP.NET_SessionId=s; Path=/; Secure' });
    if (url.pathname === '/conversation/GetMyNewMessagesCount') return Response.json(0);
    const page = pages[url.pathname + url.search];
    return page === undefined ? url.pathname === '/' ? html('<h1>Hoş geldin</h1>') : new Response('yok', { status: 404 }) : html(page);
  } };
}
const setup = () => { const state = emptyState(); state.platforms ||= {}; const site = saveSite(state, { base_url: origin + '/', pages: [], wants: [] }); return { state, site }; };
const login = (state, site, fetcher) => siteLogin({ platforms: {} }, state, site.id, { username: 'ogr', password }, new Map(), Date.now(), fetcher);

test('the first ÜBYS login finds the term table and course pages without a local tool', { timeout: 30000 }, async () => {
  const { state, site } = setup();
  const ubys = school({
    '/AIS/Student/Home/Index': '<a href="https://evil.example/AIS/Student/Class/Index?sapid=9">x</a><a href="/AIS/Student/Class/Index?sapid=42">Ders İşlemlerim</a>',
    '/AIS/Student/Class/Index?sapid=42': classes('Guz2026', course('BTS203', 'Veri Yapıları', 'a1') + course('BTS205', 'Ağlar', 'b2')),
  });
  const result = await login(state, site, ubys.fetcher);
  assert.deepEqual(result, { ok: true, step: 'done', pages: 3 });
  assert.deepEqual(site.pages.map(page => [page.id, page.kind, page.course_name]), [
    ['oto-notlar-guz-2026', 'grade', undefined], ['oto-ders-bts203-guz-2026', 'course_materials', 'Veri Yapıları'], ['oto-ders-bts205-guz-2026', 'course_materials', 'Ağlar']]);
  assert.equal(site.pages[0].content_selector, '#Guz2026table');
  assert.equal(effectiveSites(state, { platforms: {} }).active[site.id].pages.length, 3);
  assert.ok(!JSON.stringify(state).includes(password));
  assert.ok(ubys.seen.every(path => !path.includes('sapid=9')));
});

test('a new term replaces only automatically found pages, and a failed search keeps the login', { timeout: 40000 }, async () => {
  const { state, site } = setup();
  const index = rows => ({ '/AIS/Student/Home/Index': '<a href="/AIS/Student/Class/Index?sapid=42">x</a>', '/AIS/Student/Class/Index?sapid=42': rows });
  assert.deepEqual(await login(state, site, school({}).fetcher), { ok: true, step: 'done', pages: 0 });
  assert.ok(state.platforms[site.id].login.cookies.some(cookie => cookie.name === 'auth'));
  await login(state, site, school(index(classes('Guz2026', course('BTS203', 'Veri Yapıları', 'a1')))).fetcher);
  await login(state, site, school(index(classes('Bahar2027', course('BTS204', 'Algoritmalar', 'c3')))).fetcher);
  assert.deepEqual(site.pages.map(page => page.id), ['oto-notlar-bahar-2027', 'oto-ders-bts204-bahar-2027']);
  site.pages = [{ id: 'benim', url: origin + '/AIS/Student/Class/Index?sapid=7', kind: 'grade' }];
  assert.deepEqual(await login(state, site, school(index(classes('Guz2027', course('X101', 'Y', 'd4')))).fetcher), { ok: true, step: 'done' });
  assert.equal(site.pages[0].id, 'benim');
});

test('the page list stays within the per-site limit', () => {
  const rows = Array.from({ length: 14 }, (_, i) => course('D' + (100 + i), 'Ders ' + i, 'k' + i)).join('');
  assert.equal(ubysPageList(classes('Guz2026', rows), origin + '/AIS/Student/Class/Index?sapid=1').length, 10);
  assert.deepEqual(ubysPageList('<table id="baska"><tr><td>1</td></tr></table>', origin), []);
});
