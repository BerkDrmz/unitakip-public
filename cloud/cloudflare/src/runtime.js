import { queueExamNotifications, refreshExamCalendar, retakeChoices } from './exam-calendar.js';
import { classroomSnapshot, isClassroomURL } from './classroom.js';
import { brokerSnapshot } from './classroom-broker-client.js';
import { PUBLIC_ANNOUNCEMENTS_FORMAT } from './web-announcements.js';
import { MonitorError, safeURL, assertLoggedIn, emptyState, webSnapshot, itemFingerprint, mergeSnapshot, queueNotice, flushQueue, digest, examPanelLink, withQuery, SUBREQUEST_BUDGET, recordUsage, usageStatus, fetchableURL, cookieHeader, updateCookies, ubysFileControl, ubysFileDetails, isAnnouncementAttachment, isYandexAnnouncementFile, announcementFileExtension } from './core.js';
import { courseCreditLookup } from './academic.js';
import { SiteClient } from './http.js';
import { completePdf, markPdfCheck, nextPdf, observePdf, PDF_LIMIT } from './pdf-changes.js';
import { watchPublicLinks, searchHomepage, sourceFailure } from './alternatives.js';
import { moodleSnapshot, moodleCall } from './moodle.js';
import { hash } from './hash.js';
import { address, smtp } from './smtp.js';
import { intervalMinutes, fileSource } from './panel.js';
import { deadlines, queueStatusReport, queueDeadlineReminders, reportStatus, platformFailure, platformRecovered } from './health.js';
import { queueConflictWarnings } from './conflicts.js';
import { beginGap, recordRead } from './monitor-history.js';
import { ensureSites, effectiveSites, withGradeSource, publicSiteURL, validId, credentialStatus, capabilities, panelLogin, credentialHash, sameBase, localPages, PRESETS } from './sites.js';
import { automaticUbysPages, findUbysPages, setUbysPages } from './ubys-pages.js';
import { startLogin, finishLogin, LOGIN_TTL } from './relogin.js';
const date = (time) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' }).format(time);

export function assignmentTest(config, platformName, now = Date.now()) {
  if (!validId(platformName) || !Object.hasOwn(config.platforms || {}, platformName)) throw new MonitorError('config', 'Deneme platformu geçersiz.');
  const name = config.platforms[platformName].display_name;
  const mail = digest(name, [{ type: 'new', detectedAt: now, previous: null,
    item: { title: 'Ödeviniz var', kind: 'assignment', course: 'Deneme Dersi',
      body: 'Bu bir DENEME bildirimidir. Gerçek bir ödev duyurusu değildir. Bu sitenin bildirim gönderimi test ediliyor.', url: '' } }], date);
  mail.subject = `[DENEME] [Kadran] ${name} — Ödeviniz var`;
  return mail;
}

export function configuration(raw, classroomOAuth = null, classroomBroker = null) {
  let config;
  try { config = JSON.parse(raw); } catch { throw new MonitorError('config', 'Bulut yapılandırması eksik.'); }
  address(config.to); address(config.smtp?.username);
  if (!/^[a-zA-Z0-9]{16}$/.test(config.smtp?.password || '') || !/@(?:gmail|googlemail)\.com$/i.test(config.smtp.username)) throw new MonitorError('config', 'Gmail uygulama şifresi eksik.');
  // Site sayısı sabit değildir (0..12). Kimlik bilgisi eksik bir site bütün kurulumu durdurmaz;
  // o site panelde "giriş gerekli" olarak görünür. Güvenlik kuralları ise kesindir.
  const entries = Object.entries(config.platforms || {});
  if (entries.length > 12) throw new MonitorError('config', 'En fazla 12 site desteklenir.');
  for (const [name, platform] of entries) {
    if (!validId(name) || !['moodle', 'webpages'].includes(platform.type)) throw new MonitorError('config', 'Desteklenmeyen site tanımı.');
    publicSiteURL(platform.base_url);
    const host = new URL(platform.base_url).hostname;
    for (const cookie of platform.cookies || []) if (!cookie.domain || cookie.domain.replace(/^\./, '') !== host) throw new MonitorError('config', 'İlgisiz site çerezi engellendi.');
    for (const page of platform.pages || []) safeURL(page.url, platform.base_url);
    if (platform.session_check_url) safeURL(platform.session_check_url, platform.base_url);
  }
  return { ...config, classroomOAuth, classroomBroker };
}

/** Kayıt ↔ Secrets birleşimi; state.sites yoksa mevcut kurulum aynı kimliklerle taşınır. */
export function siteSetup(config, state, now = Date.now()) {
  const changed = ensureSites(state, config, now);
  const { active, problems } = effectiveSites(state, config);
  for (const site of state.sites) {
    if (site.paused || problems[site.id] || !active[site.id] || active[site.id].type === 'classroom') continue;
    if (credentialStatus(site, config.platforms?.[site.id], panelLogin(state, site, config.platforms?.[site.id])) === 'missing') { delete active[site.id]; problems[site.id] = 'auth'; }
  }
  return { changed, active, problems };
}
export const siteName = (state, id) => state.sites?.find((site) => site.id === id)?.name || (id === 'system' ? 'Sistem' : id);
function recordProblem(state, id, code, now) {
  const record = state.platforms[id] ||= { items: {}, scopes: {}, guards: {}, lastSuccess: null };
  record.error = code;
  if (record.lastSuccess && code !== 'config') beginGap(record, now);
  if (record.lastSuccess) platformFailure(state, id, code, now);
}

function clientFor(platform, old, deadline, options) {
  const revision = hash({ token: platform.token || '', cookies: platform.cookies || [] });
  const client = new SiteClient({ ...platform, cookies: old?.credentialRevision === revision ? old.cookies : platform.cookies }, { ...options, deadline });
  client.revision = revision;
  if (platform.type === 'webpages') {
    const ubys = new URL(platform.base_url).origin === UBYS_ORIGIN && client.cookies.length;
    // Limit recovery traffic to one verification per site visit.
    let retried = false;
    if (platform.trackingMode) return client; // Anonim kaynakta aynı giriş sayfasını tekrar isteme.
    client.recoverPage = async (read, retryPage = true) => {
      let trusted = structuredClone(client.cookies);
      try { return await read(); }
      catch (error) {
        if (error.code !== 'auth') throw error;
        client.cookies = trusted;
        if (retried && !client.ubysSessionConfirmed) throw error;
      }
      if (!retried) {
        retried = true;
        if (ubys) {
          try { await checkWebSession(platform, client, true); }
          catch (error) { client.cookies = trusted; client.ubysSessionConfirmed = false; throw error; }
          client.ubysSessionConfirmed = true;
          if (!retryPage) return;
          trusted = structuredClone(client.cookies);
        }
        try { return await read(); }
        catch (error) {
          if (error.code !== 'auth') throw error;
          client.cookies = trusted;
          if (!client.ubysSessionConfirmed) throw error;
        }
      }
      throw new MonitorError('partial', 'ÜBYS oturumu açık ancak sayfa yeniden okunamadı.');
    };
  }
  if (platform.type === 'moodle') client.allowTokenCheck = true;
  return client;
}
function remember(state, name, client) {
  const record = state.platforms[name] ||= { items: {}, scopes: {}, guards: {}, lastSuccess: null };
  record.cookies = client.cookies; record.credentialRevision = client.revision;
}
async function snapshot(platform, client, now, previous, options) {
  const data = platform.type === 'classroom' ? await (platform.connection.broker ? brokerSnapshot : classroomSnapshot)(platform, client)
    : platform.type === 'moodle' ? await moodleSnapshot(platform, client, now)
      : await webSnapshot(platform, client, null, previous?.formats, previous, options);
  if (!data.complete.length) throw new MonitorError(data.errors[0]?.code || 'site', 'Hiçbir bölüm okunamadı.');
  return data;
}

/** Read-only, does not persist state, send mail, or arm the scheduler. */
export async function probe(config, options = {}) {
  const result = {};
  for (const [name, platform] of Object.entries(config.platforms)) {
    try {
      const data = await snapshot(withGradeSource(platform, config), clientFor(platform, null, Date.now() + 240000, options), Date.now());
      result[name] = { ok: !data.errors.length, items: data.items.length, scopes: data.complete.length, errors: data.errors };
    } catch (error) { result[name] = { ok: false, code: error.code || 'site' }; }
  }
  return result;
}

/** Gönderilebilir en eski bildirimin tespit zamanı. Duraklatılmış sitelerin bilerek bekletilen bildirimleri sayılmaz. */
export function oldestDeliverable(state) {
  const paused = new Set((state.sites || []).filter((site) => site.paused).map((site) => site.id));
  const times = Object.values(state.pending).filter((change) => !paused.has(change.platform)).map((change) => change.detectedAt).filter(Number.isFinite);
  return times.length ? Math.min(...times) : null;
}

export function status(state, store = null) {
  return { ...reportStatus(state), usage: usageStatus(state, Date.now(), store?.usage?.() ?? null), armed: Boolean(state.armed), intervalMinutes: intervalMinutes(state), lastTick: state.lastTick || null, lastScheduledAt: state.lastScheduledAt || null, lastScheduledSource: state.lastScheduledSource || null, scheduledRuns: state.scheduledRuns || 0, pending: Object.keys(state.pending).length, oldestPendingAt: oldestDeliverable(state),
    files: Object.keys(state.archive).length, platforms: Object.fromEntries(Object.entries(state.platforms).map(([name, record]) => [name,
      { lastSuccess: record.lastSuccess || null, error: record.error || null, items: Object.keys(record.items).length, partial: record.partial || [],
        ...(record.lastGradeCheckAt ? { lastGradeCheckAt: record.lastGradeCheckAt } : {}) }])) };
}

export async function baseline(config, store, options = {}) {
  const state = await store.load();
  if (state.armed) return status(state, store);
  // Each platform's baseline is complete or absent. One expired login cannot stop the others.
  const staged = structuredClone(state), now = Date.now(), deadline = now + 240000;
  const budget = { used: 0, limit: SUBREQUEST_BUDGET };
  const { active, problems } = siteSetup(config, staged, now);
  let successful = 0;
  const deferred = new Set();
  const failures = new Set(Object.values(problems));
  for (const [name, code] of Object.entries(problems)) recordProblem(staged, name, code, now);
  for (const [name, platform] of Object.entries(active)) {
    const client = clientFor(platform, staged.platforms[name], deadline, { ...options, budget }), startedWith = budget.used;
    try {
      watchPublicLinks(staged, name, client, platform, now);
      const data = await snapshot(platform, client, now, undefined, { readDetails: true });
      if (data.errors.length) throw new MonitorError('partial', 'Bu platformun başlangıcı eksik.');
      mergeSnapshot(staged, name, data, now, { downloadExisting: Boolean(platform.download_existing_files && platform.download_files) });
      successful++;
    } catch (error) {
      remember(staged, name, client);
      // Payı önceki siteler tükettiyse bu sitenin suçu yok: ilk takip kontrolünde sessizce başlatılır.
      if (startedWith > 0 && ['quota', 'deadline'].includes(error.code)) deferred.add(name);
      else {
        failures.add(error.code || 'site');
        if (!['quota', 'deadline', 'config'].includes(error.code)) recordRead(staged.platforms[name], false, now);
        platformFailure(staged, name, error.code || 'site', now);
      }
    }
    remember(staged, name, client);
  }
  // Hiç site yoksa (yeni kurulum; siteler panelden eklenecek) takip boş başlatılır. Panelden eklenen
  // her yeni site ilk kontrolde sessiz başlangıç yapar. Site varsa ama hiçbiri okunamadıysa başlatılmaz.
  const attempted = Object.keys(active).length + Object.keys(problems).length;
  if (!successful && attempted) {
    const code = failures.size === 1 ? [...failures][0] : 'site';
    throw new MonitorError(code, 'Hiçbir site başlatılamadı; eski durum korundu.');
  }
  staged.armed = true; staged.startedAt ||= now; staged.lastTick = now;
  staged.nextFullAt = now + intervalMinutes(staged) * 60000;
  if (deferred.size) {
    staged.fullRound = { startedAt: now, done: Object.keys(active).filter(name => !deferred.has(name)) };
    staged.nextFullAt = now;
  }
  await store.save(staged);
  return status(staged, store);
}

async function yandexPublicAttachment(url, fetcher, budget = null) {
  if (!isYandexAnnouncementFile({ url, announcement: true })) throw new MonitorError('unsafe', 'Yandex Disk bağlantısı geçersiz.');
  const options = { fetcher, budget, deadline: Date.now() + 55000 };
  const api = new URL('https://cloud-api.yandex.net/v1/disk/public/resources');
  api.searchParams.set('public_key', url);
  api.searchParams.set('fields', 'type,name,size,mime_type,file');
  const response = await new SiteClient({ base_url: api.origin }, options).request(api.href, { attempts: 1, timeoutMs: 12000 });
  let data, target;
  try {
    data = JSON.parse(response.text);
    target = new URL(data.file);
  } catch { throw new MonitorError('site', 'Yandex Disk doğrudan dosya bilgisi vermedi.'); }
  if (data.type !== 'file' || typeof data.name !== 'string' || !announcementFileExtension(data.name)) {
    throw new MonitorError('site', 'Yandex Disk paylaşımı desteklenen bir dosya değil.');
  }
  if (!Number.isSafeInteger(data.size) || data.size <= 0 || data.size > 20 * 1024 * 1024) {
    throw new MonitorError('size', 'Dosya 20 MB sınırını aşıyor.');
  }
  if (target.protocol !== 'https:' || target.port || target.username || target.password ||
      !['downloader.disk.yandex.ru', 'downloader.dst.yandex.ru'].includes(target.hostname) || !target.pathname.startsWith('/disk/')) {
    throw new MonitorError('unsafe', 'Yandex Disk dosya adresi doğrulanamadı.');
  }
  // Yandex's downloader may issue one signed redirect to its file storage.
  // A fresh client never sends the school's session cookies to either host.
  const download = async (url, init) => {
    const response = await fetcher(url, init);
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    await response.body?.cancel().catch(() => {});
    let storage;
    try { storage = new URL(response.headers.get('location') || '', url); } catch { /* reject below */ }
    if (!storage || storage.origin !== 'https://mds.storage.yandex.net' || storage.username || storage.password ||
        !storage.pathname.startsWith('/rdisk/')) {
      throw new MonitorError('unsafe', 'Yandex Disk depolama adresi doğrulanamadı.');
    }
    if (budget) {
      if (budget.used >= budget.limit) throw new MonitorError('quota', 'Dosya sonraki kontrolde indirilecek.');
      budget.used++;
    }
    const file = await fetcher(storage.href, init);
    if (file.status >= 300 && file.status < 400) {
      await file.body?.cancel().catch(() => {});
      throw new MonitorError('unsafe', 'Yandex Disk beklenmeyen yönlendirme döndürdü.');
    }
    return file;
  };
  const file = await new SiteClient({ base_url: target.origin }, { ...options, fetcher: download })
    .request(target.href, { binary: true, attempts: 1, timeoutMs: 16000 });
  if (file.bytes.length !== data.size) throw new MonitorError('site', 'Yandex Disk dosyayı eksik gönderdi.');
  return { bytes: file.bytes, name: data.name.slice(0, 180), type: file.headers.get('content-type') || String(data.mime_type || '') };
}

async function validateAnnouncementAttachment(bytes, type, name) {
  const prefix = new TextDecoder().decode(bytes.subarray(0, 1024)).trimStart();
  if (!prefix || /^<(?:!doctype|html|script|head|body)/i.test(prefix) || /text\/html|application\/json/i.test(type)) {
    throw new MonitorError('site', 'Geçerli duyuru eki alınamadı.');
  }
  if (announcementFileExtension(name) !== 'pdf' && !/^application\/pdf\b/i.test(type)) return bytes;
  const pdf = await pdfResponse(new Response(bytes, { headers: { 'Content-Type': type } }), name);
  return new Uint8Array(await new Response(pdf.body).arrayBuffer());
}

async function fileDigest(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2, '0')).join('');
}

// A best-effort conditional read only after the main scan and outgoing mail.
// The normal queue delivers a confirmed change on the next available flush.
export async function recheckPdf(state, sites, getClient, store, now, deadline, budget) {
  if (budget.limit - budget.used < 3 || Date.now() >= deadline - 35000) return;
  const candidate = nextPdf(state, sites, now, name => {
    const client = getClient(name);
    return !client.retryLater && client.ubysSessionConfirmed !== false;
  });
  if (!candidate) return;
  const { site, key, file, tag } = candidate, client = getClient(site), platform = sites[site];
  const used = budget.used;
  markPdfCheck(state, candidate, now);
  try {
    const url = platform.type === 'moodle' ? withQuery(candidate.url, { token: platform.token }) : candidate.url;
    const response = await client.request(url, { binary: true, attempts: 1, timeoutMs: 3500, pdfProbe: { tag, limit: PDF_LIMIT } });
    if (response.status !== 200) return;
    const type = response.headers.get('content-type') || '';
    let bytes = response.bytes;
    if (isAnnouncementAttachment(file)) bytes = await validateAnnouncementAttachment(bytes, type, file.name);
    if (/html|json/i.test(type) || !completePdf(bytes)) return;
    const sha = await fileDigest(bytes), archived = state.archive[key];
    if (archived && archived.sha !== sha && !Object.values(state.archive).some(entry => entry.sha === sha)) {
      await store.archive(sha, bytes);
    }
    await observePdf(state, platform, { ...candidate, platform: site }, store, now,
      { bytes, sha, headers: response.headers, archived: Boolean(archived) });
    if (archived && archived.sha !== sha) state.archive[key] = { ...archived, sha, size: bytes.length };
  } catch { /* A failed probe never replaces the last good PDF or changes the site's login status. */ }
  finally {
    recordUsage(state, now, { run: false, requests: budget.used - used });
    state.usage.peak = Math.max(state.usage.peak, budget.used);
    await store.save(state);
  }
}

async function files(state, sites, getClient, store, now, deadline, budget) {
  let count = 0;
  for (const job of Object.values(state.fileJobs)) {
    if (count >= 2 || Date.now() > deadline - 60000 || (budget && budget.used >= budget.limit)) break;
    const platform = sites[job.platform];
    if (!platform) continue;
    const announcement = isAnnouncementAttachment(job.file), yandex = isYandexAnnouncementFile(job.file);
    if (yandex && budget && budget.limit - budget.used < 3) continue;
    // Retry jobs deferred before support for the provider's storage redirect was added.
    if (yandex && job.yandexDownloadVersion !== 1) {
      job.yandexDownloadVersion = 1;
      job.nextAttempt = now;
      job.attempts = 0;
      delete job.failed;
    }
    if (job.failed || job.nextAttempt > now) continue;
    if (!platform.download_files && !announcement) { delete state.fileJobs[job.key]; continue; }
    const record = state.platforms[job.platform];
    if (!yandex && (record?.networkRetryAt || record?.error === 'auth' || record?.ubysAuthCheck || record?.readRetry?.kind === 'session')) continue;
    const client = getClient(job.platform);
    count++;
    try {
      if (job.file.size > 20 * 1024 * 1024) throw new MonitorError('size', 'Dosya 20 MB sınırını aşıyor.');
      let bytes, headers, type, name = job.file.name;
      if (yandex) {
        ({ bytes, type, name } = await yandexPublicAttachment(job.file.url, client.fetcher, budget));
      } else {
        const url = platform.type === 'moodle' ? withQuery(fetchableURL(job.file.url), { token: platform.token }) : job.file.url;
        const response = await client.request(url, { binary: true });
        headers = response.headers;
        type = response.headers.get('content-type') || '';
        bytes = response.bytes;
        if (/text\/html|application\/json/i.test(type)) throw new MonitorError('file', 'Dosya yerine giriş sayfası geldi.');
      }
      if (announcement) bytes = await validateAnnouncementAttachment(bytes, type, name);
      const sha = await fileDigest(bytes);
      const existing = Object.values(state.archive).some((entry) => entry.sha === sha);
      if (!existing) await store.archive(sha, bytes);
      const current = record?.items?.[job.item.id];
      const changed = !yandex && !current?.missingSince &&
        current?.item.files?.some(file => file.url === job.file.url && file.version === job.file.version) &&
        await observePdf(state, platform, job, store, now, { bytes, sha, headers, archived: true });
      state.archive[job.key] = { sha, name, size: bytes.length, ...(announcement ? { type } : {}) };
      delete state.fileJobs[job.key];
      if (!job.baseline && !changed && !Object.values(state.pending).some((change) => change.platform === job.platform && change.item.id === job.item.id)) {
        const id = `${job.platform}/${++state.sequence}`;
        state.pending[id] = { id, platform: job.platform, type: 'file_ready', item: job.item, previous: null, detectedAt: now, attempts: 0, nextAttempt: now };
      }
      await store.save(state);
    } catch (error) {
      if (['quota', 'deadline'].includes(error.code)) break; // dosya sonraki kontrolde indirilir
      job.attempts++; job.nextAttempt = now + 3600000;
      if (job.attempts >= 3 || ['size', 'storage'].includes(error.code)) {
        job.failed = true;
        if (!announcement) queueNotice(state, `file/${job.key}`, job.platform, 'Dosya arşivlenemedi', 'Dosya sınırı, depolama kotası veya indirme sorunu var. Bildirimdeki özgün site bağlantısını kullanabilirsin.', now);
      }
    }
  }
}

export async function sendGroup(connect, config, state, store, name, group) {
  const gradeItems = Object.values(state.platforms[name]?.items || {})
    .filter(record => !record.missingSince).map(record => record.item);
  const mail = digest(siteName(state, name), group, date, courseCreditLookup(gradeItems), { panelURL: state.panelURL });
  if (!mail.gradeNotice && !mail.classroomNotice && !mail.webNotice && !mail.panelNotice) delete mail.html;
  mail.id = group.map((change) => change.id).sort().join('/');
  const reminders = group.filter((change) => change.noticeKey?.startsWith('reminder/'));
  if (reminders.length === group.length) mail.subject = reminders.length === 1 ? `[Kadran] ${reminders[0].item.title}` : `[Kadran] Yaklaşan sınav ve teslimler · ${reminders.length} hatırlatma`;
  else if (group.every((change) => change.noticeKey?.startsWith('status/') || change.noticeKey?.startsWith('reminder/'))) {
    mail.subject = `[Kadran] ${group.find((change) => change.noticeKey.startsWith('status/')).item.title}${reminders.length ? ' · son teslim hatırlatması' : ''}`;
  } else {
    // Konu sorunun kendisini söyler: yalnızca gerçekten oturum düştüğünde "Yeniden giriş gerekiyor" yazar.
    const incident = group.find((change) => change.noticeKey?.startsWith('incident/'));
    if (incident) mail.subject = `[Kadran] ${siteName(state, name)} · ${incident.item.title}`;
    else if (group.length === 1 && /^(?:retake|conflicts)\//.test(group[0].noticeKey)) mail.subject = `[Kadran] ${group[0].item.title}`;
  }
  const attachments = [], seen = new Set(); let total = 0;
  for (const change of group) for (const file of change.item.files || []) {
    const saved = state.archive[hash(`${name}/${file.url}/${file.version}`)];
    if (!saved || seen.has(saved.sha)) continue;
    seen.add(saved.sha);
    if (total + saved.size > 15 * 1024 * 1024) { mail.body += `\nEk sınırını aşan dosya: ${saved.name}. Özgün site bağlantısını kullan.`; continue; }
    let bytes;
    try { bytes = await store.read(`file/${saved.sha}`); } catch { /* Fall back to the source link in the notification. */ }
    if (bytes) { attachments.push({ bytes, name: saved.name }); total += bytes.length; }
    else mail.body += `\n${saved.name} arşivden okunamadı. Dosyaya kaynak site bağlantısından erişebilirsin.`;
  }
  try { await smtp(connect, config, mail, attachments); }
  catch (error) {
    if (!attachments.length || !error.contentRejected) throw error;
    mail.body += '\nEkli gönderim başarısız oldu. Dosyalar arşivde korundu; özgün site bağlantısından erişebilirsin.';
    await smtp(connect, config, mail);
  }
}

/** Bu sorunlar sürerken tam tarama RETRY_MINUTES'ta bir yinelenir (kendiliğinden ya da sahibinin sitede yaptığı işlemle düzelebilir). */
const RETRY_SOON = new Set(['gate', 'partial', 'network', 'maintenance', 'deadline', 'site']);
const RETRY_MINUTES = 20;
const NETWORK_CONFIRM_MS = 5 * 60000;

// Tek bir taramadaki yanıtlar aynı geçici giriş/bakım ekranından gelebilir.
// Önceden okunmuş bir kaynağı ayrı bir içerik okumasında doğrula.
function validationRetry(record, kind, revision, now, errors = []) {
  if (!record?.lastSuccess || record.healthIncident) return null;
  const pending = record.readRetry?.revision === revision ? record.readRetry : null;
  const since = pending?.since ?? now;
  const limit = since + 3 * NETWORK_CONFIRM_MS;
  if (now >= limit) return null;
  const repeated = pending?.kind === kind && (!errors.length || !record.partial?.length ||
    errors.some(error => !error.deferred && record.partial.some(old => old.scope === error.scope)));
  if (repeated) return pending.at > now ? pending : null;
  return { kind, revision, since, at: Math.min(now + NETWORK_CONFIRM_MS, limit) };
}

function nextRetry(record) {
  if (!record) return Infinity;
  return Math.min(record.readRetry?.at ?? Infinity,
    record.networkAwaitingFull ? Infinity : record.networkRetryAt ?? Infinity);
}

// İki farklı sayfanın geçici ağ hataları birbirini doğrulamaz. Sürekli değişen kesintiler
// de sınırsız ertelenmez. Oturum, içerik yapısı ve kota hataları bu beklemeye girmez.
function sectionRetryAt(previous, data, now) {
  if (!previous?.lastSuccess || previous.healthIncident || !data.complete.length ||
      !data.errors.length || data.errors.some(error => error.code !== 'network')) return null;
  const since = previous.networkGapSince ?? now;
  const limit = since + 3 * NETWORK_CONFIRM_MS;
  if (now >= limit) return null;
  const failed = new Set(previous.partial?.filter(e => e.code === 'network').map(e => e.scope));
  if (previous.networkRetryAt && data.errors.some(e => !e.deferred && failed.has(e.scope))) {
    return now < previous.networkRetryAt ? previous.networkRetryAt : null;
  }
  return Math.min(now + NETWORK_CONFIRM_MS, limit);
}
/** Elle başlatılan kontrolün zamanlayıcıyı beklemeden sürdürülebileceği en uzun süre. */
const MANUAL_CHAIN = 10 * 60 * 1000;
/** Tam okunmayan çerezli bir sitenin oturum yoklaması için ayrılan dış istek (yoklama + olası bir yönlendirme). */
const PING_COST = 2;
const UBYS_ORIGIN = 'https://ubys.bartin.edu.tr';
const UBYS_COUNT_PATH = '/conversation/GetMyNewMessagesCount';

// Confirm across separate visits. Several responses from the same visit can come from the same
// temporarily unavailable node. A new login or a successful protected read clears the suspicion.
function confirmUbysAuth(record, revision, now) {
  if (!record.lastSuccess || record.healthIncident?.code === 'auth') return true;
  const first = record.ubysAuthCheck;
  if (first?.revision === revision && now >= first.at && now - first.at <= 15 * 60000) {
    return now - first.at >= 60000;
  }
  record.ubysAuthCheck = { revision, at: now };
  return false;
}

function validUbysCount(text) {
  let count;
  try { count = JSON.parse(text); } catch { return false; }
  return Number.isSafeInteger(count) && count >= 0 || typeof count === 'string' && /^\d+$/.test(count);
}

async function checkWebSession(platform, client, forceProtected = false) {
  const configuredCheck = platform.session_check_url;
  const ubys = new URL(platform.base_url).origin === UBYS_ORIGIN;
  const configured = ubys && configuredCheck ? new URL(configuredCheck, platform.base_url) : null;
  // The public ÜBYS homepage can return 200 without a student session. This read-only endpoint requires it.
  const useDefault = ubys && (forceProtected || !configured || configured.href === `${UBYS_ORIGIN}/`);
  const protectedCheck = useDefault ? UBYS_ORIGIN + UBYS_COUNT_PATH
    : configured?.pathname === UBYS_COUNT_PATH ? configured.href : null;
  const response = await client.request(protectedCheck || configuredCheck || platform.pages[0].url,
    { pdfMetadata: !protectedCheck });
  if (!response.pdf) assertLoggedIn(response.text, platform);
  if (protectedCheck && (response.status !== 200 || response.url !== protectedCheck || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '') ||
      !validUbysCount(response.text))) {
    throw new MonitorError('site', 'ÜBYS oturumu beklenen yanıtla doğrulanamadı.');
  }
}

/** ÜBYS notlarını olağan tam taramalar arasında kontrol eder. Not sayfası yoksa oturumu yoklar. */
export async function keepUbysSession(config, store, options = {}) {
  const state = await store.load();
  const site = state.sites?.find(({ id, preset, paused }) => id === 'ubys' && preset === 'bartin-ubys' && !paused);
  if (!state.armed || !site) return;
  const platform = effectiveSites({ ...state, sites: [site] }, config).active.ubys;
  if (!platform?.cookies?.length) return;

  const record = state.platforms.ubys;
  const now = Date.now();
  // Use the existing halfway visit for a single early retry after SMTP failure.
  const retries = Object.values(state.pending).filter(change => change.platform === 'ubys' &&
    change.item?.kind === 'grade' && ['new', 'updated'].includes(change.type) &&
    change.attempts === 1 && change.nextAttempt > now && change.nextAttempt - now <= 6 * 60000);
  const gradeGap = intervalMinutes(state) === 10 && !retries.length ? 9 : 4;
  const verified = new Set();
  const readGrades = record?.lastSuccess && !state.manualRequestedAt && !state.fullRound &&
    now - Math.max(record.lastSuccess, record.lastGradeCheckAt || 0) >= gradeGap * 60000 &&
    platform.features?.grades !== false && platform.pages.some(({ kind }) => kind === 'grade');
  const budget = { used: 0, limit: readGrades ? SUBREQUEST_BUDGET - PING_COST : PING_COST };
  const client = clientFor(platform, record, now + (readGrades ? 90000 : 30000), { ...options, budget });
  let sendAuthAlert = false;
  try {
    if (readGrades) {
      const data = await webSnapshot({ ...platform, features: { ...platform.features, assignments: false } },
        client, (page) => page.kind === 'grade', record.formats, record);
      const scopes = new Set(data.complete);
      if (scopes.size) {
        mergeSnapshot(state, 'ubys', data, now, { scoped: true });
        const fresh = new Map(data.items.filter(item => item.kind === 'grade' && scopes.has(item.scope))
          .map(item => [item.id, itemFingerprint(item)]));
        for (const change of Object.values(state.pending)) {
          if (change.platform === 'ubys' && fresh.has(change.item.id) &&
              fresh.get(change.item.id) === itemFingerprint(change.item)) verified.add(change.id);
        }
        for (const change of retries) if (verified.has(change.id)) change.nextAttempt = now;
      }
      if (data.complete.length && !data.errors.length) {
        record.lastGradeCheckAt = now;
      } else if (!client.ubysSessionConfirmed) {
        budget.limit = SUBREQUEST_BUDGET;
        await checkWebSession(platform, client);
      }
    } else await checkWebSession(platform, client);
    remember(state, 'ubys', client);
    delete state.platforms.ubys.ubysAuthCheck;
    platformRecovered(state, 'ubys', now);
  } catch (error) {
    if (!(error instanceof MonitorError)) throw error;
    if (error.code === 'auth' && record?.lastSuccess && confirmUbysAuth(record, client.revision, now)) {
      platformFailure(state, 'ubys', 'auth', now);
      sendAuthAlert = true;
    }
    // Hatalı yanıttaki çerezler kaydedilmez.
  }
  recordUsage(state, now, { requests: budget.used });
  await store.save(state);
  if ((readGrades || sendAuthAlert) && options.connect) {
    let sent = 0;
    await flushQueue(state, {
      save: (value) => store.save(value),
      filter: (change) => change.platform === 'ubys' &&
        (verified.has(change.id) || (sendAuthAlert && change.noticeKey?.startsWith('incident/'))),
      quota: () => sent < 2 && Date.now() < now + 60000 ? 1 : 0,
      send: async (name, group) => {
        sent++;
        await sendGroup(options.connect, config, state, store, name, group);
        recordUsage(state, now, { run: false, mails: 1 });
      },
    }, now);
  }
}

export async function tick(config, store, connect, { force = false, scheduled = false, ...options } = {}) {
  const state = await store.load();
  if (!state.armed) return status(state, store);
  if (options.panelURL && /^https:\/\/[^/]+$/.test(options.panelURL)) state.panelURL = options.panelURL;
  const now = Date.now(), deadline = now + 240000;
  if (state.lastTick && now < state.lastTick - 300000) state.nextFullAt = now;
  // Yarım kalan tam tarama (süre veya dış istek payı doldu) en fazla iki saat boyunca kaldığı yerden sürdürülür.
  const resumed = state.fullRound && now - state.fullRound.startedAt < 7200000 && now >= state.fullRound.startedAt ? state.fullRound : null;
  const interval = intervalMinutes(state);
  // The main cron runs every ten minutes. Allow a faster arrival than the previous
  // invocation by a few seconds without re-reading after a recent manual check.
  const fastCron = scheduled === 'cron' && interval === 10 && now - (state.lastFullStartedAt || state.lastFullAt || 0) >= 5 * 60000;
  const full = force || Boolean(state.manualRequestedAt) || !state.nextFullAt || now >= state.nextFullAt || Boolean(resumed) || fastCron;
  const manual = force || Boolean(state.manualRequestedAt);
  const retryOnly = !full && scheduled === 'alarm';
  const round = { startedAt: resumed?.startedAt || now, done: [...(resumed?.done || [])] };
  const budget = { used: 0, limit: SUBREQUEST_BUDGET };
  let mails = 0, deferred = false;
  const flush = (urgentOnly = false, filter) => flushQueue(state, { save: (value) => store.save(value), urgentOnly, filter,
    quota: () => Date.now() < deadline - 35000 && mails < 6 ? 1 : 0,
    send: async (name, group) => { mails++; await sendGroup(connect, config, state, store, name, group); recordUsage(state, now, { run: false, mails: 1 }); } }, now);
  const { active, problems } = siteSetup(config, state, now);
  for (const [name, code] of Object.entries(problems)) recordProblem(state, name, code, now);
  if (Object.keys(problems).length) { await store.save(state); await flush(true); }
  const clients = {}, entries = Object.entries(active), contacted = new Set(); let completedLoop = true, reads = 0;
  // Sadece tarama sırasını değiştir. Panel sırası ve sitelerin kayıtları aynı kalır.
  const gradeFirst = active.ubys?.type === 'webpages' && new URL(active.ubys.base_url).origin === UBYS_ORIGIN &&
    active.ubys.features?.grades !== false && active.ubys.pages.some(page => page.kind === 'grade');
  if (gradeFirst) entries.sort(([a], [b]) => Number(b === 'ubys') - Number(a === 'ubys'));
  // Bir dosya işi, sitenin o turda oturum yoklamasına ihtiyacı olmasa da çalışabilir.
  const getClient = name => clients[name] ||= clientFor(active[name], state.platforms[name], deadline,
    { ...options, budget, minIntervalMs: manual ? 1000 : 1500 });
  // İlerleme yalnızca Worker belleğinde tutulur; panelin mevcut yoklamalarıyla gelir, kayıt yazımı eklemez.
  const checked = new Set(round.done.filter((id) => Object.hasOwn(active, id)));
  const progress = (current) => options.onProgress?.({ startedAt: now, full, completed: checked.size, total: entries.length, current });
  const postpone = () => { completedLoop = false; deferred = true; };
  // Oturumu boşta kalınca düşen siteler çerezle bağlananlardır; Moodle anahtarı boşta kalmakla düşmez.
  const needsPing = (name) => {
    if (active[name].type !== 'webpages' || !active[name].cookies?.length || contacted.has(name)) return false;
    // Birkaç saniye sonra gelen devam alarmında bu turda başarıyla okunan oturumu tekrar yoklama.
    const record = state.platforms[name];
    const fresh = scheduled === 'alarm' && resumed && checked.has(name) && record?.lastSuccess >= round.startedAt &&
      record.lastSuccess <= now && now - record.lastSuccess < 120000 && !record.error && !record.healthIncident &&
      !record.partial?.length && !record.readRetry && !record.networkRetryAt && !record.ubysAuthCheck;
    return !fresh;
  };
  const reserve = (except) => PING_COST * entries.filter(([name]) => name !== except && needsPing(name)).length;
  /** Bir sitenin bu kontroldeki tek ziyareti: tam okuma (read) ya da tek istekli oturum yoklaması. 'defer': pay yetmedi. */
  const visit = async (name, platform, read) => {
    const startedWith = budget.used;
    const previousCookies = JSON.stringify(state.platforms[name]?.cookies || platform.cookies || []);
    const hadError = Boolean(state.platforms[name]?.error || state.platforms[name]?.healthIncident);
    let checkedGrades = false;
    const client = getClient(name);
    progress(name);
    const trusted = structuredClone(client.cookies);
    contacted.add(name);
    try {
      if (read) {
        const previous = state.platforms[name];
        watchPublicLinks(state, name, client, platform, now);
        const data = await snapshot(platform, client, now, previous, { readDetails: true });
        const retryAt = sectionRetryAt(previous, data, now);
        const structureRetry = data.errors.some(e => ['site', 'partial'].includes(e.code)) &&
          data.errors.every(e => ['site', 'partial', 'network'].includes(e.code)) &&
          validationRetry(previous, 'structure', client.revision, now, data.errors);
        mergeSnapshot(state, name, data, now, { notifyRemoved: platform.notify_removed, downloadExisting: false });
        const record = state.platforms[name];
        checkedGrades = gradeFirst && name === 'ubys';
        if (checkedGrades && !data.errors.length && platform.pages.filter(page => page.kind === 'grade').every(page =>
          data.complete.includes(page.id))) record.lastGradeCheckAt = now;
        delete record.readRetry;
        delete record.networkRetryAt;
        delete record.networkAwaitingFull;
        delete record.ubysAuthCheck;
        // Sonraki turlarda, kalan paya sığmayacak okuma hiç başlatılmasın diye sitenin istek maliyeti hatırlanır.
        state.platforms[name].readCost = budget.used - startedWith;
        state.platforms[name].lastConnectivityAt = now; // içerik okunabildiyse oturum açıktır (anket ekranı olsa bile)
        if (structureRetry && data.errors.every(e => ['site', 'partial', 'network'].includes(e.code))) {
          record.error = null;
          record.readRetry = structureRetry;
          delete record.networkGapSince;
        } else if (retryAt && data.errors.every(error => error.code === 'network')) {
          // Sağlam bölümlerdeki değişiklikler işlendi. Tam başarı için içerik yeniden okunmalı.
          record.error = null;
          record.networkGapSince ??= now;
          record.networkRetryAt = retryAt;
        } else if (data.errors.length) {
          delete record.networkGapSince;
          platformFailure(state, name, data.errors.some((error) => error.code === 'gate') ? 'gate' : 'partial', now, data.errors);
          await store.save(state); await flush(true);
        } else platformRecovered(state, name, now, { full: true });
      } else if (platform.type !== 'moodle') {
        const ping = () => checkWebSession(platform, client);
        if (client.recoverPage) await client.recoverPage(ping, false);
        else await ping();
        remember(state, name, client);
        delete state.platforms[name].ubysAuthCheck;
        // Herkese açık bir başlangıç sayfası, korumalı bir alt sayfanın açıldığını kanıtlamaz.
        const record = state.platforms[name];
        if (!record.lastSuccess || record.healthIncident?.code !== 'auth' ||
            new URL(platform.base_url).origin === UBYS_ORIGIN) platformRecovered(state, name, now);
      } else {
        const info = await moodleCall(client, 'core_webservice_get_site_info');
        if (!info?.userid) throw new MonitorError('site', 'Moodle bağlantısı doğrulanamadı.');
        remember(state, name, client);
        platformRecovered(state, name, now);
      }
    } catch (error) {
      // Başarısız oturum yoklaması veya giriş ekranı anonim çerez döndürebilir.
      if (['auth', 'blocked'].includes(error.code) || (!read && platform.type === 'webpages')) client.cookies = trusted;
      remember(state, name, client);
      // Pay başka siteler ya da yoklama ayrımı yüzünden yetmediyse bu site hatalı değildir: uyarı üretmeden sonraki
      // kontrole bırakılır. Site payın tamamını tek başına tüketiyorsa hiçbir zaman okunamaz; o zaman sahibine bildirilir.
      if ((error.code === 'deadline' && startedWith > 0) ||
          (error.code === 'quota' && (startedWith > 0 || budget.limit < SUBREQUEST_BUDGET || !read))) {
        if (read && error.code === 'quota') state.platforms[name].readCost = startedWith > 0 ? Math.max(state.platforms[name].readCost || 0, budget.used - startedWith + 1) : SUBREQUEST_BUDGET;
        await store.save(state);
        progress(null);
        return 'defer';
      }
      const record = state.platforms[name];
      if (read && !['quota', 'deadline', 'config'].includes(error.code)) recordRead(record, false, now);
      // ÜBYS'nin korumalı oturum yoklaması zaten ayrı bir turda çalışıyor.
      const ubysAuth = error.code === 'auth' && name === 'ubys' && client.cookies.length &&
        new URL(platform.base_url).origin === UBYS_ORIGIN;
      const deferredAuth = ubysAuth && !confirmUbysAuth(record, client.revision, now);
      const kind = error.code === 'auth' && !ubysAuth ? 'session'
        : error.code === 'blocked' ? 'access'
        : ['site', 'partial'].includes(error.code) ? 'structure' : null;
      const validation = kind && validationRetry(record, kind, client.revision, now);
      if (validation) record.readRetry = validation;
      else if (read || kind) delete record.readRetry;
      // Aynı taramadaki denemeler tek gözlemdir. Kesintiyi ancak sonraki içerik okuması doğrulayabilir.
      let deferredNetwork = false;
      if (error.code === 'network' && record.lastSuccess) {
        if (read && full) delete record.networkAwaitingFull;
        record.networkRetryAt ??= now + NETWORK_CONFIRM_MS;
        deferredNetwork = !read || now < record.networkRetryAt;
        // Hızlı takipte 5. dakika denemesinden hemen sonra normal tarama var.
        // Kesintiyi o taramada doğrula. Yeni alarm kurma, eski veriyi başarı sayma.
        if (!deferredNetwork && retryOnly && interval === 10 && !record.healthIncident &&
            now < record.networkRetryAt + NETWORK_CONFIRM_MS) {
          record.networkAwaitingFull = true;
          deferredNetwork = true;
        }
      } else if (read && !deferredAuth) {
        delete record.networkRetryAt;
        delete record.networkAwaitingFull;
        delete record.networkGapSince;
      }
      // Sonuçsuz bir yoklama daha önce doğrulanan giriş sorununu değiştirmez.
      const failedCheck = (!read && platform.type === 'webpages') || client.ubysSessionConfirmed === false;
      const unresolvedAuth = failedCheck && !['auth', 'blocked'].includes(error.code) && record.healthIncident?.code === 'auth';
      const confirmed = !deferredAuth && !deferredNetwork && !validation && !unresolvedAuth;
      if (confirmed) platformFailure(state, name, error.code || 'site', now);
      await store.save(state);
      if (confirmed) await flush(true);
    }
    remember(state, name, client);
    if (read && full) round.done.push(name);
    const last = state.platforms[name].lastSuccess || state.startedAt;
    // Kesinti başına bir kez: site düzelmeden aynı uyarı her gün yinelenmez.
    if (last && now - last >= 86400000) queueNotice(state, `stale/${name}/${last}`, name, '24 saattir başarılı kontrol yok', siteName(state, name), now, { once: true });
    if (read || hadError || JSON.stringify(client.cookies) !== previousCookies) await store.save(state);
    // Kalıcı kayıttan sonra, diğer siteler ve dosya işleri başlamadan normal gönderim payını kullan.
    if (checkedGrades) await flush(false, change => change.platform === name && change.item.kind === 'grade' &&
      ['new', 'updated'].includes(change.type));
    checked.add(name); progress(null);
    return 'ok';
  };
  const calendar = () => refreshExamCalendar(state, now, { ...options, deadline, budget, manual });
  if (full && ((!gradeFirst && !resumed) || resumed?.calendarPending)) await calendar();
  if (full) {
    // 1) Tam okumalar. Tur birkaç kontrole yayılabilir; her kontrolde sığdığı kadar site okunur.
    for (const [name, platform] of entries) {
      if (round.done.includes(name)) continue; // bu turda zaten okundu
      if (Date.now() > deadline - 30000 || budget.used >= SUBREQUEST_BUDGET) { postpone(); break; }
      // İlk taramada henüz ölçüm yoksa sayfa sayısı, sığmayacak okumaya başlamayı önler.
      const cost = state.platforms[name]?.readCost || platform.pages?.length || 0, spare = reserve(name);
      if (reads === 0) {
        // Kontrolün ilk okuması: ihtiyacı biliniyor ve sığıyorsa öteki sitelerin yoklamasına pay bırakır.
        budget.limit = cost && cost <= SUBREQUEST_BUDGET - spare ? SUBREQUEST_BUDGET - spare : SUBREQUEST_BUDGET;
      } else {
        // Kalan paya sığmayacağı bilinen okuma başlatılmaz: yarım okuma hem payı hem siteyi boşuna yorar.
        if (cost > SUBREQUEST_BUDGET - spare - budget.used) { postpone(); continue; }
        budget.limit = SUBREQUEST_BUDGET - spare;
      }
      reads++;
      const outcome = await visit(name, platform, true);
      if (gradeFirst && !resumed && name === 'ubys') {
        if (await calendar() === 'defer') round.calendarPending = true;
      }
      if (outcome === 'defer') { postpone(); break; }
    }
    budget.limit = SUBREQUEST_BUDGET;
    // 2) Oturum yoklamaları. Bu kontrolde okunmayan çerezli siteler tek istekle yoklanır; böylece hiçbir sitenin
    // oturumu tam tarama boyunca (30-40 dk) dokunulmadan kalıp boşta düşmez.
    for (const [name, platform] of entries) {
      if (!needsPing(name)) continue;
      if (Date.now() > deadline - 45000 || budget.used >= budget.limit) break;
      await visit(name, platform, false);
    }
  } else {
    // Ara kontrolde yalnızca sorunlu sitelerin içeriğini yeniden oku. Diğer oturumlara pay bırak.
    for (const [name, platform] of entries) {
      const record = state.platforms[name];
      const retry = nextRetry(record) <= now && !(retryOnly && record.healthIncident);
      if (retryOnly && !retry) continue;
      if (!retry && !needsPing(name) && platform.type !== 'moodle') continue;
      if (Date.now() > deadline - 30000 || budget.used >= SUBREQUEST_BUDGET) { postpone(); break; }
      budget.limit = retry && !retryOnly ? SUBREQUEST_BUDGET - reserve(name) : SUBREQUEST_BUDGET;
      if (retry && (state.platforms[name].readCost || 1) > budget.limit - budget.used) {
        deferred = true;
        if (!needsPing(name)) continue;
        budget.limit = SUBREQUEST_BUDGET;
        await visit(name, platform, false);
      } else if (await visit(name, platform, retry) === 'defer') deferred = true;
    }
    budget.limit = SUBREQUEST_BUDGET;
  }
  const retryRequests = retryOnly ? budget.used : null;
  if (round.calendarPending) postpone();
  if (full && completedLoop) {
    // Okuma sorunu (anket ekranı, eksik bölüm, ulaşılamayan site) sürerken tam tarama sıklaşır: sorun giderildiğinde
    // panel ve e-posta bir saat beklemeden haberdar olur. Sahibinin çözmesi gereken kalıcı durumlarda sıklaşmaz.
    const troubled = entries.some(([name]) => {
      const record = state.platforms[name];
      return record?.partial?.length || RETRY_SOON.has(record?.healthIncident?.code);
    });
    state.nextFullAt = now + Math.min(interval, troubled ? RETRY_MINUTES : Infinity) * 60000;
    // A slow continuation must not postpone the next scheduled grade check.
    state.lastFullStartedAt = round.startedAt;
    state.lastFullAt = now; state.manualRequestedAt = null; delete state.fullRound;
  }
  else if (full) state.fullRound = round;
  await files(state, active, getClient, store, now, deadline, budget);
  for (const choice of retakeChoices(state, state.sites, now)) if (!choice.answered) {
    queueNotice(state, `retake/${choice.key}`, 'system', 'Bütünleme programı açıklandı',
      'Bütünlemeye gireceğin dersleri Kadran’da Duyurular → Sınav bölümünden seç. Seçtiğin sınavlar takvime eklenecek.' +
      (state.panelURL ? `\n${examPanelLink(state.panelURL)}` : ''), now, { once: true });
  }
  queueExamNotifications(state, now);
  queueStatusReport(state, config, now);
  const upcoming = deadlines(state, state.sites || [], now + 1, now + 7 * 86400000 + 1);
  queueDeadlineReminders(state, state.sites || [], now, upcoming);
  queueConflictWarnings(state, now, upcoming);
  if (scheduled) { state.lastScheduledAt = now; state.lastScheduledSource = typeof scheduled === 'string' ? scheduled : 'cron'; state.scheduledRuns = (state.scheduledRuns || 0) + 1; }
  recordUsage(state, now, { requests: budget.used, deferred, retryRequests });
  state.lastTick = now; await store.save(state);
  await flush();
  // Leave academic scans, retries, file downloads and outgoing mail first in line.
  if (full && completedLoop && !deferred && budget.used < budget.limit && Date.now() < deadline - 35000) {
    const failed = new Set(entries.filter(([name]) => contacted.has(name) && sourceFailure(state.platforms[name]?.error))
      .map(([name]) => name));
    const busyOrigins = new Set(entries.filter(([name]) => clients[name]?.retryLater || clients[name]?.requestedHome)
      .map(([,p]) => new URL(p.base_url).origin));
    for (const name of failed) if (busyOrigins.has(new URL(active[name].base_url).origin)) failed.delete(name);
    if (failed.size) {
      const before = budget.used;
      await searchHomepage(state, failed, now, async home => {
        const guest = { base_url: home, trackingMode: 'auto', type: 'webpages' };
        const client = new SiteClient(guest, { fetcher: options.fetcher, deadline, budget });
        const page = await client.request(home, { publicIndex: true, attempts: 1, timeoutMs: 3500 });
        const type = page.headers.get('content-type') || '';
        if (type && !/^(?:text\/(?:html|plain)|application\/xhtml\+xml)\b/i.test(type)) return {};
        return { $: assertLoggedIn(page.text, guest), headers: page.headers };
      });
      if (budget.used > before) {
        recordUsage(state, now, { run: false, requests: budget.used - before });
        state.usage.peak = Math.max(state.usage.peak, budget.used);
        await store.save(state);
      }
    }
  }
  if (full && completedLoop && !deferred && budget.limit - budget.used >= 3 && Date.now() < deadline - 35000) {
    await recheckPdf(state, active, getClient, store, now, deadline, budget);
  }
  // Bütçeye sığmayan hızlı tur ilerleme kaydettiyse bir sonraki cron'u beklemeden devam eder.
  const manualPending = Boolean(state.manualRequestedAt && state.fullRound && now - state.manualRequestedAt < MANUAL_CHAIN);
  const fastPending = interval === 10 && Boolean(state.fullRound) && round.done.length > (resumed?.done.length || 0) &&
    now - round.startedAt < MANUAL_CHAIN;
  // Bir sonraki genel taramayı bekleme. Süresi geçmiş/kotaya takılmış denemeler alarm döngüsü yaratmasın.
  const retries = entries.map(([id]) => state.platforms[id]).filter(record => !record?.healthIncident)
    .map(nextRetry).filter(at => Number.isFinite(at) && at > now);
  const retryAt = retries.length ? Math.min(...retries) : null;
  return { ...status(state, store), manualPending, fastPending, retryAt };
}

async function fileResponse(fetcher, target, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try { return await fetcher(target, { ...options, redirect: 'manual', signal: controller.signal }); }
  catch { throw new MonitorError('network', 'Site dosya isteğine yanıt vermedi.'); }
  finally { clearTimeout(timer); }
}

function cleanPdfBody(reader, chunks) {
  const limit = 64 * 1024;
  let tail = new Uint8Array();
  return new ReadableStream({
    async pull(controller) {
      for (;;) {
        const chunk = chunks.length ? chunks.shift() : (await reader.read()).value;
        if (!chunk) break;
        const excess = Math.max(0, tail.length + chunk.length - limit);
        const fromTail = Math.min(tail.length, excess), fromChunk = excess - fromTail;
        if (fromTail) controller.enqueue(tail.subarray(0, fromTail));
        if (fromChunk) controller.enqueue(chunk.subarray(0, fromChunk));
        const keptTail = tail.subarray(fromTail), keptChunk = chunk.subarray(fromChunk);
        tail = new Uint8Array(keptTail.length + keptChunk.length);
        tail.set(keptTail);
        tail.set(keptChunk, keptTail.length);
        if (excess) return;
      }
      // Map each byte to one character so the end-of-document offset also indexes the original bytes.
      let end = '';
      for (let offset = 0; offset < tail.length; offset += 8192) {
        end += String.fromCharCode(...tail.subarray(offset, offset + 8192));
      }
      const marker = [...end.matchAll(/(?:^|[\r\n])startxref[\t \r\n]+\d+[\t \r\n]+%%EOF[\t ]*(?:\r\n|\n|\r)?/g)].at(-1);
      const boundary = marker ? marker.index + marker[0].length : end.length;
      const html = /^\s*<(?:!doctype\s+html\b|!--|html\b|head\b|body\b|script\b|br\b|div\b)/i.test(end.slice(boundary));
      if (tail.length) controller.enqueue(html ? tail.subarray(0, boundary) : tail);
      controller.close();
    },
    cancel: reason => reader.cancel(reason),
  });
}

async function officeResponse(response, name) {
  if (!response.body || /html|json/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel().catch(() => {});
    throw new MonitorError('site', 'Kaynak site dosya yerine bir sayfa döndürdü.');
  }
  // Modern Office files use ZIP, legacy Office files use the compound binary format.
  const expected = /x$/i.test(name) ? [80, 75, 3, 4] : [208, 207, 17, 224, 161, 177, 26, 225];
  const reader = response.body.getReader(), chunks = [];
  let offset = 0;
  try {
    while (offset < expected.length) {
      const { done, value } = await reader.read();
      if (done || !value.subarray(0, expected.length - offset).every((byte, i) => byte === expected[offset + i])) {
        throw new MonitorError('site', 'Geçerli bir Office dosyası alınamadı.');
      }
      offset += value.length;
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  return { name, type: 'application/octet-stream', body: new ReadableStream({
    async pull(controller) {
      if (chunks.length) return controller.enqueue(chunks.shift());
      const { done, value } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: reason => reader.cancel(reason),
  }) };
}

async function pdfResponse(response, name) {
  const type = response.headers.get('content-type') || '';
  if (!response.body || /html|json/i.test(type)) {
    await response.body?.cancel().catch(() => {});
    throw new MonitorError('site', 'Kaynak site dosya yerine bir sayfa döndürdü.');
  }
  const reader = response.body.getReader(), chunks = [], prefix = new Uint8Array(1024);
  let size = 0;
  try {
    while (size < prefix.length) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      const part = value.subarray(0, prefix.length - size);
      prefix.set(part, size);
      size += part.length;
      if (/^\s*%PDF-/.test(new TextDecoder().decode(prefix.subarray(0, size)))) break;
    }
    if (!/^\s*%PDF-/.test(new TextDecoder().decode(prefix.subarray(0, size)))) {
      throw new MonitorError('site', 'Kaynak site geçerli bir PDF döndürmedi.');
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  return {
    body: cleanPdfBody(reader, chunks),
    type: 'application/pdf', name: `${name.replace(/\.pdf$/i, '').slice(0, 176)}.pdf`,
  };
}

/** ÜBYS: dosya düğmesini yetkili öğrencinin açık ders sayfasında doğrula. */
async function downloadUbysFile(platform, record, item, fetcher) {
  const origin = new URL(platform.base_url).origin;
  const url = safeURL(item.url, origin);
  const client = clientFor(platform, record, Date.now() + 55000, { fetcher, minIntervalMs: 1000, budget: { used: 0, limit: 8 } });
  if (!client.cookies.length) throw new MonitorError('auth', 'ÜBYS oturumu gerekli.');
  const get = target => client.recoverPage(async () => {
    const page = await client.request(target);
    assertLoggedIn(page.text, platform);
    return page.text;
  });
  const details = ubysFileDetails(await get(url), item);
  const tab = withQuery(`${origin}/AIS/Student/Class/GetClassDetailPartial`, {
    ClassId: details.classId, ClassDetailPartial: 2, ...(details.userId ? { UserId: details.userId } : {}),
  });
  const control = ubysFileControl(await get(tab), details.archiveId);
  const post = async (path, body, headers = {}) => {
    const target = origin + path;
    const response = await fileResponse(fetcher, target, {
      method: 'POST', body,
      headers: { Origin: origin, Referer: url, Cookie: cookieHeader(client.cookies, target),
        'User-Agent': platform.user_agent || 'UniTakip/0.1 (personal read-only monitor)', ...headers },
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      const code = [401, 403].includes(response.status) ? 'auth' : response.status === 404 ? 'not_found' : 'site';
      throw new MonitorError(code, 'ÜBYS dosya isteğini tamamlayamadı.');
    }
    return response;
  };

  const form = new FormData();
  form.set('file', control.file);
  const response = await post('/AIS/Common/File/DownloadClassContentFile', form);
  const file = item.material.extension === 'pdf' ? await pdfResponse(response, details.name) : await officeResponse(response, details.name);
  try {
    // ÜBYS records this action only when the normal download control has its log handler.
    if (control.logId) {
      const log = await post('/AIS/Student/Class/SaveClassSyllabusContentDownloadLog', JSON.stringify({ classContentFileId: control.logId }),
        { 'Content-Type': 'application/json; charset=utf-8', 'X-Requested-With': 'XMLHttpRequest' });
      await log.body?.cancel().catch(() => {});
    }
  } catch (error) {
    await file.body.cancel().catch(() => {});
    throw error;
  }
  return file;
}

async function downloadLinkedFile(platform, record, source, fetcher) {
  const moodle = platform.type === 'moodle';
  const base = publicSiteURL(platform.base_url);
  let target = new URL(fetchableURL(source.url), base);
  if (target.origin !== base.origin || target.username || target.password) throw new MonitorError('unsafe', 'Dosya adresi siteye ait değil.');
  if (moodle) target.searchParams.set('token', platform.token);
  let cookies = moodle ? [] : clientFor(platform, record).cookies;
  for (let redirects = 0; redirects <= 4; redirects++) {
    const request = () => fileResponse(fetcher, target.href, {
      headers: {
        'User-Agent': platform.user_agent || 'UniTakip/0.1 (personal read-only monitor)',
        Accept: source.pdf ? 'application/pdf, application/octet-stream, */*' : '*/*',
        ...(cookies.length ? { Cookie: cookieHeader(cookies, target.href) } : {}),
      },
    });
    const response = await request().catch(async (error) => {
      if (error.code !== 'network') throw error;
      await new Promise(resolve => setTimeout(resolve, 400));
      return request();
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      let next;
      try { if (location) next = new URL(location, target); } catch { /* report site error below */ }
      if (!next || next.origin !== base.origin || next.username || next.password || redirects === 4) break;
      if (/(?:^|\/)(?:login|signin|sso)(?:[./]|$)/i.test(next.pathname)) throw new MonitorError('auth', 'Kaynak site yeniden giriş istiyor.');
      cookies = updateCookies(cookies, { 'set-cookie': response.headers.getSetCookie() }, target.href, Date.now());
      target = next;
      continue;
    }
    const type = response.headers.get('content-type') || '';
    if (response.status !== 200 || /text\/html|application\/json/i.test(type)) {
      await response.body?.cancel().catch(() => {});
      const code = [401, 403].includes(response.status) || moodle && /json/i.test(type) ? 'auth' : response.status === 404 || response.status === 410 ? 'not_found' : 'site';
      throw new MonitorError(code, 'Kaynak siteden dosya alınamadı.');
    }
    if (source.pdf) return pdfResponse(response, source.name);
    return { body: response.body, type, length: response.headers.get('content-length'), name: source.name };
  }
  throw new MonitorError('site', 'Dosya yönlendirmesi tamamlanamadı.');
}

export async function fileDownload(config, state, id, fetcher = (...args) => fetch(...args), store = null) {
  ensureSites(state, config);
  const source = fileSource(state, String(id || '').slice(0, 600));
  if (!source) throw new MonitorError('not_found', 'Dosya bulunamadı.');
  if (source.archived && store) {
    let bytes;
    try { bytes = await store.read(`file/${source.archived.sha}`); } catch { /* Fall back to the source if the archive is unavailable. */ }
    if (bytes) return { body: bytes, length: String(bytes.length), name: source.archived.name || source.name,
      type: source.pdf ? 'application/pdf' : source.archived.type || 'application/octet-stream' };
  }
  if (source.yandex) {
    const { bytes, name, type } = await yandexPublicAttachment(source.url, fetcher);
    const body = await validateAnnouncementAttachment(bytes, type, name);
    return { body, type, name, length: String(body.length) };
  }
  const site = state.sites.find((entry) => entry.id === source.site);
  const platform = effectiveSites({ ...state, sites: [{ ...site, paused: false }] }, config).active[source.site];
  if (source.ubysFile && platform?.type === 'webpages') {
    return downloadUbysFile(platform, state.platforms[source.site], source.ubysFile, fetcher);
  }
  if (!(platform?.type === 'webpages' && (source.pdf || source.attachment) || platform?.type === 'moodle' && platform.token)) {
    throw new MonitorError('auth', 'Bu dosya için bulut bağlantısı yok.');
  }
  return downloadLinkedFile(platform, state.platforms[source.site], source, fetcher);
}

const TEST_KINDS = { news: 'news', announcement: 'announcements', forum_post: 'announcements', file: 'files', material: 'files', assignment: 'assignments', quiz: 'exams', event: 'exams', grade: 'grades', page: 'pageChanges', table_row: 'pageChanges', module: 'files', section: 'pageChanges', course: 'pageChanges' };
/**
 * Tek bir sitenin bağlantı testi. Yalnız yeni, açık sayfa eklenirken ilk içerik sessizce kaydedilir.
 * Yalnızca özet (sayılar ve ilk birkaç başlık) döndürür; ham HTML, çerez veya token dönmez.
 */
export async function testSite(config, state, id, options = {}) {
  const site = (state.sites || []).find((entry) => entry.id === id);
  if (!site) throw new MonitorError('config', 'Site bulunamadı.');
  const bridge = isClassroomURL(site.base_url) ? state.classroomBridges?.[id] : null;
  if (bridge?.receivedAt) {
    const { problems } = effectiveSites({ ...state, sites: [{ ...site, paused: false }] }, config);
    const code = problems[id] || null;
    return { id, ok: !code, code, at: bridge.receivedAt, items: Object.values(state.platforms[id]?.items || {}).filter((item) => !item.missingSince).length };
  }
  const now = Date.now(), result = { id, at: now, ok: false, code: null, items: 0, counts: {}, preview: [], scopes: { complete: 0, failed: 0 } };
  const { active, problems } = effectiveSites({ ...state, sites: [{ ...site, paused: false }] }, config);
  let code = problems[id] || null;
  if (!code && !isClassroomURL(site.base_url) && credentialStatus(site, config.platforms?.[id], panelLogin(state, site, config.platforms?.[id])) === 'missing') code = 'auth';
  if (!code) {
    try {
      const platform = active[id];
      const previous = state.platforms[id];
      const initial = options.initial === true && platform.trackingMode && !previous && !site.paused;
      const client = clientFor(platform, previous, now + (initial ? 34000 : 90000), { ...options, budget: { used: 0, limit: SUBREQUEST_BUDGET } });
      // Mac'teki aktarım yalnızca paketi günceller. Eski giriş uyarısını buluttan
      // doğrulanmış bir oturumla kaldır; bunu tam içerik taraması olarak kaydetme.
      if (site.preset === 'bartin-ubys' && new URL(platform.base_url).origin === UBYS_ORIGIN) {
        try {
          await checkWebSession(platform, client, true);
          result.ubysSession = 'verified';
        } catch (error) {
          result.ubysSession = error.code === 'auth' ? 'login' : error.code === 'blocked' ? 'blocked' : 'unknown';
          throw error;
        }
        if (previous && !site.paused) {
          remember(state, id, client);
          delete previous.ubysAuthCheck;
          if (previous.readRetry?.kind === 'session') delete previous.readRetry;
          platformRecovered(state, id, now);
          if (previous.error === 'auth') previous.error = null;
        }
      }
      watchPublicLinks(state, id, client, platform, now);
      const data = await snapshot(platform, client, now, previous);
      if (result.ubysSession === 'verified' && previous && !site.paused && !data.errors.length) {
        // Tarama sırasında okul çerezleri yenilediyse doğrulama öncesi değerlerle devam etme.
        remember(state, id, client);
      }
      if (initial && state.armed && !data.errors.length) {
        mergeSnapshot(state, id, data, now, { downloadExisting: false });
        state.platforms[id].lastConnectivityAt = now;
        state.platforms[id].readCost = client.budget.used;
      }
      const counts = {};
      for (const item of data.items) { const key = TEST_KINDS[item.kind] || 'pageChanges'; counts[key] = (counts[key] || 0) + 1; }
      const [firstError] = data.errors;
      const failure = firstError && !data.complete.length && data.errors.every((entry) => entry.code === firstError.code) ? firstError.code : 'partial';
      Object.assign(result, { ok: !data.errors.length, code: firstError ? failure : null, items: data.items.length, counts,
        preview: data.items.filter((item) => item.kind !== 'page').slice(0, 8).concat(data.items.filter((item) => item.kind === 'page').slice(0, 1))
          .slice(0, 8).map((item) => ({ kind: TEST_KINDS[item.kind] || 'pageChanges', title: String(item.title || '').slice(0, 140), course: String(item.course || '').slice(0, 100) })),
        detectedAnnouncements: Object.values(data.formats || {}).some((format) => format.startsWith(PUBLIC_ANNOUNCEMENTS_FORMAT)),
        scopes: { complete: data.complete.length, failed: data.errors.length } });
    } catch (error) { code = ['auth', 'blocked', 'network', 'site', 'maintenance', 'size', 'deadline', 'unsafe', 'config', 'quota', 'classroom_policy', 'classroom_setup'].includes(error.code) ? error.code : 'site'; }
  }
  if (code) result.code = code;
  state.siteTests ||= {};
  state.siteTests[id] = { at: result.at, ok: result.ok, code: result.code, items: result.items, counts: result.counts, preview: result.preview, scopes: result.scopes,
    ...(result.ubysSession && { ubysSession: result.ubysSession }),
    ...(result.detectedAnnouncements ? { detectedAnnouncements: true } : {}) };
  return result;
}
export { capabilities };

// Yalnızca Bartın ÜBYS. Adres ve alan adı istemciden alınmaz. Herhangi bir
// kayıt değişmeden önce korumalı sayfayı yeni oturumla sunucudan doğrula.
async function verifyUbysBrowser(site, payload, fetcher, now) {
  const invalid = () => new MonitorError('bad_request', 'Geçersiz ÜBYS oturumu.');
  const entries = payload.ubysBrowser;
  if (site.id !== 'ubys' || site.preset !== 'bartin-ubys' || site.type !== 'webpages' ||
      new URL(site.base_url).origin !== UBYS_ORIGIN || payload.id !== site.id ||
      Object.keys(payload).length !== 2 || !Array.isArray(entries) || !entries.length || entries.length > 48) throw invalid();
  const names = new Set();
  const domain = new URL(UBYS_ORIGIN).hostname;
  const cookies = entries.map(entry => {
    if (!entry || typeof entry !== 'object' || Object.keys(entry).length !== 4) throw invalid();
    const { name, value, path, expires } = entry;
    if (typeof name !== 'string' || !/^[!#$%&'*+.^_`|~0-9a-z-]{1,160}$/i.test(name) || names.has(name) ||
        typeof value !== 'string' || value.length > 8192 || /[^\x21-\x7e]|;/.test(value) ||
        path !== '/' || !Number.isFinite(expires) || (expires !== -1 && expires * 1000 <= now)) throw invalid();
    names.add(name);
    return { name, value, domain, path, expires };
  });
  const platform = { ...PRESETS['bartin-ubys'], cookies };
  const client = new SiteClient(platform, { fetcher, deadline: Date.now() + 45000, budget: { used: 0, limit: 1 } });
  try {
    await checkWebSession(platform, client, true);
    if (!client.cookies.length) throw invalid();
  } catch (error) {
    if (error.code === 'network' || error.code === 'blocked') throw error;
    throw new MonitorError('credentials', 'ÜBYS oturumu doğrulanamadı.');
  }
  return { status: 'ok', cookies: client.cookies };
}

/**
 * Panelden yeniden giriş. pending, SMS bekleyen ve süresi sınırlı girişlerin çerezlerini tutar.
 * Şifre ve kod saklanmaz. Başarılı girişte yeni oturum şifreli durumda
 * state.platforms[id].login altında saklanır; bilgisayardan yeni paket yüklenirse o paket önceliklidir.
 */
export async function siteLogin(config, state, id, payload, pending, now = Date.now(), fetcher = undefined) {
  const site = (state.sites || []).find((entry) => entry.id === id);
  if (!site) throw new MonitorError('config', 'Site bulunamadı.');
  if (site.trackingMode === 'point') throw new MonitorError('unsupported', 'Oturumla takip için önce Düzenle’den Otomatik veya Sayfa modunu seç.');
  if (isClassroomURL(site.base_url)) throw new MonitorError('unsupported', 'Google Classroom için Google hesabını bağla.');
  const local = config.platforms?.[id];
  const platform = {
    base_url: site.base_url, type: site.type, pages: site.pages || [], session_check_url: site.session_check_url,
    logged_out_markers: site.logged_out_markers || PRESETS[site.preset]?.logged_out_markers || [],
  };
  // ÜBYS'nin herkese açık ana sayfası oturum açılamadığında da 200 dönebilir.
  if (site.type === 'webpages' && new URL(site.base_url).origin === UBYS_ORIGIN) {
    platform.verifySession = async (cookies) => {
      const endpoint = UBYS_ORIGIN + UBYS_COUNT_PATH;
      const invalid = () => new MonitorError('credentials', 'ÜBYS oturumu doğrulanamadı.');
      if (!cookieHeader(cookies, endpoint)) throw invalid();
      const client = new SiteClient({ ...platform, cookies }, { fetcher, deadline: Date.now() + 45000, budget: { used: 0, limit: 1 } });
      try { await checkWebSession(platform, client, true); }
      catch (error) {
        if (error.code === 'network' || error.code === 'blocked') throw error;
        throw invalid();
      }
      if (!cookieHeader(client.cookies, endpoint)) throw invalid();
      return client.cookies;
    };
  }
  for (const [key, entry] of pending) {
    const source = state.sites.find((value) => value.id === key);
    if (!source || !Number.isFinite(entry?.at) || entry.at > now || now - entry.at >= LOGIN_TTL ||
        entry.base_url !== source.base_url || entry.type !== source.type) pending.delete(key);
  }
  let result;
  if (payload.ubysBrowser !== undefined) {
    result = await verifyUbysBrowser(site, payload, fetcher, now);
  } else if (payload.code !== undefined) {
    const entry = pending.get(id);
    if (!entry) throw new MonitorError('expired', 'Giriş süresi doldu; baştan başla.');
    try { result = await finishLogin(platform, entry.pending, payload.code, fetcher); }
    catch (error) { if (error.code !== 'code') pending.delete(id); throw error; }
  } else {
    pending.delete(id);
    result = await startLogin(platform, { username: payload.username, password: payload.password }, fetcher);
  }
  if (result.status === 'code') {
    pending.set(id, { pending: result.pending, at: now, base_url: site.base_url, type: site.type });
    return { ok: true, step: 'code' };
  }
  pending.delete(id);
  const record = state.platforms[id] ||= { items: {}, scopes: {}, guards: {}, lastSuccess: null, error: null };
  record.login = { base_url: site.base_url, revision: credentialHash(local && sameBase(local.base_url, site.base_url) ? local : null), at: now,
    ...(result.token ? { token: result.token } : { cookies: result.cookies }) };
  // Eski (düşmüş) oturum çerezleri bırakılır; sonraki kontrol panel girişinin çerezleriyle başlar.
  delete record.cookies; delete record.credentialRevision;
  delete record.ubysAuthCheck;
  if (record.readRetry?.kind === 'session') delete record.readRetry;
  const incident = record.healthIncident;
  if (incident?.code === 'auth') {
    for (const [key, change] of Object.entries(state.pending)) {
      if (change.noticeKey === incident.key) delete state.pending[key];
    }
  }
  if (state.siteTests?.[id]?.code === 'auth') delete state.siteTests[id];
  platformRecovered(state, id, now, { full: false });
  if (record.error === 'auth') record.error = null;
  if (state.fullRound) state.fullRound.done = state.fullRound.done.filter(name => name !== id);
  if (site.preset === 'bartin-ubys' && result.cookies && automaticUbysPages(site) && !localPages(site, local)) {
    // Giriş tamamlandı. Sayfalar bulunamazsa oturum yine geçerlidir; panel adresi elle eklemeyi gösterir.
    let found = [];
    try {
      const search = await findUbysPages(site, result.cookies, fetcher);
      found = search.pages;
      if (setUbysPages(state, site, found, now)) record.login.cookies = search.cookies;
    } catch { /* Bir sonraki girişte yeniden denenir. */ }
    return { ok: true, step: 'done', pages: found.length };
  }
  return { ok: true, step: 'done' };
}
