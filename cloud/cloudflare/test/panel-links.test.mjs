import test from 'node:test';
import assert from 'node:assert/strict';
import { digest, panelLink } from '../src/core.js';

test('announcement PDFs and external resources use the announcement filter in both mail formats', () => {
  const panel = 'https://panel.example.org';
  for (const extra of [{ files: [{ name: 'Ödev.pdf', url: 'https://school.example.org/odev.pdf' }] },
    { links: [{ title: 'Excel', url: 'https://school.example.org/grup.xlsx' }] }, {}]) {
    const item = { kind: 'announcement', title: 'Grup ödevi', ...extra };
    const mail = digest('ÜBYS', [{ type: 'new', item, detectedAt: 0 }], String, undefined, { panelURL: panel });
    assert.ok(mail.body.includes(`${panel}/#/duyurular/duyuru`));
    assert.ok(mail.html.includes(`href="${panel}/#/duyurular/duyuru"`));
    assert.doesNotMatch(mail.body + mail.html, /#\/(?:dosyalar|teslimler|duyurular\/odev)/);
  }
});

test('panel links open actual assignments and exams through their filters, with public updates kept separate', () => {
  const panel = 'https://panel.example.org';
  for (const [kind, route] of Object.entries({
    grade: 'notlar', assignment: 'duyurular/odev', material: 'dosyalar', announcement: 'duyurular/duyuru',
    quiz: 'duyurular/sinav', exam: 'duyurular/sinav', event: 'duyurular', news: 'akis',
  })) assert.equal(panelLink(panel, { kind }), `${panel}/#/${route}`);
  assert.equal(panelLink(panel, { kind: 'event', id: 'exams/ders/online/1', fields: { Tür: 'Çevrimiçi sınav' } }),
    panel + '/#/duyurular/sinav');
  for (const bad of ['', 'http://panel.example', 'https://panel.example/yol', 'javascript:alert(1)'])
    assert.equal(panelLink(bad, { kind: 'announcement' }), '');
});
