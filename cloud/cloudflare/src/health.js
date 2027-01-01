import { bulletinSite, queueNotice, ubysExamDuplicates } from './core.js';
import { isUbysOnlineExam } from './academic.js';
import { hash } from './hash.js';
import { examCalendarGroups } from './exam-calendar.js';

/** "Yeniden bağlandı" raporları arasındaki en kısa süre (bağlantısı gidip gelen site posta yağdırmasın). */
export const STATUS_REPORT_INTERVAL = 3 * 60 * 60 * 1000;
/** Günlük özet İstanbul saatiyle bu saatten sonraki ilk kontrolde, günde yalnızca bir kez gider. */
export const DAILY_SUMMARY_HOUR = 21;
const DAYTIME_HOURS = [9, 15];
const date = (value) => value ? new Intl.DateTimeFormat('tr-TR', {
  timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short',
}).format(value) : 'henüz başarılı kontrol yok';
const reasons = {
  classroom_setup: 'Classroom bağlantısı yapılandırılmamış',
  classroom_waiting: 'Classroom ilk aktarımı bekleniyor',
  classroom_sync: 'Classroom aktarımı bir süredir gelmiyor',
  classroom_policy: 'Google Classroom API erişimi reddedildi',
  auth: 'Yeniden giriş gerekiyor', network: 'Siteye ulaşılamıyor',
  blocked: 'Site otomatik kontrole erişim vermedi',
  partial: 'Bazı bölümler okunamadı', maintenance: 'Site bakımda',
  deadline: 'Kontrol süresi doldu', config: 'Site yapılandırması geçersiz',
  size: 'Sayfa boyutu sınırı aşıldı', site: 'Site kontrolünde hata var',
  quota: 'Site tek kontrolde okunamayacak kadar çok sayfa izliyor',
  gate: 'Site anket veya onay ekranı gösteriyor',
};
const OK = 'Son kontrolde hata yok';
const CHANGE_LABELS = { new: 'yeni', updated: 'güncellendi', removed: 'kaldırıldı', file_ready: 'dosya hazır' };
function isBulkContent(entry) {
  if (entry.type !== 'notice') return false;
  // Older delivered notices retain their system-generated title but no notice key.
  return entry.bulk === true || entry.noticeKey?.startsWith('bulk/') ||
    entry.title === 'Toplu içerik göründü' || entry.title === 'Toplu içerik değişikliği';
}
const isContent = (entry) => Object.hasOwn(CHANGE_LABELS, entry.type) || isBulkContent(entry);
export const DUE_KINDS = new Set(['assignment', 'quiz', 'event', 'exam']);

/**
 * Duraklatılmamış sitelerde son tarihi [from, to) aralığında olan ödev ve sınavlar, tarihe göre sıralı.
 * Moodle aynı ödev için "… teslim tarihi" adlı ikinci bir takvim etkinliği yayımlayabilir; o tekrar atlanır.
 */
export function deadlines(state, sites, from, to, calendarGroups) {
  const due = [];
  for (const site of sites) if (!site.paused) {
    if (bulletinSite(site)) continue;
    const items = Object.values(state.platforms[site.id]?.items || {}).filter(record => !record.missingSince).map(record => record.item);
    const duplicates = ubysExamDuplicates(items);
    for (const item of items) {
      if (duplicates.has(item.id) || !(item.dueAt >= from && item.dueAt < to && DUE_KINDS.has(item.kind))) continue;
      due.push({ site: site.name, siteId: site.id, item: isUbysOnlineExam(item) ? { ...item, kind: 'exam' } : item });
    }
  }
  for (const { site, siteId, items } of calendarGroups ?? examCalendarGroups(state, sites)) for (const item of items) {
    if (item.dueAt >= from && item.dueAt < to) due.push({ site, siteId, item });
  }
  due.sort((a, b) => a.item.dueAt - b.item.dueAt || (a.item.kind === 'event') - (b.item.kind === 'event'));
  const tasks = new Set();
  return due.filter(({ siteId, item }) => {
    const title = (item.title || '').trim().toLocaleLowerCase('tr');
    const key = (name) => JSON.stringify([siteId, item.course || '', item.dueAt, name]);
    if (item.kind === 'event') {
      const task = title.replace(/\s+(?:teslim tarihi|is due)$/u, '');
      return task === title || !tasks.has(key(task));
    }
    tasks.add(key(title));
    return true;
  });
}

/** Son teslimden önce hatırlatma zamanları (saat). Her biri bir kez, en yakın olan seçilir. */
export const REMINDER_HOURS = [24, 3];
const PERIOD_REMINDER_HOURS = [168, 24];
const HOUR = 3600000;

export const isAssignmentDone = (state, siteId, item) =>
  item?.kind === 'assignment' && state.assignmentStatus?.[`${siteId}/${item.id}`.slice(0, 500)]?.done === true;

/**
 * Son tarihine 24 ve 3 saat kalan ödev ve sınavlar için hatırlatma. Kalıcı posta kuyruğunu kullanır ve
 * her (kayıt, son tarih, aşama) için bir kez gönderilir; son tarih değişirse yeni tarih için yeniden hatırlatılır.
 * Kayıt az önce "yeni" olarak bildirildiyse (veya bildirim kuyruktaysa) 24 saat hatırlatması atlanır.
 */
export function queueDeadlineReminders(state, sites, now, windowItems) {
  for (const [key, at] of Object.entries(state.notices || {})) if (key.startsWith('reminder/') && now - at > 30 * 86400000) delete state.notices[key];
  const announced = new Set(Object.values(state.pending).filter((change) => change.type === 'new').map((change) => JSON.stringify([change.platform, change.item?.id])));
  const recent = new Set((state.activity || []).filter((entry) => entry.type === 'new' && now - (entry.sentAt || 0) < 12 * HOUR)
    .map((entry) => JSON.stringify([entry.platform, entry.course || '', entry.title || ''])));
  // Panelde "yapıldı" işaretlenen ödevler hatırlatılmaz; işaret kalkarsa sonraki turda yeniden sıraya girer.
  const upcoming = (windowItems ?? deadlines(state, sites, now + 1, now + PERIOD_REMINDER_HOURS[0] * HOUR + 1))
    .filter(({ siteId, item }) => !isAssignmentDone(state, siteId, item));
  // Sadece güncel aşama kalır. Örneğin gönderilemeyen 24 saat uyarısı, 3 saat uyarısına eklenmez.
  const pending = new Map();
  for (const change of Object.values(state.pending)) {
    if (change.noticeKey?.startsWith('reminder/')) pending.set(change.noticeKey, change);
  }
  let queued = 0;
  for (const { site, siteId, item } of upcoming) {
    if (state.reminders === false) break;
    const left = item.dueAt - now;
    const stages = item.allDay ? PERIOD_REMINDER_HOURS : REMINDER_HOURS;
    const stage = stages.findLast((hours) => left <= hours * HOUR);
    if (!stage) continue;
    if (stage === REMINDER_HOURS[0] && (announced.has(JSON.stringify([siteId, item.id])) ||
        recent.has(JSON.stringify([siteId, item.course || '', item.title || ''])))) continue;
    const key = `reminder/${siteId}/${hash(item.id)}/${item.dueAt}/${stage}`;
    if (state.notices[key]) continue;
    const kind = item.kind === 'assignment' ? 'Ödev' : item.kind === 'quiz' ? 'Quiz' : item.kind === 'exam' ? 'Sınav' : 'Sınav/etkinlik';
    const countdown = item.allDay ? `${stage / 24} gün kala` : `${stage} saatten az kaldı`;
    const description = item.kind === 'exam'
      ? `${site} · ${item.allDay ? 'Sınav dönemi başlangıcı' : 'Sınav başlangıcı'} ${date(item.dueAt).replace(item.allDay ? / 00:00$/ : /$^/, '')} (İstanbul).${item.location ? ` Derslik ${item.location}.` : ''}`
      : `${site} sitesindeki bu kaydın son tarihine ${stage} saatten az kaldı. Teslim ettiysen bu hatırlatmayı yok sayabilirsin.`;
    const reminder = { title: `${kind} · ${countdown}: ${item.title}`, kind: 'notice', course: [site, item.course].filter(Boolean).join(' · '),
      dueAt: item.kind === 'exam' ? undefined : item.dueAt, url: item.url || '', body: description };
    const previous = pending.get(key);
    if (previous) {
      previous.item = reminder; // Derslik değişebilir. Yeniden deneme zamanı ve sayacı korunur.
      pending.delete(key);
      continue;
    }
    const id = `notice/${++state.sequence}`;
    state.pending[id] = { id, noticeKey: key, platform: 'system', type: 'notice', detectedAt: now, attempts: 0, nextAttempt: now, item: reminder };
    queued++;
  }
  for (const obsolete of pending.values()) delete state.pending[obsolete.id];
  return queued;
}
// Retain only known error categories and counts. Scope identifiers may contain private data.
function logConnection(state, site, code, now, errors = []) {
  const entry = { site, code, at: now };
  if (errors.length) {
    entry.sectionErrors = {};
    for (const error of errors) {
      const category = Object.hasOwn(reasons, error.code) ? error.code : 'site';
      entry.sectionErrors[category] = (entry.sectionErrors[category] || 0) + 1;
    }
  }
  state.connectionLog = [...(Array.isArray(state.connectionLog) ? state.connectionLog : []), entry].slice(-100);
}
const FAILURES = new Set([...Object.values(reasons), 'Kontrol hatası']);

function discardPendingWarnings(state, name, full = false) {
  for (const [id, change] of Object.entries(state.pending)) {
    if (change.platform !== name) continue;
    if (change.noticeKey?.startsWith('incident/') || (full && change.noticeKey?.startsWith('stale/'))) delete state.pending[id];
  }
}

/**
 * A recovered site starts a new incident even if it fails again on the same day.
 * Doğrulanan hata kesinti boyunca bir kez bildirilir.
 */
export function platformFailure(state, name, code, now, errors = []) {
  const record = state.platforms[name];
  const safeCode = Object.hasOwn(reasons, code) ? code : 'site';
  if (!record.healthIncident || record.healthIncident.code !== safeCode) {
    discardPendingWarnings(state, name);
    // Hata türü değişse de kesinti aynı kesintidir: başlangıç zamanı korunur.
    record.healthIncident = { code: safeCode, key: `incident/${name}/${++state.sequence}`, startedAt: record.healthIncident?.startedAt ?? now, since: now, announced: false };
    logConnection(state, name, safeCode, now, errors);
  }
  record.error = safeCode;
  const incident = record.healthIncident;
  incident.announced = true;
  const advice = safeCode === 'auth' ? (state.panelURL
    ? `Bağlantı seçeneklerini Kadran’da aç:\n${state.panelURL}/#/baglan/${encodeURIComponent(name)}`
    : 'Panelde Siteler bölümünden yeniden giriş yapabilirsin.') +
    (() => {
      const site = state.sites?.find((entry) => entry.id === name);
      if (site?.type !== 'webpages') return '';
      // Eski kayıtlarda yalnız url var. E-postaya tam adresi veya sorgu parametrelerini taşıma.
      let origin;
      try { origin = new URL(site.base_url || site.url).origin; } catch { return ''; }
      if (origin !== 'https://ubys.bartin.edu.tr') return '';
      return '\n\ne-Devlet ile giriyorsan yeniden bağlanma ekranındaki bilgisayar komutunu kullan. Açılan okul sayfasında ' +
        'e-Devlet girişini tamamla ve okul sitesine dön. Telefonda bağlanmak için okul hesabının kullanıcı adı ve şifresini kullan.' +
        `\nGiriş sayfası: ${origin}/`;
    })()
    : safeCode === 'blocked' ? 'Sayfa tarayıcıda açılabilir ancak Kadran içeriğe ulaşamadı. Eski kayıtlar korunuyor. Takip açıkken erişim yeniden denenecek.'
    : safeCode === 'gate' ? 'Site bütün sayfalarında aynı ekranı (zorunlu anket, sözleşme onayı vb.) gösterdiği için içerik okunamıyor.\n' +
      'Takip sisteminin oturumu açık; panelden yeniden bağlanman gerekmiyor.\n' +
      'Siteye kendi tarayıcından girip ekrandaki formu tamamla. Tamamlayınca takip en geç 20 dakika içinde kendiliğinden devam eder;\n' +
      'beklemek istemezsen panelde "Şimdi kontrol et"e bas. Eski kayıtlar korunuyor.'
    : safeCode === 'classroom_sync' ? 'Apps Script projesinde Kadran aktarım işlevini yeniden çalıştır ve yürütme geçmişini kontrol et.'
    : 'Bu bir oturum sorunu değil; yeniden giriş yapman gerekmiyor.\nEski kayıtlar korunuyor. Sistem her kontrolde yeniden deniyor.';
  queueNotice(state, incident.key, name, reasons[safeCode],
    `Tespit: ${date(incident.startedAt)} (İstanbul).\nSon başarılı tam kontrol: ${date(record.lastSuccess)}.\n${advice}` +
    '\nDurum değişmedikçe bu uyarı yinelenmez; site düzelince haber verilir.', now, { once: true });
}

export function platformRecovered(state, name, now, { full = false } = {}) {
  const record = state.platforms[name];
  record.lastConnectivityAt = now;
  // A session check cannot prove that a previously failing content section recovered.
  if (full) {
    delete record.readRetry;
    delete record.networkRetryAt;
    delete record.networkAwaitingFull;
    delete record.networkGapSince;
  }
  if (full || record.healthIncident?.code === 'auth') {
    discardPendingWarnings(state, name, full);
    if (record.healthIncident) logConnection(state, name, 'ok', now);
    record.healthIncident = null;
    record.error = null;
  }
}

export function reportStatus(state) {
  const delivered = Object.entries(state.notices || {}).filter(([key]) => key.startsWith('status/')).map(([, at]) => at);
  return { statusReportIntervalHours: 24, statusReportMode: 'daily', daytimeReportHours: DAYTIME_HOURS, statusReportHour: DAILY_SUMMARY_HOUR, lastStatusReportSentAt: Math.max(0, ...delivered) || null,
    nextStatusReportAt: null };
}

const PAUSED = 'Duraklatıldı';
function siteStatus(state, site, now) {
  const record = state.platforms[site.id] || {};
  const stale = !record.lastSuccess || now - record.lastSuccess > Math.max(state.intervalMinutes || 60, 60) * 120000;
  // Önceki sürümden kalmış, henüz duyurulmamış hatalar da raporda sağlıklı diye gösterilmez.
  const failing = !site.paused && Boolean(record.error) && record.healthIncident?.announced !== false;
  const unconfirmed = !site.paused && !failing && Boolean(record.error || record.networkRetryAt || record.readRetry || record.ubysAuthCheck || record.partial?.length);
  return { name: site.name, count: Object.keys(record.items || {}).filter((id) => !record.items[id]?.missingSince).length, failing, unconfirmed,
    label: site.paused ? PAUSED : failing ? reasons[record.error] || 'Kontrol hatası' : unconfirmed ? 'Kontrol sorunu yeniden doğrulanıyor' : stale ? 'Tam kontrol güncel değil' : OK };
}
const istanbul = (now) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map((part) => [part.type, part.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
};

/** Sabah ve öğleden sonra kısa durum bildirimi, akşam günlük özet. Tümü kalıcı posta kuyruğunu kullanır. */
export function queueStatusReport(state, config, now) {
  if (Object.values(state.pending).some((change) => change.noticeKey?.startsWith('status/'))) return;
  delete state.statusTroubled;
  for (const [key, at] of Object.entries(state.notices || {})) if (key.startsWith('status/') && now - at > 30 * 86400000) delete state.notices[key];
  const sites = state.sites || Object.entries(config.platforms).map(([id, platform]) => ({ id, name: platform.display_name || id }));
  const current = Object.fromEntries(sites.map((site) => [site.id, siteStatus(state, site, now)]));
  const snapshot = () => Object.fromEntries(Object.entries(current).map(([id, { label, count }]) => [id, { label, count }]));
  const lines = (selected = sites) => selected.map((site) => `${site.name}: ${current[site.id].label}\nSon başarılı tam kontrol: ${date(state.platforms[site.id]?.lastSuccess)}\nTakip edilen kayıt: ${current[site.id].count}`).join('\n\n');
  const previous = state.lastStatusSnapshot;
  const recovered = previous ? Object.entries(current).filter(([id, site]) => FAILURES.has(previous[id]?.label) && site.label === OK) : [];
  if (recovered.length) {
    const last = state.lastStatusReportAt;
    // Pencere içindeyse fark kaybolmaz: önceki durum saklı kalır, pencere dolunca gönderilir.
    if (last && now >= last - 300000 && now - last < STATUS_REPORT_INTERVAL) return;
    queueNotice(state, `status/${now}`, 'system', 'Durum raporu',
      `Rapor: ${date(now)} (İstanbul).\nDüzelen siteler:\n${recovered.map(([id, site]) => `• ${site.name}: ${previous[id].label} → ${site.label}`).join('\n')}\n\n${lines(sites.filter((site) => recovered.some(([id]) => id === site.id)))}`, now);
    state.lastStatusReportAt = now;
    state.lastStatusSnapshot = snapshot();
    return;
  }
  state.lastStatusSnapshot = snapshot();
  const { day, hour } = istanbul(now);
  if (!sites.length || state.lastDailySummary === day) return;
  if (hour < DAILY_SUMMARY_HOUR) {
    const slot = DAYTIME_HOURS.findLast(start => hour >= start);
    if (slot === undefined) return;
    const key = `status/daytime/${day}/${slot}`;
    if (state.notices?.[key]) return;
    const midnight = Date.parse(`${day}T00:00:00+03:00`);
    const changedToday = [...(state.activity || []), ...Object.values(state.pending)].some(entry =>
      isContent(entry) && (entry.detectedAt ?? entry.sentAt) >= midnight);
    const healthy = sites.every(site => current[site.id].label === OK);
    const title = healthy ? 'Takip çalışıyor · tüm siteler güncel' : 'Takip çalışıyor · site durumları';
    const changes = changedToday ? 'Bugün içerik değişikliği tespit edildi.' : 'Bugünkü kontrollerde içerik değişikliği tespit edilmedi.';
    queueNotice(state, key, 'system', title, `Kontrol zamanı ${date(now)} (İstanbul).\n${changes}\n\n${lines()}`, now, { once: true });
    return;
  }
  const names = Object.fromEntries(sites.map((site) => [site.id, site.name]));
  const recent = (entry) => (entry.detectedAt ?? entry.sentAt) > now - 86400000;
  const waiting = Object.values(state.pending).filter(isContent);
  const changed = [
    ...(state.activity || []).filter((entry) => isContent(entry) && recent(entry)),
    ...waiting.filter(recent).map(change => ({ platform: change.platform, type: change.type, bulk: isBulkContent(change),
      course: change.item.course, title: change.item.title, waiting: true })),
  ];
  const due = [];
  for (const site of sites) if (!site.paused) for (const record of Object.values(state.platforms[site.id]?.items || {})) {
    const item = record?.item;
    if (!record.missingSince && item?.dueAt > now && item.dueAt - now <= 7 * 86400000 && DUE_KINDS.has(item.kind)) due.push({ site: site.name, siteId: site.id, item });
  }
  due.sort((a, b) => a.item.dueAt - b.item.dueAt || (a.item.kind === 'event') - (b.item.kind === 'event'));
  const deadlines = new Set();
  const upcoming = due.filter(({ siteId, item }) => {
    const title = (item.title || '').trim().toLocaleLowerCase('tr');
    const key = (name) => JSON.stringify([siteId, item.course || '', item.dueAt, name]);
    if (item.kind === 'event') {
      // Moodle may publish a second entry named after the task with a deadline suffix.
      const task = title.replace(/\s+(?:teslim tarihi|is due)$/u, '');
      return task === title || !deadlines.has(key(task));
    }
    deadlines.add(key(title));
    return true;
  }).filter(({ siteId, item }) => !isAssignmentDone(state, siteId, item));
  const troubled = sites.filter((site) => current[site.id].failing).length;
  const unconfirmed = sites.filter((site) => current[site.id].unconfirmed).length;
  const healthy = sites.every((site) => current[site.id].label === OK);
  const entry = (site, item) => `${site}${item.course ? ` · ${item.course}` : ''} — ${item.title}`;
  const groups = changed.filter(isBulkContent).length;
  const single = changed.length - groups;
  const counts = [single && `${single} yeni içerik/değişiklik`, groups && `${groups} toplu içerik bildirimi`].filter(Boolean).join(', ');
  const title = `Günlük özet · ${counts || 'bugün yeni içerik yok'}${troubled ? ` · ${troubled} sitede sorun` : ''}`;
  queueNotice(state, `status/daily/${day}`, 'system', title,
    `Özet: ${date(now)} (İstanbul).\n\n` +
    'SON 24 SAATTE YENİ İÇERİK\n' +
    (changed.length
      ? `${changed.slice(0, 15).map((change) => `• ${entry(names[change.platform] || change.platform, change)} (${isBulkContent(change) ? 'toplu değişiklik' : CHANGE_LABELS[change.type]}${change.waiting ? ', e-posta bekliyor' : ''})`).join('\n')}` +
        `${changed.length > 15 ? `\n… ve ${changed.length - 15} kayıt daha` : ''}`
      : 'Başarılı kontrollerde yeni ödev, dosya, duyuru, sınav ya da not tespit edilmedi.' +
        `${state.lastFullAt ? ` Son tam kontrol ${date(state.lastFullAt)}.` : ''}`) +
    (waiting.length ? `\n${waiting.length} içerik bildirimi gönderim kuyruğunda.` : '') +
    '\n\nÖNÜMÜZDEKİ 7 GÜNDE SON TARİHİ OLANLAR\n' +
    (upcoming.length ? upcoming.slice(0, 10).map(({ site, item }) => `• ${date(item.dueAt)} · ${entry(site, item)}`).join('\n') + (upcoming.length > 10 ? `\n… ve ${upcoming.length - 10} kayıt daha` : '')
      : 'Takip edilen sitelerde önümüzdeki 7 gün içinde son tarihi olan ödev ya da sınav yok.') +
    '\n\nSİTELERİN DURUMU\n' +
    (healthy ? `${sites.length} sitenin hepsi hatasız okundu.`
      : `${troubled ? `${troubled} sitede sorun var.` : unconfirmed ? `${unconfirmed} sitede kontrol sorunu yeniden doğrulanıyor.` : 'Bazı sitelerin kontrolü güncel değil.'}\n\n${lines()}`) +
    `\n\nBu özet her akşam ${DAILY_SUMMARY_HOUR}:00'den sonra bir kez gelir. Kadran, yeni içerik ve bağlantı sorunları için ayrıca e-posta gönderir.`, now);
  state.lastDailySummary = day;
}
