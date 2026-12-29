// Kadran kurulum yardımcısı. Tarayıcıda açılan sayfaya yalnızca bu bilgisayardan (127.0.0.1) ve bu oturumun anahtarıyla ulaşılır.
// Gmail uygulama şifresi yalnızca Google'ın posta sunucusunda denenir ve data/cloudflare/secrets.json içine yazılır.
import http from 'node:http';
import tls from 'node:tls';
import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { access, chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKER = path.join(ROOT, 'cloud/cloudflare'), UI = path.join(WORKER, 'ui');
const DATA = process.env.KADRAN_DATA || path.join(ROOT, 'data/cloudflare');
const API = process.env.KADRAN_CF_API || 'https://api.cloudflare.com/client/v4';
export const NAME = 'unitakip'; // Panel adresinin ilk parçası. Diğer yönetim komutları da bu adı kullanır.

export class SetupError extends Error {}
const stop = (message) => { throw new SetupError(message); };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- Komutlar ----------
const env = { ...process.env, PATH: path.dirname(process.execPath) + path.delimiter + process.env.PATH, WRANGLER_SEND_METRICS: 'false', FORCE_COLOR: '0' };
function run(args, { cwd = WORKER, onLine = () => {}, extra = {}, timeout = 15 * 60000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '', tail = '';
    const read = (chunk) => { out = (out + chunk).slice(-200000); tail += chunk; const lines = tail.split(/\r?\n/); tail = lines.pop(); lines.forEach(onLine); };
    child.stdout.setEncoding('utf8').on('data', read); child.stderr.setEncoding('utf8').on('data', read);
    const timer = setTimeout(() => child.kill(), timeout);
    child.on('error', reject);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
    run.last = child;
  });
}
function npmCli() {
  const bin = path.dirname(process.execPath);
  const found = [path.join(bin, '../lib/node_modules/npm/bin/npm-cli.js'), path.join(bin, 'node_modules/npm/bin/npm-cli.js'), '/usr/share/nodejs/npm/bin/npm-cli.js'].find(existsSync);
  return found || stop('npm bulunamadı. Node.js 24 sürümünü nodejs.org adresinden kurup yeniden dene.');
}
const wrangler = (args, options) => run([path.join(WORKER, 'node_modules/wrangler/bin/wrangler.js'), ...args], options);

// ---------- Cloudflare ----------
async function token() {
  const { code, out } = await wrangler(['auth', 'token', '--json'], { timeout: 60000 });
  if (code) return null;
  try { return JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)).token || null; } catch { return null; }
}
async function cloudflare(key, address, options = {}) {
  let response;
  try {
    response = await fetch(API + address, { ...options, redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${key}`, ...(options.body && { 'Content-Type': 'application/json' }) } });
  } catch { stop('Cloudflare’a ulaşılamadı. İnternet bağlantını kontrol edip yeniden dene.'); }
  return { status: response.status, ...(await response.json().catch(() => ({}))) };
}
/** Hesapta aynı adla kurulu bir Worker varsa ne olduğu. Tanınmayan bir Worker'ın üstüne asla yazılmaz. */
export function inspectWorker({ status, result }) {
  if (status === 404) return { state: 'none' };
  if (status !== 200) return { state: 'unknown' };
  const bindings = result?.bindings || [], text = (name) => bindings.find((b) => b.name === name)?.text;
  const monitor = bindings.find((b) => b.name === 'MONITOR');
  if (monitor?.type !== 'durable_object_namespace' || monitor.class_name !== 'Monitor' || !bindings.some((b) => b.name === 'STATE_KEY')) return { state: 'foreign' };
  return { state: text('KADRAN_REVISION') ? 'managed' : 'installed', vars: Object.fromEntries(bindings.filter((b) => b.type === 'plain_text').map((b) => [b.name, b.text])) };
}

// ---------- Gmail ----------
export function mailbox({ gmail, sifre, alici }) {
  const username = String(gmail || '').trim().toLowerCase(), to = String(alici || '').trim() || username, password = String(sifre || '').replace(/\s/g, '');
  if (!/^[a-z0-9._%+-]{1,64}@(?:gmail|googlemail)\.com$/.test(username)) stop('Gönderen adres bir Gmail adresi olmalı.');
  if (!/^[^\s@<>"',;]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/i.test(to)) stop('Bildirimlerin gideceği e-posta adresini kontrol et.');
  if (!/^[a-zA-Z0-9]{16}$/.test(password)) stop('Uygulama şifresi 16 harften oluşur. Gmail şifreni değil, Google’ın verdiği 16 harfi yapıştır.');
  return { username, password, to };
}
/** Yalnızca giriş dener, e-posta göndermez. */
export function checkGmail({ username, password }, connect = tls.connect) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: 'smtp.gmail.com', port: 465, servername: 'smtp.gmail.com' });
    const steps = [`EHLO kadran.local\r\n`, `AUTH PLAIN ${Buffer.from(`\0${username}\0${password}`).toString('base64')}\r\n`];
    let buffer = '', done = false;
    const finish = (error) => { if (done) return; done = true; clearTimeout(timer); try { socket.end('QUIT\r\n'); } catch {} error ? reject(error) : resolve(); };
    const timer = setTimeout(() => finish(new SetupError('Gmail yanıt vermedi. Bir dakika sonra yeniden dene.')), 20000);
    socket.setEncoding('utf8');
    socket.on('data', (chunk) => {
      buffer += chunk;
      const last = buffer.split('\r\n').at(-2);
      if (!buffer.endsWith('\r\n') || !/^\d{3} /.test(last || '')) return;
      const code = Number(last.slice(0, 3)); buffer = '';
      if (code === 235) return finish();
      if (code >= 400) return finish(new SetupError(code === 535 || code === 534 ? 'Gmail bu adresi veya uygulama şifresini kabul etmedi. Yeni bir uygulama şifresi oluşturup dene.' : 'Gmail girişi tamamlanamadı. Biraz sonra yeniden dene.'));
      const next = steps.shift();
      if (next) socket.write(next); else finish(new SetupError('Gmail beklenmeyen bir yanıt verdi.'));
    });
    socket.on('error', () => finish(new SetupError('Gmail’e bağlanılamadı. İnternetini veya güvenlik duvarını kontrol et.')));
  });
}

// ---------- Yerel gizli paket (prepare.py ile aynı biçim) ----------
const read = async (file) => { try { return JSON.parse(await readFile(path.join(DATA, file), 'utf8')); } catch (error) { if (error.code === 'ENOENT') return null; stop(`${path.join(DATA, file)} okunamadı. Dosyayı yedekleyip kontrol et.`); } };
async function save(file, value) {
  await mkdir(DATA, { recursive: true, mode: 0o700 }); await chmod(DATA, 0o700).catch(() => {});
  const temporary = path.join(DATA, `.${file}-${process.pid}.tmp`);
  await writeFile(temporary, JSON.stringify(value), { mode: 0o600 });
  await rename(temporary, path.join(DATA, file));
}
export function packSecrets(mail, previous) {
  let platforms = {};
  if (previous?.CONFIG_PARTS) {
    try { platforms = JSON.parse(Array.from({ length: Number(previous.CONFIG_PARTS) }, (_, i) => previous[`CONFIG_${i}`]).join('')).platforms || {}; } catch {}
  }
  const ascii = JSON.stringify({ to: mail.to, smtp: { username: mail.username, password: mail.password }, platforms })
    .replace(/[\u0080-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const parts = ascii.match(/[\s\S]{1,4000}/g);
  return { CONFIG_PARTS: String(parts.length), ...Object.fromEntries(parts.map((part, i) => [`CONFIG_${i}`, part])),
    STATE_KEY: previous?.STATE_KEY || randomBytes(32).toString('base64'), ADMIN_TOKEN: previous?.ADMIN_TOKEN || randomBytes(48).toString('base64url') };
}

// ---------- Durum ----------
const state = { hazirlik: 'bekliyor', satir: '', cloudflare: null, gmail: null, kurulum: null, hata: null };
let key = null, busy = '';
async function exclusive(name, action) {
  if (busy) stop('Önceki adım sürüyor. Bitmesini bekle.');
  busy = name;
  try { return await action(); } finally { busy = ''; }
}

async function prepare() {
  state.hazirlik = 'suruyor';
  const cli = npmCli();
  // Sırayla: aynı anda iki kurulum yavaş bağlantıda ve az bellekte takılabiliyor.
  for (const [label, prefix, probe] of [['Sunucu parçaları indiriliyor', WORKER, 'node_modules/wrangler/bin/wrangler.js'], ['Panel parçaları indiriliyor', UI, 'node_modules/vite/bin/vite.js']]) {
    state.satir = label;
    const stamp = path.join(prefix, 'node_modules/.kadran-kurulum'), lock = await readFile(path.join(prefix, 'package-lock.json'), 'utf8');
    const ready = existsSync(path.join(prefix, probe)) && (await readFile(stamp, 'utf8').catch(() => '')) === lock;
    if (ready) continue;
    const { code } = await run([cli, 'ci', '--no-audit', '--no-fund'], { cwd: prefix });
    if (code) stop('Gerekli parçalar indirilemedi. İnternetini kontrol et, sonra Yeniden dene’ye bas.');
    await writeFile(stamp, lock);
  }
  state.hazirlik = 'tamam'; state.satir = '';
  await account();
}

async function account(chosen) {
  key = await token();
  if (!key) { state.cloudflare = { durum: 'giris' }; return; }
  const list = await cloudflare(key, '/accounts');
  if (list.status !== 200 || !list.result?.length) { key = null; state.cloudflare = { durum: 'giris' }; return; }
  const accounts = list.result.map(({ id, name }) => ({ id, name }));
  const current = accounts.find((entry) => entry.id === chosen) || (accounts.length === 1 ? accounts[0] : null);
  if (!current) { state.cloudflare = { durum: 'sec', hesaplar: accounts }; return; }
  const base = `/accounts/${current.id}/workers`;
  const [subdomain, worker] = await Promise.all([cloudflare(key, `${base}/subdomain`), cloudflare(key, `${base}/scripts/${NAME}/settings`)]);
  const found = inspectWorker(worker), local = Boolean((await read('secrets.json'))?.STATE_KEY);
  if (found.state === 'unknown') stop('Cloudflare hesabı okunamadı. Biraz sonra yeniden dene.');
  state.cloudflare = { durum: 'tamam', hesap: current, hesaplar: accounts, alan: subdomain.result?.subdomain || null, mevcut: found.state, yerel: local };
  account.vars = found.vars || {};
}

let login = null;
function signIn() {
  if (login) login.kill();
  // Wrangler izin sayfasını tarayıcıda kendisi açar ve yanıtı yalnızca bu bilgisayarda bekler.
  const work = wrangler(['login'], { timeout: 5 * 60000, onLine: (line) => { const link = /https:\/\/dash\.cloudflare\.com\/oauth2\/\S+/.exec(line)?.[0]; if (link) state.cloudflare = { durum: 'bekliyor', adres: link }; } });
  login = run.last;
  const mine = login;
  state.cloudflare = { durum: 'bekliyor' };
  work.then(async ({ code }) => {
    if (login !== mine) return;
    login = null;
    if (code) { state.cloudflare = { durum: 'giris', hata: 'Cloudflare izni tamamlanmadı. Yeniden dene.' }; return; }
    await account();
  }).catch(report);
}
function report(error) {
  state.hata = error instanceof SetupError ? error.message : 'Beklenmeyen bir sorun çıktı. Kurulumu kapatıp yeniden aç.';
}

export function subdomainName(value) {
  const name = String(value || '').trim().toLowerCase();
  return /^[a-z0-9](?:[a-z0-9-]{1,40}[a-z0-9])?$/.test(name) && !name.includes('--') ? name : stop('Adres yalnızca küçük harf, rakam ve tire içerebilir, en az 3 karakter olmalı.');
}

/** Kurulu panelin kendi değerleri korunur; yapılandırmadaki varsayılanlar üstüne yazmaz. */
export function deployArguments({ panel, mode, vars = {}, secrets }) {
  const values = mode === 'guncelle' ? Object.fromEntries(['LIVE_ENABLED', 'CLASSROOM_BROKER_URL', 'PANEL_URL'].filter((name) => vars[name]).map((name) => [name, vars[name]])) : {};
  values.PANEL_URL ||= panel;
  return ['deploy', '--keep-vars', ...Object.entries(values).flatMap(([name, value]) => ['--var', `${name}:${value}`]), ...(secrets ? ['--secrets-file', secrets] : [])];
}

async function manage(panel, admin, action, method = 'POST') {
  const response = await fetch(new URL(action, panel), { method, headers: { Authorization: `Bearer ${admin}` }, redirect: 'error', signal: AbortSignal.timeout(60000) });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, body };
}

async function install({ alan }) {
  const cf = state.cloudflare;
  if (state.hazirlik !== 'tamam' || cf?.durum !== 'tamam') stop('Önce Cloudflare hesabını bağla.');
  if (cf.mevcut === 'foreign') stop(`Bu hesapta “${NAME}” adında başka bir Worker var. Üstüne yazmamak için kurulum durdu.`);
  if (cf.mevcut === 'managed') stop('Bu hesaptaki Kadran panelden güncelleniyor. Yeni sürüm için panelinde Ayarlar → Sürüm bölümünü aç.');
  const secrets = await read('secrets.json');
  const mode = cf.mevcut === 'installed' ? 'guncelle' : 'kur';
  if (mode === 'kur' && !secrets?.CONFIG_PARTS) stop('Önce Gmail’i bağla.');
  const step = (metin, adim) => { state.kurulum = { durum: 'suruyor', metin, adim }; };
  if (!cf.alan) {
    step('Panel adresin ayrılıyor', 1);
    const name = subdomainName(alan);
    const result = await cloudflare(key, `/accounts/${cf.hesap.id}/workers/subdomain`, { method: 'PUT', body: JSON.stringify({ subdomain: name }) });
    if (result.status !== 200) stop('Bu adres alınamadı, başkası kullanıyor olabilir. Farklı bir ad dene.');
    cf.alan = result.result?.subdomain || name;
  }
  const panel = (mode === 'guncelle' && account.vars.PANEL_URL) || `https://${NAME}.${cf.alan}.workers.dev`;
  // Bulutta panel varken başka bir anahtar yüklemek kayıtlı verileri okunamaz yapar. Yerel paket ancak bu panele aitse yüklenir.
  const own = mode === 'kur' || Boolean(secrets?.ADMIN_TOKEN) && await manage(panel, secrets.ADMIN_TOKEN, '/status', 'GET').then((r) => r.ok).catch(() => false);
  step('Panel hazırlanıyor', 2);
  const build = await run([path.join(UI, 'node_modules/vite/bin/vite.js'), 'build'], { cwd: UI });
  if (build.code) stop('Panel derlenemedi. Kurulumu yeniden aç, sorun sürerse GitHub’da bildir.');
  step('Cloudflare’a yükleniyor', 3);
  const deploy = await wrangler(deployArguments({ panel, mode, vars: account.vars, secrets: own && secrets?.CONFIG_PARTS ? path.join(DATA, 'secrets.json') : null }), { extra: { CLOUDFLARE_ACCOUNT_ID: cf.hesap.id } });
  if (deploy.code) stop(/verif(?:y|ied).{0,40}email|10034/i.test(deploy.out) ? 'Cloudflare e-posta adresini doğrulamanı istiyor. Gelen kutundaki bağlantıya basıp yeniden dene.' : 'Cloudflare yüklemeyi tamamlayamadı. Biraz sonra yeniden dene.');
  cf.mevcut = 'installed'; account.vars = { ...account.vars, PANEL_URL: panel };
  step('Panelin açılması bekleniyor. Yeni adreslerde birkaç dakika sürebilir', 4);
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    if (i) await sleep(5000);
    ready = await fetch(new URL('/health', panel), { redirect: 'error', signal: AbortSignal.timeout(8000) }).then((r) => r.ok).catch(() => false);
  }
  if (!ready) stop('Panel yüklendi ama adresi henüz açılmadı. Birkaç dakika sonra Kur’a yeniden bas, kaldığı yerden sürer.');
  if (own) {
    step('Gmail ve takip açılıyor', 5);
    // Yeni sürüm bütün Cloudflare noktalarına birkaç saniyede yayılır.
    let mail = { ok: false };
    for (let i = 0; i < 4 && !mail.ok; i++) { if (i) await sleep(5000); mail = await manage(panel, secrets.ADMIN_TOKEN, '/smtp-check').catch(() => ({ ok: false })); }
    if (!mail.ok) stop('Panel kuruldu ama Gmail bağlantısı doğrulanamadı. Biraz sonra Kur’a yeniden bas.');
    const start = await manage(panel, secrets.ADMIN_TOKEN, '/start').catch(() => ({ ok: false }));
    if (!start.ok) stop('Panel kuruldu ama takip başlatılamadı. Biraz sonra Kur’a yeniden bas.');
    await save('deployment.json', { url: panel.replace(/\/?$/, '/') });
  }
  state.kurulum = { durum: 'tamam', adres: panel, guncelleme: mode === 'guncelle' };
  if (!process.env.KADRAN_SESSIZ) open(`${panel}/#/siteler/bagla`);
}

// ---------- Yerel sayfa ----------
export function open(address) {
  const [command, args] = process.platform === 'darwin' ? ['open', [address]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', address]] : ['xdg-open', [address]];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => console.log('Tarayıcı açılamadı. Bu adresi elle aç:', address)).unref();
}
const FILES = { '/': ['kurulum/index.html', 'text/html; charset=utf-8'], '/favicon.svg': ['cloud/cloudflare/ui/public/favicon.svg', 'image/svg+xml'], '/arka.webp': ['cloud/cloudflare/ui/public/manzara/vadi-sabah.webp', 'image/webp'], '/arka-m.webp': ['cloud/cloudflare/ui/public/manzara/vadi-sabah-m.webp', 'image/webp'],
  '/geist.woff2': ['cloud/cloudflare/ui/src/ufuk/assets/geist-latin-wght-normal-BgDaEnEv.woff2', 'font/woff2'], '/geist-ext.woff2': ['cloud/cloudflare/ui/src/ufuk/assets/geist-latin-ext-wght-normal-DC-KSUi6.woff2', 'font/woff2'] };

export function createServer(secret) {
  const expected = Buffer.from(secret);
  const allowed = (request) => { const given = Buffer.from(String(request.headers['x-kadran'] || '')); return given.length === expected.length && timingSafeEqual(given, expected); };
  return http.createServer(async (request, response) => {
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'" };
    const reply = (status, value) => { response.writeHead(status, { ...headers, 'Content-Type': 'application/json' }); response.end(JSON.stringify(value)); };
    try {
      const host = `127.0.0.1:${request.socket.localPort}`, url = new URL(request.url, `http://${host}`);
      // Başka bir site tarayıcı üzerinden bu sunucuya istek gönderemez.
      if (request.headers.host !== host || (request.headers.origin && request.headers.origin !== `http://${host}`)) return reply(403, { hata: 'Bu sayfa yalnızca kurulum penceresinden açılır.' });
      if (request.method === 'GET' && Object.hasOwn(FILES, url.pathname)) {
        const [file, type] = FILES[url.pathname];
        response.writeHead(200, { ...headers, 'Content-Type': type });
        return response.end(await readFile(path.join(ROOT, file)));
      }
      if (!url.pathname.startsWith('/api/')) return reply(404, { hata: 'Bulunamadı.' });
      if (!allowed(request)) return reply(401, { hata: 'Oturum geçersiz. Kurulumu yeniden aç.' });
      const action = url.pathname.slice(5);
      if (request.method === 'GET' && action === 'durum') return reply(200, { ...state, ad: NAME, mesgul: busy });
      if (request.method !== 'POST') return reply(405, { hata: 'Geçersiz istek.' });
      let text = '';
      for await (const chunk of request) { text += chunk; if (text.length > 4000) return reply(413, { hata: 'İstek çok büyük.' }); }
      const body = text ? JSON.parse(text) : {};
      state.hata = null;
      if (action === 'yeniden') { if (state.hazirlik !== 'suruyor') { state.hazirlik = 'suruyor'; prepare().catch((error) => { state.hazirlik = 'hata'; report(error); }); } }
      else if (action === 'cloudflare') { if (state.hazirlik !== 'tamam') stop('Hazırlık sürüyor.'); signIn(); }
      else if (action === 'hesap') await exclusive('hesap', () => account(String(body.id || '')));
      else if (action === 'gmail') await exclusive('gmail', async () => {
        const mail = mailbox(body);
        await checkGmail(mail);
        if (state.cloudflare?.mevcut !== 'installed' || state.cloudflare.yerel) { await save('secrets.json', packSecrets(mail, await read('secrets.json'))); if (state.cloudflare) state.cloudflare.yerel = true; }
        state.gmail = { gonderen: mail.username, alici: mail.to };
      });
      else if (action === 'kur') { if (busy) stop('Kurulum sürüyor.'); state.kurulum = { durum: 'suruyor', metin: 'Başlıyor', adim: 0 }; exclusive('kur', () => install(body)).catch((error) => { state.kurulum = null; report(error); }); }
      else if (action === 'kapat') { reply(200, { tamam: true }); setTimeout(() => process.exit(0), 300); return; }
      else return reply(404, { hata: 'Bulunamadı.' });
      reply(200, { ...state, ad: NAME });
    } catch (error) {
      reply(error instanceof SetupError ? 400 : 500, { hata: error instanceof SetupError ? error.message : 'İstek işlenemedi.' });
    }
  });
}

async function main() {
  await access(path.join(WORKER, 'package-lock.json')).catch(() => stop('Kadran dosyaları eksik. Klasörü yeniden indir.'));
  const secret = randomBytes(24).toString('base64url');
  const server = createServer(secret);
  await new Promise((resolve, reject) => server.once('error', reject).listen(Number(process.env.KADRAN_PORT) || 0, '127.0.0.1', resolve));
  const address = `http://127.0.0.1:${server.address().port}/#${secret}`;
  console.log(`\n  Kadran kurulumu tarayıcında açılıyor.\n  Açılmazsa bu adresi kopyala: ${address}\n\n  Kurulum bitene kadar bu pencereyi kapatma.\n`);
  if (!process.env.KADRAN_SESSIZ) open(address);
  prepare().catch((error) => { state.hazirlik = 'hata'; report(error); });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((error) => { console.error(error instanceof SetupError ? error.message : 'Kurulum açılamadı.'); process.exitCode = 1; });
