import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, mergeSnapshot, makeItem, digest, flushQueue } from '../src/core.js';
import { dashboard } from '../src/panel.js';
import { deadlines, queueDeadlineReminders } from '../src/health.js';
import { buildCalendar } from '../src/calendar.js';
import { refreshExamCalendar, queueExamNotifications, retakeChoices, saveRetakeSelection } from '../src/exam-calendar.js';

const now = Date.parse('2026-12-23T15:00:00+03:00');
const base = 'https://btbs.bartin.edu.tr/';
const link = base + 'duyurular/program.html';
const title = '2026-2027 Akademik Yılı GÜZ Dönemi Final Sınavı Programı';
const site = (id, base_url) => ({ id, name: id, base_url, type: 'webpages', pages: [{id:'s', url:base_url+'duyuru-arsiv.html'}] });
function setup() {
  const state = emptyState();
  state.sites = [site('a',base),site('b','https://fen.bartin.edu.tr/'),site('c','https://courses.example.edu.tr/')];
  state.examCalendar = { annual: { items: [], next: now + 86400000 } };
  state.platforms.ubys = { examCourses: [{ semester:'Güz', year:'2026', code:'BTS 305', name:'İşletim Sistemleri' }] };
  return state;
}
const panel = state => dashboard({platforms:{},to:'test@example.com'}, state);

test('public sources retain legacy homework as announcements without deadlines or work controls', () => {
  const state = setup();
  const item = makeItem('s','1','assignment',title,{url:link, dueAt:now+3600000,body:'Yayın tarihi: 23/12/2026'});
  for (const id of ['a','b','c']) {
    state.platforms[id] = {items:{[item.id]:{scope:'s',item}}, scopes:{s:now}, guards:{}};
  }
  const view = panel(state);
  assert.deepEqual(view.tasks.map(t=>t.platform), ['c']);
  assert.deepEqual(view.exams, []);
  assert.deepEqual(view.sites.slice(0,2).map(s=>s.announcements[0].category),['exam','exam']);
  assert.deepEqual(deadlines(state,state.sites,now,now+86400000).map(e=>e.siteId),['c']);
  assert.equal(queueDeadlineReminders(state,state.sites,now),1);
  assert.equal(buildCalendar(state,now).match(/SUMMARY:Son teslim/g)?.length,1);
  for (const id of ['a','b']) {
    const next = makeItem('s','2','assignment','Ödev hakkında bilgilendirme',{dueAt:now+1000});
    mergeSnapshot(state,id,{items:[item,next],complete:['s'],errors:[]},now+1);
    assert.equal(state.platforms[id].items[next.id].item.kind,'announcement');
    assert.equal(state.platforms[id].items[item.id].item.kind,'announcement');
  }
  assert.equal(panel(state).tasks.length,1);
  assert.equal(Object.values(state.pending).filter(c=>c.item.kind==='assignment').length,0);
});

test('public exam announcements never turn publication dates into tasks', () => {
  const state = setup();
  const items = [title,'Vize takvimi','Bütünleme sınav programı','Ara Sınav Tarihleri','Ödev başvuruları'].map((t,i) =>
    makeItem('s',String(i),'announcement',t,{body:'Yayın tarihi: 23/12/2026',url:link}));
  mergeSnapshot(state,'a',{items,complete:['s'],errors:[]},now);
  const view=panel(state);
  assert.equal(view.tasks.length+view.exams.length,0);
  assert.equal(view.sites[0].announcements.filter(a=>a.category==='exam').length,4);
  assert.equal(view.sites[0].announcements.length,5);
});

const row = (code,room,slot='10:15 - 11:15') => '<div><div><div>Saat</div><div>'+slot+'</div></div>'+
  '<div><div>Ders Kodu ve Adı</div><div><strong>'+code+'</strong> Örnek</div></div>'+
  '<div><div>Öğretim Elemanı</div><div>Dr. Örnek</div></div>'+
  '<div><div>Derslik</div><div><span>'+room+'</span></div></div></div>';
const page = (room='103, 115',draft=true) => '<main>'+(draft?'<p>Bu program taslak niteliğindedir.</p>':'')+
  '<div>13.01.2027 — Çarşamba</div>'+row('BTS305',room)+row('BTS321','Ofis')+'</main>';
async function refresh(state,html,heading=title,at=now) {
  await refreshExamCalendar(state,at,{manual:true,deadline:Date.now()+90000,budget:{used:0,limit:44},pause:async()=>{},
    fetcher:async url => new Response(url===link?html:'<main><a href="/duyurular/program.html">'+heading+'</a></main>',
      {headers:{'content-type':'text/html; charset=utf-8'}})});
}
test('unchanged finals send one confirmation even if the first refresh upgrades a legacy draft', async () => {
  const state = setup();
  const sent = [];
  const send = at => flushQueue(state, { save: async () => {}, quota: () => 5,
    send: async (name, group) => { sent.push(digest(name, group, String)); } }, at);
  await refresh(state,page());
  queueExamNotifications(state,now);
  await send(now);
  assert.equal(sent[0].subject,'[Kadran] Final programı açıklandı');
  delete state.examCalendar.finalNotifications['2026/Güz/Final'].draft;
  await refresh(state,page('103, 115',false),title,now+1);
  queueExamNotifications(state,now+1);
  queueExamNotifications(state,now+2);
  await send(now+2);
  assert.equal(sent.length,2);
  assert.equal(sent[1].subject,'[Kadran] Final programı kesinleşti');
  assert.match(sent[1].body,/Güz dönemi final programı kesinleşti/);
  assert.doesNotMatch(sent[1].body,/→|taslak/i);
  assert.doesNotMatch(buildCalendar(state,now),/STATUS:TENTATIVE/);
  for (const draft of [false,true,false]) {
    await refresh(state,page('103, 115',draft),title,now+3);
    queueExamNotifications(state,now+3);
    await send(now+3);
  }
  assert.equal(sent.length,2);
  await refresh(state,page('C06',false),title,now+4);
  queueExamNotifications(state,now+4);
  await send(now+4);
  assert.equal(sent[2].subject,'[Kadran] Final programın güncellendi');
  assert.match(sent[2].body,/Derslik 103, 115 → C06/);
});

test('confirmation retries keep the original delivery time and merge later changes without duplication', async () => {
  let state = setup();
  await refresh(state,page('103'));
  queueExamNotifications(state,now);
  const io = { save: async () => {}, quota: () => 5, send: async () => {} };
  await flushQueue(state,io,now);
  await refresh(state,page('103',false),title,now+1);
  queueExamNotifications(state,now+1);
  await flushQueue(state,{ ...io, send: async () => { throw new Error('SMTP unavailable'); } },now+1);
  state = JSON.parse(JSON.stringify(state));
  const [retry] = Object.values(state.pending);
  assert.equal(retry.attempts,1);
  const due = retry.nextAttempt;
  await refresh(state,page('C06',false),title,now+2);
  queueExamNotifications(state,now+2);
  const sent = [];
  io.send = async (name,group) => { sent.push(digest(name,group,String)); };
  assert.equal(await flushQueue(state,io,due-1),0);
  assert.equal(await flushQueue(state,io,due),1);
  assert.equal(sent[0].subject,'[Kadran] Final programı kesinleşti');
  assert.match(sent[0].body,/Derslik 103 → C06/);
  queueExamNotifications(state,due+1);
  assert.deepEqual(state.pending,{});
});

test('initial confirmed schedules and incomplete re-reads do not trigger confirmation', async () => {
  for (const draft of [false,true]) {
    const state = setup();
    await refresh(state,page('103',draft));
    queueExamNotifications(state,now);
    await refresh(state,page('103',false).replace('BTS305','BTS999'),title,now+1);
    queueExamNotifications(state,now+1);
    assert.equal(panel(state).exams[0].draft,draft);
    assert.deepEqual(Object.values(state.pending).map(c=>c.item.title),['Final programı açıklandı']);
  }
});

test('inline draft finals match registered courses only, update in place and preserve a good schedule on failed re-read', async () => {
  const state = setup();
  await refresh(state,page());
  const first = panel(state).exams;
  assert.equal(first.length,1);
  assert.equal(first[0].location,'103, 115');
  assert.equal(first[0].dueAt,Date.parse('2027-01-13T10:15:00+03:00'));
  const calendar = buildCalendar(state,now).replace(/\r\n /g,'');
  assert.match(calendar,/STATUS:TENTATIVE/);
  assert.match(calendar,/Taslak/i);
  assert.doesNotMatch(calendar,/BTS321|Ofis/);
  assert.match(calendar,/DTSTART;VALUE=DATE:20270113/);
  assert.match(calendar,/DTEND;VALUE=DATE:20270114/);
  assert.match(calendar,/13 Ocak Çarşamba\\n10:15–11:15 · İşletim Sistemleri/);
  queueExamNotifications(state,now);
  await refresh(state,page('C06',false),title,now+1);
  queueExamNotifications(state,now+1);
  assert.deepEqual(Object.values(state.pending).map(c=>c.item.title),['Final programı kesinleşti']);
  const second = panel(state).exams;
  assert.equal(second[0].id,first[0].id);
  assert.equal(second[0].location,'C06');
  assert.doesNotMatch(buildCalendar(state,now),/STATUS:TENTATIVE/);
  assert.equal(Object.values(state.pending).filter(c=>c.item.body.includes('103, 115 → C06')).length,1);
  await refresh(state,'<main>Geçici hata</main>',title,now+2);
  assert.equal(panel(state).exams[0].location,'C06');
});

test('inline midterms are personal, retakes require selection and ambiguous rows are not guessed', async () => {
  const state = setup();
  await refresh(state,page('Ofis',false),title.replace('Final','Bütünleme'));
  assert.equal(panel(state).exams.length,0);
  const [choice] = retakeChoices(state,state.sites,now);
  assert.equal(choice.items.length,1);
  saveRetakeSelection(state,choice,['BTS305'],now);
  assert.match(buildCalendar(state,now),/Bütünleme · İşletim/);
  await refresh(state,page('C06',false),title.replace('Final','Ara Sınav'));
  assert.match(buildCalendar(state,now),/Vize · İşletim/);
  const conflict = setup();
  await refresh(conflict,page().replace('</main>',row('BTS305','B05')+'</main>'));
  assert.equal(panel(conflict).exams.length,0);
});

test('a previously blocked HTML announcement is recovered from the stored archive after month rollover', async () => {
  const state = setup();
  const key = '2026/Güz/Final';
  state.examCalendar.programs = { [key]: { key, kind:'Final', term:'Güz', year:'2026', url:link, items:[], blocked:true, checkedAt:now } };
  const notice = makeItem('s','old','announcement',title,{url:link,fields:{Tarih:'23/12/2026'}});
  mergeSnapshot(state,'a',{items:[notice],errors:[],complete:['s']},now);
  await refresh(state,page(),'Ocak duyuruları',now+864000000);
  assert.equal(panel(state).unreadExamPrograms.length,0);
  assert.equal(panel(state).exams.length,1);
  const old = buildCalendar(state,now).replace(/\r\n /g,'');
  assert.match(old,/Derslik 103\\, 115/);
  await refresh(state,page('A01').replace('13.01.2027','14.01.2027').replace('10:15 - 11:15','09:00 - 10:30'),'Ocak duyuruları',now+864060000);
  const changed = buildCalendar(state,now).replace(/\r\n /g,'');
  assert.deepEqual(changed.match(/^UID:.+$/gm),old.match(/^UID:.+$/gm));
  assert.match(changed,/14 Ocak Perşembe\\n09:00–10:30/);
  assert.match(changed,/Derslik A01/);
  assert.doesNotMatch(changed,/13 Ocak Çarşamba/);
});

test('landscape PDF matches simultaneous exams by column and uses only continuous quarter-hour slots', async () => {
  const { readBtbsPdf } = await import('../src/btbs-pdf.js');
  const { getResolvedPDFJS } = await import('unpdf');
  const { OPS } = await getResolvedPDFJS();
  const text = (str,x,y) => ({str,width:10,transform:[1,0,0,1,x-5,y]});
  const items = [text('9 Kas 2026 Pazartesi',150,180),text('09:00-09:15',60,160),text('09:15-09:30',60,146),
    text('BTS305 Ders',125,160), text('Ofis',125,144), text('BTS309 Ders',175,160), text('103, 115',175,144)];
  const boxes = [[50,5,100,15],[51,16,74,31],[76,16,99,31]];
  const page = {
    getTextContent: async () => ({items}),
    getOperatorList: async () => ({
      fnArray: [OPS.save, OPS.transform, ...boxes.map(()=>OPS.constructPath), OPS.restore],
      argsArray: [null,[2,0,0,-2,0,200],...boxes.map(box=>[null,null,box]),null],
    }),
  };
  const doc = {numPages:1,getPage:async()=>page};
  assert.deepEqual(await readBtbsPdf(doc),[
    {code:'BTS305',date:[9,11,2026],time:[9,0,9,30],room:'Ofis'},
    {code:'BTS309',date:[9,11,2026],time:[9,0,9,30],room:'103, 115'},
  ]);
  items[2].str = '09:30-09:45';
  assert.deepEqual(await readBtbsPdf(doc),[]);
});

test('paired course codes require a matching ÜBYS announcement and never override a direct exam', async () => {
  const state = setup();
  state.platforms.ubys.examCourses.push({ code: 'BTS307', name: 'Bilgisayar Ağları', semester: 'Güz', year: '2026' });
  const notice = makeItem('announcements/1', 'n', 'announcement', 'BTS307-BSM307 - Bilgisayar Ağları', {course: 'Başka ders'});
  state.platforms.ubys.items = { n: { item: notice } };
  const schedule = page().replace('BTS321','BSM307');
  await refresh(state,schedule);
  assert.equal(panel(state).exams.length,1);
  notice.course = 'Bilgisayar Ağları';
  const exams = panel(state).exams;
  assert.equal(exams.length,2);
  assert.equal(exams.find(e => e.title.includes(notice.course)).location,'Ofis');
  state.examCalendar.annual.items.push({ id: 'bartin/2026/final/0', kind:'exam', title:'Final dönemi · Güz',
    allDay:true, dueAt:Date.parse('2027-01-09T00:00:00+03:00'), endAt:Date.parse('2027-01-19T00:00:00+03:00') });
  const study = buildCalendar(state,now,'study').replace(/\r\n /g,''), dates = buildCalendar(state,now,'dates');
  assert.equal(study.match(/SUMMARY:Çalışmaya başla/g).length,1);
  assert.match(study,/DTSTART;VALUE=DATE:20261230\r\nDTEND;VALUE=DATE:20270113/);
  assert.match(study,/Bilgisayar Ağları/);
  assert.match(study,/İşletim Sistemleri/);
  assert.doesNotMatch(dates,/Final dönemi · Güz/);
  assert.doesNotMatch(buildCalendar(state,Date.parse('2027-01-13T00:00:00+03:00'),'study'),/Çalışmaya başla · Final/);
  assert.doesNotMatch(study,/SUMMARY:Sınav/);
  assert.equal(dates.match(/BEGIN:VEVENT/g).length,1);
  assert.match(dates,/SUMMARY:Final dönemi · 2 ders/);
  assert.match(dates.replace(/\r\n /g, ''), /Bilgisayar Ağları · Derslik Ofis/);
  assert.doesNotMatch(dates,/Çalışmaya başla/);
  assert.notEqual(study.match(/X-APPLE-CALENDAR-COLOR:.*/)[0],dates.match(/X-APPLE-CALENDAR-COLOR:.*/)[0]);
  await refresh(state,schedule.replace('</main>',row('BTS307','102')+'</main>'));
  assert.deepEqual(panel(state).exams.filter(e=>e.title.includes(notice.course)).map(e=>e.location), ['102']);
});

test('panel replaces only the matching academic period after a personal midterm or final is readable', async () => {
  const { academicPeriods } = await import('../src/exam-calendar.js');
  const state = setup();
  const annual = academicPeriods('2026 - 2027 ÖĞRETİM YILI AKADEMİK TAKVİMİ\n' +
    'Ara Sınavlar (Vizeler) 07 - 15 Kasım 2026 01 - 09 Nisan 2027\n' +
    'Dönem Sonu Sınavları (Finaller) 09 - 18 Ocak 2027 10 - 18 Haziran 2027', base);
  state.examCalendar.annual.items = annual;
  const periods = () => panel(state).exams.filter(e => e.platform === 'bartin-calendar').map(e => e.title);
  const personal = () => panel(state).exams.filter(e => e.platform === 'bartin-department');
  assert.equal(periods().length, 4);
  await refresh(state, '<main>Henüz yüklenmedi</main>');
  assert.equal(periods().length, 4);
  await refresh(state, page().replace('BTS305','BTS999'));
  assert.equal(periods().length, 4);
  const weekBefore = Date.parse('2027-01-02T00:00:00+03:00');
  assert.equal(queueDeadlineReminders(state, state.sites, weekBefore), 1);
  await refresh(state, page().replace('13.01.2027','11.01.2027'));
  assert.deepEqual(periods(), ['Vize dönemi · Güz', 'Vize dönemi · Bahar', 'Final dönemi · Bahar']);
  assert.deepEqual(personal().map(e=>e.dueAt), [Date.parse('2027-01-11T10:15:00+03:00')]);
  queueDeadlineReminders(state, state.sites, weekBefore + 1000);
  assert.deepEqual(state.pending, {});
  assert.doesNotMatch(buildCalendar(state,now), /Final dönemi · Güz/);
  await refresh(state, page().replace('13.01.2027','09.11.2026'), title.replace('Final','Ara Sınav'));
  assert.deepEqual(periods(), ['Vize dönemi · Bahar', 'Final dönemi · Bahar']);
  assert.equal(personal().length, 2);
  assert.equal(annual.length, 4);
  state.sites[0].paused = true;
  assert.equal(periods().length, 4);
  assert.equal(personal().length, 0);
});

test('nine finals form one dated program immediately after a single study block in Istanbul', async () => {
  const state = setup();
  const courses = Array.from({ length: 9 }, (_, i) => ({
    code: 'BTS' + (301 + i), name: 'Örnek Ders ' + (i + 1), semester: 'Güz', year: '2026',
  }));
  state.platforms.ubys.examCourses = courses;
  const schedule = '<main><div>11.01.2027 — Pazartesi</div>' + row(courses[0].code, '101') +
    '<div>15.01.2027 — Cuma</div>' + courses.slice(1).map((c, i) => row(c.code, String(102 + i))).join('') + '</main>';
  await refresh(state, schedule);
  const firstDay = Date.parse('2027-01-11T00:00:00+03:00');
  const feed = (at, view) => buildCalendar(state, at, view).replace(/\r\n /g, '');
  for (const at of [now, firstDay - 1]) {
    const all = feed(at);
    assert.equal(all.match(/BEGIN:VEVENT/g)?.length, 2);
    assert.equal(all.match(/SUMMARY:Çalışmaya başla/g)?.length, 1);
    const study = text => text.split('BEGIN:VEVENT').find(s => s.includes('SUMMARY:Çalışmaya başla')).split('END:VEVENT')[0];
    assert.equal(study(all), study(feed(at, 'study')));
    assert.match(study(all), /DTSTART;VALUE=DATE:20261228\r\nDTEND;VALUE=DATE:20270111/);
    for (const course of courses) assert.ok(study(all).includes(course.name));
    assert.doesNotMatch(feed(at, 'dates'), /Çalışmaya başla/);
    assert.doesNotMatch(feed(at, 'study'), /SUMMARY:Final dönemi/);
    assert.match(study(all), /COLOR:blue/);
    for (const calendar of [all, feed(at, 'dates')]) {
      const periods = calendar.split('BEGIN:VEVENT').filter(s => s.includes('SUMMARY:Final dönemi'));
      assert.equal(periods.length, 1);
      const ribbon = periods[0].split('END:VEVENT')[0];
      assert.match(ribbon, /DTSTART;VALUE=DATE:20270111\r\nDTEND;VALUE=DATE:20270116/);
      assert.match(ribbon, /COLOR:orange/);
      assert.match(ribbon, /11 Ocak Pazartesi\\n10:15–11:15 · Örnek Ders 1 · Derslik 101/);
      assert.match(ribbon, /15 Ocak Cuma\\n10:15–11:15 · Örnek Ders 2 · Derslik 102/);
      for (const course of courses) assert.ok(ribbon.includes(course.name));
      assert.doesNotMatch(calendar, /DTSTART:202701|SUMMARY:Sınav/);
      assert.equal(ribbon.match(/10:15–11:15/g)?.length, 9);
    }
  }
  assert.doesNotMatch(feed(firstDay), /Çalışmaya başla/);
  assert.equal(feed(firstDay).match(/SUMMARY:Final dönemi/g)?.length, 1);
  assert.equal(panel(state).exams.length, 9);
  assert.equal(deadlines(state, state.sites, firstDay, firstDay + 5 * 86400000).length, 9);
});

test('each calendar preview and both feeds use only that installation’s enrolled courses', async () => {
  const { nextCalendarProgram } = await import('../src/calendar.js');
  const { examCalendarGroups } = await import('../src/exam-calendar.js');
  const first = setup(), second = setup();
  second.platforms.ubys.examCourses = [{ code: 'BTS321', name: 'Web Tasarımı', semester: 'Güz', year: '2026' }];
  const html = '<main><div>11.01.2027 — Pazartesi</div>' + row('BTS305', '101') +
    '<div>15.01.2027 — Cuma</div>' + row('BTS321', '103') + '</main>';
  await refresh(first, html);
  await refresh(second, html);
  const preview = (state, at = now) => nextCalendarProgram(examCalendarGroups(state), at);
  for (const [state, day, own, other] of [
    [first, 11, 'İşletim Sistemleri', 'Web Tasarımı'],
    [second, 15, 'Web Tasarımı', 'İşletim Sistemleri'],
  ]) {
    const date = Date.UTC(2027, 0, day, 7, 15);
    assert.deepEqual(preview(state), { title: 'Final · 1 ders', first: date, last: date,
      studyStart: date - 14 * 86400000, studyEnd: date - 86400000 });
    assert.equal(preview(state, Date.UTC(2027, 0, day - 1, 21)).studyStart, null);
    assert.equal(preview(state, Date.UTC(2027, 0, day, 21)), null);
    for (const view of ['dates', 'study']) {
      const feed = buildCalendar(state, now, view).replace(/\r\n /g, '');
      assert.ok(feed.includes(own) && !feed.includes(other));
      assert.ok(feed.includes(view === 'dates' ? 'X-APPLE-CALENDAR-COLOR:#FF9500' : 'X-APPLE-CALENDAR-COLOR:#007AFF'));
    }
  }
  first.platforms.ubys.examCourses = [];
  assert.equal(preview(first), null);
  assert.equal(panel(first).calendarProgram, null);
  second.sites[0].paused = true;
  assert.equal(preview(second), null);
});

test('the panel names a department exam by its own course and keeps the exam type', async () => {
  const state = setup();
  await refresh(state, page());
  const [exam] = panel(state).exams.filter(e => e.platform === 'bartin-department');
  assert.equal(exam.course, 'İşletim Sistemleri');
  assert.equal(exam.title.replace(' (Taslak)', ''), 'Final · İşletim Sistemleri');
  assert.equal(exam.kind, 'exam');
});
