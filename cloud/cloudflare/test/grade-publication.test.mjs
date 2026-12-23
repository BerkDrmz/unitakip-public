import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digest, emptyState, flushQueue, makeItem, mergeSnapshot, webSnapshot } from '../src/core.js';
import { gradeStatus } from '../src/academic.js';

const scope = 'exam-results/term/test';
const date = '15.01.2026 09:30';
const detail = (score, announced = '-', extra = {}) => makeItem(scope, 'midterm', 'grade', 'Vize', {
  course: 'Örnek Ders', fields: { 'Sınav Tipi': 'Ara Sınav', 'Sınav Adı': 'Vize', 'İlan Tarihi': announced,
    'Sınav Notu': score, Mazeret: '-', 'Sınıf Ortalaması': '-', ...extra },
});
const scan = (state, rows, now) => mergeSnapshot(state, 'ubys', {
  items: rows, complete: [scope], errors: [],
}, now, { scoped: true });
const deliver = async (state, now) => {
  const messages = [];
  await flushQueue(state, { quota: () => 10, save: async () => {},
    send: async (platform, changes) => messages.push(digest(platform, changes, String)) }, now);
  return messages;
};

test('ÜBYS saves a newly visible empty exam without emailing, then sends only the dated result', async () => {
  const url = 'https://ubys.bartin.edu.tr/AIS/Student/Class/Index';
  const page = { id: 'term', url, kind: 'grade', content_selector: '#Guz2026table', track_text: false };
  const state = emptyState();
  const update = async (summary, row, now) => {
    const index = '<table id="Guz2026table"><tr><td><a data-class-id="x" href="/AIS/Student/Class/ClassDetail?classId=x">D1</a></td><td>Örnek Ders</td></tr>' +
      '<tr><td><table><tr><td>Vize :</td><td>' + summary + '</td></tr></table></td></tr></table>';
    const fields = (row || detail('-')).fields;
    const html = '<ul class="course-details"><li class="y2026"><div class="semester">Güz</div><table><thead><tr>' +
      Object.keys(fields).map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' +
      (row ? '<tr>' + Object.values(fields).map(v => '<td>' + v + '</td>').join('') + '</tr>' : '') + '</tbody></table></li></ul>';
    const data = await webSnapshot({ pages: [page], features: { assignments: false } },
      { request: async target => ({ url: target, text: target === url ? index : row === null ? '<main>Eksik tablo</main>' : html }) });
    if (row === null) assert.ok(data.errors.some(error => error.scope.startsWith('exam-results/')));
    else assert.deepEqual(data.errors, []);
    return mergeSnapshot(state, 'ubys', data, now);
  };
  await update('Girmedi', undefined, 1000);
  assert.equal(await update('75', null, 1500), 0);
  assert.deepEqual(await deliver(state, 1500), []);
  assert.equal(await update('Girmedi', detail('-'), 2000), 0);
  const saved = Object.values(state.platforms.ubys.items).find(row => row.scope.startsWith('exam-results/'));
  assert.equal(gradeStatus(saved.item.fields), 'pending');
  assert.equal(await update('75', detail('-', date, { 'Sınıf Ortalaması': '64' }), 3000), 0);
  assert.deepEqual(await deliver(state, 3000), []);
  assert.equal(await update('75', detail('75,00', date), 4000), 1);
  const messages = await deliver(state, 4000);
  assert.deepEqual(messages.map(m => m.subject), ['[UniTakip] Vize: 75,00 · Örnek Ders']);
  assert.equal(await update('75', detail('75', date, { 'Sınıf Ortalaması': '65' }), 5000), 0);
  assert.deepEqual(await deliver(state, 5000), []);
});

test('ÜBYS ignores missing scores, invalid dates, grading placeholders and metadata without losing zero or make-up results', async () => {
  const state = emptyState();
  scan(state, [], 1000);
  for (const row of [detail('-', date), detail('', date), detail('Girilmedi', date), detail('GR'),
    detail('0', '-'), detail('81', '31.02.2026'), detail('-', '-', { Mazeret: '0' })]) {
    assert.equal(gradeStatus(row.fields), 'pending');
    assert.equal(scan(state, [row], 2000), 0);
  }
  assert.deepEqual(state.pending, {});
  scan(state, [detail('0', date)], 3000);
  assert.match((await deliver(state, 3000))[0].subject, /Vize: 0/);
  scan(state, [detail('0,00', date, { Mazeret: '88' })], 4000);
  assert.equal((await deliver(state, 4000))[0].subject, '[UniTakip] Mazeret: 88 · Örnek Ders');
  scan(state, [detail('60', date, { Mazeret: '88', 'Sınıf Ortalaması': '70' })], 5000);
  assert.match((await deliver(state, 5000))[0].subject, /Vize: 0,00 → 60/);
});

test('ÜBYS rejects old queued placeholder notifications and course metadata while preserving unrelated mail', async () => {
  const state = emptyState();
  const course = makeItem('term', 'code', 'grade', 'Ders', { fields: {
    'Ders Kodu': 'D1', 'Ders Adı': 'Örnek Ders', 'Geçme Notu': '0', AKTS: '3',
  } });
  mergeSnapshot(state, 'ubys', { items: [], complete: ['term'], errors: [] }, 1000);
  mergeSnapshot(state, 'ubys', { items: [course, makeItem('term', 'hw', 'assignment', 'Proje')], complete: ['term'], errors: [] }, 2000);
  state.pending.legacy = { id: 'legacy', platform: 'ubys', type: 'new', item: detail('-'), detectedAt: 2000, nextAttempt: 2000 };
  const messages = await deliver(state, 3000);
  assert.deepEqual(messages.map(m => m.subject), ['[UniTakip] ubys · 1 değişiklik']);
  assert.deepEqual(state.pending, {});
  assert.equal(state.activity.length, 1);
});

test('temporary empty detail does not reannounce an identical mark, but a correction still arrives', async () => {
  const state = emptyState();
  scan(state, [detail('75', date)], 1000);
  scan(state, [detail('-')], 2000);
  assert.equal(gradeStatus(state.platforms.ubys.items[detail('-').id].item.fields), 'pending');
  scan(state, [detail('75,00', date)], 3000);
  assert.deepEqual(await deliver(state, 3000), []);
  scan(state, [detail('81', date)], 4000);
  assert.match((await deliver(state, 4000))[0].subject, /75,00 → 81/);
});

test('unsent result withdrawn before SMTP retry is not delivered while hidden', async () => {
  const state = emptyState();
  scan(state, [detail('-')], 1000);
  scan(state, [detail('75', date)], 2000);
  assert.equal(Object.keys(state.pending).length, 1);
  scan(state, [detail('-')], 3000);
  assert.deepEqual(await deliver(state, 3000), []);
  scan(state, [detail('75', date)], 4000);
  assert.equal((await deliver(state, 4000)).length, 1);
});

test('a dated GR is a real result, an undated absence is not', async () => {
  const state = emptyState();
  scan(state, [], 1000);
  scan(state, [detail('Girmedi')], 2000);
  assert.deepEqual(await deliver(state, 2000), []);
  scan(state, [detail('GR', date)], 3000);
  assert.match((await deliver(state, 3000))[0].subject, /Vize: GR/);
  scan(state, [detail('Girmedi (GR)', date)], 4000);
  scan(state, [detail('GİRMEDİ', date)], 5000);
  assert.deepEqual(await deliver(state, 5000), []);
});

test('a failed detail read cannot replace a previously linked exam with its unconfirmed overview', async () => {
  const state = emptyState();
  const summary = score => makeItem('term', 'summary', 'grade', 'Vize', {
    course: 'Örnek Ders', fields: { 'Sütun 1': 'Vize :', 'Sütun 2': score },
  });
  const row = { ...detail('-'), summaryId: summary('-').id };
  mergeSnapshot(state, 'ubys', { items: [summary('-'), row], complete: ['term', scope], errors: [] }, 1000);
  state.pending.legacy = { id: 'legacy', platform: 'ubys', type: 'new', item: summary('0'), detectedAt: 1500, nextAttempt: 1500 };
  mergeSnapshot(state, 'ubys', { items: [summary('0')], complete: ['term'], errors: [{ scope, code: 'site' }] }, 2000);
  assert.deepEqual(await deliver(state, 2000), []);
  scan(state, [{ ...detail('72', date), summaryId: row.summaryId }], 3000);
  assert.deepEqual((await deliver(state, 3000)).map(m => m.subject), ['[UniTakip] Vize: 72 · Örnek Ders']);
});

test('a partial read of one score does not reannounce the other or hide a correction', async () => {
  const state = emptyState();
  const marks = (score, makeup) => detail(score, date, { Mazeret: makeup });
  scan(state, [marks('70', '88')], 1000);
  scan(state, [marks('70', '-')], 2000);
  scan(state, [marks('70', '88')], 3000);
  assert.deepEqual(await deliver(state, 3000), []);
  scan(state, [marks('-', '91')], 4000);
  assert.deepEqual((await deliver(state, 4000)).map(m => m.subject), ['[UniTakip] Mazeret: 88 → 91 · Örnek Ders']);
  scan(state, [marks('70', '91')], 5000);
  assert.deepEqual(await deliver(state, 5000), []);
  scan(state, [marks('72', '91')], 6000);
  assert.match((await deliver(state, 6000))[0].subject, /70 → 72/);
});

test('course details and pending text in a Not column do not announce a result', async () => {
  const state = emptyState();
  scan(state, [], 1000);
  const grade = fields => makeItem(scope, 'course', 'grade', 'Vize', {
    course: 'Örnek Ders', fields: { 'Ders Adı': 'Örnek Ders', 'Ders Kodu': 'D1', ...fields },
  });
  assert.equal(scan(state, [grade({ AKTS: '4' })], 2000), 0);
  assert.equal(scan(state, [grade({ 'Ders Kodu': '', AKTS: '5' })], 2500), 0);
  for (const value of ['Henüz açıklanmadı', 'Bekleniyor', '--', 'Henüz not girilmedi']) {
    assert.equal(scan(state, [grade({ Not: value })], 3000), 0);
  }
  assert.deepEqual(await deliver(state, 3000), []);
  scan(state, [grade({ Not: '0' })], 4000);
  assert.match((await deliver(state, 4000))[0].subject, /Vize: 0/);
});

test('a queued result cannot be sent while the entire exam row is missing', async () => {
  const state = emptyState();
  scan(state, [detail('-')], 1000);
  scan(state, [detail('70', date)], 2000);
  scan(state, [], 3000);
  assert.deepEqual(await deliver(state, 3000), []);
  scan(state, [detail('70', date)], 4000);
  assert.equal((await deliver(state, 4000)).length, 1);
  scan(state, [], 5000);
  scan(state, [detail('70', date)], 6000);
  assert.deepEqual(await deliver(state, 6000), []);
});

test('ÜBYS refreshes a pending result with the latest statistics without a second email', async () => {
  const state = emptyState();
  scan(state, [detail('-')], 1000);
  scan(state, [detail('70', date)], 2000);
  const [first] = Object.values(state.pending);
  first.attempts = 1;
  first.nextAttempt = 6000;
  scan(state, [detail('70,00', date, { 'Sınıf Ortalaması': '69' })], 3000);
  assert.equal(state.pending[first.id].item.fields['Sınıf Ortalaması'], '69');
  assert.equal(state.pending[first.id].attempts, 1);
  assert.deepEqual(await deliver(state, 4000), []);
  assert.equal((await deliver(state, 6000)).length, 1);
});

test('a corrected or withdrawn ÜBYS Not value replaces an undelivered result', async () => {
  const state = emptyState();
  const row = (score, average = '') => makeItem('term', 'exam', 'grade', 'Final', {
    course: 'Ders', fields: { Not: score, 'Sınıf Ortalaması': average },
  });
  const read = (score, now, average) => mergeSnapshot(state, 'ubys', {
    items: [row(score, average)], complete: ['term'], errors: [],
  }, now);
  read('-', 1000);
  read('51', 2000);
  read('-', 3000);
  assert.deepEqual(await deliver(state, 4000), []);
  read('51', 5000);
  read('61', 6000);
  assert.equal(Object.keys(state.pending).length, 1);
  const [mail] = await deliver(state, 7000);
  assert.match(mail.subject, /Final: 61/);
  read('61,00', 8000, '52');
  assert.deepEqual(await deliver(state, 9000), []);
  read('-', 10000);
  read('61', 11000);
  assert.deepEqual(await deliver(state, 12000), []);
  read('0', 13000);
  assert.match((await deliver(state, 14000))[0].subject, /Final: 61 → 0/);
});
