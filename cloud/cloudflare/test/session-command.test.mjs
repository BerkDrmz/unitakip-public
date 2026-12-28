// Panelde kopyalanan oturum yenileme komutu: tek satır, her Terminal penceresinde çalışır, kabuk enjeksiyonuna kapalı.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { normalizeDirectory, sessionCommand, validDirectory } from '../ui/src/lib/session-command.js';

const ubys = { id: 'ubys', type: 'webpages', origin: 'config', url: 'https://ubys.bartin.edu.tr/' };

test('the copied command changes into the project folder and uses the project Python', () => {
  assert.equal(sessionCommand(ubys, '/Volumes/Disk/okul/unitakip'),
    "cd '/Volumes/Disk/okul/unitakip' && .venv/bin/python cloud/cloudflare/refresh-session.py ubys");
  assert.equal(sessionCommand(ubys, '~/Belgeler/uni takip'), "cd ~/'Belgeler/uni takip' && .venv/bin/python cloud/cloudflare/refresh-session.py ubys");
  assert.equal(sessionCommand(ubys, ''), '.venv/bin/python cloud/cloudflare/refresh-session.py ubys');
  assert.doesNotMatch(sessionCommand(ubys, '/a'), /\n/);
});

test('paths dragged from Finder are cleaned and unsafe values rejected', () => {
  assert.equal(normalizeDirectory('/Volumes/My\\ Disk/unitakip/ '), '/Volumes/My Disk/unitakip');
  assert.equal(normalizeDirectory("'/Users/a/uni takip'"), '/Users/a/uni takip');
  assert.equal(normalizeDirectory('/'), '/');
  for (const bad of ['unitakip', 'C:\\unitakip', '/a\nrm -rf ~', '', 'x'.repeat(5)]) assert.equal(validDirectory(bad), false, bad);
  assert.equal(validDirectory('/Users/a/unitakip'), true);
});

test('quotes and shell metacharacters in the folder or site address stay literal', () => {
  const dir = "/tmp/it's $(touch pwned) `id` ; echo";
  const panelSite = { id: 'site-1', type: 'webpages', origin: 'panel', url: "https://x.edu.tr/?a=1&b='$(id)'" };
  const command = sessionCommand(panelSite, dir);
  // sh ile yalnızca argümanları yazdır: hiçbir alt komut çalışmamalı, değerler aynen geri gelmeli.
  const echoed = execFileSync('sh', ['-c', command.replace(/^cd /, "printf '%s\\n' ").replace(' && .venv/bin/python cloud/cloudflare/refresh-session.py site-1 --type webpages --url ', ' ')], { encoding: 'utf8' });
  assert.deepEqual(echoed.trim().split('\n'), [dir, panelSite.url]);
});
