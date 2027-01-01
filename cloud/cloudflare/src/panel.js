import { ogrenNotice } from './ogren-notices.js';
import { alternativeSources } from './alternatives.js';
import { catchUps, siteReliability } from './monitor-history.js';
import { linkStories, storySources } from './stories.js';
import { scheduleConflicts } from './conflicts.js';
import { pdfChanges } from './pdf-changes.js';
import { pointSuggestions } from './point.js';
import { nextCalendarProgram } from './calendar.js';
import { examCalendarGroups, retakeChoices, saveRetakeSelection, unreadExamPrograms } from './exam-calendar.js';
import { isClassroomURL } from './classroom.js';
import { announcementDateKey, PUBLIC_ANNOUNCEMENTS_FORMAT } from './web-announcements.js';
import { isAssignmentDone, reportStatus } from './health.js';
import { plainTextLinks } from "./text-links.js";
import { ubysExamDuplicates, bulletinItem, bulletinSite, browserResourceURL, sharedDocument, ubysDownloadable, isPdfAttachment, isAnnouncementAttachment, isYandexAnnouncementFile, isAssignmentAnnouncement, announcementFileExtension, cleanURL, MonitorError, htmlText, usageStatus, fetchableURL, isBartinAnnouncementArchive, bartinAnnouncementLink, withoutClassRank, withoutClassRankDetail } from "./core.js";
import { courseCreditLookup, gradeCourseName, gradeStatus, isExam, isUbysOnlineExam } from "./academic.js";
import { hash } from "./hash.js";
import {
  PRESETS,
  presetForURL,
  classroomConnection,
  ensureSites,
  effectiveSites,
  tracksGrades,
  credentialStatus,
  panelLogin,
  capabilities,
  localPages,
  sameBase,
  saveSite,
  setPaused,
  removeSite,
} from "./sites.js";
export { addActivity, activityEntry } from "./core.js";

const safeLink = (value, root) => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" &&
      u.origin === new URL(root).origin &&
      !u.username &&
      !u.password
      ? cleanURL(u.href)
      : "";
  } catch {
    return "";
  }
};
const short = (value, max = 300) => String(value || "").slice(0, max);
const fileId = (site, item, index) => short(`${site}/${item.id}/file/${
  item.files[index]?.announcement ? hash(item.files[index].url) : index}`, 550);
const materialDownloadId = (site, item) => short(`${site}/${item.id}/${item.material?.extension || "pdf"}`, 550);
function isUbysFile(site, item) {
  if (item.kind !== "material" || !item.material?.opensSource || !ubysDownloadable(item.material.extension)) return false;
  try {
    const siteURL = new URL(site.base_url), url = new URL(item.url);
    return site.type === "webpages" && url.origin === siteURL.origin &&
      url.pathname === "/AIS/Student/Class/ClassDetail" && Boolean(url.searchParams.get("classId"));
  } catch { return false; }
}

function materialFile(site, item) {
  if (isUbysFile(site, item)) return { ubysFile: item };
  const material = item.material;
  if (site.type !== "webpages" || item.kind !== "material" || material?.extension !== "pdf" || material.opensSource) return null;
  try {
    const url = new URL(material.url);
    if (url.origin === "https://ogreniyorum.net" && url.pathname === "/mooc/index.php" &&
        url.searchParams.get("do") === "icerikpdf" && Boolean(url.searchParams.get("konu")) && safeLink(url.href, site.base_url)) {
      return { url: url.href, name: item.title, pdf: true };
    }
  } catch { /* not a supported material URL */ }
  return null;
}

const canDownloadFile = (site, file) => !file.browserOnly &&
  (site.type === "webpages" && isYandexAnnouncementFile(file) ||
    Boolean(safeLink(fetchableURL(file.url), site.base_url)) &&
      (site.type === "moodle" || site.type === "webpages" && (isPdfAttachment(file) || isAnnouncementAttachment(file))));
const fileLink = (site, file) => file.browserOnly || isYandexAnnouncementFile(file)
  ? resourceLink(file.url) : safeLink(fetchableURL(file.url), site.base_url);
/** Moodle servis adresi (anahtar ister) yerine tarayıcı oturumuyla açılan adres. */
const browserFileLink = (url) => fetchableURL(url).replace("/webservice/pluginfile.php", "/pluginfile.php");
/** Paneldeki dosya kimliğinden takip edilen dosyanın kaynağı. Yalnızca kayıtlı dosyalar; serbest adres kabul edilmez. */
export function fileSource(state, id) {
  for (const site of state.sites || []) {
    if (!String(id).startsWith(`${site.id}/`)) continue;
    for (const entry of Object.values(state.platforms[site.id]?.items || {})) {
      if (entry.missingSince) continue;
      if (entry.item.kind === "material" && materialDownloadId(site.id, entry.item) === id) {
        const source = materialFile(site, entry.item);
        if (source) return { site: site.id, ...source };
      }
      for (const [index, file] of (entry.item.files || []).entries())
        if (fileId(site.id, entry.item, index) === id && canDownloadFile(site, file)) {
          const attachment = isAnnouncementAttachment(file), yandex = isYandexAnnouncementFile(file);
          const archived = attachment && state.archive[hash(`${site.id}/${file.url}/${file.version}`)];
          return { site: site.id, url: file.url, name: String(file.name || entry.item.title || "dosya"), pdf: isPdfAttachment(file),
            ...(attachment ? { attachment: true } : {}), ...(yandex ? { yandex: true } : {}), ...(archived ? { archived } : {}) };
        }
    }
  }
  return null;
}
const resourceLink = (value) => browserResourceURL(value);

function panelResources(site, state, item, detail) {
  const files = new Map(), links = new Map();
  for (const source of [item, detail].filter(Boolean)) {
    for (const [index, file] of (source.files || []).entries()) {
      const sourceURL = fileLink(site, file);
      if (!sourceURL) continue;
      const url = site.type === "moodle" && !file.browserOnly ? browserFileLink(sourceURL) : sourceURL;
      if (files.has(url)) continue;
      const download = canDownloadFile(site, file) ? `/api/file?id=${encodeURIComponent(fileId(site.id, source, index))}` : null;
      const archived = download && state.archive[hash(`${site.id}/${file.url}/${file.version}`)];
      const type = sharedDocument(new URL(url));
      files.set(url, { title: short(archived?.name || file.name || item.title), url, download, archived: Boolean(archived),
        ...(type ? { type } : {}),
        ...(isPdfAttachment(file) || announcementFileExtension(archived?.name) === "pdf" ? { pdf: true } : {}) });
    }
    // Older snapshots may have kept just the text. Rebuild links without changing notification history.
    const visibleLinks = source.links?.length || source.files?.length ? source.links || [] :
      [...plainTextLinks([source.title, source.body].join("\n").slice(0, 30000))].slice(0, 20).map(({ href }) => ({ url: href }));
    for (const link of visibleLinks) {
      const url = resourceLink(link.url);
      if (!url || url === item.url) continue;
      const target = new URL(url), type = sharedDocument(target);
      links.set(url, { url, title: short(link.title || target.hostname), ...(type ? { type } : {}) });
    }
  }
  return { files: [...files.values()], links: [...links.values()].filter(link => !files.has(link.url)) };
}

/**
 * Duyurularda tarih yalnızca metinde geçer (ör. "1. quiz'ini 30/10/2026 tarihinde", "teslim zamanı 6/11/2026 günü
 * saat 14:00"). Panel için metindeki ilk tarih okunur; saat aynı cümlede verilmişse o, verilmemişse gün sonu
 * (23.59) kullanılır. Kayıt değişmez, yalnızca görünüme eklenir: yeniden bildirim üretmez.
 */
export function textDue(item) {
  if (Number.isFinite(item.dueAt) && item.dueAt > 0) return { dueAt: item.dueAt, fromText: false };
  if (!["announcement", "notice", "page", "forum_post"].includes(item.kind)) return { dueAt: null, fromText: false };
  const source = `${item.title || ""}. ${item.body || ""}`;
  const match = /(?<![\d/.A-Za-z])(\d{1,2})[./](\d{1,2})[./](20\d\d)(?![\d/.A-Za-z])/.exec(source);
  if (!match) return { dueAt: null, fromText: false };
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > 31) return { dueAt: null, fromText: false };
  const sentence = source.slice(match.index + match[0].length).split(/[.!?](?:\s|$)/)[0];
  const time = /saat\s*(\d{1,2})[:.](\d{2})/i.exec(sentence);
  const [hour, minute] = time ? [Number(time[1]), Number(time[2])] : [23, 59];
  const dueAt = Date.UTC(year, month - 1, day, hour - 3, minute);
  return Number.isFinite(dueAt) && new Date(dueAt + 3 * 3600000).getUTCDate() === day ? { dueAt, fromText: true } : { dueAt: null, fromText: false };
}
// Duyurunun yayın tarihi bir son teslim tarihi değildir. Öğretmenin açıkça
// yazdığı tarihi sadece duyuru metninde göster, ajandaya ve sayaca gönderme.
function noticeDeadline(item) {
  const text = `${item.title} ${item.body || ""}`.toLocaleLowerCase("tr");
  const match = /(?:teslim(?:i|ler)?|son\s+(?:tarih|gün)|deadline|due\s+date)\s*(?:tarihi|zamanı|süresi)?\s*[:–-]?\s*(\d{1,2}[./]\d{1,2}[./]20\d{2})(?!\d)(?:\s*(?:günü|tarihinde)?\s*[,–-]?\s*(?:saat\s*)?(\d{1,2}[:.]\d{2}))?/u.exec(text);
  if (!match || !textDue({ kind: "announcement", body: match[1] }).dueAt) return "";
  return match[2] && /^(?:[01]?\d|2[0-3])[:.][0-5]\d$/.test(match[2]) ? match[1] + " " + match[2] : match[1];
}

const CHECK_INTERVALS = [10, 30, 60, 120];
/** Takvim aboneliği: bağlantı yalnızca giriş yapmış panel sahibine gösterilir. Adresin başı tarayıcıdaki panelden gelir. */
export const calendarView = (state) =>
  typeof state.calendar?.token === "string"
    ? { path: `/calendar/${state.calendar.token}.ics`, createdAt: state.calendar.createdAt || null }
    : null;
export const intervalMinutes = (state) =>
  CHECK_INTERVALS.includes(state.intervalMinutes) ? state.intervalMinutes : 60;
// Only match other homework files. Course notices never enter the materials list.
function matchArchivedAssignmentFiles(site, tasks, materials) {
  const normalize = value => value.trim().normalize("NFC").toLocaleLowerCase("tr");
  for (const task of tasks) {
    if (task.platform !== site.id || task.kind !== "assignment" || !task.fields.Ekler || !task.course ||
        task.files?.length || task.links?.length || task.fields.Ekler.length >= 2000) continue;
    const matches = materials.filter(file => file.platform === site.id && file.assignmentTitle &&
      normalize(file.course) === normalize(task.course) && normalize(file.title) === normalize(task.fields.Ekler));
    if (matches.length !== 1 || !matches[0].archived || !matches[0].download) continue;
    const { title, url, download, extension } = matches[0];
    task.files = [{ title, url, download, archived: true, matchedByName: true, pdf: extension === "pdf" }];
  }
}

/** Explicit projection: never serialize state/config objects containing cookies, tokens or SMTP secrets. */
export function dashboard(
  config,
  state,
  { liveEnabled = false, checking = false, checkProgress = null, storage = null, macProjectDirectory = null } = {},
) {
  const tasks = [],
    exams = [],
    grades = [],
    materials = [],
    platforms = [],
    sites = [];
  // Kayıt yalnızca bellekte türetilir; GET isteği durumu kaydetmez (geçiş ilk takipte kalıcı olur).
  ensureSites(state, config);
  const { problems } = effectiveSites(state, config);
  for (const site of state.sites) {
    const id = site.id,
      pcfg = { display_name: site.name, base_url: site.base_url };
    const bulletin = bulletinSite(site);
    const showGrades = tracksGrades(site, config);
    const record = state.platforms[id],
      // Kaybolmuş (missingSince) kayıtlar yalnızca yeniden bildirimi önlemek için tutulur; panelde gösterilmez.
      items = Object.values(record?.items || {}).filter((entry) => !entry.missingSince && (showGrades || entry.item?.kind !== "grade"))
        .map((entry) => ogrenNotice(withoutClassRank(bulletin ? bulletinItem(entry.item) : entry.item))).filter(Boolean);
    const classroom = isClassroomURL(site.base_url);
    const ubys = site.preset === "bartin-ubys" || presetForURL(site.base_url) === "bartin-ubys";
    const courseNotice = item => (item.kind === "announcement" || item.announcementId) &&
      (ubys || item.scope?.startsWith("announcements/"));
    const detailResources = new Map(items.filter(item => item.announcementId).map(item => [item.announcementId, item]));
    const noticeResources = new Map();
    const surveyGrades = new Set(record?.surveyGrades || []);
    const courseCredits = courseCreditLookup(items);
    const duplicateExams = ubysExamDuplicates(items);
    const detailedGrades = new Set(items.filter(item => item.kind === "grade" && item.summaryId).map(item => item.summaryId));
    const counts = {
      items: items.length,
      assignments: 0,
      quizzes: 0,
      files: 0,
    };
    for (const item of items) {
      if (item.kind === "file") counts.files++;
      if (item.kind === "material" && item.material) {
        counts.files++;
        materials.push({
          id: short(`${id}/${item.id}`, 550),
          platform: id,
          title: short(item.title),
          course: short(item.course),
          url: item.material.opensSource
            ? safeLink(item.url, pcfg.base_url)
            : resourceLink(item.material.url),
          sourceUrl: safeLink(item.url, pcfg.base_url),
          ...(materialFile(site, item) ? { download: `/api/file?id=${encodeURIComponent(materialDownloadId(id, item))}` } : {}),
          size: Number(item.material.size) || null,
          opensSource: Boolean(item.material.opensSource),
          extension: short(item.material.extension, 12),
          archived: false,
          publishedAt: Number.isFinite(item.material.publishedAt)
            ? item.material.publishedAt
            : null,
        });
      }
      const detail = detailResources.get(item.id);
      const textResources = ["assignment", "quiz", "exam", "event", "announcement", "forum_post"].includes(item.kind) &&
        site.features?.files !== false && !site.pages?.some(page => page.id === item.scope && page.track_links === false);
      const resources = !item.announcementId && (textResources || item.links?.length || detail || (item.files?.length && item.kind !== "file"))
        ? panelResources(site, state, item, detail) : null;
      if (item.kind === "announcement" && resources) noticeResources.set(item.id, resources);
      // ÜBYS ders duyurusunun kaynakları yalnızca kendi duyurusunda açılır.
      // Arşivdeki indirme kimliği fileSource üzerinden geçerliliğini korur.
      if (courseNotice(item)) continue;
      const forAssignment = !bulletin && (item.kind === "assignment" ||
        (item.kind === "announcement" && (isAssignmentAnnouncement(item) || /(?:^|[^\p{L}])(?:ödev|odev|proje|homework|assignment|project)\p{L}*/iu.test(item.title))));
      for (const link of resources?.links || []) {
        const target = new URL(link.url);
        const extension = announcementFileExtension(target.pathname);
        // Keep ordinary navigation and submission pages out of the file list.
        if (!link.type && !extension && !["material", "module"].includes(item.kind) && !(forAssignment && target.origin !== new URL(site.base_url).origin)) continue;
        const name = link.title === target.hostname || link.title === link.url ? item.title : link.title;
        materials.push({
          id: short(`${id}/link/${hash(link.url)}`, 550), platform: id, course: short(item.course),
          title: short(link.type ? `${link.type} · ${name}` : name),
          url: link.url, sourceUrl: link.url, extension: extension || "link", download: null, archived: false,
          ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
          ...(forAssignment ? { assignmentTitle: short(item.title) } : {}),
        });
        counts.files++;
      }
      const common = {
        id: short(`${id}/${item.id}`, 500),
        platform: id,
        kind: item.kind,
        title: short(item.title),
        course: short(item.course),
        body: short(item.body, 2500),
        ...(({ dueAt, fromText }) => ({ dueAt, dueFromText: fromText }))(textDue(item)),
        url: safeLink(item.url, pcfg.base_url),
        ...(resources && (resources.files.length || resources.links.length) ? resources : {}),
      };
      if (!bulletin && isExam(item) && !duplicateExams.has(item.id)) exams.push({
        ...common,
        ...(isUbysOnlineExam(item) ? { kind: "exam" } : {}),
        ...(Number.isFinite(item.endAt) ? { endAt: item.endAt } : {}),
        ...(item.allDay ? { allDay: true } : {}),
        ...(item.kind === "exam" || isUbysOnlineExam(item) ? { fields: item.fields } : {}),
      });
      if (item.kind === "grade" && !detailedGrades.has(item.id)) {
        const fields = Object.fromEntries(
          Object.entries(item.fields || {})
            .slice(0, 40)
            .map(([key, value]) => [short(htmlText(key), 100), short(htmlText(value), 500)]),
        );
        const ubysExam = site.preset === "bartin-ubys" && Boolean(fields["Sütun 1"] || fields["Sınav Tipi"]);
        const surveyRequired = surveyGrades.has(item.summaryId || item.id);
        const status = gradeStatus(fields);
        const ects = courseCredits(item);
        grades.push({ ...common, course: short(gradeCourseName(item)), fields, ...(ects === undefined ? {} : { ects }),
          status: surveyRequired && status === "pending" ? "record" : status,
          ...(ubysExam ? { ubysExam, surveyRequired } : {}) });
      }
      if (item.kind === "file" || item.files?.length) {
        for (const [index, file] of (item.files || []).entries()) {
          const url = fileLink(site, file);
          if (!url) continue;
          if (classroom) counts.files++;
          const archived =
            state.archive[hash(`${id}/${file.url}/${file.version}`)];
          const moodle = site.type === "moodle";
          const browserURL = moodle && !file.browserOnly ? browserFileLink(url) : url;
          materials.push({
            id: fileId(id, item, index),
            platform: id,
            title: short(classroom && item.kind === "material" && item.title !== file.name
              ? item.title + " · " + file.name : archived?.name || file.name || item.title),
            ...(classroom && item.publishedAt ? { publishedAt: item.publishedAt } : {}),
            course: short(item.course),
            url: browserURL,
            download: canDownloadFile(site, file) ? `/api/file?id=${encodeURIComponent(fileId(id, item, index))}` : null,
            sourceUrl: browserURL,
            size: Number(file.size || archived?.size) || null,
            archived: Boolean(archived),
            ...(forAssignment ? { assignmentTitle: short(item.title) } : {}),
            extension: isPdfAttachment(file) ? "pdf" : file.extension || announcementFileExtension(archived?.name) || String(file.name || "")
              .split(".")
              .pop()
              .toLowerCase()
              .slice(0, 12),
          });
        }
      }
      if (item.kind !== "assignment" && item.kind !== "quiz") continue;
      // Sayfanın düz metin özeti (…/text) ödev değildir; yalnızca sayfa değişimini izler.
      if (item.id.endsWith("/text") && !item.dueAt) continue;
      counts[item.kind === "assignment" ? "assignments" : "quizzes"]++;
      const fields = {};
      if (item.kind === "assignment") {
        for (const key of ["Konu", "Tarih", "Dosya", "Ekler"]) {
          if (item.fields?.[key]) fields[key] = short(item.fields[key], 2000);
        }
        if (item.files?.length && !fields.Ekler) fields.Ekler = item.files.map(file => short(file.name)).filter(Boolean).join(", ");
      }
      const mark = item.kind === "assignment" ? state.assignmentStatus?.[common.id] : null;
      tasks.push({
        ...common,
        body: short(item.body, 12000),
        fields,
        // Kullanıcının panelde kendi işaretlediği durum: true yapıldı, false yapılmadı, yoksa işaretlenmedi.
        ...(mark ? { done: mark.done, doneAt: mark.at } : {}),
      });
    }
    if (site.preset === "bartin-ubys") matchArchivedAssignmentFiles(site, tasks, materials);
    const classroomBridge = classroom ? state.classroomBridges?.[id] : null;
    const login = classroom
      ? (classroomBridge?.receivedAt || classroomConnection(state, site, config)) && record?.error !== 'auth' ? 'ok' : 'missing'
      : credentialStatus(site, config.platforms?.[id], panelLogin(state, site, config.platforms?.[id]));
    const test = state.siteTests?.[id];
    const currentTest = test && !test.ok && test.at > Math.max(record?.lastSuccess || 0,
      record?.lastConnectivityAt || 0, record?.healthIncident?.since || 0);
    const error =
      problems[id] ||
      (!site.paused && login === "missing" ? "auth" : null) ||
      (!site.paused && currentTest && (test.code === "blocked" || !record?.error) ? test.code : null) ||
      record?.error ||
      null;
    const retryReason = site.paused || error ? null : record?.readRetry?.kind ||
      (record?.ubysAuthCheck ? "session" : record?.networkRetryAt ? "network" : null);
    let host = "",
      publicURL = "";
    try {
      const u = new URL(site.base_url);
      host = u.hostname;
      publicURL = `${u.origin}${u.pathname}`;
    } catch {}
    platforms.push({
      id,
      retrying: Boolean(retryReason), retryReason,
      name: site.name,
      url: publicURL,
      hostname: host,
      paused: Boolean(site.paused),
      error,
      lastSuccess: record?.lastSuccess || null,
      // Oturumun en son doğrulandığı an (tam okuma ya da oturum yoklaması).
      lastSessionCheck: record?.lastConnectivityAt || null,
      partialCount: record?.partial?.length || 0,
      initialized: Boolean(record?.lastSuccess),
      counts,
    });
    // Project only explicitly public items. Never expose the body of a logged-in
    // website, its extracted fields or the site's raw state to the news reader.
    const publicSource = site.origin === "panel" && site.type === "webpages" && !site.preset &&
      !bulletin && !classroom && login === "not_needed" && !localPages(site, config.platforms?.[id]);
    const updates = publicSource ? items.filter(item => item.kind === "news" || item.publicPage)
      .map(item => ({
        id: short(item.id, 550), title: short(item.title), kind: item.kind === "news" ? "news" : "page",
        url: item.kind === "news" ? resourceLink(item.url) : safeLink(item.url, site.base_url),
        body: short(record.items[item.id].changePreview || item.body, 400),
        publishedAt: Number.isFinite(item.publishedAt) ? item.publishedAt : null,
        detectedAt: record.items[item.id].detectedAt || null,
      }))
      .sort((a, b) => (b.publishedAt || b.detectedAt) - (a.publishedAt || a.detectedAt))
      .slice(0, 100) : [];
    const archives = new Set((site.pages || []).filter((page) => isBartinAnnouncementArchive(page.url)).map((page) => page.id));
    const detected = new Set(Object.entries(record?.formats || {}).filter(([, format]) => format.startsWith(PUBLIC_ANNOUNCEMENTS_FORMAT)).map(([scope]) => scope));
    const announcements = items.filter(item => item.kind === 'announcement' && !item.announcementId)
      .map((item) => {
        const deadline = courseNotice(item) ? noticeDeadline(item) : "";
        return { id: short(item.id, 550), title: short(item.title), date: short(item.fields?.Tarih, 35), course: short(item.course),
          ...(deadline ? { deadline } : {}),
          ...(isExam(item) && !(courseNotice(item) && /(?:ödev|odev|proje)/iu.test(item.title)) ? { category: "exam" } : {}),
          url: item.url && (archives.has(item.scope) ? bartinAnnouncementLink(item.url, site.base_url) : safeLink(item.url, site.base_url)),
          ...(noticeResources.get(item.id) || { files: [], links: [] }) };
      })
      .sort((a, b) => announcementDateKey(b.date.split(" ")[0]).localeCompare(announcementDateKey(a.date.split(" ")[0])))
      .slice(0, 100);
    sites.push({
      id,
      alternatives: alternativeSources(state, site),
      reliability: siteReliability(record),
      retrying: Boolean(retryReason), retryReason,
      name: site.name,
      url: publicURL,
      hostname: host,
      type: classroom ? "classroom" : site.type,
      ...(classroom ? { googleReady: Boolean(config.classroomOAuth || config.classroomBroker),
        classroomBroker: !config.classroomOAuth && config.classroomBroker || null, classroomSyncAt: classroomBridge?.receivedAt || null,
        classroomScriptConfigured: Boolean(classroomBridge) } : {}),
      preset: site.preset || null,
      origin: site.origin || "panel",
      paused: Boolean(site.paused),
      login,
      error,
      wants: site.wants || [],
      trackingMode: publicSource ? site.trackingMode || "auto" : "auto",
      ...(publicSource && site.trackingMode === "point" ? { point: site.point } :
        publicSource && site.pages?.length === 1 ? { pointSuggestions: pointSuggestions(items) } : {}),
      updatesMail: !publicSource || site.updatesMail !== false,
      updates,
      capabilities: { ...capabilities(site, { detectedAnnouncements: detected.size > 0 || test?.detectedAnnouncements,
        detectedNews: updates.some(item => item.kind === "news") || test?.counts?.news > 0 }),
        ...(!showGrades && { grades: { level: "none", note: "Notlar yalnızca ÜBYS’den takip ediliyor." } }),
      },
      pagesCount: (site.pages || []).length,
      // Sayfa listesi bilgisayardaki yapılandırmadan geliyorsa panelden düzenlenmez (bir sonraki aktarımda ezilirdi).
      localPages: localPages(site, config.platforms?.[id]),
      // Düzenlemede ders/sayfa kimliği korunur. Yerel keşfin adresleri ve oturum anahtarları gösterilmez.
      editURL: site.origin === "panel" ? cleanURL(site.base_url) : publicURL,
      pages:
        site.origin === "panel" && !localPages(site, config.platforms?.[id])
          ? (site.pages || []).map((page) => cleanURL(page.url))
          : [],
      lastSuccess: record?.lastSuccess || null,
      // Oturumun en son doğrulandığı an (tam okuma ya da oturum yoklaması).
      lastSessionCheck: record?.lastConnectivityAt || null,
      partialCount: record?.partial?.length || 0,
      items: counts.items,
      ...(announcements.length ? { announcements } : {}),
      lastTest: test
        ? {
            at: test.at,
            ok: Boolean(test.ok),
            code: test.code || null,
            ...(["verified", "blocked", "login", "unknown"].includes(test.ubysSession) && { ubysSession: test.ubysSession }),
            items: test.items || 0,
            counts: showGrades ? test.counts || {} : Object.fromEntries(Object.entries(test.counts || {}).filter(([key]) => key !== "grades")),
            preview: (test.preview || []).filter(item => showGrades || item.kind !== "grades").slice(0, 8),
            scopes: test.scopes || { complete: 0, failed: 0 },
          }
        : null,
    });
  }
  linkStories(sites);
  const calendarGroups = examCalendarGroups(state);
  for (const { site, siteId, items } of calendarGroups) for (const item of items) {
    // Bölüm programındaki sınav kendi dersini taşır; genel dönem tarihlerinde ders yoktur, yayımlayanın adı yazılır.
    exams.push({ ...item, platform: siteId, course: short(item.course || site) });
  }
  const activeLoginWarnings = new Set(sites.filter(site => site.error === "auth").map(site => site.id));
  // Eski Moodle kayıtlarında kaynak kimliği yok. Aynı taramada gönderilmiş,
  // ayrıntısız ve ekranda birebir aynı satırları bir kez göster. Geçmişi silme.
  const moodleSites = new Set(sites.filter(site => site.type === 'moodle').map(site => site.id));
  const visible = new Set();
  const activity = (state.activity || []).filter(entry => {
    if (moodleSites.has(entry.platform) && entry.type === 'new' && entry.category === 'other' &&
        entry.title && entry.course && !entry.detail && entry.detectedAt && entry.sentAt) {
      const key = JSON.stringify([entry.platform, entry.course, entry.title, entry.detectedAt, entry.sentAt, entry.sourceKey]);
      if (visible.has(key)) return false;
      visible.add(key);
    }
    if (entry.type !== "notice" || entry.title !== "Yeniden giriş gerekiyor") return true;
    const incident = state.platforms[entry.platform]?.healthIncident;
    return activeLoginWarnings.has(entry.platform) && incident?.code === "auth" &&
      (entry.detectedAt || entry.sentAt || 0) >= incident.since;
  }).map((entry) => ({
    id: short(entry.id, 500),
    platform: short(entry.platform, 30),
    type: short(entry.type, 30),
    title: short(entry.title),
    course: short(entry.course),
    category: ["exam", "grade", "material"].includes(entry.category)
      ? entry.category
      : "other",
    detail: short(entry.category === "grade" ? withoutClassRankDetail(entry.detail) :
      [storySources(entry, sites), entry.detail].filter(Boolean).join("\n"), 1800),
    detectedAt: entry.detectedAt || null,
    sentAt: entry.sentAt || null,
  }));
  // Backfill only notice deliveries actually persisted by the existing monitor.
  for (const [notice, sentAt] of Object.entries(state.notices || {})) {
    const platform = notice.startsWith("weekly/")
      ? "system"
      : notice.split("/")[1];
    if (
      activity.some(
        (entry) =>
          entry.id === `legacy/${notice}` ||
          (entry.sentAt === sentAt &&
            entry.platform === platform &&
            entry.type === "notice"),
      )
    )
      continue;
    if (notice.startsWith("weekly/"))
      activity.push({
        id: `legacy/${notice}`,
        platform: "system",
        type: "notice",
        title: "Haftalık durum raporu gönderildi",
        sentAt,
      });
    else if (notice.startsWith("error/"))
      activity.push({
        id: `legacy/${notice}`,
        platform: notice.split("/")[1],
        type: "notice",
        title: "Bağlantı bildirimi gönderildi",
        sentAt,
      });
  }
  return {
    ...reportStatus(state),
    // Bağlantı geçmişi: kesinti başlangıç/bitişleri ve bugüne kadar gönderilmiş bağlantı uyarılarının zamanları.
    connectionLog: Array.isArray(state.connectionLog) ? state.connectionLog : [],
    loginLog: Array.isArray(state.loginLog) ? state.loginLog.map(({ at, site, mode, result }) => ({ at, site, mode, result })) : [],
    incidentMails: Object.entries(state.notices || {})
      .filter(([key]) => /^(?:incident|stale|error)\//.test(key))
      .map(([key, at]) => ({ kind: key.split("/")[0], site: key.split("/")[1], at }))
      .sort((a, b) => a.at - b.at),
    usage: usageStatus(state, Date.now(), storage),
    conflicts: scheduleConflicts(state, Date.now(), calendarGroups),
    catchups: catchUps(state),
    pdfChanges: pdfChanges(state),
    profile: { email: config.to },
    macProjectDirectory,
    liveEnabled,
    armed: Boolean(state.armed),
    checking,
    checkProgress: checking && checkProgress ? {
      startedAt: checkProgress.startedAt,
      full: Boolean(checkProgress.full),
      completed: checkProgress.completed,
      total: checkProgress.total,
      current: sites.some((site) => site.id === checkProgress.current) ? checkProgress.current : null,
    } : null,
    lastTick: state.lastTick || null,
    lastFullAt:
      state.lastFullAt ||
      Math.max(0, ...platforms.map((p) => p.lastSuccess || 0)) ||
      null,
    nextFullAt: state.nextFullAt || null,
    reminders: state.reminders !== false,
    calendar: calendarView(state),
    calendarProgram: nextCalendarProgram(calendarGroups),
    intervalMinutes: intervalMinutes(state),
    manualRequestedAt: state.manualRequestedAt || null,
    lastScheduledAt: state.lastScheduledAt || null,
    scheduledRuns: state.scheduledRuns || 0,
    pending: Object.keys(state.pending).length,
    archivedFiles: Object.keys(state.archive).length,
    platforms,
    sites,
    presets: Object.entries(PRESETS).map(([id, preset]) => ({
      id,
      name: preset.name,
      url: preset.base_url,
      type: preset.type,
      description: preset.description,
      added: state.sites.some((site) => site.preset === id || sameBase(site.base_url, preset.base_url)),
    })),
    tasks,
    exams: exams.slice(0, 1000),
    retakeChoices: retakeChoices(state),
    unreadExamPrograms: unreadExamPrograms(state),
    grades: grades.slice(0, 2000),
    materials: [
      ...materials
        .reduce((found, item) => {
          if (!item.url) return found;
          const key = item.opensSource
              ? item.id
              : `${item.platform}/${item.url}`,
            previous = found.get(key);
          if (!previous) found.set(key, item);
          else {
            // One URL may be both a course file and an assignment resource. Keep the working download and both labels.
            const preferred = item.download && !previous.download || item.archived && !previous.archived ? item : previous;
            const assignmentTitle = previous.assignmentTitle || item.assignmentTitle;
            found.set(key, { ...preferred, course: preferred.course || previous.course || item.course,
              ...(assignmentTitle ? { assignmentTitle } : {}) });
          }
          return found;
        }, new Map())
        .values(),
    ].slice(0, 2000),
    activity: activity
      .sort((a, b) => (b.sentAt || 0) - (a.sentAt || 0))
      .slice(0, 200),
  };
}

export async function panelAction(
  action,
  payload,
  state,
  store,
  storage,
  now = Date.now(),
) {
  if (action === "pause") {
    state.armed = false;
    state.manualRequestedAt = null;
    await storage.deleteAlarm();
  } else if (action === "resume" || action === "check") {
    if (!state.startedAt)
      throw new MonitorError("setup", "Önce ilk kurulum tamamlanmalı.");
    if (action === "check" && !state.armed)
      throw new MonitorError("paused", "Takip duraklatılmış.");
    state.armed = true;
    state.manualRequestedAt = now;
    // Duraklama sırasında önceki turda okunmuş bir siteye de yeni içerik eklenmiş olabilir.
    delete state.fullRound;
  } else if (action === "exam-selection") {
    const choice = retakeChoices(state, state.sites, now).find(entry => entry.key === payload.key);
    const available = new Set(choice?.items.map(item => item.code));
    if (!choice || !Array.isArray(payload.codes) || payload.codes.length > available.size ||
        !payload.codes.every(code => available.has(code))) throw new MonitorError("config", "Sınav seçimi geçersiz.");
    saveRetakeSelection(state, choice, payload.codes, now);
    for (const [id, change] of Object.entries(state.pending)) {
      if (change.noticeKey === `retake/${choice.key}`) delete state.pending[id];
    }
  } else if (action === "assignment-status") {
    const id = typeof payload.id === "string" ? payload.id : "";
    if (!id || ![true, false, null].includes(payload.done) || !assignmentIds(state).has(id))
      throw new MonitorError("config", "Ödev durumu geçersiz.");
    const marks = (state.assignmentStatus ||= {});
    if (payload.done === null) delete marks[id];
    else marks[id] = { done: payload.done, at: now };
    // Siteden tamamen silinmiş ödevlerin işaretleri kayıtta birikmesin.
    const known = assignmentIds(state, true);
    for (const key of Object.keys(marks)) if (!known.has(key)) delete marks[key];
    if (payload.done === true) dropDoneReminders(state);
  } else if (action === "settings") {
    const interval = payload.intervalMinutes !== undefined, reminders = payload.reminders !== undefined;
    if ((!interval && !reminders) || (interval && !CHECK_INTERVALS.includes(payload.intervalMinutes)) || (reminders && typeof payload.reminders !== "boolean"))
      throw new MonitorError("config", "Ayar geçersiz.");
    if (reminders) state.reminders = payload.reminders;
    if (interval) {
      state.intervalMinutes = payload.intervalMinutes;
      state.nextFullAt = Math.min(
        state.nextFullAt || Infinity,
        now + payload.intervalMinutes * 60000,
      );
    }
  } else throw new MonitorError("config", "İşlem geçersiz.");
  await store.save(state);
  if (action === "resume" || action === "check")
    await storage.setAlarm(now + 1000);
  return { ok: true };
}

/** Paneldeki ödev kimlikleri (dashboard'daki task.id ile aynı). `all` kaybolmuş kayıtları da sayar. */
export function assignmentIds(state, all = false) {
  const ids = new Set();
  for (const site of state.sites || []) if (!bulletinSite(site))
    for (const entry of Object.values(state.platforms[site.id]?.items || {}))
      if (entry.item?.kind === "assignment" && (all || !entry.missingSince)) ids.add(short(`${site.id}/${entry.item.id}`, 500));
  return ids;
}

/** Yapıldı işaretlenen ödevler için bekleyen son teslim hatırlatmaları gönderilmez. */
function dropDoneReminders(state) {
  for (const [id, change] of Object.entries(state.pending)) {
    const [, site, itemHash] = change.noticeKey?.match(/^reminder\/([^/]+)\/([^/]+)\//) || [];
    if (!site) continue;
    for (const entry of Object.values(state.platforms[site]?.items || {}))
      if (entry.item?.kind === "assignment" && hash(entry.item.id) === itemHash && isAssignmentDone(state, site, entry.item)) delete state.pending[id];
  }
}

/** Site kaydı işlemleri (ekle/düzenle, duraklat, sürdür, kaldır). Çağıran durumu kaydeder. */
export function siteAction(action, payload, state, config, now = Date.now()) {
  ensureSites(state, config, now);
  if (action === "save" || action === "pause" || action === "resume") {
    const site = action === "save"
      ? saveSite(state, payload, now, config)
      : setPaused(state, String(payload.id || ""), action === "pause", now);
    if (state.armed && !site.paused) {
      // İçeriği değişen ya da yeniden başlatılan site bir sonraki turu beklemesin.
      state.nextFullAt = now;
      if (state.fullRound) state.fullRound.done = state.fullRound.done.filter(id => id !== site.id);
    }
    return action === "save" ? { ok: true, site: site.id } : { ok: true };
  }
  if (action === "remove") {
    removeSite(state, String(payload.id || ""), now);
    return { ok: true };
  }
  throw new MonitorError("config", "İşlem geçersiz.");
}
