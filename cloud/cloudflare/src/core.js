import { isNoticeFilter, ogrenNotice, publicationDate } from './ogren-notices.js';
import { load } from './html.js';
import { pointLabel, readPoint } from './point.js';
import * as URI from 'uri-js';
import { beginGap, noteChange, recordRead } from './monitor-history.js';
import { groupDeliveries, storyIdentity } from './stories.js';
import { SECRET_QUERY, decodedPath, plainTextLinks, publicResourceHost, resourceFragment, safeResourceTarget } from './text-links.js';
import { hash } from './hash.js';
import { academicCategory, examMarks, examType, formatEcts, gradeCourseName, gradeCredits, gradeExamType, gradeStatus, isUbysOnlineExam, publishedGradeValue } from './academic.js';
import { announcementDateKey, NEWS_FORMAT, PUBLIC_ANNOUNCEMENTS_FORMAT, readPublicAnnouncements, validPublicTarget } from './web-announcements.js';

export class MonitorError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const VOLATILE = /(?:\d+\s*(?:saniye|sn|dakika|dk|saat|gün|hafta)\s*önce|son\s+(?:görülme|giriş|erişim|oturum|ziyaret|güncelleme)|last\s+(?:login|seen|access|updated)|\d+\s*(?:kişi|kullanıcı|ziyaretçi|user)s?\s*(?:çevrimiçi|online)|çevrimiçi\s+kullanıcılar|online\s+users|sunucu\s+saati|ziyaretçi\s+sayısı|copyright|©|^\d{1,2}:\d{2}(?::\d{2})?$|^\d{1,2}[./]\d{1,2}[./]\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$)/i;
const FILE_EXT = /\.(?:pdf|pptx?|docx?|xlsx?|odt|odp|ods|txt|rtf|zip|rar|7z|png|jpe?g)(?:[?#]|$)/i;
const PDF_NAME = /\.pdf$/i;
const FILE_QUERY = /^(?:file|filename|filepath|path|attachment|document|url)$/i;
const ASSIGNMENT_LINK = /(?:^|[^\p{L}])(?:ödev\p{L}*|odev\p{L}*|assignments?|homework)(?=$|[^\p{L}])/iu;

export const isAssignmentAnnouncement = item => item.kind === 'announcement' &&
  Boolean(item.files?.length) && ASSIGNMENT_LINK.test(`${item.title || ''} ${item.body || ''}`);

const YANDEX_SHARE_HOSTS = new Set(['disk.yandex.com.tr', 'disk.yandex.com', 'disk.yandex.ru']);

export function isYandexAnnouncementFile(file) {
  if (file.announcement !== true) return false;
  try {
    const url = new URL(file.url);
    return url.protocol === 'https:' && YANDEX_SHARE_HOSTS.has(url.hostname) && !url.port &&
      !url.username && !url.password && !url.search && !url.hash && /^\/[di]\/[A-Za-z0-9_-]{1,160}$/.test(url.pathname);
  } catch { return false; }
}

export const isAnnouncementAttachment = file => file.announcement === true &&
  (FILE_EXT.test(`.${file.extension || ''}`) || isYandexAnnouncementFile(file));

export function announcementFileExtension(name) {
  return String(name || '').match(FILE_EXT)?.[0].split(/[?#]/)[0].slice(1).toLowerCase() || '';
}

export const attachmentExtension = announcementFileExtension;

export const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
export const htmlText = (value) => text(load(String(value ?? '')).root().text());
export const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function safeURL(value, root) {
  const resolved = URI.resolve(root, String(value));
  const parsed = URI.parse(resolved);
  const origin = URI.parse(root);
  if (parsed.scheme !== 'https' || parsed.host !== origin.host || parsed.userinfo || (parsed.port && Number(parsed.port) !== 443)) {
    throw new MonitorError('unsafe', 'İzin verilen site dışına yönlendirme engellendi.');
  }
  return resolved;
}

/** Shared validation for configured sites and external links that only open in the browser. */
export function publicSiteURL(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new MonitorError('config', 'Adres geçerli bir URL değil.'); }
  if (url.protocol !== 'https:') throw new MonitorError('config', 'Yalnızca https:// adresleri desteklenir.');
  if (url.username || url.password || url.port) throw new MonitorError('config', 'Adreste kullanıcı adı, şifre veya port olamaz.');
  if (!publicResourceHost(url)) {
    throw new MonitorError('config', 'Yalnızca internetteki herkese açık alan adları eklenebilir.');
  }
  return url;
}

export function pdfURL(url) {
  try {
    const target = new URL(url);
    return PDF_NAME.test(decodedPath(target)) ||
      [...target.searchParams].some(([key, value]) => FILE_QUERY.test(key) && PDF_NAME.test(value));
  } catch { return false; }
}

export function isPdfAttachment(file) {
  return file.extension === 'pdf' || PDF_NAME.test(String(file.name || '')) || pdfURL(fetchableURL(file.url));
}

export function cleanURL(url) {
  const parsed = URI.parse(url);
  parsed.userinfo = undefined;
  parsed.fragment = undefined;
  parsed.query = (parsed.query || '').split('&').filter((part) => {
    try { return !SECRET_QUERY.test(decodeURIComponent(part.split('=')[0])); } catch { return false; }
  }).join('&') || undefined;
  return URI.serialize(parsed);
}

export function withQuery(url, pairs) {
  const parsed = URI.parse(url);
  const entries = Object.entries(pairs).map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  parsed.query = [parsed.query, ...entries].filter(Boolean).join('&');
  return URI.serialize(parsed);
}

export function cookieHeader(cookies, url, now = Date.now()) {
  const parsed = URI.parse(url);
  return cookies.filter((cookie) => {
    const domain = String(cookie.domain || '').replace(/^\./, '').toLowerCase();
    const matches = parsed.host === domain || (String(cookie.domain).startsWith('.') && parsed.host.endsWith(`.${domain}`));
    const path = cookie.path || '/';
    const actual = parsed.path || '/';
    const pathMatches = actual === path || (actual.startsWith(path) && (path.endsWith('/') || actual[path.length] === '/'));
    return matches && pathMatches && (!cookie.expires || cookie.expires < 0 || cookie.expires * 1000 > now)
      && /^[!#$%&'*+.^_`|~0-9a-z-]+$/i.test(cookie.name) && !/[\r\n;]/.test(cookie.value);
  }).sort((a, b) => (b.path || '/').length - (a.path || '/').length)
    .map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}

export function updateCookies(cookies, headers, url, now = Date.now()) {
  const supplied = Object.entries(headers).find(([key]) => key.toLowerCase() === 'set-cookie')?.[1];
  if (!supplied?.length) return cookies;
  const { host, path = '' } = URI.parse(url);
  // Without an absolute Path, rotate only the issuing directory's cookie (RFC 6265 §5.1.4).
  const defaultPath = path.slice(0, path.lastIndexOf('/')) || '/';
  // Apps Script exposes repeated Set-Cookie headers as an array.
  const lines = Array.isArray(supplied) ? supplied : [supplied];
  const result = cookies.map((cookie) => ({ ...cookie }));
  for (const line of lines) {
    const parts = String(line).split(';');
    const eq = parts[0].indexOf('=');
    if (eq <= 0) continue;
    const cookie = { name: parts[0].slice(0, eq).trim(), value: parts[0].slice(eq + 1).trim(), domain: host, path: defaultPath, expires: -1 };
    let maxAge;
    for (const part of parts.slice(1)) {
      const [attribute, ...values] = part.split('=');
      const key = attribute.trim().toLowerCase(), value = values.join('=').trim();
      if (key === 'domain') cookie.domain = value.toLowerCase();
      if (key === 'path') cookie.path = value.startsWith('/') ? value : defaultPath;
      if (key === 'expires' && Number.isFinite(Date.parse(value))) cookie.expires = Math.max(0, Date.parse(value) / 1000);
      if (key === 'max-age' && /^-?\d+$/.test(value) && Number.isSafeInteger(Number(value))) maxAge = Number(value);
    }
    if (maxAge !== undefined) cookie.expires = now / 1000 + Math.max(0, maxAge);
    const domain = cookie.domain.replace(/^\./, '');
    if (host !== domain && !host.endsWith(`.${domain}`)) continue;
    // Aynı kapsamın eski kopyaları yenilenen oturumu gölgelemesin.
    for (let i = result.length - 1; i >= 0; i--) {
      const old = result[i];
      if (old.name === cookie.name && String(old.domain).toLowerCase().replace(/^\./, '') === domain &&
          (old.path || '/') === cookie.path) result.splice(i, 1);
    }
    if (cookie.expires < 0 || cookie.expires * 1000 > now) result.push(cookie);
  }
  return result;
}

export function assertLoggedIn(html, platform) {
  const $ = load(html);
  // Bazı ara ekranlar HTTP 200 döner. Başlık tek başına bir haberle karışabilir.
  if (/^(?:Attention Required!\s*\|\s*Cloudflare|Just a moment(?:…|\.{3})?)$/i.test(text($('title').first().text())) &&
      $('#cf-error-details, #challenge-running, #challenge-form, script[src*="/cdn-cgi/challenge-platform/"]').length) {
    throw new MonitorError('blocked', 'Site otomatik kontrole erişim vermedi.');
  }
  const passwords = $('input[type="password"]');
  const publicSource = Boolean(platform.trackingMode);
  // A public article may sit next to an optional sign-in widget. A standalone
  // login form is still a failed read and must not replace the previous content.
  const optional = 'nav,header,footer,aside,dialog,[hidden],[aria-hidden="true"],.modal,template,[inert]';
  const login = publicSource ? passwords.filter((_, input) =>
    !$(input).is('[disabled],[autocomplete="new-password"]') && !$(input).closest(optional).length) : passwords;
  // Şifresiz girişin ilk adımı (e-posta, SSO). Menüdeki giriş bağlantısı tek başına kanıt değildir.
  const signIn = publicSource && !$('article,rss,feed').length &&
    /^(?:g[iİ]r[iİ]ş yap|oturum aç|sign in|log in|login)(?:$|\s*[-|·])/iu.test(text($('h1').first().text() || $('title').first().text())) &&
    $('form').toArray().some(form => !$(form).closest(optional).length &&
      $(form).find('input[type=email],input[autocomplete=username],button[name=sso]').length);
  if (login.length || signIn || (platform.logged_out_markers || []).some((marker) => html.includes(marker))) {
    throw new MonitorError('auth', 'Oturum kapandı; yeniden giriş gerekiyor.');
  }
  // A news story about road works is not a service outage.
  const maintenance = publicSource
    ? /^(?:site(?:miz)?\s+)?(?:bakım (?:çalışması|modu)|bakımda|maintenance mode|site is undergoing maintenance)(?:[.!\s…]|$)/i
      .test(text($('title,h1').first().text() || $.root().text())) && !$('article,rss,feed').length
    : /bakım (?:çalışması|modu)|maintenance mode|site is undergoing maintenance/i.test($.root().text());
  if (maintenance) {
    throw new MonitorError('maintenance', 'Site bakım modunda; eksik içerik işlenmedi.');
  }
  return $;
}

export function makeItem(scope, id, kind, title, data = {}) {
  return withoutClassRank({ scope, id: `${scope}/${id}`, kind, title: text(title), body: '', url: '', ...data });
}

const BARTIN_ARCHIVE_FORMAT = 'bartin-announcements-v1';
const BARTIN_ARCHIVE_PATH = '/duyuru-arsiv.html';
const BARTIN_ARCHIVE_HOSTS = new Set(['btbs.bartin.edu.tr', 'fen.bartin.edu.tr']);

// These public sources publish bulletins, never personal work or deadlines.
export function bulletinSite(site) {
  if (!site?.base_url || !URL.canParse(site.base_url)) return false;
  return BARTIN_ARCHIVE_HOSTS.has(new URL(site.base_url).hostname);
}

export function bulletinItem(item) {
  if (!['assignment', 'quiz', 'exam', 'event', 'announcement'].includes(item.kind)) return item;
  if (item.kind === 'announcement' && !item.dueAt && !item.endAt) return item;
  const { dueAt, endAt, allDay, ...content } = item;
  return { ...content, kind: 'announcement' };
}

// Correct legacy items and queued mail without creating a fresh change for each old record.
export function repairBulletins(state, site) {
  if (!bulletinSite(site)) return;
  for (const record of Object.values(state.platforms[site.id]?.items || {})) {
    const item = bulletinItem(record.item);
    if (item === record.item) continue;
    delete state.assignmentStatus?.[(site.id + '/' + item.id).slice(0, 500)];
    record.item = item;
    record.fingerprint = itemFingerprint(item);
    record.content = contentKey(item);
  }
  for (const change of Object.values(state.pending)) {
    if (change.platform !== site.id || !change.item) continue;
    change.item = bulletinItem(change.item);
    if (change.previous) change.previous = bulletinItem(change.previous);
  }
}

export function defaultWebPage(url) {
  const source = new URL(url);
  if (BARTIN_ARCHIVE_HOSTS.has(source.hostname) && source.pathname === '/' && !source.search) {
    return new URL(BARTIN_ARCHIVE_PATH, source).href;
  }
  return source.href;
}

export function isBartinAnnouncementArchive(url) {
  try {
    const source = new URL(url);
    return source.protocol === 'https:' && BARTIN_ARCHIVE_HOSTS.has(source.hostname) && source.pathname === BARTIN_ARCHIVE_PATH;
  } catch { return false; }
}

// Duyuru arşivi üniversitenin diğer birimlerine bağlantı verebilir. Bu bağlantılara istek gönderilmez.
export function bartinAnnouncementLink(href, archive) {
  try {
    const link = new URL(href, archive);
    if (link.protocol !== 'https:' || link.username || link.password || link.port ||
        !link.hostname.endsWith('.bartin.edu.tr') || !/\.html$/i.test(link.pathname)) return '';
    return link.origin + link.pathname;
  } catch { return ''; }
}

const BARTIN_MONTH_PATH = /^\/arsiv\/\d{4}\/(?:0?[1-9]|1[0-2])\/duyuru-arsiv\.html$/;
const ARCHIVE_CONTENT = 'main, [role="main"]';
const ARCHIVE_SIDEBAR = 'nav, header, footer, aside, [role="navigation"], .sidebar, .col-lg-2';

function hasBartinMonthIndex($, main, url) {
  return main.find('a[href]').toArray().some(link => {
    try {
      const month = new URL($(link).attr('href'), url);
      return month.origin === new URL(url).origin && BARTIN_MONTH_PATH.test(month.pathname);
    } catch { return false; }
  });
}

function parseBartinAnnouncements(html, url, page) {
  const $ = load(html);
  const main = $(ARCHIVE_CONTENT);
  const exact = main.find('.content-area .col-lg-10 > ul.list-group');
  // Sütun sınıfları değişse de etiketli liste, tarih ve duyuru bağlantısı birlikte tanınır.
  const named = main.find('.duyurular, .announcements, [aria-label], [data-announcements]').filter((_, el) =>
    !$(el).closest(ARCHIVE_SIDEBAR).length && ($(el).is('.duyurular, .announcements, [data-announcements]') ||
      /^(?:duyurular|duyuru arşivi?|announcements)$/iu.test(text($(el).attr('aria-label')))));
  const lists = exact.add(named);
  const entries = new Map();
  const candidates = main.find('a[href]').filter((_, el) => !$(el).closest(ARCHIVE_SIDEBAR).length);
  for (const el of candidates) {
    const anchor = $(el);
    const source = bartinAnnouncementLink(anchor.attr('href'), url);
    if (!source) continue;
    const path = new URL(source).pathname;
    if (path === BARTIN_ARCHIVE_PATH || BARTIN_MONTH_PATH.test(path)) continue;
    const row = anchor.closest('li, tr, article, [role="listitem"], .announcement-item, .duyuru');
    if (!row.length) continue;
    const inside = row.parents().toArray().some(parent => lists.is(parent));
    const original = inside && anchor.closest('.col-10').length && row.is('li.list-group-item');
    const title = text(anchor.text());
    const time = row.find('time').first();
    const raw = text(time.attr('datetime') || time.text() || row.text());
    const matched = raw.match(/\b(?:\d{1,2}[./]\d{1,2}[./]\d{4}|\d{4}-\d{2}-\d{2})(?!\d)/)?.[0];
    const iso = announcementDateKey(matched);
    const date = text(row.find('.col-2').first().text()) || (iso ? iso.split('-').reverse().join('/') : '');
    if (!title || (!original && (!date || (!inside && !/^\/duyurular\//i.test(path))))) continue;
    // Bazı duyurular aynı yönlendirme adresini farklı tarihlerde tekrar kullanıyor.
    const key = new URL(source).origin === new URL(url).origin ? source : `${source}|${date}`;
    entries.set(key, makeItem(page.id, `announcement/${hash(key)}`, 'announcement', title, {
      url: source, fields: date ? { Tarih: date } : {}, body: date ? `Yayın tarihi: ${date}` : '',
      ...(page.track_links !== false ? announcementResources($, row, url) : {}),
    }));
  }
  if (!entries.size) {
    if (lists.length === 1 && !lists.children().length && !lists.text().trim() && hasBartinMonthIndex($, main, url)) return [];
    throw new MonitorError('site', 'Bartın duyuru arşivinde geçerli liste bulunamadı.');
  }
  return [...entries.values()];
}

const announcementPageFormat = (url) => `${PUBLIC_ANNOUNCEMENTS_FORMAT}${hash(cleanURL(url))}:`;

async function readWebPage(platform, client, url, options) {
  const read = async () => {
    const response = await client.request(url, options);
    if (platform.trackingMode && !response.pdf) {
      const type = response.headers?.get?.('content-type') || '';
      if (type && !/^(?:text\/(?:html|plain|xml)|application\/(?:xml|(?:rss|atom|xhtml)\+xml))(?:\s*;|$)/i.test(type)) {
        throw new MonitorError('site', 'Kaynak okunabilir bir web sayfası veya haber akışı sunmadı.');
      }
    }
    if (!response.pdf) {
      const $ = assertLoggedIn(response.text, platform);
      client.observePublic?.(response, $);
      if (platform.trackingMode === 'point') return { ...response, pointDocument: $ };
    }
    return response;
  };
  return client.recoverPage ? client.recoverPage(read) : read();
}

// Ana arşiv ve aynı aya ait tarihli arşiv aynı listeyi sunar. Ana sayfa yalnızca son birkaç duyuruyu içerir.
async function readBartinArchive(platform, client, page, previous) {
  const options = { attempts: 2, timeoutMs: 12000 };
  try {
    return await readWebPage(platform, client, page.url, options);
  } catch (error) {
    if (error.code !== 'network') throw error;
    const now = new Date(client.clock?.() ?? Date.now());
    const month = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit',
    }).format(now);
    const [year, number] = month.split('-');
    const alternate = new URL(`/arsiv/${year}/${Number(number)}${BARTIN_ARCHIVE_PATH}`, page.url).href;
    try {
      const response = await readWebPage(platform, client, alternate, { ...options, attempts: 1 });
      if (response.url !== alternate || response.pdf) throw error;
      const entries = parseBartinAnnouncements(response.text, alternate, page);
      if (entries.some(item => !announcementDateKey(item.fields.Tarih).startsWith(month + '-'))) throw error;
      // Gecikmeli güncellenen bir yedek liste mevcut ayın duyurularını silemez.
      const found = new Set(entries.map(item => item.id));
      for (const record of Object.values(previous?.items || {})) {
        if (record.scope !== page.id || record.missingSince || found.has(record.item.id)) continue;
        if (announcementDateKey(record.item.fields?.Tarih).startsWith(month + '-')) throw error;
      }
      return { ...response, archiveEntries: entries };
    } catch (fallback) {
      if (['deadline', 'quota'].includes(fallback.code)) throw fallback;
      throw error;
    }
  }
}

async function discoverAnnouncements(response, client, platform, canFollow, pageFormat, previousFormat) {
  const local = readPublicAnnouncements(response.text, response.url, platform.trackingMode);
  if (local.invalid) throw new MonitorError('site', 'Haber akışı okunamadı.');
  if (local.next && canFollow) {
    try {
      const archive = await readWebPage(platform, client, local.next, { attempts: 1, timeoutMs: 9000 });
      const discovered = readPublicAnnouncements(archive.text, archive.url, local.nextNews ? 'news' : null);
      if (discovered.entries !== null) return { ...discovered, source: archive.url, filePage: archive, followed: true };
    } catch (error) {
      if (['quota', 'deadline'].includes(error.code)) throw error;
    }
  }
  // A failed auxiliary request must not replace a previously tracked archive with the homepage.
  const prefix = previousFormat?.startsWith(NEWS_FORMAT) ? NEWS_FORMAT : pageFormat;
  const lostSource = previousFormat?.startsWith(prefix) && previousFormat !== prefix + hash(cleanURL(response.url));
  return { news: local.news, feed: local.feed, entries: lostSource ? null : local.entries, source: response.url, filePage: response, followed: Boolean(local.next && canFollow) };
}

function publicAnnouncementItems(entries, page, source) {
  const $ = load(source.text);
  const rows = new Map();
  $('a[href]').each((_, element) => {
    try {
      const href = cleanURL(new URL($(element).attr('href'), source.url).href);
      if (!rows.has(href)) rows.set(href, $(element));
    } catch { /* malformed link */ }
  });
  const unique = new Map();
  for (const { title, url, date } of entries) {
    const link = cleanURL(url);
    unique.set(link, makeItem(page.id, `announcement/${hash(link)}`, 'announcement', title, {
      url: link, fields: date ? { Tarih: date } : {}, body: date ? `Yayın tarihi: ${date}` : '',
      ...(page.track_links !== false && rows.has(link) ? announcementResources($, rows.get(link).closest('li,tr,article,.announcement-item,.notice-item,.duyuru').add(rows.get(link)), source.url, false, page.publicPage) : {}),
    }));
  }
  return [...unique.values()];
}

/** A partially readable scope may update known records, but cannot prove any removal. */
export function recordScope(snapshot, scope, items, incomplete = false) {
  snapshot.items.push(...items);
  if (incomplete) snapshot.errors.push({ scope, code: 'partial', ...(items.length ? { readable: true } : {}) });
  else snapshot.complete.push(scope);
}

/** Read configured pages and their supported same-site sections. */
export async function webSnapshot(platform, client, pageFilter = null, previousFormats = {}, previous = {}, { readDetails = false } = {}) {
  const items = [], complete = [], errors = [], formats = {};
  if (platform.trackingMode === 'point') {
    const [page] = platform.pages, label = pointLabel(platform.point);
    if (!label || platform.pages.length !== 1 || platform.cookies?.length || platform.token ||
        (page.kind && page.kind !== 'page') || !validPublicTarget(new URL(page.url))) {
      throw new MonitorError('config', 'Nokta takibi için herkese açık tek sayfa ve sabit bir ifade seç.');
    }
    // Diğer modlardan kalan akış ve duyuru ayrıntılarını izleme, yalnızca istenen satırı karşılaştır.
    if (!pageFilter || pageFilter(page)) {
      try {
        const response = await readWebPage(platform, client, page.url, { pdfMetadata: true });
        const body = response.pointDocument && readPoint(response.pointDocument, label);
        if (!body) throw new MonitorError('site', 'İfade tek bir satırla eşleşmedi.');
        const key = hash([page.url, label]);
        items.push(makeItem(page.id, 'point/' + key, 'page', 'Nokta · ' + label,
          { publicPage: true, url: cleanURL(page.url), body }));
        formats[page.id] = 'public-point-v1:' + key;
        complete.push(page.id);
      } catch (error) {
        if (['auth', 'deadline', 'quota'].includes(error.code)) throw error;
        errors.push({ scope: page.id, code: error.code || 'site' });
      }
    }
    return { items, complete, errors, formats };
  }
  const learningCourses = new Map();
  let canDiscoverArchive = true;
  const resultCourses = [], enrolledCourses = [], configuredDetails = new Map(), surveyByGrade = {}, surveyScopes = [];
  let ubysExamCalendar = false, classSlots;
  for (const page of platform.pages) {
    if (pageFilter && !pageFilter(page)) continue;
    try {
      const response = isBartinAnnouncementArchive(page.url) ? await readBartinArchive(platform, client, page, previous)
        : await readWebPage(platform, client, page.url, { pdfMetadata: page.track_links !== false });
      // ÜBYS ders modeli: yalnızca açıkça "course_materials" olarak yapılandırılmış ÜBYS ders sayfalarında.
      // Aynı ÜBYS yazılımını kullanan başka üniversitelerde de çalışabilir; yalnızca Bartın'da doğrulandı.
      const isUbysCourse = page.kind === 'course_materials' && new URL(response.url).pathname === '/AIS/Student/Class/ClassDetail';
      const source = new URL(response.url);
      if (response.pdf) {
        const url = cleanURL(source.href);
        const name = page.title || decodedPath(source).split('/').pop() || 'PDF';
        const size = Number(response.headers.get('content-length')) || null;
        const version = hash([url, response.headers.get('etag'), response.headers.get('last-modified'), size]);
        items.push(makeItem(page.id, `file/${hash(url)}`, 'file', name, {
          url, course: page.course_name || '', files: [{ url, name, extension: 'pdf', size, version }],
        }));
        complete.push(page.id);
        continue;
      }
      const isOgrenCountdown = page.kind === 'event' && source.hostname === 'ogreniyorum.net' && source.searchParams.get('do') === 'kacgunkaldi';
      const isOgrenAssignments = page.kind === 'assignment' && source.hostname === 'ogreniyorum.net' && source.pathname === '/mooc/index.php' && source.searchParams.get('do') === 'odevler';
      const isBartinArchive = isBartinAnnouncementArchive(page.url) || isBartinAnnouncementArchive(response.url);
      if (isBartinArchive && !response.archiveEntries && !isBartinAnnouncementArchive(response.url)) throw new MonitorError('site', 'Duyuru arşivi başka bir sayfa açtı.');
      let discovered = response.archiveEntries ?? null;
      const publicPage = platform.trackingMode && page.kind === 'page' && !page.content_selector && !isBartinArchive;
      if (!isBartinArchive && (platform.trackingMode ? platform.trackingMode !== 'page' : platform.auto_announcements) &&
          ['page', 'announcement'].includes(page.kind) && !page.content_selector) {
        const pageFormat = announcementPageFormat(page.url);
        const previousFormat = previousFormats[page.id];
        const result = await discoverAnnouncements(response, client, platform, canDiscoverArchive, pageFormat, previousFormat);
        if (result.followed) canDiscoverArchive = false;
        if (result.news && result.entries !== null) {
          if (!result.entries.length && previousFormat?.startsWith(NEWS_FORMAT) &&
              Object.values(previous.items || {}).some(record => record.scope === page.id && !record.missingSince)) {
            throw new MonitorError('site', 'Haber akışı geçici olarak boş döndü.');
          }
          discovered = result.entries.map(article => makeItem(page.id, `news/${hash(article.url)}`, 'news', article.title, article));
          if ((!result.feed || result.followed) && page.track_links !== false && platform.features?.files !== false) {
            // Keep files from the configured HTML page, never from an embedded feed description.
            discovered.push(...parsePage(response.text, response.url, { ...page, publicPage, track_tables: false, track_text: false }));
          }
          formats[page.id] = NEWS_FORMAT + hash(cleanURL(result.source));
        } else if (previousFormat?.startsWith(NEWS_FORMAT)) {
          throw new MonitorError('site', 'Daha önce okunan haber akışı bu kontrolde bulunamadı.');
        } else if (result.entries !== null) {
          discovered = publicAnnouncementItems(result.entries, { ...page, publicPage }, result.filePage);
          for (const filePage of [response, ...(result.filePage === response ? [] : [result.filePage])]) {
            discovered.push(...parsePage(filePage.text, filePage.url, { ...page, publicPage, track_tables: false, track_text: false }));
          }
          discovered = [...new Map(discovered.map(item => [item.id, item])).values()];
          formats[page.id] = pageFormat + hash(cleanURL(result.source));
        } else if (previousFormat?.startsWith(pageFormat)) {
          throw new MonitorError('site', 'Daha önce okunan duyuru listesi bu kontrolde bulunamadı.');
        } else if (previousFormat?.startsWith(PUBLIC_ANNOUNCEMENTS_FORMAT)) {
          // A different address was configured for this scope. Establish a fresh text baseline.
          formats[page.id] = 'public-page-v1';
        }
      }
      let incomplete = false;
      const entries = discovered ?? (isBartinArchive ? parseBartinAnnouncements(response.text, response.url, page)
        : isUbysCourse ? parseUbysCourse(response.text, response.url, page)
        : isOgrenCountdown ? parseOgrenCountdown(response.text, response.url, page)
          : isOgrenAssignments ? parseOgrenAssignments(response.text, response.url, page) : parsePage(response.text, response.url, publicPage ? { ...page, publicPage: true } : page, previous, () => { incomplete = true; }));
      if (publicPage && !discovered) {
        if (!entries.length) throw new MonitorError('site', 'Bu sayfada izlenebilir içerik bulunamadı.');
        formats[page.id] = 'public-page-v2';
      }
      if (source.origin === 'https://ubys.bartin.edu.tr' && source.pathname === '/AIS/Student/Class/Index' && page.kind === 'grade') {
        const { selected, enrolled } = ubysResultCourses(response.text, response.url, page);
        if (!pageFilter && platform.features?.exams !== false && platform.features?.quizzes !== false &&
            source.searchParams.has('sapid') && selected.length) ubysExamCalendar = true;
        resultCourses.push(...selected);
        enrolledCourses.push(...enrolled);
      }
      if (isUbysCourse) configuredDetails.set(new URL(page.url).href, response);
      recordScope({ items, complete, errors }, page.id, entries, incomplete);
      if (isOgrenAssignments) formats[page.id] = 'ogren-assignments-v1';
      if (isBartinArchive) formats[page.id] = BARTIN_ARCHIVE_FORMAT;
      if (isUbysCourse) await ubysCourseTabs(platform, client, response, page, { items, complete, errors });
      if (source.hostname === 'ogreniyorum.net' && source.pathname === '/mooc/index.php' &&
          ['derskonulistele', 'iceriklistele'].includes(source.searchParams.get('do'))) {
        items.push(...parseOgrenContent(response.text, response.url, page, learningCourses));
        complete.push(`learning/${page.id}`);
      }
    } catch (error) {
      if (['auth', 'deadline', 'quota'].includes(error.code)) throw error;
      errors.push({ scope: page.id, code: error.code || 'site' });
    }
  }
  for (const course of resultCourses) {
    const summaries = items.filter(item => item.scope === course.parent && item.course === course.name && item.fields?.['Sütun 1']);
    // A failed detail request leaves the survey status unknown and the overview unconfirmed.
    for (const item of summaries) surveyByGrade[item.id] = null;
    try {
      let detail = configuredDetails.get(course.url);
      if (!detail) {
        detail = await readWebPage(platform, client, course.url);
        if (platform.features?.assignments !== false) {
          const page = { id: course.scope }, scope = `assignments/${page.id}`;
          try {
            const info = ubysEmbedded(detail.text, '_jsm')?.StudentClassInfo;
            if (!Array.isArray(info?.Homeworks)) throw new MonitorError('site', 'ÜBYS dersinin ödev listesi okunamadı.');
            await readUbysSection({ items, complete, errors }, scope, mark =>
              parseUbysHomeworks(info, cleanURL(detail.url), page, course.name, Date.now(), mark));
          } catch (error) { tabFailure(error, scope, errors); }
        }
      }
      const rows = ubysResultRows(detail.text, course, summaries);
      for (const item of summaries) surveyByGrade[item.id] = rows === null;
      if (rows === null) {
        surveyScopes.push(course.scope);
        continue; // Earlier results remain available until a successful read.
      }
      items.push(...rows);
      complete.push(course.scope);
    } catch (error) {
      if (['auth', 'deadline', 'quota'].includes(error.code)) throw error;
      errors.push({ scope: course.scope, code: error.code || 'site' });
    }
  }
  // Only follow recognised detail routes in the monitored origin. Keep the existing two-request cap.
  const detailRetries = Object.fromEntries(Object.entries(previous.detailRetries || {}).filter(([, at]) => at > Date.now()));
  if (!pageFilter && platform.features?.files !== false && platform.features?.announcements !== false) {
    const sources = new Set(platform.pages.filter(page => page.track_links !== false &&
      (formats[page.id] === BARTIN_ARCHIVE_FORMAT || formats[page.id]?.startsWith(PUBLIC_ANNOUNCEMENTS_FORMAT))).map(page => page.id));
    const announcements = [...new Map([...Object.values(previous.items || {}).filter(record => !record.missingSince).map(record => record.item), ...items]
      .filter(item => item.kind === 'announcement' && !item.announcementId).map(item => [item.id, item])).values()];
    const base = platform.base_url || platform.pages[0]?.url;
    let detailRequests = 0;
    for (const item of announcements.sort((a, b) => announcementDateKey(b.fields?.Tarih).localeCompare(announcementDateKey(a.fields?.Tarih)))) {
      if (detailRequests >= 2 || client.budget && client.budget.limit - client.budget.used < 6 ||
          client.clock && client.clock() > client.deadline - 35000) break;
      if (!base) break;
      if (!(readDetails && sources.has(item.scope)) && !ASSIGNMENT_LINK.test(item.title)) continue;
      const target = safeResourceTarget(item.url, base);
      if (!target || target.origin !== new URL(base).origin || target.search ||
          !/\/(?:duyuru(?:lar)?|announcements?|notices?|ilanlar|duyuru[-_]detay)\/[^/]+/i.test(target.pathname)) continue;
      const scope = `announcement-files/${hash(item.id)}`;
      if (detailRetries[scope] || previous.scopes?.[scope] && Date.now() - previous.scopes[scope] < 86400000) continue;
      detailRequests++;
      try {
        const detail = await readWebPage(platform, client, target.href, { attempts: 1, timeoutMs: 6500 });
        const resources = announcementDetail(detail, target, Boolean(platform.trackingMode));
        const entries = resources.files?.length || resources.links?.length
          ? [makeItem(scope, 'attachments', 'announcement', item.title, { ...resources, url: item.url, announcementId: item.id, course: item.course })]
          : [];
        recordScope({ items, complete, errors }, scope, entries);
      } catch {
        // Never erase a working attachment on a timeout, or let two broken pages starve older notices.
        detailRetries[scope] = Date.now() + 3600000;
      }
    }
  }
  // Public installations without a configured timetable reuse the latest successful
  // calendar for six hours. Don't spend the last requests reserved for normal reads.
  const calendarAt = previous.scopes?.['exams/ubys-calendar'];
  if (ubysExamCalendar && (!calendarAt || (client.clock?.() ?? Date.now()) - calendarAt >= 21600000) &&
      (!client.budget || client.budget.limit - client.budget.used >= 3) &&
      (!client.clock || client.clock() <= client.deadline - 35000)) {
    const scope = 'exams/ubys-calendar';
    try {
      const calendar = await readWebPage(platform, client, UBYS_CALENDAR_URL, { attempts: 1, timeoutMs: 10000 });
      const parsed = parseUbysCalendar(calendar.text, client.clock?.() ?? Date.now());
      items.push(...parsed.items);
      classSlots = parsed.classSlots;
      complete.push(scope);
    } catch (error) {
      if (['auth', 'deadline', 'quota'].includes(error.code)) throw error;
      errors.push({ scope, code: error.code || 'site' });
    }
  }
  return { items, complete, errors, ...(classSlots ? { classSlots } : {}),
    ...(platform.trackingMode && !platform.cookies?.length && !platform.token ? { publicIndex: true } : {}),
    ...(previous.detailRetries || Object.keys(detailRetries).length ? { detailRetries } : {}),
    ...(resultCourses.length ? { surveyByGrade, surveyScopes } : {}),
    ...(enrolledCourses.length ? { examCourses: enrolledCourses } : {}), ...(Object.keys(formats).length ? { formats } : {}) };
}

const UBYS_CALENDAR_URL = 'https://ubys.bartin.edu.tr/AIS/Student/Calender/Index';

export function parseUbysCalendarExams(html) {
  return parseUbysCalendar(html).items;
}

export function parseUbysCalendar(html, now = Date.now()) {
  const entries = ubysEmbedded(html, '_eventData')?.Events;
  if (!Array.isArray(entries)) throw new MonitorError('site', 'ÜBYS öğrenci takvimi okunamadı.');
  const items = new Map(), slots = new Map();
  for (const entry of entries) {
    // ÜBYS's calendar legend identifies 19705 as Sınav and 19702 as Haftalık Ders Planı.
    // Use only dated lessons. Never extrapolate a weekly series into an exam or holiday week.
    if (Number(entry?.EventType) === 19702) {
      if (entry.IsAllDay || entry.IsCancelled || !/T\d\d:\d\d/.test(entry.StartDate) || !/T\d\d:\d\d/.test(entry.EndDate)) continue;
      const dueAt = ubysCalendarDate(entry.StartDate), endAt = ubysCalendarDate(entry.EndDate);
      if (!(dueAt > now && dueAt <= now + 8 * 86400000 && endAt > dueAt && endAt - dueAt <= 12 * 3600000)) continue;
      const title = htmlText(entry.Title).slice(0, 120);
      if (title) slots.set(`${dueAt}/${title}`, { title, dueAt, endAt });
      continue;
    }
    if (Number(entry?.EventType) !== 19705) continue;
    const title = htmlText(entry.Title);
    const dueAt = ubysCalendarDate(entry.StartDate);
    if (!title || !dueAt) continue;
    const allDay = entry.IsAllDay === true || /^\d{4}-\d\d-\d\d$/.test(entry.StartDate);
    const finish = ubysCalendarDate(entry.EndDate), endAt = finish > dueAt ? finish : allDay ? dueAt + 86400000 : undefined;
    const uid = entry.Id || entry.ExamId || hash([title, dueAt]);
    const sourceId = /^\d{1,20}$/.test(String(entry.ExamId)) ? String(entry.ExamId) : '';
    const item = makeItem('exams/ubys-calendar', `calendar/${hash([uid, entry.IsFrequency ? dueAt : null])}`, 'exam', title, {
      url: UBYS_CALENDAR_URL, dueAt, ...(endAt ? { endAt } : {}), ...(allDay ? { allDay } : {}),
      ...(sourceId ? { ubysExamId: sourceId } : {}), fields: { 'Tür': examType(title) || 'Sınav' },
    });
    items.set(item.id, item);
  }
  return { items: [...items.values()], classSlots: [...slots.values()].sort((a, b) => a.dueAt - b.dueAt).slice(0, 80) };
}

function ubysCalendarDate(value) {
  if (typeof value !== 'string') return null;
  return localDate(/^\d{4}-\d\d-\d\d$/.test(value) ? `${value}T00:00:00` : value);
}

export function ubysExamDuplicates(items) {
  const online = new Set(items.filter(isUbysOnlineExam).map(item => `${item.id.split('/').at(-1)}/${item.dueAt}`));
  return new Set(items.filter(item => item.ubysExamId && online.has(`${item.ubysExamId}/${item.dueAt}`)).map(item => item.id));
}

function ubysResultCourses(html, url, page) {
  const $ = load(html), root = page.content_selector ? $(page.content_selector).first() : $('body');
  const trackedTables = new Set(root.filter('table').add(root.find('table[id]')).toArray());
  const selected = [], enrolled = [];
  for (const table of $('table[id]').toArray()) {
    const term = /^(Guz|Bahar|Yaz)(\d{4})table$/i.exec($(table).attr('id') || '');
    if (!term) continue;
    for (const link of $(table).find('a[data-class-id][href]').toArray()) {
      const target = new URL($(link).attr('href'), url);
      if (target.origin !== new URL(url).origin || target.pathname !== '/AIS/Student/Class/ClassDetail'
        || target.username || target.password || !target.searchParams.get('classId')
        || [...target.searchParams.keys()].some(key => key !== 'classId')) continue;
      const row = $(link).closest('tr'), name = text(row.children('td').eq(1).text()), code = text($(link).text());
      if (!name || !code) continue;
      const course = { code, name, semester: { guz: 'Güz', bahar: 'Bahar', yaz: 'Yaz' }[term[1].toLowerCase()], year: term[2] };
      enrolled.push(course);
      if (trackedTables.has(table)) selected.push({ ...course, parent: page.id, scope: `exam-results/${page.id}/${hash(code)}`, url: target.href });
    }
  }
  return { selected, enrolled };
}

const examKey = value => text(value).toLocaleLowerCase('tr').replace(/\s*:\s*$/, '');
const CLASS_RANK = 'Sınıf Sıralaması';

// Older snapshots and queued notifications can still contain this column.
export function withoutClassRankDetail(detail) {
  if (typeof detail !== 'string' || !detail.includes(CLASS_RANK)) return detail;
  return detail.split('\n').filter(line => !/^\s*Sınıf Sıralaması\s*:/.test(line)).join('\n');
}

export function withoutClassRank(item) {
  if (item?.kind !== 'grade') return item;
  const body = withoutClassRankDetail(item.body);
  if (!Object.hasOwn(item.fields || {}, CLASS_RANK)) return item.body === body ? item : { ...item, body };
  const fields = { ...item.fields };
  delete fields[CLASS_RANK];
  return { ...item, fields, body };
}

function ubysResultRows(html, course, summaries) {
  const $ = load(html);
  const term = $(`ul.course-details > li.y${course.year}`).filter((_, el) => text($(el).children('.semester').text()) === course.semester);
  const table = term.find('table').filter((_, el) => $(el).find('thead th').toArray().some(th => text($(th).text()) === 'Sınav Notu'));
  if (term.length === 1 && !table.length && /notlarınızı görebilmeniz için ankete katılmanız gerekmektedir/i.test(term.children('.success-status').text())) return null;
  if (term.length !== 1 || table.length !== 1) throw new MonitorError('site', 'Dönemin sınav sonuç tablosu okunamadı.');
  const headers = table.find('thead th').map((_, th) => text($(th).text())).get();
  const allowed = new Set(['Sınav Tipi', 'Sınav Adı', 'İlan Tarihi', 'Sınav Notu', 'Mazeret', 'Sınıf Ortalaması', 'Standart Sapma', 'Harf Notu Aralığı']);
  const results = [], occurrences = new Map();
  for (const row of table.children('tbody').children('tr').toArray()) {
    const cells = $(row).children('td');
    if (cells.length === 1 && EMPTY_TABLE.test(text(cells.text()))) continue;
    if (cells.length !== headers.length) throw new MonitorError('site', 'Sınav sütunları değişti.');
    const fields = Object.fromEntries(headers.flatMap((h, i) => allowed.has(h) ? [[h, text(cells.eq(i).text())]] : []));
    const label = fields['Sınav Adı'] || fields['Sınav Tipi'];
    if (!label) throw new MonitorError('site', 'Sınav adı okunamadı.');
    const key = hash([fields['Sınav Tipi'], label]), occurrence = (occurrences.get(key) || 0) + 1;
    occurrences.set(key, occurrence);
    const exam = gradeExamType(fields);
    const exact = summaries.filter(item => {
      const heading = item.fields['Sütun 1'], type = examType(heading);
      return (!exam || !type || type === exam) && [label, fields['Sınav Tipi']].some(value => examKey(value) === examKey(heading));
    });
    const summary = exact.length || !exam ? exact : summaries.filter(item => examType(item.fields['Sütun 1']) === exam);
    results.push(makeItem(course.scope, `${key}/${occurrence}`, 'grade', label, {
      course: course.name, url: course.url, fields, ...(summary.length === 1 ? { summaryId: summary[0].id } : {}),
    }));
  }
  return results;
}

/** Öğreniyorum uses content routes, not file extensions. Read card metadata only. */
export function parseOgrenContent(html, url, page, courses = new Map()) {
  const $ = load(html), root = $('.content').first();
  if (!root.length || !root.find('.menu-container').length) throw new MonitorError('site', 'Öğreniyorum içerik listesi bulunamadı.');
  const source = cleanURL(url), scope = `learning/${page.id}`;
  const course = page.course_name || courses.get(source) || text($('h1').first().text());
  if (!course) throw new MonitorError('partial', 'İçeriklerin bağlı olduğu ders okunamadı; eski kayıtlar korundu.');
  const items = [], seenLinks = new Set(), occurrences = new Map();
  root.find('a[href]').each((_, anchor) => {
    const card = $(anchor).find('.menu-card').first();
    const title = text(card.find('.card-content h3').first().text());
    if (!title) return;
    let link;
    try { link = cleanURL(safeURL($(anchor).attr('href'), url)); } catch { return; }
    const target = new URL(link);
    if (target.pathname !== '/mooc/index.php') return;
    const action = target.searchParams.get('do');
    if (!['iceriklistele', 'icerikpdf'].includes(action) || !target.searchParams.get('konu')) return;
    if (action === 'iceriklistele' && course) courses.set(link, course);
    if (seenLinks.has(link)) return;
    seenLinks.add(link);
    // Öğreniyorum `konu` değerini her sayfa yüklemesinde yeniden şifreler: aynı içerik her okumada farklı
    // bağlantıyla gelir. Kimlik bu yüzden bağlantıdan değil, sayfadaki işlem + başlık (+ aynı başlığın sırası)
    // ile kurulur; bağlantı değişikliği algılamaya girmez (volatileURL). Eski şifreli değerler açılmaya devam eder.
    const key = `${action}/${hash(title)}`, n = (occurrences.get(key) || 0) + 1;
    occurrences.set(key, n);
    items.push(makeItem(scope, `material/${key}${n > 1 ? `/${n}` : ''}`, 'material', title, {
      course, url: source,
      material: { url: link, extension: action === 'icerikpdf' ? 'pdf' : 'konu', opensSource: false, volatileURL: true },
    }));
  });
  return items;
}

/** Ödev listesinin bilinen sütunlarını okur; teslim formu açılmaz ve öğrenci adına işlem yapılmaz. */
export function parseOgrenAssignments(html, url, page) {
  const $ = load(html);
  const normalize = (value) => text(value).toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
  const table = $('.content table').filter((_, element) => {
    const headers = $(element).find('thead th').map((_, cell) => normalize($(cell).text())).get();
    return ['ders', 'konu', 'baslik', 'aciklama', 'son teslim'].every((name) => headers.includes(name));
  }).first();
  if (!table.length) throw new MonitorError('site', 'Öğreniyorum ödev tablosu bulunamadı; eski kayıtlar korundu.');
  const headers = table.find('thead th').map((_, cell) => normalize($(cell).text())).get();
  // Sıra numarası kimlik değildir: yeni ödev en üste geldiğinde eski ödevler yeniden bildirilmez.
  const ignored = [...(page.ignore_columns || []), '#'];
  const kept = headers.filter((name) => !ignored.some((value) => normalize(value) === name));
  const keys = ['ders', 'konu', 'baslik'].map((name) => kept.indexOf(name));
  if (keys.some((value) => value < 0)) throw new MonitorError('site', 'Öğreniyorum ödev kimliği okunamadı.');
  const items = parsePage(table.toString(), url, { ...page, content_selector: 'table', track_text: false,
    ignore_columns: ignored, key_columns: keys });
  for (const item of items) {
    if (item.kind !== 'assignment') continue;
    const fields = Object.fromEntries(Object.entries(item.fields || {}).map(([key, value]) => [normalize(key), value]));
    item.course = fields.ders || '';
    item.title = fields.baslik || fields.konu || 'Ödev';
    item.body = fields.aciklama || '';
    const raw = text(fields['son teslim']);
    const match = /^(\d{1,2})[./](\d{1,2})[./](\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
    const date = match ? `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}T${match[4].padStart(2, '0')}:${match[5]}:${match[6] || '00'}` : /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(raw) ? raw.replace(' ', 'T') : '';
    item.dueAt = date ? localDate(date) : null;
    if (raw && !item.dueAt) item.body = [item.body, `Son teslim: ${raw}`].filter(Boolean).join('\n');
  }
  return items;
}

/** Değişiklik özeti: platformun her okumada yeniden ürettiği bağlantılar (volatileURL) özete girmez. */
export function itemFingerprint(item) {
  // Some feeds rewrite all publication times on every request.
  if (item.kind === 'news') return hash([item.url, item.title, item.body]);
  return hash(item.material?.volatileURL ? { ...item, material: { ...item.material, url: '' } } : item);
}

/**
 * Bir kerelik geçiş: Öğreniyorum materyallerinin eski kimliği şifreli bağlantının özetiydi ve her okumada
 * değişiyordu. Eski biçimli kayıt taşıyan kapsam silinip sessizce yeniden başlatılır; aksi hâlde yeni
 * kimlik şemasına geçiş, aynı materyalleri bir kez daha "yeni" diye gönderirdi.
 */
function rebaselineLegacyLearning(platform, scope) {
  if (!scope.startsWith('learning/')) return;
  const legacy = Object.entries(platform.items).filter(([id, record]) => record.scope === scope && /\/material\/[0-9a-f]+$/.test(id));
  if (!legacy.length) return;
  for (const [id, record] of Object.entries(platform.items)) if (record.scope === scope) delete platform.items[id];
  delete platform.scopes[scope];
  delete platform.guards[scope];
}

/** Read the same serialized course model used by ÜBYS; never execute embedded JavaScript. */
/** ÜBYS sayfalarındaki `değişken = JSON.parse(Base64.decode("..."))` kalıbını JavaScript çalıştırmadan çözer. */
function ubysEmbedded(html, name) {
  const match = new RegExp(`\\b${name}\\s*=\\s*JSON\\.parse\\(Base64\\.decode\\("([A-Za-z0-9+/=]*)"\\)`).exec(html);
  if (!match) return undefined;
  try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(match[1]), c => c.charCodeAt(0)))); }
  catch { throw new MonitorError('site', 'ÜBYS sayfa verisi okunamadı.'); }
}
/** ÜBYS ve Öğreniyorum tarihleri saat dilimi taşımaz; İstanbul saati kabul edilir. */
function localDate(value) {
  if (!value) return null;
  const parsed = Date.parse(String(value) + (/[zZ]|[+-]\d\d:\d\d$/.test(value) ? '' : '+03:00'));
  return Number.isFinite(parsed) ? parsed : null;
}

function ubysMaterialId(content, entry) {
  return `material/${content.Id}/${entry.Id}`;
}

/** Revalidate the tracked file in the current student view before sending a download request. */
export const ubysDownloadable = extension => /^(?:pdf|docx?|xlsx?|pptx?)$/i.test(extension);
export function ubysFileDetails(html, item, now = Date.now()) {
  const model = ubysEmbedded(html, '_jsm');
  const classId = ubysEmbedded(html, 'EncryptedClassId');
  if (typeof classId !== 'string' || !classId || !Array.isArray(model?.StudentClassInfo?.ClassContents)) {
    throw new MonitorError('site', 'ÜBYS ders bilgisi okunamadı.');
  }
  for (const content of model.StudentClassInfo.ClassContents) {
    if (content.IsDeleted || content.IsDownloadableStudents === false || localDate(content.PublishedOn) > now) continue;
    for (const entry of Array.isArray(content.Files) ? content.Files : []) {
      const file = entry?.File;
      if (!entry || entry.IsDeleted || !file || !ubysDownloadable(item.material?.extension) ||
          announcementFileExtension(file.Name) !== item.material.extension) continue;
      if (`${item.scope}/${ubysMaterialId(content, entry)}` !== item.id) continue;
      const archiveId = file.EncryptedFileArchiveId;
      if (typeof archiveId !== 'string' || !archiveId || archiveId.length > 1024) break;
      return { archiveId, classId, userId: model.UserId, name: file.Name };
    }
  }
  throw new MonitorError('not_found', 'Dosya artık ÜBYS dersinde indirilebilir görünmüyor.');
}

export function ubysFileControl(html, archiveId) {
  const $ = load(html);
  for (const element of $('[data-file][onclick]').toArray()) {
    const link = $(element), file = link.attr('data-file') || '', action = link.attr('onclick') || '';
    if (!/\bdownloadClassContentFile\s*\(\s*this\s*(?:,|\))/.test(action) || file.length > 2048 ||
        link.closest('[hidden], [disabled], [aria-disabled="true"], .disabled').length) continue;
    let value = file;
    if (file.startsWith('{')) {
      try { value = JSON.parse(file)?.id; } catch { continue; }
    }
    if (value !== archiveId) continue;
    // The download helper takes only the element. A callback reference alone is not a log call.
    const logsDownload = /\bsaveClassContentDownloadLog\s*\(\s*this\s*\)/.test(action);
    const logId = logsDownload ? link.attr('data-class-content-file-id') : undefined;
    if (logsDownload && (!logId || logId.length > 1024)) continue;
    return { file, logId };
  }
  throw new MonitorError('not_found', 'Dosya için ÜBYS indirme bağlantısı bulunamadı.');
}

export function parseUbysCourse(html, url, page, now = Date.now()) {
  const model = ubysEmbedded(html, '_jsm');
  if (model === undefined) throw new MonitorError('site', 'ÜBYS ders modeli bulunamadı; eski kayıtlar korundu.');
  const info = model?.StudentClassInfo;
  if (!info || !Array.isArray(info.ClassContents)) throw new MonitorError('site', 'ÜBYS dosya listesi eksik.');
  const course = text(info.CourseName || page.course_name), items = [], source = cleanURL(url);
  for (const content of info.ClassContents) {
    if (content.IsDeleted) continue;
    const publishedAt = localDate(content.PublishedOn);
    if (publishedAt && publishedAt > now) continue;
    if (content.Files !== null && content.Files !== undefined && !Array.isArray(content.Files)) throw new MonitorError('site', 'ÜBYS dosya kaydı eksik.');
    for (const entry of content.Files || []) {
      if (entry.IsDeleted || !entry.File || content.IsDownloadableStudents === false) continue;
      const file = entry.File;
      if (!file.Name || !file.EncryptedFileArchiveId) continue;
      const version = text(file.ModifiedOn || file.CreatedOn || `${file.MajorVersionNo || 0}.${file.MinorVersionNo || 0}`);
      items.push(makeItem(page.id, ubysMaterialId(content, entry), 'material', file.Name, {
        course, url: source, body: htmlText(content.Explanation || ''),
        fields: { 'Dosya adı': file.Name, 'Sürüm': version },
        material: { url: source, size: Number(file.FileLength) || null, extension: String(file.FileExtension || file.Name.split('.').pop()).replace(/^\./,'').toLowerCase(), opensSource: true, publishedAt },
      }));
    }
    // Teachers can publish a presentation as a link rather than a downloadable attachment.
    for (const { url: link, title } of contentLinks(content.Explanation, source).links || []) {
      items.push(makeItem(page.id, `link/${content.Id}/${hash(link)}`, 'material', content.Name || title || 'Ders bağlantısı', {
        course, url: source, body: htmlText(content.Explanation || ''),
        material: { url: link, extension: 'link', opensSource: false, publishedAt },
      }));
    }
  }
  return items;
}

const istanbulTime = (ms) => ms ? new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'short' }).format(ms) : '';
async function readUbysSection(out, scope, read) {
  let incomplete = false;
  const rows = await read(() => { incomplete = true; });
  recordScope(out, scope, rows, incomplete);
}

const tabFailure = (error, scope, errors) => {
  if (['auth', 'deadline', 'quota'].includes(error.code)) throw error;
  errors.push({ scope, code: error.code || 'site' });
};

/**
 * ÜBYS ders sayfasının ödev, duyuru ve sınav bölümleri. Her biri kendi kapsamındadır: biri okunamazsa
 * yalnızca o bölümün eski kayıtları korunur, ilk okumada mevcut kayıtlar için bildirim gitmez.
 * Ödevler ana sayfadaki modelden (ek istek yok); duyurular ve sınavlar tarayıcının sekme açarken kullandığı
 * GET uç noktasından (GetClassDetailPartial) okunur. Duyuru sayısı 0 olan derste duyuru isteği atılmaz.
 */
export async function ubysCourseTabs(platform, client, response, page, out, now = Date.now()) {
  const html = response.text, source = cleanURL(response.url), features = platform.features || {};
  const info = ubysEmbedded(html, '_jsm')?.StudentClassInfo || {};
  const course = text(info.CourseName || page.course_name);
  const section = async (scope, enabled, read) => {
    if (!enabled) return;
    try { await readUbysSection(out, scope, read); } catch (error) { tabFailure(error, scope, out.errors); }
  };
  const tab = async (number) => {
    const classId = ubysEmbedded(html, 'EncryptedClassId');
    if (typeof classId !== 'string' || !classId) throw new MonitorError('site', 'ÜBYS ders kimliği bulunamadı.');
    const url = withQuery(`${new URL(response.url).origin}/AIS/Student/Class/GetClassDetailPartial`, { ClassId: classId, ClassDetailPartial: number });
    const result = await readWebPage(platform, client, url);
    return result.text;
  };
  await section(`assignments/${page.id}`, features.assignments !== false, mark => parseUbysHomeworks(info, source, { ...page, track_links: features.files !== false }, course, now, mark));
  await section(`announcements/${page.id}`, features.announcements !== false, async mark => {
    const badge = /id="duyurusayisigosterenSpan"[^>]*>\s*(\d+)\s*</.exec(html);
    if (badge && Number(badge[1]) === 0) return [];
    return parseUbysAnnouncements(await tab(11), source, { ...page, track_links: features.files !== false }, course, mark);
  });
  await section(`exams/${page.id}`, features.quizzes !== false && features.exams !== false, async mark => parseUbysExams(await tab(7), source, page, course, mark));
}

/** Ödev adı, açıklaması, son teslim tarihi ve ek adları. Öğrenci listesi (Persons) ve teslim kayıtları okunmaz. */
export function parseUbysHomeworks(info, url, page, course = '', now = Date.now(), markIncomplete = () => {}) {
  if (!Object.hasOwn(info, 'Homeworks') || (info.Homeworks != null && !Array.isArray(info.Homeworks))) throw new MonitorError('site', 'ÜBYS ödev listesi beklenen yapıda değil.');
  const items = [];
  for (const homework of info.Homeworks || []) {
    if (homework?.IsDeleted) continue;
    if (!text(homework?.Name)) { markIncomplete(); continue; }
    // ÜBYS'nin kendi ekranı da görünürlük aralığı dışındaki ödevleri öğrenciye göstermez.
    const from = localDate(homework.VisionStartDate), until = localDate(homework.VisionEndDate);
    if ((from && from > now) || (until && until < now)) continue;
    const attachments = (Array.isArray(homework.Files) ? homework.Files : []).filter((entry) => !entry?.IsDeleted && entry?.File?.Name).map((entry) => entry.File.Name);
    items.push(makeItem(`assignments/${page.id}`, `homework/${homework.Id ?? hash(homework.Name)}`, 'assignment', homework.Name, {
      course, url, dueAt: localDate(homework.LastDeliveryDate), body: htmlText(homework.Description || '').slice(0, 5000),
      fields: attachments.length ? { Ekler: attachments.join(', ') } : {},
      ...(page.track_links !== false ? contentLinks(homework.Description, url) : {}),
    }));
  }
  return items;
}

/** ÜBYS duyurusunun başlığı, görünür metni ve ekleri aynı kayıtta tutulur. */
export function parseUbysAnnouncements(html, url, page, course = '', markIncomplete = () => {}) {
  const $ = load(html), table = $('#announcementTable');
  if (!table.length) throw new MonitorError('site', 'ÜBYS duyuru tablosu bulunamadı; eski kayıtlar korundu.');
  const items = [];
  table.children('tbody').children('tr').each((_, row) => {
    const cells = $(row).children('td');
    if (cells.length < 4) {
      if (text(cells.text()) && !(cells.length === 1 && Number(cells.attr('colspan')) >= 4 &&
          /(?:kayıt|duyuru|veri).*?(?:bulunama|bulunma|yok)|no (?:data|records)/iu.test(text(cells.text())))) markIncomplete();
      return;
    }
    const date = text(cells.eq(1).text()), title = text(cells.eq(2).text());
    if (!date && !title) { if (text(cells.text())) markIncomplete(); return; }
    const attachments = cells.eq(4).find('a').map((_, anchor) => text($(anchor).text())).get().filter(Boolean);
    items.push(makeItem(`announcements/${page.id}`, `announcement/${hash(`${date}|${title}`)}`, 'announcement', title || 'Ders duyurusu', {
      course, url, body: text(cells.eq(3).text()).slice(0, 5000),
      fields: { Tarih: date, ...(attachments.length ? { Ekler: attachments.join(', ') } : {}) },
      ...(page.track_links !== false ? announcementResources($, cells.slice(2), url, true) : {}),
    }));
  });
  return items;
}

/**
 * "Online Sınav" sekmesi: yalnızca ÜBYS üzerinden yapılan çevrimiçi sınavların adı ve tarihleri gelir.
 * Yüz yüze vize/final tarihleri bu sekmede yayımlanmaz (tabloda yalnızca sınav türünün adı vardır).
 */
export function parseUbysExams(html, url, page, course = '', markIncomplete = () => {}) {
  const exams = ubysEmbedded(html, '_jsAllOnlineExams');
  if (exams === undefined && !/id="student-class-exam"/.test(html)) throw new MonitorError('site', 'ÜBYS sınav sekmesi beklenen yapıda değil.');
  if (exams != null && !Array.isArray(exams)) throw new MonitorError('site', 'ÜBYS çevrimiçi sınav listesi beklenen yapıda değil.');
  const items = [];
  for (const entry of exams || []) {
    const exam = entry?.Exam;
    if (!text(exam?.Name)) { markIncomplete(); continue; }
    const startAt = localDate(exam.StartDate), finishAt = localDate(exam.FinishDate);
    items.push(makeItem(`exams/${page.id}`, `online/${exam.Id ?? entry.Id ?? hash(`${exam.Name}|${exam.StartDate}`)}`, 'event', `${exam.Name}${entry.IsTestExam ? ' (deneme)' : ''}`, {
      course, url, dueAt: startAt, fields: { Başlangıç: istanbulTime(startAt), Bitiş: istanbulTime(finishAt), Tür: 'Çevrimiçi sınav' },
    }));
  }
  return items;
}

/** Öğreniyorum "Kaç Gün Kaldı": sınav dönemi başlıkları HTML'de, tarihleri sayfaya gömülü `examDates` nesnesinde. */
export function parseOgrenCountdown(html, url, page) {
  const $ = load(html), root = $('.content').first();
  const containers = root.find('.countdown-container');
  if (!root.length || (!containers.length && !/Kalan S[üu]re/i.test(root.text()))) throw new MonitorError('site', 'Öğreniyorum sınav sayacı bulunamadı; eski kayıtlar korundu.');
  const dates = Object.fromEntries([...html.matchAll(/\b(exam\d+)\s*:\s*new Date\("([^"]+)"\)/g)].map((match) => [match[1], match[2]]));
  const items = [];
  containers.each((_, element) => {
    const title = text($(element).find('.exam-title').first().text());
    if (!title) return;
    const key = String($(element).find('[id^="countdown"]').attr('id') || '').replace(/^countdown/, '');
    const raw = key ? dates[`exam${key}`] : null;
    const dueAt = raw ? localDate(raw) : null;
    items.push(makeItem(page.id, `exam/${key || hash(title)}`, 'event', title, {
      course: page.course_name || '', url: cleanURL(url), dueAt, fields: { Tarih: istanbulTime(dueAt) },
    }));
  });
  return items;
}

const EMPTY_TABLE = /^(?:kay[ıi]t|veri|sonu[çc]|g[öo]sterilecek kay[ıi]t)\s*(?:bulunamad[ıi]|bulunmamaktad[ıi]r|yok)\.?$|^no (?:records|data)(?: found)?\.?$/i;

// External resources are navigation targets only. Never turn a shared link into a credentialed request.
export function browserResourceURL(value, base) {
  const target = safeResourceTarget(value, base);
  if (!target || target.href.length > 2048) return '';
  try {
    publicSiteURL(target);
    // Preserve sheet tabs, cell ranges and PDF page numbers, but never OAuth fragments.
    return cleanURL(target.href) + resourceFragment(target);
  } catch { return ''; }
}

export function sharedDocument(target) {
  const { hostname, pathname } = target;
  if (/(^|\.)sharepoint\.com$/.test(hostname) || hostname === '1drv.ms') {
    const type = /^\/:?([xwp]):?\//i.exec(pathname)?.[1]?.toLowerCase();
    return ({ x: 'Excel', w: 'Word', p: 'PowerPoint' })[type] || 'Microsoft 365';
  }
  if (hostname === 'docs.google.com') {
    return ({ spreadsheets: 'Google E-Tablolar', document: 'Google Dokümanlar', presentation: 'Google Slaytlar', forms: 'Google Formlar' })[pathname.split('/')[1]] || 'Google Dokümanlar';
  }
  if (hostname === 'drive.google.com') return 'Google Drive';
  if (hostname === 'forms.gle') return 'Google Formlar';
  if (/\.(?:xlsx?|xlsm)$/i.test(pathname)) return 'Excel';
  if (/\.docx?$/i.test(pathname)) return 'Word';
  if (/\.pptx?$/i.test(pathname)) return 'PowerPoint';
  return '';
}

function attachmentName(link, target) {
  const names = [link.attr('download'), decodedPath(target).split('/').pop(),
    ...[...target.searchParams].filter(([key]) => FILE_QUERY.test(key)).map(([, value]) => value.split('/').pop()),
    text(link.text())];
  return names.find(name => FILE_EXT.test(name || ''));
}

function announcementDetail(detail, target, publicPage) {
  if (new URL(detail.url).origin !== target.origin || new URL(detail.url).pathname !== target.pathname)
    throw new MonitorError('site', 'Duyuru başka bir sayfaya yönlendirildi.');
  const $ = load(detail.text);
  const body = $('.duyuru-detay, .announcement-content, .notice-content, .entry-content, .content-area > .col-lg-10, .content-area > .col-lg-12');
  const content = (body.length ? body : $('article').length ? $('article') : $('main, [role="main"]')).first();
  if (!content.length) throw new MonitorError('site', 'Duyuru içeriği bulunamadı.');
  content.find(ARCHIVE_SIDEBAR + ', .pagination, .share, .social-share, .related, form').remove();
  return announcementResources($, content, detail.url, true, publicPage);
}

function announcementResources($, content, base, includeLinks = false, publicPage = false) {
  const files = new Map(), links = new Map(), origin = new URL(base).origin, self = cleanURL(base);
  const selector = 'a[href], object[data], embed[src], iframe[src]';
  const add = (target, link) => {
    if (!target || target.href.length > 2048 || files.size >= 20 || publicPage && !validPublicTarget(target)) return;
    if (/^(?:www\.)?(?:wa\.me|facebook\.com|twitter\.com|linkedin\.com|sosyal\.teknofest\.app)$/i.test(target.hostname) &&
        /(?:^\/$|shar|intent)/i.test(target.pathname)) return;
    if (origin === 'https://ogreniyorum.net' && isNoticeFilter(target.href)) return;
    const browserOnly = target.origin !== origin;
    const url = browserResourceURL(target.href);
    if (!url || url === self) return;
    const label = text(link?.text() || link?.attr('title') || link?.attr('aria-label') || '');
    const named = { url, announcement: true, version: hash(url) };
    if (isYandexAnnouncementFile(named)) {
      files.set(url, { ...named, name: 'Yandex Disk ödev dosyası' });
      return;
    }
    const name = link ? attachmentName(link, target) : decodedPath(target).split('/').pop();
    const extension = announcementFileExtension(name) ||
      (pdfURL(target) || /^application\/pdf(?:\s*;|$)/i.test(link?.attr('type') || '') ? 'pdf' : '');
    const indicatedFile = FILE_EXT.test(decodedPath(target)) || link?.attr('download') !== undefined ||
      [...target.searchParams].some(([key, value]) => FILE_QUERY.test(key) && FILE_EXT.test(value)) ||
      /(?:^|\/)(?:download[^/]*|attachments?)(?:\/|$)/i.test(target.pathname);
    if (extension && (indicatedFile || !ASSIGNMENT_LINK.test(decodedPath(target)))) {
      const fileName = announcementFileExtension(name) ? name.split(/[?#]/)[0] : `Duyuru eki.${extension}`;
      files.set(url, { ...named, name: fileName.slice(0, 180), extension, ...(browserOnly ? { browserOnly: true } : {}) });
    } else if (links.size < 20 && ((includeLinks && (!link || link.is('a'))) || sharedDocument(target) || ASSIGNMENT_LINK.test(`${label} ${decodedPath(target)}`))) {
      links.set(url, { url, title: label.slice(0, 180) || target.hostname });
    }
  };
  for (const el of content.find(selector).add(content.filter(selector)).toArray()) {
    const link = $(el);
    if (link.closest('[hidden], [aria-hidden="true"], .disabled, script, style, noscript').length) continue;
    add(safeResourceTarget(link.attr('href') || link.attr('data') || link.attr('src'), base), link);
  }
  // ÜBYS may render links as plain text. Ignore markup and hidden content when extracting them.
  const visible = content.not('[hidden],[aria-hidden="true"],.disabled').clone();
  visible.find('a,script,style,noscript,[hidden],[aria-hidden="true"],.disabled').remove();
  visible.find('br,p,div,li,td,th').prepend(' ').append(' ');
  visible.filter('td,th').append(' ');
  for (const link of plainTextLinks(visible.text().slice(0, 30000))) add(new URL(link.href));
  return { ...(files.size ? { files: [...files.values()] } : {}), ...(links.size ? { links: [...links.values()] } : {}) };
}

function browserLinks(resources) {
  const links = new Map((resources.links || []).map(link => [link.url, link]));
  for (const file of resources.files || []) links.set(file.url, { url: file.url, title: file.name });
  return links.size ? { links: [...links.values()] } : {};
}

// Descriptions can contain markup or plain URLs, including links without a file extension.
export function contentLinks(value, base, plain = false) {
  if (!value || !/(?:\.[a-z]{2,}|href\s*=|src\s*=|data\s*=)/i.test(value)) return {};
  const $ = load(plain ? '' : String(value));
  if (plain) $.root().text(String(value));
  return browserLinks(announcementResources($, $.root(), base, true));
}

function pageFiles($, selected, url, page) {
  const items = [], origin = new URL(url).origin;
  const selector = 'a[href], object[data], embed[src], iframe[src]';
  selected.find(selector).add(selected.filter(selector)).each((_, element) => {
    const link = $(element);
    if (link.closest('[hidden], [aria-hidden="true"], .disabled').length) return;
    const target = safeResourceTarget(link.attr('href') || link.attr('data') || link.attr('src'), url);
    if (!target || page.publicPage && !validPublicTarget(target)) return;
    const path = decodedPath(target);
    const label = text(link.text()), providedName = link.attr('download') || '';
    const pdf = pdfURL(target) || PDF_NAME.test(providedName) || PDF_NAME.test(label) ||
      /^application\/pdf(?:\s*;|$)/i.test(link.attr('type') || '');
    const browserOnly = target.origin !== origin;
    const shared = sharedDocument(target);
    if (!pdf && !shared && (element.name !== 'a' || !FILE_EXT.test(path))) return;
    const name = label || providedName || text(link.attr('title')) || path.split('/').pop() || 'PDF';
    const clean = browserResourceURL(target.href);
    if (!clean) return;
    const file = { url: clean, name, version: hash(clean) };
    if (shared && !pdf && browserOnly) file.extension = announcementFileExtension(path) || 'link';
    if (pdf && !isPdfAttachment(file)) file.extension = 'pdf';
    if (browserOnly) file.browserOnly = true;
    items.push(makeItem(page.id, `file/${hash(clean)}`, 'file', name, { course: page.course_name || '', url: clean, files: [file] }));
  });
  return items;
}

const cellSpans = (cell) => ['colspan', 'rowspan'].some(name => cell.attr(name) !== undefined && cell.attr(name) !== '1');

export function parsePage(html, url, page, previous = null, markIncomplete = () => {}) {
  const $ = load(html);
  const documentTitle = text($('title').first().text());
  let selected = page.content_selector ? $(page.content_selector).first() : $('body').length ? $('body') : $.root();
  const recovering = !selected.length;
  if (recovering && previous?.items && page.track_tables !== false && page.kind !== 'grade') {
    // Eski seçici kaybolduğunda tüm sayfayı ders içeriği olarak kabul etme.
    const candidates = $('table').filter((_, table) =>
      !$(table).closest('nav,header,footer,aside,.sidebar,.navbar,form,[hidden],[aria-hidden="true"],table table').length);
    if (candidates.length === 1 && !candidates.find('table').length) selected = candidates;
  }
  if (!selected.length) throw new MonitorError('site', 'Sayfa içerik alanı değişti; seçici kontrol edilmeli.');
  selected.find('script,style,noscript,nav,header,footer,aside,.sidebar,.navbar,input,button,select,textarea').remove();
  if (page.publicPage) selected.find('head,title,form,[hidden],[aria-hidden="true"],.advertisement,.cookie-banner,.cookie-consent,[role="navigation"],[role="timer"]').remove();
  for (const selector of page.ignore_selectors || []) selected.find(selector).remove();
  const items = [], tables = selected.find('table').add(selected.filter('table'));
  const published = page.kind === 'announcement' && selected.is('.announcement-card') &&
    new URL(url).hostname === 'ogreniyorum.net' ? selected.find('.announcement-date, time[datetime]').first() : null;
  const publication = published && publicationDate(published.attr('datetime') || published.text());
  const linkRows = page.track_links !== false && ['assignment', 'quiz', 'announcement'].includes(page.kind);
  const ownCells = (row) => $(row).children('th,td').map((_, cell) => {
    const copy = $(cell).clone(); copy.find('table').remove(); return text(copy.text());
  }).get();
  if (page.track_tables !== false) tables.each((tableIndex, table) => {
    const rows = $(table).find('tr').filter((_, row) => $(row).closest('table')[0] === table).toArray();
    if (!rows.length) return;
    const firstIsHeader = $(rows[0]).children('th').length > 0 && !$(rows[0]).children('td').length;
    // ignore_columns: başlığı verilen sütunlar (ör. "Durum: Okundu/Okunmadı") kimliğe ve değişiklik algılamaya girmez.
    const ignored = new Set((page.ignore_columns || []).map((name) => text(name).toLocaleLowerCase('tr')));
    const headerCells = firstIsHeader ? ownCells(rows[0]) : [];
    const keep = (cells) => ignored.size && firstIsHeader ? cells.filter((_, i) => !ignored.has(String(headerCells[i] || '').toLocaleLowerCase('tr'))) : cells;
    // Boş tablonun "Kayıt bulunamadı" satırı içerik değildir: ödev gibi görünür ve tablo dolup boşaldıkça yeniden bildirilirdi.
    // Validate simple tables by their original width, before discarding configured columns.
    const regular = firstIsHeader && headerCells.length > 1 &&
      !$(rows[0]).children('th').toArray().some(cell => cellSpans($(cell))) &&
      !rows.some(row => $(row).children('[rowspan]').toArray().some(cell => cellSpans($(cell))));
    const values = [], rowResources = new Map();
    for (const row of rows.slice(firstIsHeader ? 1 : 0)) {
      if (regular && (!$(row).children('td').length || $(row).children('td[colspan]').find('table').length)) continue;
      const sourceCells = ownCells(row), filled = sourceCells.filter(Boolean);
      if (!filled.length || filled.length === 1 && EMPTY_TABLE.test(filled[0])) continue;
      if (regular && (sourceCells.length !== headerCells.length ||
          $(row).children('td').toArray().some(cell => cellSpans($(cell))))) {
        markIncomplete();
        continue;
      }
      const cells = keep(sourceCells);
      if (!cells.some(Boolean)) continue;
      values.push(cells);
      if (linkRows && !$(row).closest('[hidden],[aria-hidden="true"],.disabled').length) {
        const content = $(keep($(row).children('td,th').toArray())).clone();
        content.find('table,form').remove();
        const resources = announcementResources($, content, url, true);
        rowResources.set(cells, page.kind === 'announcement' ? resources : browserLinks(resources));
      }
    }
    if (!values.length) return;
    const width = Math.max(...values.map((cells) => cells.length));
    const headers = firstIsHeader ? keep(headerCells) : Array.from({ length: width }, (_, i) => `Sütun ${i + 1}`);
    let context = '', course = page.course_name || '';
    const detailRow = $(table).closest('tr');
    if (detailRow.length) {
      const previous = detailRow.prevAll('tr').toArray().find((row) => ownCells(row).filter(Boolean).length >= 2);
      if (previous) { const cells = ownCells(previous); context = cells[0]; course = cells[1] || course; }
    }
    const sameContainerIndex = $(table).parent().children('table').index(table);
    const tableKey = $(table).attr('id') || (context ? hash(`${context}/${headers.join('|')}/${sameContainerIndex}`) : `table-${tableIndex}`);
    let keyColumns = page.key_columns;
    if (!keyColumns?.length) {
      const candidates = headers.map((_, i) => i).filter((i) => values.every((row) => row[i]) && new Set(values.map((row) => row[i])).size === values.length);
      keyColumns = [candidates.find((i) => !values.every((row) => /^\d+\.?$/.test(row[i]))) ?? candidates[0] ?? -1];
    }
    const keyCounts = new Map();
    for (const cells of values) {
      const raw = keyColumns[0] >= 0 ? keyColumns.map((i) => cells[i] || '').join('|') : cells.join('|');
      keyCounts.set(raw, (keyCounts.get(raw) || 0) + 1);
    }
    for (const cells of values) {
      const key = keyColumns[0] >= 0 ? keyColumns.map((i) => cells[i] || '').join('|') : cells.join('|');
      const fields = {};
      cells.forEach((value, i) => { fields[`${headers[i] || `Sütun ${i + 1}`}${headers.indexOf(headers[i]) < i ? ` (${i + 1})` : ''}`] = value; });
      const id = `${tableKey}/${hash(keyCounts.get(key) > 1 ? cells : key)}`;
      items.push(makeItem(page.id, id, page.kind === 'page' ? 'table_row' : page.kind || 'table_row', `${course ? `${course} — ` : ''}${cells.find(Boolean)}`, {
        course, url: cleanURL(url), fields, ...rowResources.get(cells), body: Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join('\n'),
      }));
    }
  });
  // Table links belong to their own row. Keep only content outside tables for the page summary.
  const remaining = linkRows && items.length ? selected.not('table').clone() : selected;
  if (remaining !== selected) remaining.find('table').remove();
  const resources = page.kind === 'announcement' && linkRows ? announcementResources($, remaining, url, page.track_text !== false || page.track_tables !== false) : null;
  if (page.track_links !== false && !resources) items.push(...pageFiles($, selected, url, page));
  if (page.track_text !== false && !recovering) {
    selected.find('table').remove();
    selected.find('p,div,li,h1,h2,h3,h4,br,tr').prepend('\n');
    const ignores = (page.ignore_patterns || []).map((pattern) => new RegExp(pattern, 'i'));
    const body = selected.text().split(/\r?\n/).map(text).filter((line) => line && !VOLATILE.test(line) && !ignores.some((rule) => rule.test(line))).join('\n').slice(0, 30000);
    if (body && !(linkRows && items.length && selected.is('table'))) items.push(makeItem(page.id, 'text', page.kind || 'page', page.title || page.course_name || documentTitle || page.id, {
      body, url: cleanURL(url), course: page.course_name || '',
      ...(publication ? { fields: { Tarih: publication } } : {}),
      ...(linkRows && !resources ? browserLinks(announcementResources($, remaining, url, true)) : {}),
    }));
  }
  if (resources?.files?.length || resources?.links?.length) {
    const summary = items.find(item => item.id === page.id + '/text');
    if (summary) Object.assign(summary, resources);
    else items.push(makeItem(page.id, 'announcement-resources', 'announcement', page.title || page.course_name ||
      text($('title').text()) || 'Duyuru ekleri', { url: cleanURL(url), ...resources }));
  }
  if (previous?.items && page.kind !== 'grade' && (recovering || tables.length === 1)) {
    const matched = restoreTableIdentity(page, url, items, previous, recovering);
    if (recovering && !matched) throw new MonitorError('site', 'Önceki tablo güvenilir biçimde eşleşmedi.');
  }
  if (page.publicPage) {
    for (const item of items) if (item.kind === 'page' || item.kind === 'table_row') {
      item.publicPage = true;
      if (item.title === page.id) item.title = text($('h1').first().text()).slice(0, 160) || new URL(url).hostname;
    }
  }
  const unique = [...new Map(items.map((item) => [item.id, item])).values()];
  return page.kind === 'announcement' ? unique.map(ogrenNotice).filter(Boolean) : unique;
}

// Yalnızca aynı adresteki tek tablo, aynı sütunlar ve en az bir tanıdık satır anahtarı.
// Tablo kimliği değişse bile eski satırlar topluca yeni içerik olarak bildirilmez.
function restoreTableIdentity(page, url, items, previous, recovering) {
  const kind = !page.kind || page.kind === 'page' ? 'table_row' : page.kind;
  const isRow = item => item.kind === kind && item.fields && /\/[a-f0-9]{64}$/.test(item.id);
  const rows = items.filter(isRow);
  if (!rows.length) return false;
  const saved = Object.values(previous.items).filter(r => r.scope === page.id && !r.missingSince).map(r => r.item);
  const known = saved.filter(isRow);
  if (!known.length || (recovering && known.length !== saved.length)) return false;
  const prefix = item => item.id.slice(0, -64);
  const old = prefix(known[0]);
  if (!recovering && old === prefix(rows[0])) return true;
  const headers = Object.keys(known[0].fields);
  if (headers.length < 2 || headers.every(h => /^Sütun \d+$/.test(h))) return false;
  const address = cleanURL(url);
  const matches = item => item.url === address && Object.keys(item.fields).length === headers.length &&
    Object.keys(item.fields).every((h, i) => h === headers[i]);
  if (!known.every(item => prefix(item) === old && matches(item)) || !rows.every(matches)) return false;
  const keys = new Map(known.map(item => [item.id.slice(-64), item]));
  const anchored = rows.some(item => {
    const prior = keys.get(item.id.slice(-64));
    if (!prior) return false;
    // Sadece sıra numarasının tutması başka bir tabloyu aynı ders sanmak için yeterli değil.
    return (page.key_columns?.length ? page.key_columns : [0]).some(index => {
      const key = headers[index], value = item.fields[key];
      return value && value === prior.fields[key] && /\p{L}/u.test(value);
    });
  });
  if (!anchored) return false;
  for (const row of rows) row.id = old + row.id.slice(-64);
  return true;
}

/** Workers Free: bir çalışmada en fazla 50 dış istek. Depolama ve e-posta bağlantıları için pay bırakılır. */
export const SUBREQUEST_LIMIT = 50;
export const SUBREQUEST_BUDGET = 44;
/** Günlük (UTC) kullanım sayacı: yalnızca sayılar, mevcut kayıtlarla birlikte yazılır (ek depolama yazımı üretmez). */
export function recordUsage(state, now, { run = true, requests = 0, deferred = false, mails = 0, retryRequests = null } = {}) {
  const day = new Date(now).toISOString().slice(0, 10);
  const usage = state.usage?.day === day ? state.usage : { day, runs: 0, requests: 0, peak: 0, deferred: 0, mails: 0 };
  if (run) usage.runs++;
  // Genel tarama ve dosya kuyruğu hariç yalnızca ek alarmın site isteklerini ayır.
  if (retryRequests > 0) {
    usage.retryRuns = (usage.retryRuns || 0) + 1;
    usage.retryRequests = (usage.retryRequests || 0) + retryRequests;
  }
  usage.requests += requests; usage.peak = Math.max(usage.peak, requests); usage.mails += mails;
  if (deferred) usage.deferred++;
  state.usage = usage;
}
/** Workers Free, Durable Object SQLite: günde 100.000 satır yazımı ve toplam 5 GB depolama. */
export const ROWS_WRITTEN_LIMIT = 100000;
export const STORAGE_LIMIT = 5 * 1024 ** 3;
/** storage: Store.usage() sonucu (ölçülen satır yazımı ve veritabanı boyutu); bilinmiyorsa değerler null kalır. */
export function usageStatus(state, now = Date.now(), storage = null) {
  const day = new Date(now).toISOString().slice(0, 10), usage = state.usage?.day === day ? state.usage : {};
  return { day, runs: usage.runs || 0, requests: usage.requests || 0, peak: usage.peak || 0, deferred: usage.deferred || 0, mails: usage.mails || 0,
    retryRuns: usage.retryRuns || 0, retryRequests: usage.retryRequests || 0,
    budget: SUBREQUEST_BUDGET, limit: SUBREQUEST_LIMIT, resuming: Boolean(state.fullRound),
    rowsWritten: storage?.rowsWritten ?? null, yesterdayRows: storage?.yesterdayRows ?? null, rowsLimit: ROWS_WRITTEN_LIMIT,
    databaseSize: storage?.databaseSize ?? null, storageLimit: STORAGE_LIMIT };
}

export const emptyState = () => ({ schema: 1, sequence: 0, platforms: {}, pending: {}, archive: {}, fileJobs: {}, notices: {}, lastWeekly: null });

/** Kaybolan kayıt bu süre saklanır; geri gelirse yeni sayılmaz. */
export const MISSING_KEEP = 14 * 86400000;
/** Aynı içerik (bağlantıdan bağımsız) bu süre içinde ikinci kez "yeni" diye bildirilmez. */
export const REPEAT_WINDOW = 7 * 86400000;
/**
 * İçeriğin bağlantı ve kimlikten bağımsız özeti. Site kimlik/bağlantı üretimini değiştirse ya da her
 * yüklemede yeniden şifrelese bile aynı ders, aynı başlık ve aynı içerik aynı özeti verir.
 */
const tracksDescriptionLinks = item => ['assignment', 'quiz', 'event', 'announcement', 'material', 'module', 'forum_post'].includes(item.kind);
const contentKey = (item) => hash([item.scope, item.kind, item.title, item.course || '', item.body || '', item.fields || {},
  item.dueAt || null, item.material?.extension || '', item.material?.size || null, (item.files || []).map((file) => [file.name, file.size || 0])]);

/**
 * Bir bölümde tek kontrolde bu kadar ya da daha çok kayıt yeni/güncellenmiş görünürse tek özet gönderilir.
 * Bu gerçek bir toplu yükleme de olabilir; yalnızca sayıdan içeriğin eski olduğu sonucu çıkarılmaz.
 * Kayıtlar sessizce işlenir, dosyaları indirilmez ve yalnızca tek bir özet uyarısı gider.
 */
export const BULK_NEW = 12;
/** Moodle dosya adresleri HTML kaçışlı (&amp;) gelebilir; istek atılırken ve tarayıcıya verilirken düzeltilir. */
export const fetchableURL = (url) => String(url || '').replace(/&amp;/g, '&');

/** Bir ara ekranın sayılması için aynı metne dönüşmesi gereken en az sayfa sayısı. */
export const GATE_MIN_PAGES = 3;
const isPageText = (item) => item?.id === `${item?.scope}/text`;
/** Ara ekran imzası: sayfa metninin en uzun satırları (seçici farkından doğan küçük baş/son farkları imzayı bozmaz). */
function gateSignature(body) {
  const lines = [...new Set(String(body || '').split('\n'))].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).slice(0, 5);
  return lines.join('').length >= 120 ? hash(lines) : null;
}
/**
 * Ara ekran (zorunlu anket, sözleşme onayı, duyuru duvarı…): site, form tamamlanana kadar bütün sayfalarda
 * aynı ekranı gösterir. Daha önce okunmuş farklı sayfalar aynı kontrolde aynı metne dönüşürse bu içerik
 * değişikliği değil engeldir: o sayfalar birleştirilmez, eski kayıtlar korunur ve "güncellendi" bildirimi gitmez.
 */
function gatedScopes(platform, snapshot) {
  if (!platform.gateChecked) {
    // Tek seferlik: bu koruma yokken ara ekran metni içerik diye kaydedilmiş olabilir. Öyle kayıtlar işaretlenir;
    // gerçek içerik geri geldiğinde sessizce düzeltilir.
    platform.gateChecked = true;
    const stored = new Map();
    for (const record of Object.values(platform.items)) {
      const signature = isPageText(record.item) && !record.missingSince ? gateSignature(record.item.body) : null;
      if (signature) stored.set(signature, [...(stored.get(signature) || []), record]);
    }
    for (const records of stored.values()) if (records.length >= GATE_MIN_PAGES) for (const record of records) record.gate = true;
  }
  const groups = new Map();
  for (const item of snapshot.items) {
    if (!isPageText(item) || !snapshot.complete.includes(item.scope) || !platform.scopes[item.scope]) continue;
    const old = platform.items[item.id];
    if (old && !old.gate && old.fingerprint === itemFingerprint(item)) continue; // değişmemiş sayfa ara ekran olamaz
    const signature = gateSignature(item.body);
    if (signature) groups.set(signature, [...(groups.get(signature) || []), item.scope]);
  }
  return new Set([...groups.values()].filter((scopes) => scopes.length >= GATE_MIN_PAGES).flat());
}

// Ana arşiv yalnızca içinde bulunulan ayı gösterir. Önceki aylardan panelde gösterilebilen
// son 100 duyuruyu koru; daha eski kayıtların pencereden çıkması bir silinme bildirimi değildir.
function preserveBartinHistory(platform, scope, incoming, now) {
  const month = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit',
  }).format(now);
  const visible = new Set(incoming.map(item => item.id));
  const historical = [];
  for (const [id, record] of Object.entries(platform.items)) {
    if (record.scope !== scope || record.missingSince || visible.has(id)) continue;
    const date = announcementDateKey(record.item?.fields?.Tarih);
    if (date && date.slice(0, 7) < month) historical.push({ id, date });
  }
  historical.sort((a, b) => b.date.localeCompare(a.date));
  for (const entry of historical.slice(100)) delete platform.items[entry.id];
  return new Set(historical.slice(0, 100).map(entry => entry.id));
}

export function mergeSnapshot(state, name, snapshot, now, options = {}) {
  const platform = state.platforms[name] ||= { items: {}, scopes: {}, guards: {}, lastSuccess: null, error: null };
  const site = state.sites?.find(site => site.id === name);
  // A per-source preference controls future web changes only. Keep snapshots,
  // queued deliveries, file tracking and academic alerts independent of it.
  const mailEnabled = item => site?.updatesMail !== false || !(item.kind === 'news' || item.publicPage);
  if (!options.scoped && (snapshot.errors.length || platform.healthIncident)) beginGap(platform, now);
  if (bulletinSite(site)) {
    repairBulletins(state, site);
    snapshot = { ...snapshot, items: snapshot.items.map(bulletinItem) };
  }
  if (snapshot.detailRetries) platform.detailRetries = snapshot.detailRetries;
  // Missing on a deferred/failed calendar scan. An authoritative empty list clears old slots.
  if (Array.isArray(snapshot.classSlots)) platform.classSlots = snapshot.classSlots;
  if (snapshot.examCourses?.length) {
    const terms = new Set(snapshot.examCourses.map(course => `${course.semester}/${course.year}`));
    platform.examCourses = [...(platform.examCourses || []).filter(course => !terms.has(`${course.semester}/${course.year}`)),
      ...snapshot.examCourses].slice(-200);
  }
  // A confirmed survey wall establishes a baseline of what was visible, without merging an empty table.
  for (const scope of snapshot.surveyScopes || []) platform.scopes[scope] ||= now;
  // An overview can change before the authoritative exam table. Only the detail may announce that mark.
  const overviewIds = new Set(Object.keys(snapshot.surveyByGrade || {}));
  for (const item of snapshot.items) if (item.summaryId) overviewIds.add(item.summaryId);
  if (snapshot.errors.some(error => error.scope?.startsWith('exam-results/'))) {
    for (const { item } of Object.values(platform.items)) if (item.summaryId) overviewIds.add(item.summaryId);
  }
  // Retire old overview retries as soon as this course has an authoritative detail source.
  if (overviewIds.size) for (const [id, change] of Object.entries(state.pending)) {
    if (change.platform === name && change.item?.kind === 'grade' && overviewIds.has(change.item.id)) delete state.pending[id];
  }
  const previousSurveyGrades = new Set(platform.surveyGrades || []);
  if (snapshot.surveyByGrade) {
    const hidden = new Set(previousSurveyGrades);
    for (const [id, required] of Object.entries(snapshot.surveyByGrade)) {
      if (required === null) continue;
      if (required) hidden.add(id); else hidden.delete(id);
    }
    platform.surveyGrades = [...hidden];
  }
  let changes = 0;
  const gated = gatedScopes(platform, snapshot);
  for (const scope of gated) {
    snapshot.errors = snapshot.errors.filter((error) => error.scope !== scope);
    snapshot.errors.push({ scope, code: 'gate' });
  }
  const incompleteScopes = new Set(snapshot.errors.filter(error => error.readable).map(error => error.scope));
  for (const scope of new Set([...snapshot.complete, ...incompleteScopes])) {
    const incomplete = incompleteScopes.has(scope);
    // Ara ekran gösteren sayfanın hiçbir bölümü (içerik listesi dahil) birleştirilmez.
    if (gated.has(scope) || gated.has(scope.replace(/^learning\//, ''))) continue;
    // Ayrıştırıcı geçişi: aynı eski ödevler topluca "yeni" diye gönderilmez; boş liste de yeni biçimi başlatır.
    const format = snapshot.formats?.[scope];
    if (format && platform.formats?.[scope] !== format) {
      if (incomplete) continue;
      for (const [id, record] of Object.entries(platform.items)) if (record.scope === scope) delete platform.items[id];
      delete platform.scopes[scope]; delete platform.guards[scope];
      (platform.formats ||= {})[scope] = format;
    }
    if (!incomplete) rebaselineLegacyLearning(platform, scope);
    const incoming = snapshot.items.filter((item) => item.scope === scope).map(withoutClassRank);
    const history = !incomplete && format === BARTIN_ARCHIVE_FORMAT ? preserveBartinHistory(platform, scope, incoming, now) : null;
    const previous = Object.values(platform.items).filter(record =>
      record.scope === scope && !record.missingSince && !history?.has(record.item.id));
    let confirmRemovals = !incomplete;
    if (!incomplete && !format?.startsWith(NEWS_FORMAT) && previous.length >= 5 && incoming.length < previous.length * 0.5) {
      const signature = hash(incoming.map((item) => item.id).sort());
      const guard = platform.guards[scope];
      platform.guards[scope] = { signature, count: guard?.signature === signature ? guard.count + 1 : 1 };
      confirmRemovals = platform.guards[scope].count >= 3;
      if (confirmRemovals) queueNotice(state, `drop/${name}/${scope}`, name, 'İçerik beklenmedik şekilde azaldı', `${scope} bölümü üç ardışık kontrolde azaldı.`, now);
    } else if (!incomplete) delete platform.guards[scope];
    // Older snapshots recorded only summary IDs when access was blocked.
    const baseline = !platform.scopes[scope] && !incoming.some(item => item.summaryId && previousSurveyGrades.has(item.summaryId));
    const found = new Set();
    // Son bildirilen/kaydedilen içeriklerin özetleri: { özet: zaman }. Aynı kapsamda aynı içerikten birden çok
    // varsa sırası da özete girer; böylece gerçekten iki ayrı "Konu Özeti" ayrı sayılır.
    const recent = platform.recent ||= {};
    for (const [key, at] of Object.entries(recent)) if (now - at > REPEAT_WINDOW) delete recent[key];
    const known = new Set(Object.values(platform.items).filter((record) => record.scope === scope).map((record) => record.content).filter(Boolean));
    const seenContent = new Map(), batch = [];
    for (const item of incoming) {
      // A fallback page message can replace a temporarily missing table.
      if (!confirmRemovals && isPageText(item)) continue;
      const fingerprint = itemFingerprint(item);
      const old = platform.items[item.id];
      for (const file of item.kind === 'announcement' ? item.files || [] : []) {
        if (file.browserOnly || !isAnnouncementAttachment(file)) continue;
        const key = hash(`${name}/${file.url}/${file.version}`);
        if (!state.archive[key] && !state.fileJobs[key]) {
          state.fileJobs[key] = { key, platform: name, file, item, attempts: 0, nextAttempt: now, baseline: true };
        }
      }
      found.add(item.id);
      const base = contentKey(item), n = (seenContent.get(base) || 0) + 1;
      seenContent.set(base, n);
      const content = n > 1 ? hash([base, n]) : base;
      // Eski kartın yalnızca başlığı veya yayın tarihi tamamlandıysa tekrar e-posta gönderme.
      if (old && old.fingerprint !== fingerprint && item.kind === 'announcement') {
        const normalized = ogrenNotice(old.item);
        if (normalized && normalized !== old.item) {
          const upgraded = !normalized.fields?.Tarih && item.fields?.Tarih
            ? { ...normalized, fields: { ...normalized.fields, Tarih: item.fields.Tarih } } : normalized;
          if (itemFingerprint(upgraded) === fingerprint) {
            old.item = item;
            old.fingerprint = fingerprint;
          }
        }
      }
      if (old?.fingerprint === fingerprint) {
        delete old.missingSince;
        old.content = content;
        if (tracksDescriptionLinks(item)) old.readLinks = true;
        old.item = withoutClassRank(old.item);
        continue;
      }
      // Kimliği değişmiş ama içeriği aynı kayıt (ör. her yüklemede değişen bağlantı): yeniden bildirilmez.
      // Yayın tarihi eski diye içerik bastırılmaz: hoca eski tarihli ya da önceden hazırlanmış bir dosyayı
      // sonradan açabilir ve bu gerçek bir yeniliktir.
      const repeat = item.kind !== 'news' && !old && (known.has(content) || Boolean(recent[content]));
      // Ara ekran metni diye kaydedilmiş sayfanın gerçek içeriğe dönmesi bir değişiklik değildir.
      const stale = repeat || Boolean(old?.gate);
      const discoveredOldFiles = item.kind === 'announcement' && !scope.startsWith('classroom/') && old && !old.item.files?.length && !old.item.links?.length && (item.files?.length || item.links?.length) &&
        itemFingerprint({ ...item, files: undefined, links: undefined }) === old.fingerprint;
      // The first scan after the parser upgrade can recover hrefs lost from an unchanged description.
      const recoveredLinks = old && !old.readLinks && !old.item.links?.length && item.links?.length &&
        (itemFingerprint({ ...item, links: undefined }) === old.fingerprint ||
          (scope.startsWith('classroom/') && !item.files?.length && old.item.files?.length === 1 &&
           old.item.files[0].url === old.item.url && old.item.files[0].extension === 'link' &&
           itemFingerprint({ ...item, links: undefined, files: old.item.files }) === old.fingerprint));
      const previous = previousExamResult(state, name, item, old);
      const change = { item, previous, type: old ? 'updated' : 'new' };
      const unchangedResult = name === 'ubys' && trackedScore(name, item) && sameResult(item.fields, previous?.fields);
      const changed = !baseline && !stale && !unchangedResult && !recoveredLinks && !discoveredOldFiles &&
        !overviewIds.has(item.id) && !unpublishedGradeChange(change);
      if (changed && platform.gap) noteChange(platform, item, change.type);
      const notify = changed && mailEnabled(item);
      if (notify) {
        const id = `${name}/${++state.sequence}`;
        state.pending[id] = { id, platform: name, ...change, detectedAt: now, attempts: 0, nextAttempt: now };
        if (!old && (bulletinSite(site) || (snapshot.publicIndex &&
            (format?.startsWith(NEWS_FORMAT) || format?.startsWith(PUBLIC_ANNOUNCEMENTS_FORMAT))))) {
          Object.assign(state.pending[id], storyIdentity(item));
        }
        changes++;
        batch.push({ id, ...change, jobs: [] });
      }
      platform.items[item.id] = { scope, fingerprint, item, content, ...(tracksDescriptionLinks(item) ? { readLinks: true } : {}),
        ...(item.kind === 'news' || item.publicPage ? { detectedAt: now } : {}),
        ...(item.publicPage && old ? { changePreview: fieldDiff(old.item, item).slice(0, 400) } : {}) };
      // Remember each announced mark independently, without changing the raw row in the panel.
      if (item.kind === 'grade' && Object.hasOwn(item.fields || {}, 'Sınav Notu')) {
        const before = examMarks(previous?.fields), current = examMarks(item.fields);
        if ((before.score && !current.score) || (before.makeup && !current.makeup)) {
          platform.items[item.id].lastPublishedFields = { ...previous.fields,
            'Sınav Notu': current.score || before.score, Mazeret: current.makeup || before.makeup };
        }
      } else if (trackedScore(name, item) && !publishedGradeValue(item.fields) && publishedGradeValue(previous?.fields)) {
        platform.items[item.id].lastPublishedFields = previous.fields;
      }
      if (item.kind !== 'news' && !old && !baseline && !repeat) recent[content] = now;
      if ((!baseline && !stale) || options.downloadExisting) for (const file of item.files || []) {
        if (file.browserOnly) continue;
        const key = hash(`${name}/${file.url}/${file.version}`);
        if (!state.archive[key] && !state.fileJobs[key]) {
          state.fileJobs[key] = { key, platform: name, file, item, attempts: 0, nextAttempt: now, baseline: baseline || Boolean(stale) };
          if (notify) batch.at(-1).jobs.push(key);
        }
      }
    }
    // A rolling news feed can legitimately rotate the whole list. Keep its links
    // in the regular digest rather than treating it as a suspicious bulk import.
    // Moodle bazen bir bölümü ve aynı adlı içeriğini birlikte ekler.
    // İki kayıt da izlenir. Yalnız kendi içeriği aynı turda bildirilen boş başlığı atla.
    if (snapshot.sectionLabels?.length && batch.length) {
      const added = new Set(batch.filter(entry => entry.type === 'new').map(entry => entry.item.id));
      const labels = new Set(snapshot.sectionLabels.filter(pair => added.has(pair.module)).map(pair => pair.section));
      for (const entry of batch) if (entry.type === 'new' && labels.has(entry.item.id)) {
        delete state.pending[entry.id];
        changes--;
      }
    }
    const ordinary = batch.filter(entry => state.pending[entry.id] && entry.item.kind !== 'news' && !gradeResults(entry).length);
    if (ordinary.length >= BULK_NEW) {
      for (const entry of ordinary) { delete state.pending[entry.id]; for (const key of entry.jobs) delete state.fileJobs[key]; }
      changes -= ordinary.length;
      const courses = [...new Set(ordinary.map((entry) => entry.item.course).filter(Boolean))].slice(0, 4);
      const updated = ordinary.filter((entry) => entry.type === 'updated').length;
      queueNotice(state, `bulk/${name}/${scope}/${now}`, name, updated ? 'Toplu içerik değişikliği' : 'Toplu içerik göründü',
        `${courses.length ? `${courses.join(', ')}: ` : ''}${ordinary.length} kayıt aynı kontrolde topluca göründü.\n` +
        `${ordinary.length - updated} yeni kayıt, ${updated} güncellenen kayıt.\n` +
        'Bu gerçek bir toplu yükleme veya site yapısı değişikliği olabilir. ' +
        'Tek bir özet gönderildi; bütün kayıtlar panelde korunuyor.\nİlk kayıtlar:\n' +
        ordinary.slice(0, 10).map((entry) => `• ${entry.item.title}${entry.previous ? `: ${fieldDiff(entry.previous, entry.item).slice(0, 300)}` : ''}`).join('\n') +
        (ordinary.length > 10 ? `\n… ve ${ordinary.length - 10} kayıt daha` : ''), now);
    }
    if (!confirmRemovals) continue;
    for (const [id, record] of Object.entries(platform.items)) if (record.scope === scope && !found.has(id) && !history?.has(id)) {
      // Kaybolan kayıt hemen silinmez: geri gelirse (site geçici olarak eksik döndüyse) yeniden bildirilmez.
      if (record.missingSince) { if (now - record.missingSince > MISSING_KEEP) delete platform.items[id]; continue; }
      if (!ogrenNotice(record.item)) {
        record.missingSince = now;
        continue;
      }
      const withdrawn = cancelMissingGrade(state, name, record);
      if (record.item.kind !== 'news' && mailEnabled(record.item) && !baseline && options.notifyRemoved && !withdrawn && !overviewIds.has(id) &&
          !unpublishedGradeChange({ item: record.item, type: 'removed' })) {
        const changeId = `${name}/${++state.sequence}`;
        state.pending[changeId] = { id: changeId, platform: name, type: 'removed', item: record.item, previous: record.item, detectedAt: now, attempts: 0, nextAttempt: now };
      }
      if (baseline) delete platform.items[id]; else record.missingSince = now;
    }
    platform.scopes[scope] = now;
    if (site?.updatesMail !== false && format?.startsWith(NEWS_FORMAT)) compactPendingNews(state, name, scope);
  }
  // Rolling news feeds can replace dozens of stories per scan. Keep only a bounded
  // history of departed stories for deduplication, independent of academic records.
  if (snapshot.items.some(item => item.kind === 'news')) {
    const expired = Object.values(platform.items).filter(entry => entry.missingSince && entry.item.kind === 'news')
      .sort((a, b) => b.missingSince - a.missingSince);
    for (const entry of expired.slice(128)) delete platform.items[entry.item.id];
  }
  if (!options.scoped) {
    if (snapshot.complete.length || snapshot.errors.length) recordRead(platform, !snapshot.errors.length, now);
    if (snapshot.complete.length && !snapshot.errors.length) platform.lastSuccess = now;
    platform.error = snapshot.errors.length ? (gated.size ? 'gate' : 'partial') : null;
    platform.partial = snapshot.errors;
  }
  return changes;
}

// During a long mail outage a fast feed would otherwise grow the encrypted
// queue indefinitely. Keep the latest batch intact and one counted summary
// of older news per feed, using the existing retry schedule and transport.
function compactPendingNews(state, name, scope) {
  const pending = Object.values(state.pending).filter(entry => entry.platform === name && entry.item?.scope === scope);
  const news = pending.filter(entry => entry.item.kind === 'news');
  if (news.length <= 60) return;
  const older = news.sort((a, b) => b.detectedAt - a.detectedAt).slice(30);
  const summary = pending.find(entry => entry.newsCount) || {
    id: 'notice/' + ++state.sequence, noticeKey: 'bulk/news/' + name + '/' + state.sequence,
    platform: name, type: 'notice', detectedAt: older.at(-1).detectedAt,
    attempts: older.at(-1).attempts, nextAttempt: older.at(-1).nextAttempt, newsCount: 0,
  };
  summary.newsCount += older.length;
  summary.item = { scope, kind: 'notice', title: summary.newsCount + ' eski haber güncellemesi',
    body: 'Biriken haberleri tek iletide özetledik. Son başlıklardan bazıları\n' +
      older.slice(0, 5).map(entry => '• ' + entry.item.title).join('\n') };
  state.pending[summary.id] = summary;
  for (const entry of older) delete state.pending[entry.id];
}

/** once: aynı anahtar bir kez gönderildiyse bir daha gönderilmez (durum değişmedikçe hatırlatma yok). */
export function queueNotice(state, key, platform, title, body, now, { once = false } = {}) {
  if (state.notices[key] && (once || now - state.notices[key] < 86400000)) return;
  if (Object.values(state.pending).some((change) => change.noticeKey === key)) return;
  const id = `notice/${++state.sequence}`;
  state.pending[id] = { id, noticeKey: key, platform, type: 'notice', item: { title, body, kind: 'notice', url: '' }, detectedAt: now, attempts: 0, nextAttempt: now };
}

export const retryDelay = (attempts) => Math.min(60, 10 * 2 ** Math.min(3, Math.max(0, attempts - 1))) * 60000;

export function addActivity(state, entries) {
  state.activity = [...(Array.isArray(state.activity) ? state.activity : []), ...entries].slice(-200);
}
export function activityEntry(change, sentAt) {
  return { id: change.id, platform: change.platform, type: change.type,
    ...(change.storyKeys ? { storyKeys: change.storyKeys, storyPlatforms: change.storyPlatforms || [change.platform] } : {}),
    ...(change.item?.id ? { sourceKey: hash(change.item.id) } : {}),
    ...(change.noticeKey?.startsWith('bulk/') ? { bulk: true } : {}),
    title: String(change.item?.title || '').slice(0, 300), course: String(change.item?.course || '').slice(0, 300),
    category: academicCategory(change.item), detail: fieldDiff(change.previous, change.item).slice(0, 1800),
    detectedAt: change.detectedAt, sentAt };
}

function sameMark(left, right) {
  const normalize = value => {
    if (/^\d+(?:[.,]\d+)?$/.test(value)) return Number(value.replace(',', '.'));
    return /^(?:girmedi|gr)(?:\s*\(gr\))?$/i.test(value.replaceAll('İ', 'i')) ? 'GR' : value;
  };
  return normalize(left) === normalize(right);
}

function trackedScore(name, item) {
  const fields = item?.fields || {};
  if (item?.kind !== 'grade') return false;
  if (Object.hasOwn(fields, 'Sınav Notu')) return true;
  if (name !== 'ubys') return false;
  if (examType(fields['Sütun 1']) && Object.hasOwn(fields, 'Sütun 2')) return true;
  // A generic Not column also appears on course summaries. Keep their ordinary bulk updates.
  if (!Object.hasOwn(fields, 'Not')) return false;
  return Boolean(gradeExamType(fields, item.title));
}

function sameResult(left, right) {
  const marks = fields => Object.hasOwn(fields || {}, 'Sınav Notu') ? examMarks(fields)
    : { score: publishedGradeValue(fields), makeup: '' };
  const a = marks(left), b = marks(right);
  return sameMark(a.score, b.score) && sameMark(a.makeup, b.makeup);
}

// If the whole row disappears before delivery, compare its return with the last delivered score.
function cancelMissingGrade(state, name, record) {
  if (!trackedScore(name, record.item)) return false;
  let cancelled = false;
  for (const [id, change] of Object.entries(state.pending)) {
    if (change.platform !== name || change.item?.id !== record.item.id || !['new', 'updated'].includes(change.type)) continue;
    if (!cancelled) record.lastPublishedFields = change.previous?.fields || {};
    record.fingerprint = null;
    delete state.pending[id];
    cancelled = true;
  }
  return cancelled;
}

// A queued score may have changed or been withdrawn before SMTP recovered.
// Compare against the last result the student could have received, not the stale retry.
function previousExamResult(state, name, item, old) {
  const previous = old?.item || null;
  if (!trackedScore(name, item)) return previous;
  let prior = old?.lastPublishedFields ? { ...previous, fields: old.lastPublishedFields } : previous;
  for (const [key, queued] of Object.entries(state.pending)) {
    if (queued.platform !== name || queued.item?.id !== item.id || !['new', 'updated'].includes(queued.type)) continue;
    if (sameResult(item.fields, queued.item.fields)) {
      // Refresh the email details without losing the delivery time or retry counter.
      queued.item = item;
      continue;
    }
    prior = queued.previous || null;
    delete state.pending[key];
  }
  return prior;
}

// Keep incomplete rows for the panel and the next comparison, never as generic "Yeni not" mail.
function unpublishedGradeChange(change) {
  const { item, type } = change;
  if (item?.kind !== 'grade') return false;
  if (type === 'removed') return gradeStatus(item.fields) !== 'published';
  if (!['new', 'updated'].includes(type)) return false;
  const fields = item.fields || {};
  if (fields['Ders Adı'] && gradeStatus(fields) === 'record') return true;
  if (Object.hasOwn(fields, 'Sınav Notu') || examType(fields['Sütun 1'])) {
    if (!gradeCourseName(item).trim()) return gradeStatus(fields) !== 'published';
    return !gradeResults(change).length;
  }
  return gradeStatus(fields) === 'pending';
}

// A class average or exam schedule can change while the student's score stays the same.
function gradeResults({ item, previous, type }) {
  if (item?.kind !== 'grade' || !gradeCourseName(item).trim() || !['new', 'updated'].includes(type)) return [];
  const fields = item.fields || {};
  const label = text(fields['Sınav Adı'] || fields['Sınav Türü'] || fields['Sınav Tipi'] || fields['Sütun 1'] || item.title).replace(/[:\s]+$/, '');
  const title = item.title?.startsWith(`${item.course} — `) ? item.title.slice(item.course.length + 3) : item.title;
  const exam = gradeExamType(fields, title) || label || 'Not';
  const value = publishedGradeValue(item.fields);
  const before = publishedGradeValue(previous?.fields);
  const results = value && !sameMark(before, value) ? [{ value, before, exam }] : [];
  // ÜBYS can publish a make-up mark in the parent exam's result row.
  if ((exam !== 'Mazeret' || !value) && Object.hasOwn(fields, 'Sınav Notu')) {
    const makeup = examMarks(fields).makeup, previousMakeup = examMarks(previous?.fields).makeup;
    if (makeup && !sameMark(makeup, previousMakeup)) results.push({ value: makeup, before: previousMakeup, exam: 'Mazeret' });
  }
  return results;
}

const resultScore = result => result.before ? `${result.before} → ${result.value}` : result.value;
const resultHeadline = result => `${result.exam}: ${resultScore(result)}`;
const isExamScheduleMail = change => /^(?:final|retake)-mail\//.test(change.noticeKey || '');

function* mailBatches(changes) {
  const levels = [new Map(), new Map(), new Map(), new Map()];
  for (const change of changes) {
    const grade = gradeResults(change).length > 0;
    const examMail = isExamScheduleMail(change);
    const sites = levels[change.noticeKey?.startsWith('incident/') ? 0 : examMail ? 1 : grade ? 2 : 3];
    const key = examMail ? change.id : grade ? JSON.stringify([change.platform, gradeCourseName(change.item).trim()]) : change.platform;
    if (!sites.has(key)) sites.set(key, []);
    sites.get(key).push(change);
  }
  for (const sites of levels) {
    const batches = [...sites.values()].map((records) => {
      const ordinary = records.filter((record) => !(record.attempts >= 3));
      const groups = Array.from({ length: Math.ceil(ordinary.length / 30) }, (_, index) => ordinary.slice(index * 30, index * 30 + 30));
      groups.push(...records.filter((record) => record.attempts >= 3).map((record) => [record]));
      return { site: records[0].platform, groups };
    });
    const totalRounds = Math.max(0, ...batches.map(({ groups }) => groups.length));
    for (let index = 0; index < totalRounds; index++) {
      for (const { site, groups } of batches) if (groups[index]) yield [site, groups[index]];
    }
  }
}

export async function flushQueue(state, io, now) {
  // Revalidate retries created by earlier Worker versions before any SMTP call.
  for (const [id, change] of Object.entries(state.pending)) {
    if (unpublishedGradeChange(change) || (change.item && !ogrenNotice(change.item))) delete state.pending[id];
  }
  const paused = new Set((state.sites || []).filter(site => site.paused).map(site => site.id));
  const due = Object.values(state.pending).filter((change) => change.nextAttempt <= now &&
    (!paused.has(change.platform) || (change.platform === 'system' && change.noticeKey?.startsWith('status/'))) &&
    (!io.urgentOnly || change.noticeKey?.startsWith('incident/')) && (!io.filter || io.filter(change)));
  let sent = 0;
  const { primary, members } = groupDeliveries(state, due, now);
  if (due.some(change => change.storyKeys && !state.pending[change.id])) await io.save(state);
  for (const [name, group] of mailBatches(primary)) {
    if (io.quota() < 1) return sent;
    const jobs = group.flatMap(entry => members.get(entry) || [entry]);
    // The pending batch is durable before attempting any external mail delivery.
    await io.save(state);
    try {
      await io.send(name, group);
    } catch {
      for (const change of jobs) { change.attempts = (change.attempts || 0) + 1; change.nextAttempt = now + retryDelay(change.attempts); }
      await io.save(state);
      continue;
    }
    for (const change of jobs) {
      if (change.noticeKey) state.notices[change.noticeKey] = now;
      delete state.pending[change.id];
    }
    sent += group.length;
    addActivity(state, group.map((change) => activityEntry(change, now)));
    // A crash between accepted delivery and this write may duplicate, never intentionally drops a queued batch.
    await io.save(state);
  }
  return sent;
}

export function fieldDiff(previous, item) {
  previous = withoutClassRank(previous);
  item = withoutClassRank(item);
  if (!previous) return item.body || '';
  if (item.publicPage && item.kind === 'page' && previous.body && item.body && previous.body !== item.body) {
    // A long unchanged introduction should not hide the actual change on the panel or in email.
    let i = 0;
    while (i < previous.body.length && previous.body[i] === item.body[i]) i++;
    const excerpt = value => {
      const start = Math.max(0, i - 60), end = start + 180;
      return (start ? '…' : '') + text(value.slice(start, end)) + (value.length > end ? '…' : '');
    };
    return excerpt(previous.body) + ' → ' + excerpt(item.body);
  }
  const changes = [];
  if (previous.dueAt !== item.dueAt && (previous.dueAt || item.dueAt)) {
    changes.push(`Tarih güncellendi: ${previous.dueAt ? istanbulTime(previous.dueAt) : 'Belirtilmemiş'} → ${item.dueAt ? istanbulTime(item.dueAt) : 'Kaldırıldı'} (İstanbul)`);
  }
  const before = previous.fields || {}, after = item.fields || {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[key] !== after[key]) changes.push(`${key}: ${before[key] ?? '—'} → ${after[key] ?? '—'}`);
  }
  if (previous.body !== item.body && (previous.body || item.body)) {
    // Generic HTML table rows already contain all their fields in the description.
    const tableBody = Object.entries(after).map(([key, value]) => `${key}: ${value}`).join('\n');
    if (!changes.length || !item.body || (item.body !== tableBody && !Object.values(after).includes(item.body))) {
      changes.push(item.body || 'Açıklama kaldırıldı.');
    }
  }
  return changes.length ? changes.join('\n') : item.body || '';
}

/** E-postadaki "Kadran'da gör" düğmesinin açtığı panel sayfası (panel oturumu telefonda da açık kalır). */
const PANEL_ROUTES = {
  grade: 'notlar', material: 'dosyalar', file: 'dosyalar',
  announcement: 'duyurular/duyuru', assignment: 'duyurular/odev',
  quiz: 'duyurular/sinav', exam: 'duyurular/sinav', event: 'duyurular',
};
export function panelLink(panelURL, item) {
  if (typeof panelURL !== 'string' || !/^https:\/\/[^/]+$/.test(panelURL)) return '';
  if (item?.kind === 'news' || item?.publicPage) return panelURL + '/#/akis';
  const kind = isUbysOnlineExam(item) ? 'exam' : item?.kind;
  return `${panelURL}/#/${PANEL_ROUTES[kind] || 'bugun'}`;
}

export const examPanelLink = panelURL => panelLink(new URL(panelURL).origin, { kind: 'exam' });

export function digest(name, changes, formatDate, courseCredits = gradeCredits, { panelURL = '' } = {}) {
  if (changes.length === 1 && isExamScheduleMail(changes[0])) {
    const { title, body } = changes[0].item;
    return { subject: '[Kadran] ' + title, body };
  }
  const results = changes.map(gradeResults);
  if (results.length && results.every(batch => batch.length)) {
    const course = gradeCourseName(changes[0].item).trim();
    const key = (id, exam) => JSON.stringify([id, exam]);
    // The detailed row supersedes its overview for that exam and carries the official class rank.
    const detailed = new Set(results.flatMap((batch, index) => changes[index].item.summaryId
      ? batch.map(result => key(changes[index].item.summaryId, result.exam)) : []));
    const matching = results.flatMap((batch, index) => batch.filter(result => !detailed.has(key(changes[index].item.id, result.exam))));
    const visible = matching.length ? matching : results.flat();
    const scores = [...new Set(visible.map(resultHeadline))];
    const preview = scores.slice(0, 4);
    while (preview.length > 1 && preview.join(' · ').length > 110) preview.pop();
    const subject = `[Kadran] ${preview.join(' · ').slice(0, 110)}${scores.length > preview.length ? ` +${scores.length - preview.length}` : ''} · ${course.slice(0, 80)}`;
    const credits = [...new Set(changes.map(change => courseCredits(change.item)).filter(Number.isFinite))];
    const lines = [
      ...(credits.length === 1 ? [`AKTS · ${formatEcts(credits[0])}`] : []),
      ...new Set(visible.map(result => `${result.exam} · ${resultScore(result)}`)),
    ];
    const title = visible.some(result => !result.before) ? 'Not açıklandı' : 'Not güncellendi';
    const details = [`${name} · ${title}`, course, ...lines, `Tespit: ${formatDate(changes[0].detectedAt)}`];
    const html = `<div style="font:15px Arial,sans-serif;line-height:1.6"><p>${escapeHTML(details[0])}</p><h2>${escapeHTML(course)}</h2><ul>${lines.map(line => `<li>${escapeHTML(line)}</li>`).join('')}</ul><p>${escapeHTML(details.at(-1))}</p></div>`;
    return { subject, body: details.join('\n'), html, gradeNotice: true };
  }
  const labels = { new: 'Yeni', updated: 'Güncellendi', removed: 'Kaldırıldı', notice: 'Uyarı', file_ready: 'Dosya hazır' };
  const panels = changes.map(change => change.type === 'notice' ? '' : panelLink(panelURL, change.item));
  const lines = changes.map((change) => {
    const item = change.item;
    return `${change.noticeKey?.startsWith('reminder/') ? 'Hatırlatma' : labels[change.type]}: ${item.title}\n${item.course ? `Ders: ${item.course}\n` : ''}Tespit: ${formatDate(change.detectedAt)}${item.dueAt ? `\nSon tarih: ${formatDate(item.dueAt)}` : ''}\n${[change.sourceLine, fieldDiff(change.previous, item)].filter(Boolean).join('\n').slice(0, 1800)}${item.url ? `\n${cleanURL(item.url)}` : ''}`;
  });
  const classroom = changes.every(change => change.item?.scope?.startsWith('classroom/'));
  const webUpdate = changes.every(change => change.item?.kind === 'news' || change.item?.publicPage);
  if (classroom || webUpdate) {
    // A worksheet and regular slides can arrive together. Put the assignment first.
    const focus = changes.find(change => change.item.kind === 'assignment') || changes[0];
    const kind = { assignment: 'ödev', material: 'dosya', announcement: 'duyuru', news: 'haber', page: 'sayfa' }[focus.item.kind] || 'içerik';
    const lead = `${focus.type === 'new' ? 'Yeni ' + kind : labels[focus.type]}: ${text(focus.item.title).slice(0, 110)}`;
    const subject = `[Kadran] ${lead}${changes.length > 1 ? ' +' + (changes.length - 1) : ''} · ${name}`;
    const panel = panelLink(panelURL, focus.item);
    const body = [lead, ...lines, ...(panel ? [`Kadran'da gör: ${panel}`] : [])].join('\n\n').slice(0, 90000);
    const html = `<div style="font:15px Arial,sans-serif;line-height:1.6"><p>${escapeHTML(name)}</p><h2>${escapeHTML(lead)}</h2>` +
      lines.map((line, index) => {
        const url = changes[index].item.url;
        const link = url?.startsWith('https://classroom.google.com/') ? cleanURL(url) : '';
        const detail = link ? line.slice(0, -link.length) : line;
        return `<p>${escapeHTML(detail).replace(/\n/g, '<br>')}` +
          (link ? `<a href="${escapeHTML(link)}">Classroom’da aç</a>` : '') + '</p>';
      }).join('<hr>') +
      (panel ? `<a href="${escapeHTML(panel)}">Kadran’da gör</a>` : '') + '</div>';
    return { subject, body, html, ...(classroom ? { classroomNotice: true } : { webNotice: true }) };
  }
  const subject = `[Kadran] ${name} · ${changes.length} değişiklik`;
  const body = lines.map((line, i) => panels[i] ? `${line}\nKadran'da gör: ${panels[i]}` : line)
    .join('\n\n────────────────\n\n').slice(0, 90000);
  const html = `<div style="font:15px Arial,sans-serif;line-height:1.6"><h2>${escapeHTML(name)}</h2>` +
    lines.map((line, i) => `<p>${escapeHTML(line).replace(/\n/g, '<br>')}` +
      (panels[i] ? `<br><a href="${escapeHTML(panels[i])}">Kadran'da gör</a>` : '') + '</p>').join('<hr>') + '</div>';
  return { subject, body, html, panelNotice: panels.some(Boolean) };
}
