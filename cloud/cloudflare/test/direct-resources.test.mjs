import test from 'node:test';
import assert from 'node:assert/strict';
import { browserResourceURL, contentLinks, emptyState, mergeSnapshot, parsePage, parseUbysAnnouncements,
  parseUbysHomeworks, parseUbysCourse, panelLink } from '../src/core.js';
import { hash } from '../src/hash.js';
import { queueDeadlineReminders } from '../src/health.js';
import { dashboard, fileSource, panelAction } from '../src/panel.js';
import { fileDownload } from '../src/runtime.js';
import { classroomItem } from '../src/classroom.js';
import { moodleSnapshot } from '../src/moodle.js';
import { effectiveSites, ensureSites, PRESETS } from '../src/sites.js';

const base = 'https://ubys.bartin.edu.tr';
const url = base + '/AIS/Student/Class/ClassDetail?classId=sample';
const excel = 'https://school.sharepoint.com/:x:/s/example?e=ABC';
const word = 'https://school.sharepoint.com/:w:/s/demo';
const form = 'https://forms.example.org/project/1';
const sheet = 'https://docs.google.com/spreadsheets/d/demo/edit#gid=123';
const config = { platforms: { ubys: { display_name: 'ÜBYS', base_url: base + '/', type: 'webpages',
  cookies: [{ name: 'ASP.NET_SessionId', value: 'synthetic', domain: 'ubys.bartin.edu.tr' }],
  pages: [{ id: 'class', url, kind: 'course_materials' }] } } };
function project(items) {
  const state = emptyState();
  state.platforms.ubys = { items: Object.fromEntries(items.map(item => [item.id, { item }])) };
  return { state, data: dashboard(config, state) };
}

function courseNotice(title, body, course = 'Bilgisayar Ağları') {
  const html = `<table id="announcementTable"><tbody><tr><td>1</td><td>05.12.2026</td>
    <td>${title}</td><td>${body}</td></tr></tbody></table>`;
  return parseUbysAnnouncements(html, url, { id: course }, course)[0];
}

test('ÜBYS notice keeps the PDF, links and stated deadline without creating an assignment or file row', async () => {
  const item = courseNotice('Grup çalışması', `Ödev için gruplar: ${excel} <a href="${form}">Form</a>
    <a href="/files/yonerge.pdf">Yönerge</a> Son teslim: 18.12.2026 saat 16:30`);
  const { data, state } = project([item]);
  assert.deepEqual(data.tasks, []);
  assert.deepEqual(data.exams, []);
  assert.deepEqual(data.materials, []);
  const [notice] = data.sites[0].announcements;
  assert.equal(notice.deadline, '18.12.2026 16:30');
  assert.equal(notice.assignment, undefined);
  assert.equal(notice.dueAt, undefined);
  assert.equal(notice.files.length, 1);
  assert.deepEqual(notice.links.map(link => link.url).sort(), [excel, form].sort());
  assert.equal(fileSource(state, new URL(notice.files[0].download, base).searchParams.get('id')).url, base + '/files/yonerge.pdf');
  await assert.rejects(panelAction('assignment-status', { id: 'ubys/' + item.id, done: true }, state, {}, {}), { code: 'config' });
  assert.deepEqual(state.pending, {});
});

test('ÜBYS added as a custom webpage keeps final project attachments out of exams and files too', () => {
  const item = courseNotice('Final projesi ödevi', '<a href="/files/proje.pdf">Proje</a> Son teslim: 18.12.2026');
  const { state } = project([item]);
  state.sites[0].preset = null;
  const data = dashboard(config, state);
  const [notice] = data.sites[0].announcements;
  assert.equal(notice.deadline, '18.12.2026');
  assert.equal(notice.category, undefined);
  assert.equal(notice.files.length, 1);
  assert.equal(data.platforms[0].counts.files, 0);
  assert.deepEqual(data.materials, []);
  assert.deepEqual(data.tasks, []);
  assert.deepEqual(data.exams, []);
});

test('ÜBYS legacy plain link is visible without treating the publication or lecture date as a deadline', () => {
  const item = courseNotice('Ders bilgisi', '07.12.2026 tarihli dersin grup ödevi ' + form);
  delete item.links;
  const { data } = project([item]);
  const [notice] = data.sites[0].announcements;
  assert.equal(notice.links[0].url, form);
  assert.equal(notice.deadline, undefined);
  assert.deepEqual(data.tasks, []);
  assert.deepEqual(data.materials, []);
});

test('A ÜBYS resource notice does not enqueue a submission reminder or suppress an actual homework', () => {
  const now = Date.parse('2027-01-05T10:00:00+03:00');
  const notice = courseNotice('Grup ödevi', 'Liste ' + excel);
  notice.dueAt = now + 2 * 3600000;
  const { state } = project([notice]);
  assert.equal(queueDeadlineReminders(state, state.sites, now), 0);
  const [real] = parseUbysHomeworks({ Homeworks: [{ Name: 'Rapor', Id: 3 }] }, url, { id: 'a' }, 'Ağlar');
  real.dueAt = notice.dueAt;
  state.platforms.ubys.items[real.id] = { item: real };
  assert.equal(queueDeadlineReminders(state, state.sites, now), 1);
  assert.match(Object.values(state.pending)[0].item.title, /Rapor/);
});

test('ÜBYS notices stay separate from an identically named homework and preserve its status and due date', () => {
  const [homework] = parseUbysHomeworks({ Homeworks: [{ Name: 'Rapor', Id: 1, Description: word }] }, url, { id: 'a' }, 'Ağlar');
  homework.dueAt = Date.parse('2027-02-05T14:00:00+03:00');
  const notice = courseNotice('Rapor', excel + ' ' + form, 'Ağlar');
  for (const items of [[notice, homework], [homework, notice]]) {
    const { state } = project(items);
    state.assignmentStatus = { ['ubys/' + homework.id]: { done: true, at: 123 } };
    const { tasks, materials, sites } = dashboard(config, state);
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].id, 'ubys/' + homework.id);
    assert.equal(tasks[0].done, true);
    assert.equal(tasks[0].dueAt, homework.dueAt);
    assert.deepEqual(tasks[0].links.map(link => link.url), [word]);
    assert.deepEqual(materials.map(file => file.url), [word]);
    assert.deepEqual(sites[0].announcements[0].links.map(link => link.url).sort(), [excel, form].sort());
  }
});

test('ÜBYS project spreadsheet opens directly from announcements only', () => {
  const item = courseNotice('Dönem projesi grupları', '<p>' + excel + '</p><p>Gruplar</p>');
  const { data } = project([item]);
  const [notice] = data.sites[0].announcements;
  assert.equal(notice.assignment, undefined);
  assert.deepEqual(notice.links, [{ url: excel, title: 'school.sharepoint.com', type: 'Excel' }]);
  assert.deepEqual(data.materials, []);
  assert.deepEqual(data.tasks, []);
  assert.equal(panelLink('https://panel.example.org', item), 'https://panel.example.org/#/duyurular/duyuru');
});

test('homework descriptions keep Word, forms and exact Google sheet tabs without fabricating named attachments', () => {
  const items = parseUbysHomeworks({ Homeworks: [{ Name: 'Ödev', Id: 1, Description:
    '<a href="' + word + '">Şablon</a><p>' + form + '.</p><p>' + sheet + '</p><div>' + form + '</div>',
    Files: [{ File: { Name: 'Sadece adı.pdf' } }] }] }, url, { id: 'a' });
  const { data } = project(items);
  const [task] = data.tasks;
  assert.equal(task.url, url);
  assert.deepEqual(task.links.map(l => l.url), [word, form, sheet]);
  assert.equal(task.links[0].type, 'Word');
  assert.equal(task.fields.Ekler, 'Sadece adı.pdf');
  assert.deepEqual(task.files, []);
  assert.equal(data.materials.length, 3);
  assert.ok(data.materials.every(m => !m.download && m.assignmentTitle === 'Ödev'));
});

test('archived announcement files stay on their notice even if homework has the same filename and course', () => {
  const [task] = parseUbysHomeworks({ Homeworks: [{ Name: 'Proje', Id: 1, Files: [{ File: { Name: 'Şablon.pdf' } }] }] }, url, { id: 'a' }, 'Ağlar');
  const { state } = project([task]);
  const files = () => dashboard(config, state).tasks[0].files;
  function add(id, course) {
    const link = 'https://disk.yandex.com.tr/d/' + id;
    const [notice] = parseUbysAnnouncements('<table id="announcementTable"><tbody><tr><td>1</td><td>01.11.2026</td><td>Ödev ' + id +
      '</td><td>' + link + '</td></tr></tbody></table>', url, { id: 'c' + id }, course);
    state.platforms.ubys.items[notice.id] = { item: notice };
    state.archive[hash('ubys/' + link + '/' + notice.files[0].version)] = { name: 'Şablon.pdf', sha: id };
  }
  add('first', 'Diğer ders');
  assert.equal(files(), undefined);
  add('second', 'Ağlar');
  assert.equal(files(), undefined);
  const view = dashboard(config, state);
  assert.deepEqual(view.materials, []);
  const [match] = view.sites[0].announcements.find(item => item.course === 'Ağlar').files;
  assert.ok(match.archived && match.pdf);
  assert.equal(fileSource(state, new URL(match.download, base).searchParams.get('id')).archived.sha, 'second');
  add('third', 'Ağlar');
  assert.equal(files(), undefined);
});

test('only visible safe destinations survive, with sensitive URL parts removed', () => {
  assert.deepEqual(contentLinks('<div hidden>' + form + '</div><a href="/logout">exit</a><script>' + excel +
    '</script><a href="javascript:alert(1)">bad</a><a href="https://169.254.169.254/x">private</a>', url), {});
  assert.equal(browserResourceURL('https://foo.internal/x'), '');
  assert.equal(browserResourceURL('https://user:pass@forms.example.org/x'), '');
  assert.equal(browserResourceURL(form + '?token=secret&group=a#access_token=secret'), form + '?group=a');
  assert.equal(browserResourceURL(sheet), sheet);
});

test('each table row keeps only its own links and ignores action columns', () => {
  const html = '<div class="content"><table><tr><th>Başlık</th><th>Mesaj</th><th>Islem</th></tr>' +
    [excel, word].map((link, i) => '<tr><td>Ödev ' + i + '</td><td><a href="' + link +
    '">Dosya</a></td><td><a href="' + form + '">İşlem</a></td></tr>').join('') + '</table></div>';
  const page = PRESETS['bartin-ogreniyorum'].pages.find(p => p.id === 'bildirimler');
  for (const kind of ['announcement', 'assignment']) {
    const items = parsePage(html, page.url, { ...page, kind }).filter(i => i.kind === kind);
    assert.deepEqual(items.map(i => i.links.map(l => l.url)), [[excel], [word]]);
  }
  assert.ok(parsePage(html, page.url, { ...page, track_links: false }).every(i => !i.links && !i.files));
});

test('previous Öğreniyorum notification presets recover links without changing saved filters', () => {
  const page = { ...PRESETS['bartin-ogreniyorum'].pages.find(p => p.id === 'bildirimler'), track_links: false };
  const config = { platforms: { ogren: { type: 'webpages', base_url: 'https://ogreniyorum.net/mooc/', pages: [page],
    cookies: [{ name: 'PHPSESSID', value: 'synthetic', domain: 'ogreniyorum.net' }] } } };
  const state = emptyState();
  ensureSites(state, config);
  const [view] = effectiveSites(state, config).active.ogren.pages;
  assert.ok(view.track_links);
  assert.deepEqual(view.ignore_columns, ['Durum', 'Islem']);
  assert.equal(page.track_links, false);
});

test('Classroom retains ordinary links and plain descriptions without treating a fake Drive as a document', () => {
  const item = classroomItem({ name: 'Ders' }, 'assignment', 'classroom/a', { id: 'x', title: 'Proje', description: sheet,
    materials: [{ link: { title: 'Form', url: form } }, { driveFile: { driveFile: { title: 'No', alternateLink: 'https://drive.google.com.example.org/f' } } }] });
  assert.deepEqual(item.links.map(l => l.url), [sheet, form]);
  assert.equal(item.files, undefined);
});

test('Moodle links in assignment, quiz and forum text and external Office attachments stay browser-only', async () => {
  const data = {
    core_course_get_contents: [],
    core_course_get_enrolled_courses_by_timeline_classification: { courses: [{ id: 1, fullname: 'Ders' }] },
    mod_assign_get_assignments: { courses: [{ id: 1, assignments: [{ id: 1, name: 'A', cmid: 2, intro: '<a href="' + form + '">Form</a>',
      introattachments: [{ filename: 'a.docx', fileurl: 'https://docs.example.org/a.docx' }] }] }] },
    mod_quiz_get_quizzes_by_courses: { quizzes: [{ id: 2, name: 'Q', course: 1, coursemodule: 2, intro: excel }] },
    mod_forum_get_forums_by_courses: [{ id: 4, course: 1, type: 'news' }],
    mod_forum_get_forum_discussions: { discussions: [{ id: 3, subject: 'Haber', message: word }] },
  };
  data.core_webservice_get_site_info = { userid: 7, functions: Object.keys(data).map(name => ({ name })) };
  const platform = { base_url: 'https://school.example.org', token: 'synthetic' };
  const snapshot = await moodleSnapshot(platform, { platform, request: async (_, { payload }) => ({ text: JSON.stringify(data[payload.wsfunction]) }) }, Date.now());
  assert.deepEqual(snapshot.errors, []);
  assert.deepEqual(snapshot.items.flatMap(i => i.links?.map(l => l.url) || []), [form, excel, word]);
  assert.equal(snapshot.items.find(i => i.kind === 'assignment').files[0].browserOnly, true);
});

test('recovering missing hrefs is silent once, replacing a link later is an update', () => {
  const state = emptyState();
  const [task] = parseUbysHomeworks({ Homeworks: [{ Name: 'Proje', Id: 1, Description: '<a href="' + word + '">Yönerge</a>' }] }, url, { id: 'a' });
  const scan = item => mergeSnapshot(state, 'ubys', { items: [item], complete: [item.scope], errors: [] }, Date.now());
  scan({ ...task, links: undefined });
  delete state.platforms.ubys.items[task.id].readLinks;
  scan(task);
  assert.equal(Object.keys(state.pending).length, 0);
  scan({ ...task, links: [{ url: excel, title: 'Yönerge' }] });
  assert.equal(Object.keys(state.pending).length, 1);
});

test('ÜBYS class Office files require a matching visible download control and valid Office header', async () => {
  const embed = (name, data) => name + ' = JSON.parse(Base64.decode("' + Buffer.from(JSON.stringify(data)).toString('base64') + '"));';
  const html = embed('_jsm', { StudentClassInfo: { ClassContents: [{ Id: 1, Files: [{ Id: 3,
    File: { Name: 'Grup.xlsx', FileExtension: '.xlsx', EncryptedFileArchiveId: 'demo' } }] }] } }) + embed('EncryptedClassId', 'sample');
  const { data, state } = project(parseUbysCourse(html, url, { id: 'class' }));
  const id = new URL(data.materials[0].download, base).searchParams.get('id');
  let available = true, valid = true;
  const fetcher = async target => {
    const path = new URL(target).pathname;
    assert.equal(new URL(target).origin, base);
    if (path.endsWith('/ClassDetail')) return new Response(html);
    if (path.endsWith('/GetClassDetailPartial')) return new Response(available ? '<a data-file="demo" onclick="downloadClassContentFile(this)">İndir</a>' : '');
    assert.ok(path.endsWith('/DownloadClassContentFile'));
    return new Response(valid ? new Uint8Array([80,75,3,4,99]) : 'login');
  };
  const file = await fileDownload(config, state, id, fetcher);
  assert.equal(file.name, 'Grup.xlsx');
  assert.deepEqual([...new Uint8Array(await new Response(file.body).arrayBuffer())], [80,75,3,4,99]);
  valid = false;
  await assert.rejects(fileDownload(config, state, id, fetcher), { code: 'site' });
  available = false;
  await assert.rejects(fileDownload(config, state, id, fetcher), { code: 'not_found' });
});

test('plain web addresses stay clickable through parser and panel with punctuation outside links', () => {
  const body = 'Örnek (https://school.edu/ders_(1)). Form: forms.gle/xyz, www.school.edu/belge! ' + sheet;
  const expected = ['https://school.edu/ders_(1)', 'https://forms.gle/xyz', 'https://www.school.edu/belge', sheet];
  assert.deepEqual(contentLinks(body, url).links.map(link => link.url), expected);
  const [task] = parseUbysHomeworks({ Homeworks: [{ Name: 'Proje', Id: 7, Description: body }] }, url, { id: 'a' });
  const old = { ...task, links: undefined };
  const notice = { ...old, id: 'notice', title: 'Final sınavı', kind: 'announcement' };
  const { data } = project([old, notice]);
  assert.deepEqual(data.exams, []);
  assert.equal(data.sites[0].announcements[0].category, 'exam');
  for (const item of [data.tasks[0], data.sites[0].announcements[0]]) {
    assert.deepEqual(item.links.map(link => link.url), expected);
  }
  assert.equal(old.links, undefined);
});

test('inline URLs preserve the surrounding text and omit sensitive parameters and unsafe addresses', async () => {
  const { plainTextLinks } = await import('../src/text-links.js');
  const line = 'Form: https://forms.example.org/a?x=1&token=secret&y=2#access_token=bad. Son.';
  const [link] = [...plainTextLinks(line)];
  assert.equal(line.slice(0, link.start), 'Form: ');
  assert.equal(line.slice(link.end), '. Son.');
  assert.equal(link.href, 'https://forms.example.org/a?x=1&y=2');
  assert.equal(link.label, link.href);
  assert.deepEqual([...plainTextLinks('Dosya.pdf user@example.org/path https://192.168.1.1/a ' +
    'https://app.internal/path https://user:pass@school.edu/a https://school.edu/logout javascript:alert(1)')], []);
});
