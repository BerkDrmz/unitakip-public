import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import { checkGmail, createServer, deployArguments, inspectWorker, mailbox, packSecrets, subdomainName } from '../../../kurulum/kur.mjs';
import { configuration } from '../src/runtime.js';

const password = 'abcdefghijklmnop';
const kadran = (extra = []) => ({ status: 200, result: { bindings: [{ name: 'MONITOR', type: 'durable_object_namespace', class_name: 'Monitor' }, { name: 'STATE_KEY', type: 'secret_text' }, ...extra] } });

test('the installer never overwrites an unknown Worker and leaves panel-managed ones alone', () => {
  assert.equal(inspectWorker({ status: 404 }).state, 'none');
  assert.equal(inspectWorker({ status: 500 }).state, 'unknown');
  assert.equal(inspectWorker({ status: 200, result: { bindings: [{ name: 'X', type: 'plain_text', text: '1' }] } }).state, 'foreign');
  assert.deepEqual(inspectWorker(kadran([{ name: 'PANEL_URL', type: 'plain_text', text: 'https://a.example' }])), { state: 'installed', vars: { PANEL_URL: 'https://a.example' } });
  assert.equal(inspectWorker(kadran([{ name: 'KADRAN_REVISION', type: 'plain_text', text: 'a'.repeat(40) }])).state, 'managed');
});

test('an update keeps the installed address and settings and uploads no new keys', () => {
  const args = deployArguments({ panel: 'https://yeni.example', mode: 'guncelle', vars: { PANEL_URL: 'https://eski.example', LIVE_ENABLED: 'false' }, secrets: null });
  assert.deepEqual(args, ['deploy', '--keep-vars', '--var', 'LIVE_ENABLED:false', '--var', 'PANEL_URL:https://eski.example']);
  assert.deepEqual(deployArguments({ panel: 'https://yeni.example', mode: 'kur', secrets: '/s.json' }), ['deploy', '--keep-vars', '--var', 'PANEL_URL:https://yeni.example', '--secrets-file', '/s.json']);
});

test('the mail form accepts a pasted app password and produces a package the Worker can read', () => {
  const mail = mailbox({ gmail: ' Ogrenci@Gmail.com ', sifre: 'abcd efgh ijkl mnop', alici: '' });
  assert.deepEqual(mail, { username: 'ogrenci@gmail.com', password, to: 'ogrenci@gmail.com' });
  for (const wrong of [{ gmail: 'a@okul.edu.tr', sifre: password }, { gmail: 'a@gmail.com', sifre: 'kisa' }, { gmail: 'a@gmail.com', sifre: password, alici: 'x' }]) assert.throws(() => mailbox(wrong));
  const first = packSecrets(mail, null), again = packSecrets(mail, first);
  assert.equal(again.STATE_KEY, first.STATE_KEY); assert.equal(again.ADMIN_TOKEN, first.ADMIN_TOKEN);
  assert.equal(Buffer.from(first.STATE_KEY, 'base64').length, 32);
  const platforms = { sanal: { type: 'moodle', base_url: 'https://moodle.example.com', display_name: 'Öğrenme '.repeat(700) } };
  const raw = JSON.stringify({ platforms }), old = { ...first, CONFIG_PARTS: '1', CONFIG_0: raw };
  const packed = packSecrets(mail, old), joined = Array.from({ length: +packed.CONFIG_PARTS }, (_, i) => packed[`CONFIG_${i}`]);
  assert.ok(joined.length > 1 && joined.every((part) => Buffer.byteLength(part) <= 4000));
  const config = configuration(joined.join(''));
  assert.equal(config.to, 'ogrenci@gmail.com'); assert.deepEqual(config.platforms, platforms);
  assert.throws(() => subdomainName('-x')); assert.throws(() => subdomainName('a.b')); assert.equal(subdomainName(' Kadran-12 '), 'kadran-12');
});

test('Gmail is only asked to sign in, and a rejected password is explained', async () => {
  const server = (final) => () => {
    const socket = new EventEmitter(); socket.sent = [];
    socket.setEncoding = () => {}; socket.end = () => {};
    socket.write = (line) => { socket.sent.push(line); queueMicrotask(() => socket.emit('data', line.startsWith('EHLO') ? '250-smtp\r\n250 AUTH PLAIN\r\n' : final)); };
    queueMicrotask(() => socket.emit('data', '220 hazır\r\n')); server.last = socket;
    return socket;
  };
  await checkGmail({ username: 'a@gmail.com', password }, server('235 ok\r\n'));
  assert.equal(server.last.sent.length, 2); assert.ok(server.last.sent.every((line) => /^(EHLO|AUTH)/.test(line)));
  await assert.rejects(checkGmail({ username: 'a@gmail.com', password }, server('535 5.7.8 kötü\r\n')), (error) => /uygulama şifresi/.test(error.message) && !error.message.includes(password));
});

test('the local setup page rejects other sites, other hosts and requests without the session key', async () => {
  const server = createServer('gizli-anahtar'); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address(), base = `http://127.0.0.1:${port}`;
  const raw = (headers) => new Promise((resolve) => http.get({ host: '127.0.0.1', port, path: '/api/durum', headers }, (r) => { r.resume(); resolve(r.statusCode); }));
  try {
    assert.equal((await fetch(base + '/')).status, 200);
    assert.equal((await fetch(base + '/../data/cloudflare/secrets.json')).status, 404);
    assert.equal((await fetch(base + '/api/durum')).status, 401);
    assert.equal(await raw({ 'X-Kadran': 'gizli-anahtar', Host: 'kotu.example' }), 403);
    assert.equal(await raw({ 'X-Kadran': 'gizli-anahtar', Origin: 'https://kotu.example' }), 403);
    const state = await fetch(base + '/api/durum', { headers: { 'X-Kadran': 'gizli-anahtar' } });
    assert.equal(state.status, 200);
    const install = await fetch(base + '/api/kur', { method: 'POST', headers: { 'X-Kadran': 'gizli-anahtar' }, body: '{' });
    assert.equal(install.status, 500);
  } finally { server.close(); }
});
