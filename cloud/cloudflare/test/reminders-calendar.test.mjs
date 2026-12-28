// Son teslim hatırlatması, dış canlılık ucu ve takvim aboneliği. Örnekler uydurmadır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { emptyState, digest } from '../src/core.js';
import { queueDeadlineReminders, queueStatusReport, deadlines } from '../src/health.js';
import { buildCalendar, issueCalendarToken, verifyCalendarToken, matchesCalendarToken, CALENDAR_PATH } from '../src/calendar.js';
import { panelAction, dashboard } from '../src/panel.js';

const HOUR = 3600000, NOW = Date.parse('2026-12-01T09:00:00Z');
function stateWith(items, sites = [{ id: 'sanal', name: 'Sanal Öğrenme' }]) {
  const state = emptyState();
  state.sites = sites;
  for (const [site, list] of Object.entries(items)) {
    state.platforms[site] = { items: {}, scopes: {}, guards: {}, lastSuccess: NOW };
    for (const item of list) state.platforms[site].items[item.id] = { scope: 's', fingerprint: 'f', item: { scope: 's', body: '', url: '', ...item } };
  }
  return state;
}
const reminders = (state) => Object.values(state.pending).filter((change) => change.noticeKey?.startsWith('reminder/'));

test('reminders: once at 24 hours and once at 3 hours, never repeated, re-armed when the deadline moves', () => {
  const state = stateWith({ sanal: [{ id: 'a1', kind: 'assignment', title: 'Rapor', course: 'Ağlar', dueAt: NOW + 20 * HOUR, url: 'https://sanalogrenme.bartin.edu.tr/mod/assign/view.php?id=1' }] });
  assert.equal(queueDeadlineReminders(state, state.sites, NOW), 1);
  const [first] = reminders(state);
  assert.match(first.item.title, /^Ödev · 24 saatten az kaldı: Rapor$/);
  assert.equal(first.item.course, 'Sanal Öğrenme · Ağlar');
  assert.equal(first.platform, 'system');
  // Gönderildi say: aynı aşama bir daha kuyruğa girmez.
  state.notices[first.noticeKey] = NOW; delete state.pending[first.id];
  assert.equal(queueDeadlineReminders(state, state.sites, NOW + HOUR), 0);
  assert.equal(queueDeadlineReminders(state, state.sites, NOW + 18 * HOUR), 1);
  assert.match(reminders(state)[0].item.title, /3 saatten az kaldı/);
  // Kuyrukta bekleyen aynı hatırlatma ikinci kez eklenmez.
  assert.equal(queueDeadlineReminders(state, state.sites, NOW + 18.5 * HOUR), 0);
  // Son tarih ertelenirse yeni tarih için yeniden hatırlatılır; geçmiş son tarih hatırlatılmaz.
  state.platforms.sanal.items.a1.item.dueAt = NOW + 40 * HOUR;
  assert.equal(queueDeadlineReminders(state, state.sites, NOW + 19 * HOUR), 1);
  assert.equal(queueDeadlineReminders(state, state.sites, NOW + 41 * HOUR), 0);
});

test('reminders skip paused sites, removed records, disabled setting, Moodle duplicate events and a just-announced 24h stage', () => {
  const sites = [{ id: 'sanal', name: 'Sanal' }, { id: 'ubys', name: 'ÜBYS', paused: true }];
  const state = stateWith({
    sanal: [
      { id: 'a1', kind: 'assignment', title: 'Proje', course: 'C', dueAt: NOW + 10 * HOUR },
      { id: 'e1', kind: 'event', title: 'Proje teslim tarihi', course: 'C', dueAt: NOW + 10 * HOUR },
      { id: 'n1', kind: 'announcement', title: 'Duyuru', dueAt: NOW + 10 * HOUR },
      { id: 'q1', kind: 'quiz', title: 'Yeni quiz', course: 'C', dueAt: NOW + 12 * HOUR },
    ],
    ubys: [{ id: 'u1', kind: 'assignment', title: 'Ödev', dueAt: NOW + 5 * HOUR }],
  }, sites);
  state.platforms.sanal.items.removed = { scope: 's', missingSince: NOW, item: { id: 'removed', kind: 'assignment', title: 'Silindi', dueAt: NOW + 2 * HOUR } };
  state.pending.n = { id: 'n', platform: 'sanal', type: 'new', item: { id: 'q1', title: 'Yeni quiz' }, detectedAt: NOW, nextAttempt: NOW };
  queueDeadlineReminders(state, sites, NOW);
  assert.deepEqual(reminders(state).map((change) => change.item.title), ['Ödev · 24 saatten az kaldı: Proje']);
  // "Yeni" bildirimi gitmiş olsa da 3 saat kala hatırlatma gelir.
  assert.equal(queueDeadlineReminders(state, sites, NOW + 9.5 * HOUR), 2);
  const off = stateWith({ sanal: [{ id: 'a', kind: 'assignment', title: 'X', dueAt: NOW + HOUR }] });
  off.reminders = false;
  assert.equal(queueDeadlineReminders(off, off.sites, NOW), 0);
});

test('reminder e-mails read as reminders and old reminder keys are pruned', () => {
  const state = stateWith({ sanal: [{ id: 'a1', kind: 'assignment', title: 'Rapor', dueAt: NOW + 2 * HOUR }] });
  state.notices['reminder/old/x/1/24'] = NOW - 40 * 86400000;
  queueDeadlineReminders(state, state.sites, NOW);
  assert.equal(state.notices['reminder/old/x/1/24'], undefined);
  const mail = digest('Sistem', reminders(state), (ms) => new Date(ms).toISOString());
  assert.match(mail.body, /^Hatırlatma: Ödev · 3 saatten az kaldı: Rapor/);
  assert.match(mail.body, /Son tarih: /);
});

test('deadlines keep the daily-summary ordering and duplicate filtering', () => {
  const state = stateWith({ sanal: [
    { id: 'e', kind: 'event', title: 'Proje is due', course: 'C', dueAt: NOW + HOUR },
    { id: 'a', kind: 'assignment', title: 'Proje', course: 'C', dueAt: NOW + HOUR },
    { id: 'b', kind: 'exam', title: 'Vize', course: 'C', dueAt: NOW + 2 * HOUR },
  ] });
  assert.deepEqual(deadlines(state, state.sites, NOW, NOW + 3 * HOUR).map(({ item }) => item.id), ['a', 'b']);
});

const secret = btoa('k'.repeat(32));
test('calendar tokens are signed, tamper-evident and compared in full', async () => {
  const token = await issueCalendarToken(secret);
  assert.ok(CALENDAR_PATH.test(`/calendar/${token}.ics`));
  assert.equal(await verifyCalendarToken(token, secret), true);
  assert.equal(await verifyCalendarToken(token, btoa('x'.repeat(32))), false);
  const tampered = (token[0] === 'A' ? 'B' : 'A') + token.slice(1);
  assert.equal(await verifyCalendarToken(tampered, secret), false);
  assert.equal(await verifyCalendarToken('kısa', secret), false);
  assert.equal(matchesCalendarToken(token, token), true);
  assert.equal(matchesCalendarToken(tampered, token), false);
  assert.equal(matchesCalendarToken(token, undefined), false);
});

test('calendar feed: valid iCalendar, escaped and folded, only due items of active sites in range', () => {
  const sites = [{ id: 'sanal', name: 'Sanal Öğrenme' }, { id: 'ubys', name: 'ÜBYS', paused: true }];
  const state = stateWith({
    sanal: [
      { id: 'a', kind: 'assignment', title: 'Rapor; ağlar, bölüm 2 — ' + 'çok uzun başlık '.repeat(8), course: 'Ağlar', dueAt: NOW + 2 * 86400000, url: 'https://sanalogrenme.bartin.edu.tr/mod/assign/view.php?id=7' },
      { id: 'x', kind: 'exam', title: 'Vize', course: 'Ağlar', dueAt: NOW + 5 * 86400000, url: 'javascript:alert(1)' },
      { id: 'old', kind: 'assignment', title: 'Eski', dueAt: NOW - 40 * 86400000 },
      { id: 'n', kind: 'announcement', title: 'Duyuru', dueAt: NOW + 86400000 },
    ],
    ubys: [{ id: 'u', kind: 'assignment', title: 'Duraklatılan site', dueAt: NOW + 86400000 }],
  }, sites);
  const ics = buildCalendar(state, NOW);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.match(ics, /X-WR-CALNAME:Kadran\r\n/);
  assert.ok(ics.includes('PRODID:-//UniTakip//Son tarihler//TR\r\n'));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 3);
  assert.doesNotMatch(ics, /Eski|Duyuru|Duraklatılan|javascript/);
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /SUMMARY:Son teslim · Rapor\\; ağlar\\, bölüm 2/);
  assert.match(unfolded, /DTSTART:20261203T083000Z\r\nDTEND:20261203T090000Z/);
  assert.match(unfolded, /SUMMARY:Sınav · Vize\r\n/);
  assert.match(unfolded, /DTSTART:20261206T090000Z\r\nDTEND:20261206T100000Z/);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261122\r\nDTEND;VALUE=DATE:20261206\r\nSUMMARY:Çalışmaya başla · Vize/);
  assert.match(unfolded, /URL:https:\/\/sanalogrenme\.bartin\.edu\.tr\/mod\/assign\/view\.php\?id=7/);
  assert.match(unfolded, /UID:[0-9a-f]{32}@unitakip/);
});

test('calendar feed: study events span the two weeks before an exam and remain visible while in progress', () => {
  const DAY = 86400000;
  const period = { id: 'final', kind: 'exam', allDay: true, title: 'Final dönemi · Güz', dueAt: Date.parse('2027-01-08T21:00:00Z'), endAt: Date.parse('2027-01-18T21:00:00Z') };
  const state = stateWith({
    sanal: [
      { id: 'v', kind: 'exam', title: 'Vize', course: 'Ağlar', dueAt: NOW + 20 * DAY },
      { id: 'soon', kind: 'exam', title: 'Yakın sınav', course: 'Web', dueAt: NOW + 5 * DAY },
      { id: 'q', kind: 'quiz', title: 'Kısa sınav', dueAt: NOW + 20 * DAY },
    ],
  });
  state.examCalendar = { annual: { items: [period] } };
  state.sites.push({ id: 'ubys', base_url: 'https://ubys.bartin.edu.tr/' });
  let unfolded = buildCalendar(state, NOW).replace(/\r\n /g, '');
  const study = unfolded.split('BEGIN:VEVENT').filter((event) => event.includes('Çalışmaya başla'));
  assert.equal(study.length, 3, 'Vize, yakın sınav ve final dönemi');
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261207\r\nDTEND;VALUE=DATE:20261221\r\nSUMMARY:Çalışmaya başla · Vize/);
  assert.match(unfolded, /DESCRIPTION:Vize \(Ağlar\): 21 Aralık Pazartesi · 12:00\. 2 hafta kaldı\\; bugün bir çalışma planı çıkar\./);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261226\r\nDTEND;VALUE=DATE:20270109\r\nSUMMARY:Çalışmaya başla · Final dönemi · Güz/);
  assert.match(unfolded, /DTSTART;VALUE=DATE:20261122\r\nDTEND;VALUE=DATE:20261206\r\nSUMMARY:Çalışmaya başla · Yakın sınav/);
  const duringStudy = buildCalendar(state, NOW + 35 * DAY).replace(/\r\n /g, '');
  assert.match(duringStudy, /DTSTART;VALUE=DATE:20261226\r\nDTEND;VALUE=DATE:20270109\r\nSUMMARY:Çalışmaya başla · Final dönemi · Güz/);
  assert.doesNotMatch(duringStudy, /SUMMARY:Çalışmaya başla · Yakın sınav/);
  const afterStudy = buildCalendar(state, period.dueAt).replace(/\r\n /g, '');
  assert.doesNotMatch(afterStudy, /SUMMARY:Çalışmaya başla · Final dönemi/);
  assert.match(unfolded, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:PT9H/);
  assert.doesNotMatch(unfolded, /Çalışmaya başla · Kısa sınav/);
  for (const line of buildCalendar(state, NOW).split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  // Final programı yayımlanınca dönem için ayrı gün eklenmez; derse özel sınav kendi gününü alır.
  state.platforms.sanal.items.f = { scope: 's', fingerprint: 'f', item: { scope: 's', body: '', url: '', id: 'f', kind: 'exam', title: 'Final · Ağlar', dueAt: period.dueAt + 2 * DAY + 9 * HOUR } };
  unfolded = buildCalendar(state, NOW).replace(/\r\n /g, '');
  assert.doesNotMatch(unfolded, /Çalışmaya başla · Final dönemi/);
  assert.match(unfolded, /SUMMARY:Çalışmaya başla · Final · Ağlar/);
});

test('panel settings toggle reminders without touching the interval; dashboard shows calendar only when enabled', async () => {
  const state = emptyState(); state.intervalMinutes = 30;
  const store = { save: async () => {} }, storage = { setAlarm: async () => {}, deleteAlarm: async () => {} };
  await panelAction('settings', { reminders: false }, state, store, storage, NOW);
  assert.equal(state.reminders, false); assert.equal(state.intervalMinutes, 30);
  await assert.rejects(panelAction('settings', { reminders: 'evet' }, state, store, storage, NOW), (e) => e.code === 'config');
  await assert.rejects(panelAction('settings', {}, state, store, storage, NOW), (e) => e.code === 'config');
  const config = { to: 'student@example.com', platforms: {} };
  assert.equal(dashboard(config, state).reminders, false);
  assert.equal(dashboard(config, state).calendar, null);
  state.calendar = { token: 'a'.repeat(43) + '.' + 'b'.repeat(43), createdAt: NOW };
  assert.equal(dashboard(config, state).calendar.path, `/calendar/${state.calendar.token}.ics`);
});

test('native Worker: calendar link and liveness endpoint end to end', async () => {
  const fakeConfig = { to: 'student@example.com', smtp: { username: 'student@gmail.com', password: 'abcdefghijklmnop' }, platforms: {} };
  const bindings = { CONFIG_JSON: JSON.stringify(fakeConfig), STATE_KEY: secret, ADMIN_TOKEN: 'test-token-'.repeat(5), LIVE_ENABLED: 'true' };
  const script = (await build({ stdin: { contents: `
    import worker, { Monitor } from './src/worker.js';
    import { Store } from './src/store.js';
    import { issueSession } from './src/panel-auth.js';
    export default worker;
    export class TestMonitor extends Monitor {
      async fetch(request) {
        const route = new URL(request.url).pathname;
        if (route === '/test-seed') {
          const store = new Store(this.ctx.storage, this.env.STATE_KEY), state = await store.load();
          state.sites = [{ id: 'sanal', name: 'Sanal' }];
          state.platforms.sanal = { items: { a: { scope: 's', item: { id: 'a', scope: 's', kind: 'assignment', title: 'Rapor', dueAt: Date.now() + 86400000 } } }, scopes: {}, guards: {} };
          await store.save(state);
          return Response.json({ cookie: await issueSession(this.env.STATE_KEY) });
        }
        if (route === '/test-liveness') { await this.ctx.storage.put('liveness', { at: Date.now(), armed: true, lastTick: Date.now(), oldestPendingAt: null }); return new Response('ok'); }
        return super.fetch(request);
      }
    }
  `, resolveDir: path.resolve('.'), sourcefile: 'calendar-test.js' }, bundle: true, write: false, format: 'esm', platform: 'browser', external: ['cloudflare:*'] })).outputFiles[0].text;
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script, compatibilityDate: '2026-11-01', bindings,
    durableObjects: { MONITOR: { className: 'TestMonitor', useSQLite: true } } }));
  try {
    const ns = await mf.getDurableObjectNamespace('MONITOR'), stub = ns.get(ns.idFromName('personal-monitor-v1'));
    // Henüz kontrol yokken canlılık ucu başarısızdır; yanıt kişisel veri içermez.
    const none = await mf.dispatchFetch('https://test/health/live');
    assert.equal(none.status, 503); assert.deepEqual(await none.json(), { ok: false, reason: 'no_check' });
    await stub.fetch('https://test/test-liveness');
    const live = await mf.dispatchFetch('https://test/health/live');
    assert.equal(live.status, 200); assert.equal((await live.json()).ok, true);
    assert.equal((await mf.dispatchFetch('https://test/health/live', { method: 'POST' })).status, 405);

    const { cookie } = await (await stub.fetch('https://test/test-seed')).json();
    const user = { Cookie: `__Host-unitakip=${cookie}`, Origin: 'https://test', 'Content-Type': 'application/json' };
    // Bağlantı açılmadan imzalı ama kayıtlı olmayan bağlantı da 404'tür.
    const unregistered = await issueCalendarToken(secret);
    assert.equal((await mf.dispatchFetch(`https://test/calendar/${unregistered}.ics`)).status, 404);
    assert.equal((await mf.dispatchFetch('https://test/api/calendar', { method: 'POST', headers: { ...user, Origin: 'https://evil.example' }, body: '{"action":"enable"}' })).status, 403);
    const enabled = await (await mf.dispatchFetch('https://test/api/calendar', { method: 'POST', headers: user, body: '{"action":"enable"}' })).json();
    const feed = await mf.dispatchFetch(`https://test${enabled.calendar.path}`);
    assert.equal(feed.status, 200);
    assert.match(feed.headers.get('content-type'), /^text\/calendar/);
    assert.match(await feed.text(), /SUMMARY:Son teslim · Rapor/);
    const split = view => 'https://test' + enabled.calendar.path.replace(/\.ics$/, '.' + view + '.ics');
    const dates = await (await mf.dispatchFetch(split('dates'))).text();
    assert.match(dates, /X-WR-CALNAME:Kadran · Sınav ve teslim/);
    assert.match(dates, /SUMMARY:Son teslim · Rapor/);
    const study = await (await mf.dispatchFetch(split('study'))).text();
    assert.match(study, /X-WR-CALNAME:Kadran · Çalışma/);
    assert.doesNotMatch(study, /Rapor/);
    // Yenilenen bağlantıda eskisi hemen geçersizdir; kapatınca yenisi de.
    const rotated = await (await mf.dispatchFetch('https://test/api/calendar', { method: 'POST', headers: user, body: '{"action":"rotate"}' })).json();
    assert.notEqual(rotated.calendar.path, enabled.calendar.path);
    assert.equal((await mf.dispatchFetch(split('study'))).status, 404);
    assert.equal((await mf.dispatchFetch(split('dates'))).status, 404);
    assert.equal((await mf.dispatchFetch(`https://test${enabled.calendar.path}`)).status, 404);
    assert.equal((await mf.dispatchFetch(`https://test${rotated.calendar.path}`)).status, 200);
    await mf.dispatchFetch('https://test/api/calendar', { method: 'POST', headers: user, body: '{"action":"disable"}' });
    assert.equal((await mf.dispatchFetch(`https://test${rotated.calendar.path}`)).status, 404);
    // Bozuk imza Durable Object'e ulaşmadan reddedilir.
    const forged = rotated.calendar.path.replace(/\.([A-Za-z0-9_-]{43})\.ics$/, (_, s) => `.${s[0] === 'A' ? 'B' : 'A'}${s.slice(1)}.ics`);
    assert.equal((await mf.dispatchFetch(`https://test${forged}`)).status, 404);
    assert.equal((await mf.dispatchFetch('https://test/api/calendar', { method: 'POST', headers: { Origin: 'https://test' }, body: '{"action":"enable"}' })).status, 401);
  } finally { await mf.dispose(); }
});

test('published academic periods are all-day ranges and trigger one-week and one-day reminders', async () => {
  const { academicPeriods, departmentExams } = await import('../src/exam-calendar.js');
  const text = '2027 - 2028 ÖĞRETİM YILI AKADEMİK TAKVİMİ\n' +
    'Ara Sınavlar (Vizeler) 06 - 14 Kasım 2027 01 - 09 Nisan 2028\n' +
    'Dönem Sonu Sınavları (Finaller) 08 - 17 Ocak 2028 10 - 18 Haziran 2028';
  const items = academicPeriods(text, 'https://cdn.bartin.edu.tr/oidb/takvim.pdf');
  assert.equal(items.length, 4);
  assert.deepEqual(academicPeriods(text.replace(' 10 - 18 Haziran 2028', '\nBütünlemeler 20 - 25 Haziran 2028'), ''), []);
  const state = emptyState();
  state.sites = [{ id: 'ubys', base_url: 'https://ubys.bartin.edu.tr/' }];
  state.examCalendar = { annual: { items } };
  const final = items.find(item => item.title === 'Final dönemi · Güz');
  const week = final.dueAt - 7 * 86400000;
  assert.equal(queueDeadlineReminders(state, state.sites, week), 1);
  assert.equal(queueDeadlineReminders(state, state.sites, week + HOUR), 0);
  assert.equal(queueDeadlineReminders(state, state.sites, final.dueAt - 24 * HOUR), 1);
  assert.match(buildCalendar(state, week), /DTSTART;VALUE=DATE:20280108\r\nDTEND;VALUE=DATE:20280118/);
  const exact = departmentExams('<main><div>08.01.2028 — Cumartesi</div><div><div>Saat 09:30-10:30</div><div>Ders Kodu ve Adı BTS305 İşletim Sistemleri</div><div>Derslik A01</div></div></main>',
    'https://btbs.bartin.edu.tr/duyurular/final.html', 'Final Sınav Programı');
  assert.equal(exact[0].title, 'Final · BTS305 İşletim Sistemleri');
  assert.equal(new Date(exact[0].dueAt).toISOString(), '2028-01-08T06:30:00.000Z');
});

test('BTBS grid binds the hour and room to the correct day and skips an ambiguous cell', async () => {
  const { readBtbsGrid } = await import('../src/btbs-pdf.js');
  const make = (str, x, y, width = 12, vertical = false) => ({
    str, width, transform: vertical ? [0, 5, -5, 0, x, y] : [5, 0, 0, 5, x, y],
  });
  const headers = [make('SAAT', 74, 757), make('Derslik', 164, 757), make('Derslik', 346, 757)];
  const right = [make('BTS305 İşletim Sistemleri', 278, 253, 68), make('103-115', 345, 251, 15)];
  const left = [make('BTS201 İktisat', 103, 253, 36), make('B05', 163, 251, 10)];
  const dates = [make('08.01.2026', 62, 305, 17, true), make('09.01.2026', 62, 170, 17, true)];
  const hours = [make('16.00-17.00', 70, 251, 18), make('09.00-10.00', 70, 225, 18)];
  const boxes = [[51, 243, 66, 384], [51, 108, 66, 235], [66, 243, 92, 262], [66, 217, 92, 236]];
  const rows = readBtbsGrid([...headers, ...dates, ...hours, ...right, ...left], boxes);
  assert.deepEqual(rows, [
    { code: 'BTS305', date: [8, 1, 2026], time: [16, 0, 17, 0], room: '103-115' },
    { code: 'BTS201', date: [8, 1, 2026], time: [16, 0, 17, 0], room: 'B05' },
  ]);
  assert.deepEqual(readBtbsGrid([...headers, ...hours, ...right], boxes), []);
  assert.deepEqual(readBtbsGrid([...headers, ...dates, ...hours, ...right, make('106', 345, 249)], boxes), []);
});

test('calendar matches enrolled finals and only includes selected retakes across schedule revisions', async () => {
  const { retakeChoices } = await import('../src/exam-calendar.js');
  const sites = [{ id: 'btbs', name: 'BTBS', type: 'webpages', base_url: 'https://btbs.bartin.edu.tr/' }];
  const state = stateWith({}, sites);
  state.platforms.ubys = { examCourses: [
    { code: 'BTS 305', name: 'İşletim Sistemleri', semester: 'Güz', year: '2026' },
    { code: 'BTS402', name: 'Farklı dönem', semester: 'Bahar', year: '2027' },
  ] };
  const item = { id: 'bts305', code: 'BTS305', dueAt: NOW + HOUR, endAt: NOW + 2 * HOUR, location: 'A103' };
  const other = { ...item, id: 'bts402', code: 'BTS402' };
  const final = { key: '2026/Güz/Final', year: '2026', term: 'Güz', kind: 'Final', items: [item, other] };
  const retake = { ...final, key: '2026/Güz/Bütünleme', kind: 'Bütünleme', items: [{ ...item, id: 'r305' }, other] };
  state.examCalendar = { programs: { [final.key]: final, [retake.key]: retake } };

  assert.deepEqual(deadlines(state, sites, NOW, NOW + 3 * HOUR).map(({ item: exam }) => exam.title), ['Final · İşletim Sistemleri']);
  assert.deepEqual(retakeChoices(state, sites, NOW)[0].items.map(exam => exam.code), ['BTS305']);
  const store = { save: async () => {} };
  await assert.rejects(panelAction('exam-selection', { key: retake.key, codes: ['BTS402'] }, state, store, {}, NOW));
  await panelAction('exam-selection', { key: retake.key, codes: ['BTS305'] }, state, store, {}, NOW);
  assert.match(buildCalendar(state, NOW), /Bütünleme · İşletim Sistemleri/);
  assert.match(buildCalendar(state, NOW), /LOCATION:A103/);
  retake.items[0].dueAt += HOUR;
  retake.items[0].endAt += HOUR;
  retake.items[0].location = 'B06';
  assert.match(buildCalendar(state, NOW), /LOCATION:B06/);
  await panelAction('exam-selection', { key: retake.key, codes: [] }, state, store, {}, NOW);
  assert.doesNotMatch(buildCalendar(state, NOW), /Bütünleme|LOCATION:B06/);
  assert.equal(retakeChoices(state, sites, NOW)[0].answered, true);
});

test('final publication has its own mail and revisions show only changed slots for enrolled courses', async () => {
  const { queueExamNotifications } = await import('../src/exam-calendar.js');
  const { flushQueue } = await import('../src/core.js');
  const sites = [{ id: 'btbs', name: 'BTBS', base_url: 'https://btbs.bartin.edu.tr/' }];
  const state = stateWith({}, sites);
  state.panelURL = 'https://panel.example.org/';
  state.platforms.ubys = { examCourses: [{ code: 'BTS305', name: 'İşletim Sistemleri', semester: 'Güz', year: '2026' }] };
  const pub = 'https://btbs.bartin.edu.tr/duyurular/final-programi.html';
  const title = '2026-2027 Güz Dönemi Lisans Final Sınav Programı';
  const notices = () => Object.values(state.pending).filter(change => change.noticeKey?.startsWith('final-mail/'));
  const sent = [];
  const send = now => flushQueue(state, { save: async () => {}, quota: () => 1,
    send: async (name, group) => { sent.push(digest(name, group, String)); } }, now);

  // The announcement can arrive before the PDF is parsed. It still prompts exactly one mail.
  state.pending.announcement = { id: 'announcement', platform: 'btbs', type: 'new',
    item: { title, kind: 'announcement', url: pub }, detectedAt: NOW, nextAttempt: NOW };
  queueExamNotifications(state, NOW);
  assert.equal(state.pending.announcement, undefined);
  assert.equal(notices().length, 1);
  await send(NOW);
  assert.equal(sent[0].subject, '[Kadran] Final programı açıklandı');
  assert.ok(sent[0].body.includes('Takvim: https://panel.example.org/#/duyurular/sinav'));

  const dueAt = Date.parse('2027-01-09T09:00:00+03:00');
  const own = { code: 'BTS305', dueAt, endAt: dueAt + HOUR, location: '103' };
  const other = { ...own, code: 'BTS101', location: '115' };
  const program = { key: '2026/Güz/Final', kind: 'Final', year: '2026', term: 'Güz', url: pub, items: [own, other] };
  state.examCalendar.programs = { [program.key]: program };
  queueExamNotifications(state, NOW + 1);
  other.location = '116';
  queueExamNotifications(state, NOW + 2);
  assert.equal(notices().length, 0);

  own.dueAt += 24 * HOUR;
  own.endAt += 24 * HOUR;
  queueExamNotifications(state, NOW + 3);
  own.dueAt += 2 * HOUR;
  own.endAt += 2 * HOUR;
  own.location = '106';
  queueExamNotifications(state, NOW + 4);
  assert.equal(notices().length, 1);
  await send(NOW + 4);
  assert.equal(sent[1].subject, '[Kadran] Final programın güncellendi');
  assert.ok(sent[1].body.includes('Takvim: https://panel.example.org/#/duyurular/sinav'));
  assert.match(sent[1].body, /İşletim Sistemleri: Gün 9 Ocak → 10 Ocak · Saat 09:00–10:00 → 11:00–12:00 · Derslik 103 → 106/);
  assert.doesNotMatch(sent[1].body, /BTS101|115|116/);
  queueExamNotifications(state, NOW + 5);
  assert.deepEqual(notices(), []);

  own.location = '116';
  queueExamNotifications(state, NOW + 6);
  assert.match(notices()[0].item.body, /Derslik 106 → 116/);
  assert.doesNotMatch(notices()[0].item.body, /Gün |Saat /);
  own.location = '106';
  queueExamNotifications(state, NOW + 7);
  assert.deepEqual(notices(), []);
});

test('retake revision mail follows the saved selection and removal cancels the queued alert', async () => {
  const { queueExamNotifications, retakeDemoNotice } = await import('../src/exam-calendar.js');
  const { flushQueue } = await import('../src/core.js');
  const state = stateWith({}, [{ id: 'btbs', name: 'BTBS', base_url: 'https://btbs.bartin.edu.tr/' }]);
  state.panelURL = 'https://panel.example.org/';
  state.platforms.ubys = { examCourses: [
    { code: 'BTS305', name: 'İşletim Sistemleri', semester: 'Güz', year: '2026' },
    { code: 'BTS307', name: 'Bilgisayar Ağları', semester: 'Güz', year: '2026' },
  ] };
  const dueAt = Date.parse('2027-01-21T09:00:00+03:00');
  const chosen = { code: 'BTS305', dueAt, endAt: dueAt + HOUR, location: '103' };
  const skipped = { ...chosen, code: 'BTS307', location: '110' };
  const key = '2026/Güz/Bütünleme', url = 'https://btbs.bartin.edu.tr/duyurular/butunleme.html';
  state.examCalendar = { programs: { [key]: { key, year: '2026', term: 'Güz', kind: 'Bütünleme', url, items: [chosen, skipped] } } };
  const notices = () => Object.values(state.pending).filter(change => change.noticeKey?.startsWith('retake-mail/'));
  const store = { save: async () => {} };
  queueExamNotifications(state, NOW);
  assert.deepEqual(notices(), []);

  await panelAction('exam-selection', { key, codes: [chosen.code] }, state, store, {}, NOW);
  assert.deepEqual(notices(), []);
  skipped.location = 'B05';
  queueExamNotifications(state, NOW + 1);
  assert.deepEqual(notices(), []);
  chosen.location = '106';
  queueExamNotifications(state, NOW + 2);
  assert.equal(notices().length, 1);

  // A second revision before delivery keeps the original selected slot and only the latest new one.
  chosen.location = 'B06';
  queueExamNotifications(state, NOW + 3);
  let mail;
  await flushQueue(state, { save: store.save, quota: () => 1,
    send: async (name, group) => { mail = digest(name, group, String); } }, NOW + 3);
  assert.equal(mail.subject, '[Kadran] Bütünleme programın güncellendi');
  assert.ok(mail.body.includes('Takvim: https://panel.example.org/#/duyurular/sinav'));
  assert.match(mail.body, /^• İşletim Sistemleri: Derslik 103 → B06\n/);
  assert.doesNotMatch(mail.body, /Saat|Gün |Bilgisayar Ağları|106/);
  queueExamNotifications(state, NOW + 4);
  assert.deepEqual(notices(), []);
  chosen.location = 'B07';
  queueExamNotifications(state, NOW + 5);
  assert.equal(notices().length, 1);
  await panelAction('exam-selection', { key, codes: [] }, state, store, {}, NOW + 5);
  assert.deepEqual(notices(), []);
  queueExamNotifications(state, NOW + 6);
  assert.deepEqual(notices(), []);

  const demo = digest('Sistem', [retakeDemoNotice()], String);
  assert.match(demo.subject, /^\[Kadran\] DEMO/);
  assert.match(demo.body, /Saat 09:00–10:00 → 11:00–12:00 · Derslik 103 → 106/);
});

test('assignment status: marked on the panel, shown in the dashboard, and done assignments are not reminded', async () => {
  const sites = [{ id: 'sanal', name: 'Sanal Öğrenme', base_url: 'https://sanalogrenme.bartin.edu.tr/', type: 'moodle' }];
  const state = stateWith({ sanal: [
    { id: 'a1', kind: 'assignment', title: 'Rapor', course: 'Ağlar', dueAt: NOW + 20 * HOUR },
    { id: 'q1', kind: 'quiz', title: 'Quiz', course: 'Ağlar', dueAt: NOW + 20 * HOUR },
  ] }, sites);
  const store = { save: async () => {} }, db = {};
  assert.equal(queueDeadlineReminders(state, state.sites, NOW), 2);
  // Yalnızca bilinen ödevler işaretlenebilir: quiz, uydurma kimlik ve geçersiz değer reddedilir.
  for (const payload of [{ id: 'sanal/q1', done: true }, { id: 'sanal/yok', done: true }, { id: 'sanal/a1', done: 'evet' }, { done: true }])
    await assert.rejects(panelAction('assignment-status', payload, state, store, db, NOW), (e) => e.code === 'config');
  await panelAction('assignment-status', { id: 'sanal/a1', done: true }, state, store, db, NOW + 1);
  assert.deepEqual(state.assignmentStatus, { 'sanal/a1': { done: true, at: NOW + 1 } });
  // Bekleyen ödev hatırlatması hemen düşer; quiz hatırlatması kalır.
  assert.deepEqual(reminders(state).map((change) => change.item.title), ['Quiz · 24 saatten az kaldı: Quiz']);
  assert.equal(queueDeadlineReminders(state, state.sites, NOW + 18 * HOUR), 1);
  assert.match(reminders(state).at(-1).item.title, /^Quiz · 3 saatten/);
  const config = { platforms: { sanal: { token: 't' } } };
  const task = (data) => data.tasks.find((entry) => entry.id === 'sanal/a1');
  assert.equal(task(dashboard(config, state)).done, true);
  // "Yapılmadı" işareti saklanır ve hatırlatmayı engellemez; null işareti kaldırır.
  await panelAction('assignment-status', { id: 'sanal/a1', done: false }, state, store, db, NOW + 2);
  assert.equal(task(dashboard(config, state)).done, false);
  assert.equal(queueDeadlineReminders(state, state.sites, NOW + 18 * HOUR), 1);
  await panelAction('assignment-status', { id: 'sanal/a1', done: null }, state, store, db, NOW + 3);
  assert.equal(task(dashboard(config, state)).done, undefined);
  assert.deepEqual(state.assignmentStatus, {});
});

test('daily summary leaves assignments marked done out of the upcoming deadlines', () => {
  const evening = Date.parse('2026-12-01T19:00:00Z');
  const state = stateWith({ sanal: [
    { id: 'a1', kind: 'assignment', title: 'Yapılan Rapor', course: 'Ağlar', dueAt: evening + 2 * HOUR },
    { id: 'a2', kind: 'assignment', title: 'Bekleyen Rapor', course: 'Ağlar', dueAt: evening + 3 * HOUR },
  ] });
  state.assignmentStatus = { 'sanal/a1': { done: true, at: evening }, 'sanal/a2': { done: false, at: evening } };
  state.activity = [{ platform: 'sanal', type: 'new', category: 'assignment', title: 'Yeni ödev', sentAt: evening - HOUR }];
  queueStatusReport(state, { platforms: {} }, evening);
  const summary = Object.values(state.pending).find((change) => change.noticeKey?.startsWith('status/daily/'));
  assert.ok(summary, 'daily summary queued');
  assert.match(summary.item.body, /Bekleyen Rapor/);
  assert.doesNotMatch(summary.item.body, /Yapılan Rapor/);
});

test('a failed reminder retry keeps current room information and yields to the next stage', () => {
  const state = stateWith({ sanal: [{ id: '1', kind: 'exam', title: 'Final', location: 'A101', dueAt: NOW + 12 * HOUR }] });
  queueDeadlineReminders(state, state.sites, NOW);
  const [first] = reminders(state);
  first.attempts = 2;
  first.nextAttempt = NOW + HOUR;
  state.platforms.sanal.items['1'].item.location = 'B202';
  assert.equal(queueDeadlineReminders(state, state.sites, NOW + 1000), 0);
  assert.equal(reminders(state)[0].nextAttempt, NOW + HOUR);
  assert.equal(reminders(state)[0].attempts, 2);
  assert.match(reminders(state)[0].item.body, /B202/);
  queueDeadlineReminders(state, state.sites, NOW + 10 * HOUR);
  assert.equal(reminders(state).length, 1);
  assert.match(reminders(state)[0].item.title, /3 saat/);
});

test('an announcement at one site does not suppress a reminder at another site with the same record id', () => {
  const item = { id: 'assignment/42', kind: 'assignment', title: 'Ödev', dueAt: NOW + 12 * HOUR };
  const state = stateWith({ a: [item], b: [item] }, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]);
  state.pending.n = { id: 'n', platform: 'a', type: 'new', item, detectedAt: NOW, nextAttempt: NOW };
  assert.equal(queueDeadlineReminders(state, state.sites, NOW), 1);
  assert.equal(reminders(state)[0].item.course, 'B');
});
