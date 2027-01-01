import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, flushQueue, mergeSnapshot, parseUbysCalendar, parseUbysCalendarExams, webSnapshot } from '../src/core.js';
import { deadlines } from '../src/health.js';
import { queueConflictWarnings, scheduleConflicts } from '../src/conflicts.js';

const now = Date.parse('2027-01-01T06:00:00+03:00'), minute = 60000;
const at = n => now + n * minute;
const row = (kind, title, start, end) => ({ id: title, title, kind, dueAt: at(start), ...(end ? { endAt: at(end) } : {}) });
function setup(...items) {
  const state = emptyState();
  state.sites = [{ id: 'school', name: 'Okul' }];
  state.platforms.school = { items: Object.fromEntries(items.map(item => [item.id, { item }])) };
  return state;
}
const send = (state, fail = false) => flushQueue(state, {
  save: async () => {}, quota: () => 1, send: async () => { if (fail) throw Error('retry'); },
}, now);
const pending = state => Object.values(state.pending);
const calendar = Events => `<script>_eventData = JSON.parse(Base64.decode("${Buffer.from(JSON.stringify({ Events })).toString('base64')}"));</script>`;

test('ÜBYS lesson intervals come from the existing calendar and never appear as tracked exams', async () => {
  const lesson = { EventType: 19702, Title: 'Veri Yapıları', StartDate: '2027-01-01T08:00:00', EndDate: '2027-01-01T09:00:00' };
  const exam = { EventType: 19705, Title: 'Ağlar', StartDate: '2027-01-01T08:30:00', EndDate: '2027-01-01T10:00:00' };
  const html = calendar([lesson, lesson, exam, { ...lesson, Title: 'Tüm gün', IsAllDay: true },
    { ...lesson, EndDate: '2027-01-01' }, { ...lesson, Title: 'Ters', EndDate: '2027-01-01T07:00:00' },
    { ...lesson, Title: 'Geçmiş', StartDate: '2026-12-25T08:00:00', EndDate: '2026-12-25T09:00:00', IsFrequency: true }]);
  const parsed = parseUbysCalendar(html, now);
  assert.deepEqual(parsed.classSlots, [{ title: lesson.Title, dueAt: at(120), endAt: at(180) }]);
  assert.deepEqual(parseUbysCalendarExams(html), parsed.items);
  assert.equal(parsed.items.length, 1);
  const base = 'https://ubys.bartin.edu.tr';
  const page = { id: 'grades', url: base + '/AIS/Student/Class/Index?sapid=example', kind: 'grade', content_selector: '#Guz2026table' };
  const list = '<table id="Guz2026table"><tr><td><a href="/AIS/Student/Class/ClassDetail?classId=example" data-class-id="example">D001</a></td><td>Örnek Ders</td></tr></table>';
  const detail = '<ul class="course-details"><li class="y2026"><div class="semester">Güz</div>' +
    '<table><thead><tr><th>Sınav Adı</th><th>Sınav Notu</th></tr></thead><tbody><tr><td>Vize</td><td>81</td></tr></tbody></table></li></ul>';
  const requests = [];
  const scan = await webSnapshot({ base_url: base, pages: [page], features: { assignments: false } }, {
    clock: () => now, deadline: now + 100000,
    request: async url => {
      requests.push(url);
      return { url, text: url === page.url ? list : url.endsWith('/Calender/Index') ? html : detail };
    },
  });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(requests, [page.url, base + '/AIS/Student/Class/ClassDetail?classId=example', base + '/AIS/Student/Calender/Index']);
  assert.deepEqual(scan.classSlots, parsed.classSlots);
  const state = emptyState();
  state.sites = [{ id: 'ubys', name: 'ÜBYS' }];
  mergeSnapshot(state, 'ubys', scan, now);
  const shortRound = [];
  const followup = await webSnapshot({ base_url: base, pages: [page], features: { assignments: false } }, {
    clock: () => now + 600000, deadline: now + 900000,
    request: async url => {
      shortRound.push(url);
      return { url, text: url === page.url ? list : detail };
    },
  }, null, {}, state.platforms.ubys);
  assert.deepEqual(shortRound, requests.slice(0, 2));
  assert.equal(followup.classSlots, undefined);
  assert.equal(Object.values(state.platforms.ubys.items).filter(row => row.item.kind === 'exam').length, 1);
  const [pair] = scheduleConflicts(state, now);
  assert.deepEqual([pair.a.label, pair.b.label], ['Ders', 'Sınav']);
  mergeSnapshot(state, 'ubys', { items: [], complete: [], errors: [] }, now);
  assert.equal(scheduleConflicts(state, now).length, 1, 'deferred read preserves the last timetable');
  mergeSnapshot(state, 'ubys', { items: [], complete: [], errors: [], classSlots: [] }, now);
  assert.deepEqual(scheduleConflicts(state, now), []);
  assert.deepEqual(pending(state), []);
});

test('only exact personal overlaps qualify, with no guessed duration, adjacency or all-day claims', () => {
  const state = setup(row('exam', 'Fizik', 20, 50), row('exam', 'Kimya', 50, 101), row('exam', 'Dil', 110),
    row('assignment', 'Rapor', 112), { ...row('exam', 'Final dönemi', 45, 140), allDay: true },
    row('event', 'Final dönemi başlıyor', 45, 55), row('exam', 'Bitti', -50, 30),
    row('exam', 'Gelecek dönem', 11000), row('assignment', 'Gelecekteki ödev', 11000),
    { ...row('assignment', 'Yapıldı', 25), done: true }, { ...row('exam', 'İptal', 30), cancelled: true },
    { ...row('assignment', 'Metin', 25), dueFromText: true }, { ...row('exam', 'Gizlendi', 30), dismissed: true });
  assert.deepEqual(scheduleConflicts(state, now), []);
  const items = state.platforms.school.items;
  items.enc = { item: row('exam', 'Elektrik', 49, 60) };
  assert.equal(scheduleConflicts(state, now).length, 2);
  items.enc.missingSince = now;
  assert.deepEqual(scheduleConflicts(state, now), []);
  items.enc = { item: row('exam', 'Elektrik', 110) };
  assert.equal(scheduleConflicts(state, now).length, 1, 'identical starts clash without guessed ends');
  state.sites[0].paused = true;
  assert.deepEqual(scheduleConflicts(state, now), []);
});

test('same exam on two calendars counts once, keeping a confirmed end time and timed quiz closures', () => {
  const state = setup(row('exam', 'Fizik Final Sınavı', 15), row('quiz', 'Kısa sınav', 35));
  const groups = [{ siteId: 'faculty', site: 'Bölüm', items: [{ ...row('exam', 'Final · Fizik', 15, 45), course: 'Fizik' }] }];
  const pairs = scheduleConflicts(state, now, groups);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].b.label, 'Quiz kapanışı');
  assert.equal(pairs[0].a.endAt, at(45));
  assert.equal(queueConflictWarnings(state, now, deadlines(state, state.sites, now, at(60), groups)), 1);
});

test('nearby deadlines are distinct from clashes, visible in the panel without mail', () => {
  const state = setup(row('assignment', 'İlk', 20), row('assignment', 'Son', 50), row('assignment', 'Sonraki', 81));
  const [pair] = scheduleConflicts(state, now);
  assert.equal(pair.close, true);
  assert.equal(queueConflictWarnings(state, now), 0);
  state.platforms.school.items.Son.item.dueAt = at(20);
  assert.equal(scheduleConflicts(state, now)[0].close, false);
  assert.equal(queueConflictWarnings(state, now), 1);
  state.assignmentStatus = { 'school/Son': { done: true } };
  queueConflictWarnings(state, now);
  assert.deepEqual(pending(state), [], 'done clears pending notices');
  assert.deepEqual(scheduleConflicts(state, now), []);
});

test('one durable warning survives retries and never repeats a delivered pair when the list changes', async () => {
  const state = setup(row('exam', 'Sınav A', 60, 120), row('assignment', 'Ödev A', 100),
    row('exam', 'Sınav B', 200, 230), row('assignment', 'Ödev B', 210));
  assert.equal(queueConflictWarnings(state, now), 1);
  assert.equal(pending(state).length, 1);
  assert.match(pending(state)[0].item.body, /07:00–08:00/);
  await send(state, true);
  const retry = pending(state)[0].nextAttempt;
  assert.ok(retry > now);
  state.platforms.school.items['Ödev B'].item.dueAt = at(234);
  assert.equal(queueConflictWarnings(state, now), 0);
  assert.equal(pending(state)[0].nextAttempt, retry);
  assert.doesNotMatch(pending(state)[0].item.body, /Ödev B/);
  await flushQueue(state, { save: async () => {}, quota: () => 1, send: async () => {} }, retry);
  assert.equal(queueConflictWarnings(state, retry), 0);
  state.platforms.school.items['Ödev B'].item.dueAt = at(213);
  assert.equal(queueConflictWarnings(state, retry), 1);
  assert.doesNotMatch(pending(state)[0].item.body, /Ödev A/);
  state.reminders = false;
  assert.equal(queueConflictWarnings(state, retry), 0);
  assert.deepEqual(pending(state), []);
  assert.equal(scheduleConflicts(state, retry).length, 2);
});

test('large releases have a bounded dashboard and one queued digest', () => {
  const state = setup(...Array.from({ length: 200 }, (_, i) => row('assignment', 'Ödev ' + i, 15)));
  const before = JSON.stringify(state);
  assert.equal(scheduleConflicts(state, now).length, 12);
  assert.equal(JSON.stringify(state), before);
  queueConflictWarnings(state, now);
  assert.equal(pending(state).length, 1);
  queueConflictWarnings(state, at(16));
  assert.deepEqual(pending(state), []);
});
