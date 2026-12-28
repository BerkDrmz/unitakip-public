import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { digest, emptyState } from '../src/core.js';
import { saveSite } from '../src/sites.js';
import { dashboard, fileSource } from '../src/panel.js';
import { readClassroomScriptSnapshot, importClassroomScriptSnapshot } from '../src/classroom-script.js';

test('the Apps Script template checks the complete Classroom lists and installs a single five-minute trigger', async () => {
  const raw = await readFile(new URL('../ui/src/classroom-script/Code.gs', import.meta.url), 'utf8');
  const setup = await readFile(new URL('../ui/src/classroom-script/Setup.gs', import.meta.url), 'utf8');
  const manifest = JSON.parse(await readFile(new URL('../ui/src/classroom-script/appsscript.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.dependencies.enabledAdvancedServices, [{ userSymbol: 'Classroom', version: 'v1', serviceId: 'classroom' }]);
  assert.equal(manifest.oauthScopes.filter((scope) => scope.includes('classroom.')).length, 4);
  assert.ok(manifest.oauthScopes.filter((scope) => scope.includes('classroom.')).every((scope) => scope.endsWith('.readonly')));
  const settings = new Map(), sends = [], delays = [], triggers = [];
  let serviceFailsOnce = true;
  const secret = 'fixture-local-token';
  const url = 'https://panel.example.com/sync/classroom/test';
  const executable = raw.replace('__UNITAKIP_SCRIPT_CONFIG__', JSON.stringify({ url, token: secret, revision: 'fixture-v1' }));
  let permissionGranted = false, acceptsSnapshot = false;
  const app = {
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    PropertiesService: { getUserProperties: () => ({ getProperty: (k) => settings.get(k), setProperty: (k, v) => settings.set(k, v) }) },
    Utilities: { getUuid: () => '11111111-1111-4111-8111-111111111111', newBlob: (s) => ({ getBytes: () => Buffer.from(s) }),
      sleep: (delay) => delays.push(delay) },
    Classroom: { Courses: {
      list: ({ pageToken }) => {
        if (serviceFailsOnce) { serviceFailsOnce = false; throw new Error('503 Service unavailable'); }
        return pageToken ? { courses: [{ id: '2', name: 'Örnek iki' }] }
          : { courses: [{ id: '1', name: 'Örnek bir' }], nextPageToken: 'next' };
      },
      CourseWork: { list: (id) => ({ courseWork: [{ id, title: 'Alıştırma' }] }) },
      Announcements: { list: (id) => {
        if (id === '1') throw new Error('unavailable');
        return { announcements: [] };
      } },
      CourseWorkMaterials: { list: (id, params) => {
        assert.equal(params.courseWorkMaterialStates[0], 'PUBLISHED');
        assert.match(params.fields, /courseWorkMaterial\(/);
        return { courseWorkMaterial: [{ id, title: 'QUIZ', materials: [{ link: { title: 'Soru.docx', url: 'https://school.edu/Soru.docx' } }] }] };
      } },
    } },
    UrlFetchApp: { fetch: (address, options) => {
      assert.equal(address, url);
      assert.equal(options.headers.Authorization, 'Bearer ' + secret);
      assert.equal(options.followRedirects, false);
      assert.ok(!options.payload.includes(secret));
      if (!acceptsSnapshot) return { getResponseCode: () => 401, getContentText: () => '{}' };
      sends.push(JSON.parse(options.payload));
      return { getResponseCode: () => 200, getContentText: () => '{"ok":true}' };
    } },
    ScriptApp: {
      AuthMode: { FULL: 'FULL' },
      requireAllScopes: (mode) => {
        assert.equal(mode, 'FULL');
        if (!permissionGranted) throw new Error('Google authorization requested');
      },
      deleteTrigger: trigger => triggers.splice(triggers.indexOf(trigger.getUniqueId()), 1),
      getProjectTriggers: () => triggers.map((name) => ({ getHandlerFunction: () => name, getUniqueId: () => name })),
      newTrigger: (name) => ({ timeBased: () => ({ everyMinutes: (minutes) => {
        assert.equal(minutes, 5);
        return { create: () => { triggers.push(name); return { getUniqueId: () => name }; } };
      } }) }),
    },
    HtmlService: { createHtmlOutput: (html) => ({ setTitle: () => html }) },
  };
  const context = vm.createContext(app);
  vm.runInContext(executable + '\n' + setup, context);
  const open = () => vm.runInContext('doGet()', context);
  assert.throws(open, /Google authorization requested/);
  assert.equal(sends.length, 0);
  permissionGranted = true;
  assert.match(open(), /kurulumu tamamlanamadı/);
  assert.equal(triggers.length, 0);
  acceptsSnapshot = true;
  assert.match(open(), /İlk Classroom aktarımı tamamlandı/);
  assert.match(open(), /İlk Classroom aktarımı tamamlandı/);
  assert.deepEqual(triggers, ['syncUniTakip']);
  assert.equal(sends.length, 1);
  vm.runInContext('startUniTakip()', context);
  assert.equal(sends.length, 2);
  assert.deepEqual(delays, [1500]);
  assert.deepEqual(sends[0].courses.map((course) => course.id), ['1', '2']);
  assert.equal(sends[0].source, sends[1].source);
  assert.deepEqual(sends[0].courses[0].failed, ['announcements']);
  assert.deepEqual(sends[0].courses[1].failed, []);
  assert.equal(sends[0].courses[1].courseWorkMaterial[0].materials[0].link.title, 'Soru.docx');
  assert.equal(sends[0].attachmentVersion, 2);

  // Upgrade an existing ten-minute install with the same pairing and setup revision.
  settings.delete('UNITAKIP_FIVE_MINUTE_TRIGGER');
  settings.set('UNITAKIP_TEN_MINUTE_TRIGGER', 'syncUniTakip');
  triggers.push('otherJob');
  assert.match(open(), /5 dakikada bir/);
  assert.match(open(), /5 dakikada bir/);
  assert.deepEqual(triggers, ['otherJob', 'syncUniTakip']);
  assert.equal(sends.length, 3);
  assert.equal(sends[2].source, sends[0].source);
});

test('Classroom preserves failed sections, imports other classes, and notifies once for new work', () => {
  const state = emptyState(), bridge = {};
  const site = saveSite(state, { base_url: 'https://classroom.google.com/' });
  const source = '11111111-1111-4111-8111-111111111111';
  let now = Date.now();
  const sync = (courses, attachmentVersion = 2) => {
    const update = readClassroomScriptSnapshot({ source, capturedAt: ++now, courses, attachmentVersion }, now);
    return importClassroomScriptSnapshot(state, site, bridge, update, now);
  };
  const view = () => dashboard({ platforms: {} }, state);
  const a = { id: '1', name: 'A', announcements: [], courseWork: [{ id: '11', title: 'İlk' }] };
  const b = { id: '2', name: 'B', announcements: [], courseWork: [] };
  sync([a, b], 1);
  const attachment = (title, alternateLink) => ({ driveFile: { driveFile: { title, alternateLink } } });
  a.courseWork[0].materials = [attachment('Belge', 'https://docs.google.com/document/d/abc/edit')];
  a.courseWorkMaterial = [
    { id: '20', title: 'QUIZ', creationTime: '2025-01-02T10:00:00Z', materials: [
      attachment('Adsız.docx', 'https://drive.google.com/file/d/123/view'),
      attachment('Yanlış.docx', 'https://drive.google.com.example.org/abc'),
      { link: { title: 'Gizli.docx', url: 'https://169.254.169.254/doc.docx' } },
    ] },
    { id: '21', title: 'Hafta 12', alternateLink: 'https://classroom.google.com/c/1/m/21/details' },
  ];
  sync([a, b]);
  assert.equal(view().pending, 0);
  assert.equal(view().materials.length, 3);
  assert.equal(view().materials.find(m => m.extension === 'docx').assignmentTitle, 'QUIZ');
  assert.ok(view().materials.every(m => !m.download));
  assert.ok(view().materials.every(m => fileSource(state, m.id) === null));
  assert.equal(view().tasks.find(t => t.title === 'QUIZ').dueAt, null);
  assert.equal(view().tasks.length, 2);
  assert.equal(Object.keys(state.fileJobs).length, 0);
  b.courseWork.push({ id: '23', title: 'Yeni ödev' });
  const failed = { id: '1', name: 'A', announcements: [], failed: ['courseWork', 'courseWorkMaterial'] };
  assert.equal(sync([failed, b]).partial, true);
  assert.equal(view().tasks.length, 3);
  assert.equal(view().pending, 1);
  assert.equal(view().sites[0].error, 'partial');
  assert.throws(() => sync([{ ...a, failed: ['courseWork'] }]), { code: 'bad_request' });
  sync([a, b]);
  assert.equal(view().sites[0].error, null);
  assert.equal(view().pending, 1);
  a.courseWorkMaterial.push({ id: '22', title: 'Ödev 2', alternateLink: 'https://classroom.google.com/c/1/m/22/details' });
  sync([a, b]);
  sync([a, b]);
  assert.equal(view().tasks.length, 4);
  assert.equal(view().pending, 2);
  const messages = Object.values(state.pending).map(change => digest('Classroom', [change], String, undefined, { panelURL: 'https://panel.example.org' }));
  assert.ok(messages.every(mail => mail.classroomNotice && mail.html.includes('https://panel.example.org/#/duyurular/odev')));
  assert.equal(Object.keys(state.fileJobs).length, 0);
  assert.ok(messages.some(mail => mail.subject.includes('Yeni ödev: Ödev 2')));
  assert.ok(messages.some(mail => mail.subject.includes('Yeni ödev: Yeni ödev')));

  // A legacy snapshot cannot delete the newly accessible materials.
  const { courseWorkMaterial, ...legacy } = a;
  sync([legacy, b], 1);
  assert.equal(view().tasks.length, 4);
  assert.equal(view().materials.length, 4);
  courseWorkMaterial.push({ id: '24', title: 'Hafta 13', alternateLink: 'https://classroom.google.com/c/1/m/24/details' });
  sync([a, b]);
  assert.equal(view().tasks.length, 4);
  assert.equal(view().materials.length, 5);
  assert.equal(Object.keys(state.fileJobs).length, 0);
  const change = Object.values(state.pending).find(entry => entry.item.title === 'Hafta 13');
  const notice = digest('Classroom', [change], String);
  assert.match(notice.subject, /Yeni dosya: Hafta 13/);
  assert.ok(notice.html.includes('href="https://classroom.google.com/c/1/m/24/details"'));
});

test('the first PDF added to an existing Classroom announcement sends exactly one update', () => {
  const state = emptyState(), bridge = {};
  const site = saveSite(state, { base_url: 'https://classroom.google.com/' });
  const notice = { id: '20', text: 'Ödev yönergesi' };
  const course = { id: '1', name: 'A', announcements: [notice], courseWork: [] };
  const sync = now => importClassroomScriptSnapshot(state, site, bridge, readClassroomScriptSnapshot({
    source: '11111111-1111-4111-8111-111111111111', capturedAt: now, courses: [course], attachmentVersion: 2,
  }, now), now);
  sync(1000);
  assert.equal(Object.keys(state.pending).length, 0);
  notice.materials = [{ link: { title: 'Ödev.pdf', url: 'https://example.edu/odev.pdf' } }];
  sync(2000);
  sync(3000);
  assert.deepEqual(Object.values(state.pending).map(change => change.type), ['updated']);
  assert.equal(Object.values(state.pending)[0].item.files[0].name, 'Ödev.pdf');
});
