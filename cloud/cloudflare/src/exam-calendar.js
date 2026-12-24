import { load } from 'cheerio/slim';
import { extractText, getDocumentProxy } from 'unpdf';
import { SiteClient } from './http.js';
import { readBtbsPdf } from './btbs-pdf.js';
import { examType } from './academic.js';
import { queueNotice } from './core.js';

const ACADEMIC_INDEX = 'https://oidb.bartin.edu.tr/hizli-baglantilar/akademik-takvim.html';
const DEPARTMENT = 'https://btbs.bartin.edu.tr';
const HOSTS = new Set(['oidb.bartin.edu.tr', 'btbs.bartin.edu.tr', 'fen.bartin.edu.tr', 'ubys.bartin.edu.tr']);
const DAY = 86400000;
const months = 'ocak şubat mart nisan mayıs haziran temmuz ağustos eylül ekim kasım aralık'.split(' ');
const normalize = value => value.replace(/\s+/g, ' ').trim();
const fold = value => normalize(value.toLocaleLowerCase('tr')).normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

function istanbulDate(year, month, day, hours = 0, minutes = 0) {
  if (year < 2020 || year > 2100 || month < 1 || month > 12 || day < 1 || hours > 23 || minutes > 59) return null;
  const start = Date.UTC(year, month - 1, day);
  return new Date(start).getUTCDate() === day ? start + (hours - 3) * 3600000 + minutes * 60000 : null;
}

const periodId = (year, type, termIndex) => `bartin/${year}/${type}/${termIndex}`;

export function academicPeriods(text, url) {
  const labels = [['Ara Sinavlar (Vizeler)', 'Vize dönemi', 'vize'], ['Donem Sonu Sinavlari (Finaller)', 'Final dönemi', 'final']];
  const rows = fold(text);
  const year = rows.match(/(20\d{2})\s*[-–]\s*20\d{2}\s+ogretim yili/)?.[1];
  if (!year) return [];
  const monthPattern = months.map(fold).join('|');
  const range = new RegExp(`(\\d{1,2})(?:\\s+(${monthPattern}))?(?:\\s+(20\\d{2}))?\\s*[-–]\\s*(\\d{1,2})\\s+(${monthPattern})\\s+(20\\d{2})`, 'g');
  const events = [];
  for (const [label, title, id] of labels) {
    const start = rows.indexOf(label.toLowerCase());
    if (start < 0) return [];
    const pair = rows.slice(start + label.length).match(new RegExp(`^\\s*${range.source}\\s+${range.source}\\b`));
    const matches = pair ? [...pair[0].matchAll(range)] : [];
    if (matches.length !== 2) return [];
    for (const [i, [, from, startMonth, startYear, to, endMonth, endYear]] of matches.entries()) {
      const month = (name) => months.findIndex(value => fold(value) === name) + 1;
      const dueAt = istanbulDate(Number(startYear || endYear), month(startMonth || endMonth), Number(from));
      const end = istanbulDate(Number(endYear), month(endMonth), Number(to));
      if (!dueAt || !end || end < dueAt || end - dueAt > 21 * DAY) return [];
      events.push({ id: periodId(year, id, i), title: `${title} · ${i ? 'Bahar' : 'Güz'}`,
        kind: 'exam', dueAt, endAt: end + DAY, allDay: true, url, body: 'Üniversitenin ilan ettiği sınav dönemi.' });
    }
  }
  return events;
}

function links(html, page, accepts) {
  const $ = load(html);
  return $('main a[href], [role="main"] a[href]').toArray().flatMap(link => {
    try {
      const url = new URL($(link).attr('href'), page);
      if (url.protocol !== 'https:' || url.username || url.password || url.port || !accepts(url)) return [];
      return [{ title: normalize($(link).text()), url: url.origin + url.pathname }];
    } catch { return []; }
  });
}

export function departmentExams(html, url, title) {
  const $ = load(html);
  const events = [];
  const exam = examType(title);
  if (!exam) return events;
  let day;
  // Only explicit date headings and labelled schedule rows can provide an exact exam time.
  $('main h2, main h3, main h4, main h5, main time, main tr, main article, main div').each((_, el) => {
    const row = $(el);
    const parts = row.children().toArray().map(child => {
      const cell = $(child);
      // Each label and value can be sibling divs without whitespace between them.
      return cell.children('div').length ? cell.children('div').toArray().map(el => $(el).text()).join(' ') : cell.text();
    });
    const value = normalize(parts.length && row.is('div, tr') ? parts.join(' ') : row.text());
    const date = /^(\d{1,2})[./](\d{1,2})[./](20\d\d)\b/.exec(value);
    if (date && (!row.children().length || row.is('tr, h2, h3, h4, h5, time'))) day = date.slice(1, 4).map(Number);
    if (!day || row.is('h2, h3, h4, h5, time') || row.find('tr, article, .exam-row').length) return;
    if (row.is('div') && !/^Saat\s+[0-9]/iu.test(value)) return;
    const time = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*[-–]\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/.exec(value);
    const course = /\b([A-ZÇĞİÖŞÜ]{2,6}\d{3,4})\s+([^\n]+)/u.exec(value);
    if (!time || !course) return;
    const [d, m, y] = day;
    const dueAt = istanbulDate(y, m, d, +time[1], +time[2]);
    const endAt = istanbulDate(y, m, d, +time[3], +time[4]);
    if (!dueAt || !endAt || endAt <= dueAt) return;
    const room = normalize(value.match(/Derslik\s*:?\s*(.+)$/iu)?.[1] || '');
    if (!room || room.length > 90 || /^(?:[-–—]+|belirlenecek)$/iu.test(room)) return;
    const name = normalize(course[2].split(/Öğretim Elemanı|Derslik|\s+[01]?\d[:.][0-5]\d|Prof\.|Doç\.|Dr\./u)[0]);
    if (!name) return;
    events.push({ id: `bartin/department/${exam}/${course[1]}/${d}-${m}-${y}`, kind: 'exam', code: course[1], location: room, scheduleType: exam, title: `${exam} · ${course[1]} ${name}`, dueAt, endAt, url, body: 'Bölümün ilan ettiği sınav programı.' });
  });
  return events;
}

function hasBtbs(sites) {
  return sites.some(site => !site.paused && site.base_url && URL.canParse(site.base_url) && new URL(site.base_url).origin === DEPARTMENT);
}

function academicStart(now) {
  const local = new Date(now + 3 * 3600000);
  return local.getUTCFullYear() - (local.getUTCMonth() < 8 ? 1 : 0);
}

function programDetails(title) {
  const value = fold(title);
  const years = /(20\d{2})\s*[-–]\s*(20\d{2})/.exec(value);
  const term = /\bguz\b/.test(value) ? 'Güz' : /\bbahar\b/.test(value) ? 'Bahar' : null;
  const kind = examType(title);
  if (!years || !term || !['Final', 'Vize', 'Bütünleme'].includes(kind) || Number(years[2]) !== Number(years[1]) + 1 || !/program|takvim/.test(value) ||
      /mazeret|lisansustu|yuksek lisans|sonuc/.test(value)) return null;
  return { key: `${years[1]}/${term}/${kind}`, year: years[1], term, kind };
}

function ownExams(state, program) {
  const registered = state.platforms?.ubys?.examCourses || [];
  const schoolYear = Number(program.year);
  const years = program.term === 'Bahar' ? [schoolYear + 1, schoolYear] : [schoolYear];
  const latest = years.find(year => registered.some(course => course.semester === program.term && Number(course.year) === year));
  const courses = new Map(registered.filter(course => course.semester === program.term && Number(course.year) === latest)
    .map(course => [course.code.replace(/\s/g, '').toLocaleUpperCase('tr'), course.name]));
  if (program.blocked) return [];
  // Birleştirilmiş derslerde öğretim elemanı aynı duyuruda iki kodu birlikte yazabiliyor.
  // Yalnızca kayıtlı dersin kendi duyurusunu kabul et. Programda asıl kod varsa o öncelikli.
  const scheduled = new Set(program.items.map(item => item.code));
  const alternatives = new Map();
  for (const { item, missingSince } of Object.values(state.platforms?.ubys?.items || {})) {
    if (missingSince || item?.kind !== 'announcement' || !item.course) continue;
    const pair = /^([A-Z]{2,6}\d{3,4})\s*[-–/]\s*([A-Z]{2,6}\d{3,4})\b/.exec(item.title);
    if (!pair) continue;
    const [, a, b] = pair;
    const [registeredCode, other] = courses.has(a) ? [a, b] : [b, a];
    if (courses.get(registeredCode) !== item.course || scheduled.has(registeredCode) ||
        courses.has(other) || !scheduled.has(other)) continue;
    if (!alternatives.has(registeredCode)) alternatives.set(registeredCode, new Set());
    alternatives.get(registeredCode).add(other);
  }
  const aliases = new Map();
  for (const [code, candidates] of alternatives) {
    if (candidates.size !== 1) continue;
    const [alias] = candidates;
    aliases.set(alias, aliases.has(alias) ? null : code);
  }
  return program.items.flatMap(item => {
    const name = courses.get(item.code) || courses.get(aliases.get(item.code));
    return name ? [{ ...item, course: name, title: `${program.kind} · ${name}${program.draft ? ' (Taslak)' : ''}`, kind: 'exam', draft: Boolean(program.draft) }] : [];
  });
}

// Aggregate diagnostics only. Do not expose a calendar link or personal course list.
export function examProgramStatus(state) {
  return Object.values(state.examCalendar?.programs || {}).map(program => ({
    key: program.key, checkedAt: program.checkedAt, blocked: Boolean(program.blocked),
    draft: Boolean(program.draft), rows: program.items?.length || 0,
    matched: ownExams(state, program).length,
  }));
}

export function unreadExamPrograms(state, now = Date.now()) {
  if (!hasBtbs(state.sites || [])) return [];
  return Object.values(state.examCalendar?.programs || {}).flatMap(program =>
    program.blocked && now - program.checkedAt < 21 * DAY
      ? [{ key: program.key, url: program.url, term: program.term, kind: program.kind }] : []);
}

export function retakeChoices(state, sites = state.sites || [], now = Date.now()) {
  if (!hasBtbs(sites)) return [];
  return Object.values(state.examCalendar?.programs || {}).flatMap(program => {
    if (program.kind !== 'Bütünleme') return [];
    const items = ownExams(state, program).filter(item => item.dueAt > now);
    return items.length ? [{ key: program.key, term: program.term, url: program.url, items,
      selected: (state.retakeSelections?.[program.key] || []).filter(code => items.some(item => item.code === code)), answered: Object.hasOwn(state.retakeSelections || {}, program.key) }] : [];
  });
}

export function examCalendarGroups(state, sites = state.sites || []) {
  const active = sites.filter(s => !s.paused).map(s => {
    try { return new URL(s.base_url).hostname; } catch { return ''; }
  });
  const groups = [], replaced = new Set();
  if (active.includes('btbs.bartin.edu.tr')) {
    const items = Object.values(state.examCalendar?.programs || {}).flatMap(program => {
      const personal = ownExams(state, program);
      // İlan tek başına yeterli değil. ÜBYS ile eşleşen bir sınav varsa yalnız o yıl,
      // dönem ve sınav türünün genel tarihini panelden, abonelikten ve hatırlatmalardan çıkar.
      if (personal.length && ['Vize', 'Final'].includes(program.kind) && ['Güz', 'Bahar'].includes(program.term)) {
        replaced.add(periodId(program.year, program.kind.toLowerCase(), program.term === 'Güz' ? 0 : 1));
      }
      if (program.kind !== 'Bütünleme') return personal;
      const selected = new Set(state.retakeSelections?.[program.key]);
      return personal.filter(item => selected.has(item.code));
    });
    groups.push({ site: 'BTBS', siteId: 'bartin-department', items });
  }
  if (active.some(host => HOSTS.has(host))) {
    const items = (state.examCalendar?.annual?.items || []).filter(item => !replaced.has(item.id));
    groups.unshift({ site: 'Bartın Üniversitesi', siteId: 'bartin-calendar', items });
  }
  return groups;
}

const formatDay = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long' });
const formatHour = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateKey = ms => new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
const clockLabel = row => [row.dueAt, row.endAt].map(ms => formatHour.format(ms)).join('–');
const examSlot = item => ({ dueAt: item.dueAt, endAt: item.endAt, location: item.location });

function scheduleDifference(before, after) {
  const parts = [];
  if (dateKey(before.dueAt) !== dateKey(after.dueAt)) parts.push(`Gün ${formatDay.format(before.dueAt)} → ${formatDay.format(after.dueAt)}`);
  if (clockLabel(before) !== clockLabel(after)) parts.push(`Saat ${clockLabel(before)} → ${clockLabel(after)}`);
  if (before.location !== after.location) parts.push(`Derslik ${before.location} → ${after.location}`);
  return parts.join(' · ');
}

function queueScheduleRevisions(state, program, schedule, known, now, selected = null) {
  const prefix = `${selected ? 'retake-mail' : 'final-mail'}/${program.key}/changed/`;
  const confirmationKey = `final-mail/${program.key}/confirmed`;
  const pending = Object.values(state.pending).find(change => change.noticeKey?.startsWith(prefix) ||
    (!selected && change.noticeKey === confirmationKey));
  // A retry keeps the confirmation and any outstanding slot changes in one message.
  const confirming = !selected && program.draft === false && !state.notices[confirmationKey] &&
    (known.draft === true || pending?.noticeKey === confirmationKey);
  const rows = Object.fromEntries(schedule.map(item => [item.code, examSlot(item)]));
  const previous = { ...known.rows, ...pending?.finalBefore };
  const before = {}, after = {};
  const lines = [];
  const stillPending = Object.values(pending?.finalAfter || {}).filter(item =>
    !Object.hasOwn(rows, item.code) && (!selected || selected.has(item.code)));
  for (const item of [...stillPending, ...schedule]) {
    const old = previous[item.code];
    if (!old) continue;
    const slot = examSlot(item);
    const diff = scheduleDifference(old, slot);
    if (!diff) continue;
    before[item.code] = old;
    after[item.code] = { ...slot, code: item.code, course: item.course };
    lines.push(`• ${item.course}: ${diff}`);
  }
  known.rows = { ...known.rows, ...rows };
  if (!lines.length && !confirming) {
    if (pending && Object.keys(pending.finalBefore || {}).every(code =>
      Object.hasOwn(rows, code) || (selected && !selected.has(code)))) delete state.pending[pending.id];
    return;
  }
  if (confirming) {
    const publication = Object.values(state.pending).find(change => change.noticeKey === `final-mail/${program.key}/published`);
    if (publication) delete state.pending[publication.id];
  }
  const title = confirming ? 'Final programı kesinleşti' :
    selected ? 'Bütünleme programın güncellendi' : 'Final programın güncellendi';
  const panel = state.panelURL ? new URL('/#/teslimler', state.panelURL).href : program.url;
  const summary = lines.slice(0, 10);
  if (lines.length > 10) summary.push(`… ve ${lines.length - 10} ders daha`);
  if (confirming) summary.unshift(`${program.term} dönemi final programı kesinleşti.`);
  summary.push(`Takvim: ${panel}`);
  if (confirming && program.url && program.url !== panel) summary.push(`Bölüm duyurusu: ${program.url}`);
  const body = summary.join('\n');
  if (pending) {
    if (confirming) pending.noticeKey = confirmationKey;
    else if (pending.noticeKey === confirmationKey) pending.noticeKey = prefix + pending.id;
    Object.assign(pending.item, { title, body });
    Object.assign(pending, { finalBefore: before, finalAfter: after });
  } else {
    const key = confirming ? confirmationKey : prefix + (state.sequence + 1);
    queueNotice(state, key, 'system', title, body, now, { once: true });
    const notice = state.pending[`notice/${state.sequence}`];
    if (notice?.noticeKey === key) Object.assign(notice, { finalBefore: before, finalAfter: after });
  }
}

function selectedRetakes(state, program, selected, now) {
  return ownExams(state, program).filter(item => selected.has(item.code) && item.endAt >= now - DAY);
}

export function saveRetakeSelection(state, choice, codes, now) {
  const selected = new Set(codes);
  (state.retakeSelections ||= {})[choice.key] = [...selected];
  const tracked = state.examCalendar.retakeNotifications ||= {};
  const known = tracked[choice.key] ||= { rows: {} };
  known.rows = Object.fromEntries(Object.entries(known.rows).filter(([code]) => selected.has(code)));
  for (const item of choice.items) if (selected.has(item.code) && !known.rows[item.code]) {
    known.rows[item.code] = examSlot(item);
  }
  queueScheduleRevisions(state, choice, choice.items.filter(item => selected.has(item.code)), known, now, selected);
}

export function retakeDemoNotice() {
  const dueAt = Date.parse('2027-01-21T09:00:00+03:00');
  const before = { dueAt, endAt: dueAt + 3600000, location: '103' };
  const after = { ...before, dueAt: dueAt + 2 * 3600000, endAt: dueAt + 3 * 3600000, location: '106' };
  return {
    type: 'notice', noticeKey: 'retake-mail/demo',
    item: { title: 'DEMO · Bütünleme programın güncellendi',
      body: `Bu bir deneme maili. Saatler ve derslikler örnektir.\n\n• Örnek ders: ${scheduleDifference(before, after)}` },
  };
}

/** Match the program to the enrollment before comparing slots. Coalesce any revision that hasn't been sent yet. */
export function queueExamNotifications(state, now) {
  if (!hasBtbs(state.sites || [])) return;
  const year = academicStart(now);
  const calendar = state.examCalendar ||= {};
  const tracked = calendar.finalNotifications ||= {};
  const current = new Map();
  for (const program of Object.values(calendar.programs || {})) {
    if (program.kind === 'Final' && Number(program.year) === year) current.set(program.key, program);
  }
  const departmentIds = new Set(state.sites.filter(site => hasBtbs([site])).map(site => site.id));
  for (const [id, change] of Object.entries(state.pending)) {
    const item = change.item;
    if (!departmentIds.has(change.platform) || !['new', 'updated'].includes(change.type) ||
        item?.kind !== 'announcement' || !URL.canParse(item.url)) continue;
    const link = new URL(item.url);
    if (link.origin !== DEPARTMENT || !link.pathname.startsWith('/duyurular/')) continue;
    const details = programDetails(item.title);
    if (!details || Number(details.year) !== year) continue;
    if (details.kind === 'Bütünleme') {
      if (Object.hasOwn(state.retakeSelections || {}, details.key)) delete state.pending[id];
      continue;
    }
    if (details.kind !== 'Final') continue;
    if (!current.has(details.key)) current.set(details.key, { ...details, url: item.url, blocked: true, items: [] });
    delete state.pending[id];
  }

  for (const program of current.values()) {
    const draft = !program.blocked && program.items?.length ? program.draft : undefined;
    const schedule = ownExams(state, program).filter(item => item.endAt >= now - DAY);
    const rows = Object.fromEntries(schedule.map(item => [item.code, examSlot(item)]));
    const known = tracked[program.key];
    const panel = state.panelURL ? new URL('/#/teslimler', state.panelURL).href : program.url;
    if (!known) {
      queueNotice(state, `final-mail/${program.key}/published`, 'system', 'Final programı açıklandı',
        `${program.term} dönemi final programı yayımlandı.${program.draft ? ' Program taslaktır, tarihler ve derslikler değişebilir.' : ''}
Takvim: ${panel}
Bölüm duyurusu: ${program.url}`, now, { once: true });
      tracked[program.key] = { rows, draft };
      continue;
    }
    if (schedule.length || (typeof draft === 'boolean' && known.draft !== draft)) {
      queueScheduleRevisions(state, program, schedule, known, now);
    }
    if (typeof draft === 'boolean') known.draft = draft;
  }

  const retakes = calendar.retakeNotifications ||= {};
  for (const program of Object.values(calendar.programs || {})) {
    if (program.kind !== 'Bütünleme' || Number(program.year) !== year) continue;
    const codes = state.retakeSelections?.[program.key];
    if (!codes) continue;
    const selected = new Set(codes);
    const schedule = selectedRetakes(state, program, selected, now);
    const known = retakes[program.key] ||= { rows: Object.fromEntries(schedule.map(item => [item.code, examSlot(item)])) };
    queueScheduleRevisions(state, program, schedule, known, now, selected);
  }
  for (const key of Object.keys(retakes)) if (Number(key.split('/', 1)[0]) < year - 1) delete retakes[key];
  for (const key of Object.keys(tracked)) if (Number(key.split('/', 1)[0]) < year - 1) delete tracked[key];
}

export async function refreshExamCalendar(state, now, { fetcher, pause, deadline, budget, manual }) {
  const groups = examCalendarGroups(state);
  if (!groups.length) return;
  const calendar = state.examCalendar ||= {};
  const annualDue = !(calendar.annual?.next > now) || (manual && !calendar.annual?.items?.length);
  const programsDue = hasBtbs(state.sites || []) && (manual || !(calendar.programsNext > now));
  if (!annualDue && !programsDue) return;
  if (budget.limit - budget.used < 5 || Date.now() > deadline - 45000) return 'defer';
  const read = (url, binary = false) => new SiteClient({ base_url: new URL(url).origin }, {
    fetcher, pause, deadline, budget,
  }).request(url, { binary });
  const refresh = async (key, interval, scan) => {
    const previous = calendar[key];
    if (previous?.next > now && !(manual && key === "annual" && !previous.items?.length)) return;
    try {
      const items = await scan();
      if (items?.length) calendar[key] = { items, next: now + interval };
      else calendar[key] = { items: previous?.items || [], next: now + interval };
    } catch {
      calendar[key] = { items: previous?.items || [], next: now + 3600000 };
    }
  };
  await refresh('annual', DAY, async () => {
    const index = await read(ACADEMIC_INDEX);
    const pdf = links(index.text, index.url, u => u.hostname === 'cdn.bartin.edu.tr' && /^\/oidb\/.+\.pdf$/i.test(u.pathname))
      .find(link => /^20\d{2}\s*[-–]\s*20\d{2}.*akademik takvimi/.test(fold(link.title)));
    if (!pdf) throw new Error('Academic calendar link missing');
    const result = await read(pdf.url, true);
    if (result.bytes.length > 2_000_000) throw new Error('Calendar PDF too large');
    const doc = await getDocumentProxy(result.bytes, { useWasm: false, isEvalSupported: false, useWorkerFetch: false, verbosity: 0 });
    const items = doc.numPages <= 6 ? academicPeriods((await extractText(doc, { mergePages: true })).text, pdf.url) : [];
    await doc.cleanup();
    if (!items.length) throw new Error('Calendar dates missing');
    return items;
  });
  // The current archive is ordered by publication. Recent archived entries also stay visible after a month rollover.
  if (!programsDue) return;
  if (budget.limit - budget.used < 5 || Date.now() > deadline - 45000) return 'defer';
  const finalsNear = (calendar.annual?.items || []).some(item => item.id?.includes('/final/') &&
    item.endAt + 21 * DAY >= now && item.dueAt <= now + 45 * DAY);
  calendar.programsNext = now + (finalsNear ? 10 : 30) * 60000;
  try {
    const archive = await read(DEPARTMENT + '/duyuru-arsiv.html');
    const candidates = links(archive.text, archive.url, u => u.origin === DEPARTMENT && u.pathname.startsWith('/duyurular/'));
    for (const site of state.sites || []) {
      if (site.paused || !site.base_url || !URL.canParse(site.base_url) || new URL(site.base_url).origin !== DEPARTMENT) continue;
      const stored = Object.values(state.platforms[site.id]?.items || {}).filter(record => !record.missingSince && record.item?.kind === 'announcement');
      stored.sort((a, b) => {
        const date = record => {
          const [day, month, year] = (record.item.fields?.Tarih || '').split(/[./]/).map(Number);
          return Date.UTC(year, month - 1, day) || 0;
        };
        return date(b) - date(a);
      });
      candidates.push(...stored.map(({ item }) => item));
    }
    const programs = calendar.programs ||= {};
    const startYear = academicStart(now);
    const seen = new Set();
    for (const candidate of candidates) {
      const details = programDetails(candidate.title);
      if (!details || Number(details.year) !== startYear || seen.has(details.key)) continue;
      if (!URL.canParse(candidate.url)) continue;
      const url = new URL(candidate.url);
      if (url.origin !== DEPARTMENT || !url.pathname.startsWith('/duyurular/')) continue;
      seen.add(details.key);
      if (budget.limit - budget.used < 2 || Date.now() > deadline - 45000) break;
      const old = programs[details.key];
      if (old?.url === url.href && !old.blocked && old.items.every(item => item.endAt < now) && old.checkedAt + DAY > now) continue;
      // Never replace a good timetable with a failed fetch or an incomplete revision.
      if (!old?.items?.length) {
        programs[details.key] = { ...details, url: url.href, checkedAt: now, blocked: true, items: [] };
      }
      let page;
      try { page = await read(url.href); }
      catch { continue; } // A broken old link must not prevent checks of other programs.
      const draft = /\btaslak(?:tir)?\b/.test(fold(candidate.title + ' ' + load(page.text)('main').text()));
      let source = page.url, checksum;
      let rows = departmentExams(page.text, page.url, candidate.title);
      if (!rows.length) {
        const pdfs = links(page.text, page.url, u => u.hostname === 'cdn.bartin.edu.tr' && /^\/btbs\/.+\.pdf$/i.test(u.pathname));
        const pdf = pdfs.find(link => examType(link.title + ' ' + link.url) === details.kind) || (pdfs.length === 1 ? pdfs[0] : null);
        if (!pdf) continue;
        const response = await read(pdf.url, true);
        if (response.bytes.length > 2_000_000) continue;
        source = pdf.url;
        checksum = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', response.bytes))));
        if (old?.checksum === checksum && old.url === url.href && !old.blocked && old.draft === draft) {
          old.checkedAt = now;
          continue;
        }
        const doc = await getDocumentProxy(response.bytes, { useWasm: false, isEvalSupported: false, useWorkerFetch: false, verbosity: 0 });
        try {
          rows = (await readBtbsPdf(doc)).map(({ code, date: [d, m, y], time: [h, min, h2, min2], room }) => ({
            code, dueAt: istanbulDate(y, m, d, h, min), endAt: istanbulDate(y, m, d, h2, min2), location: room,
          }));
        } finally { await doc.cleanup(); }
      }
      const unique = new Map(), ambiguous = new Set();
      for (const { code, dueAt, endAt, location } of rows) {
        if (!dueAt || !endAt || endAt <= dueAt || endAt - dueAt > 8 * 3600000 || academicStart(dueAt) !== startYear) continue;
        const item = { id: `bartin/department/${details.key}/${code}`, code, dueAt, endAt,
          location, fields: { 'Ders kodu': code, Derslik: location }, url: source };
        const prior = unique.get(code);
        if (prior && scheduleDifference(prior, item)) ambiguous.add(code);
        unique.set(code, item);
      }
      for (const code of ambiguous) unique.delete(code);
      if (old && ownExams(state, old).some(item => !unique.has(item.code))) continue;
      if (unique.size) {
        // Older installations only tracked slots. Preserve the draft on the first refresh after upgrade.
        const known = calendar.finalNotifications?.[details.key];
        if (known && known.draft === undefined && old?.draft === true && !old.blocked && old.items?.length) known.draft = true;
        programs[details.key] = { ...details, url: url.href, checkedAt: now, checksum, draft, items: [...unique.values()] };
      }
    }
    for (const [key, program] of Object.entries(programs)) if (Number(program.year) < startYear - 1) delete programs[key];
  } catch {
    // The next scheduled read retries without erasing a successfully imported program.
  }
}
