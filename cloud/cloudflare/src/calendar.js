// Takvim aboneliği (.ics): ödev, quiz ve sınav son tarihleri Google/Apple Takvim'e abone olunarak eklenir.
//
// Güvenlik: bağlantı 256 bit rastgele bir değer ve onun HMAC imzasını taşır. İmza Worker'da, kayıtlı değerle eşleşme
// Durable Object'te denetlenir; panelden yenilenen ya da kapatılan bağlantı hemen geçersiz olur. Akış yalnızca
// başlık, ders, site adı, tarih ve sitenin kendi https bağlantısını içerir; şifre, çerez veya e-posta adresi içermez.
import { deadlines } from './health.js';
import { hash } from './hash.js';
import { examType } from './academic.js';

export const CALENDAR_PATH = /^\/calendar\/([A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43})(?:\.(dates|study))?\.ics$/;
const encoder = new TextEncoder();
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const DAY = 86400000;

async function signingKey(secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('Missing signing key');
  const derived = await crypto.subtle.digest('SHA-256', encoder.encode(`unitakip/calendar/signing/v1/${secret}`));
  return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function issueCalendarToken(secret) {
  const nonce = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(`calendar/${nonce}`)));
  return `${nonce}.${base64url(signature)}`;
}

export async function verifyCalendarToken(token, secret) {
  const match = /^([A-Za-z0-9_-]{43})\.([A-Za-z0-9_-]{43})$/.exec(token || '');
  if (!match) return false;
  try {
    const signature = Uint8Array.from(atob(match[2].replaceAll('-', '+').replaceAll('_', '/') + '='), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify('HMAC', await signingKey(secret), signature, encoder.encode(`calendar/${match[1]}`));
  } catch { return false; }
}

/** Kayıtlı bağlantıyla sabit sürede karşılaştırma. */
export function matchesCalendarToken(token, stored) {
  if (typeof token !== 'string' || typeof stored !== 'string' || token.length !== stored.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ stored.charCodeAt(i);
  return diff === 0;
}

const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const escapeText = (value) => String(value ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** RFC 5545: satırlar 75 baytı geçmez; devam satırı tek boşlukla başlar. Çok baytlı karakter bölünmez. */
function fold(line) {
  const out = []; let current = '', size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > (out.length ? 74 : 75)) { out.push(current); current = ''; size = 0; }
    current += char; size += bytes;
  }
  out.push(current);
  return out.join('\r\n ');
}
const safeLink = (value) => {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
};
const LABELS = { assignment: 'Ödev', quiz: 'Quiz', exam: 'Sınav', event: 'Etkinlik' };

/** Çalışma şeridi sınavdan bu kadar gün önce başlar. */
export const STUDY_LEAD_DAYS = 14;
const dateFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'long', weekday: 'long' });
const timeFmt = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });

// Aynı programın derslerini iki şeritte de aynı sırayla göster. deadlines() tarih sırasını korur.
function departmentPrograms(due) {
  const groups = new Map();
  for (const { siteId, item } of due) {
    if (siteId !== 'bartin-department' || item.kind !== 'exam' || item.allDay) continue;
    const id = item.id.includes('/') ? item.id.slice(0, item.id.lastIndexOf('/')) : examType(item.title);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(item);
  }
  return Array.from(groups, ([id, group]) => {
    const first = group[0], last = group.at(-1);
    const type = examType(first.title);
    const suffix = ` · ${group.length} ders${first.draft ? ' (Taslak)' : ''}`;
    return { id, kind: 'exam', type, dueAt: first.dueAt, lastDay: last.dueAt, draft: first.draft,
      title: type + suffix, period: type + ' dönemi' + suffix, group };
  });
}

function programSchedule(group) {
  const schedule = [];
  let previousDay;
  for (const exam of group) {
    const day = dateFmt.format(exam.dueAt);
    if (day !== previousDay) schedule.push((previousDay ? '\n' : '') + day);
    previousDay = day;
    const end = exam.endAt ? '–' + timeFmt.format(exam.endAt) : '';
    const room = exam.location ? ' · Derslik ' + exam.location : '';
    schedule.push(timeFmt.format(exam.dueAt) + end + ' · ' + exam.course + room);
  }
  return schedule;
}

const dayStamp = ms => stamp(ms + 3 * 3600000).slice(0, 8);

// Yalnızca eşleşen kişisel programı özetle. Genel dönem tarihini kişisel sınav gibi gösterme.
export function nextCalendarProgram(groups, now = Date.now()) {
  const items = groups.find(group => group.siteId === 'bartin-department')?.items;
  if (!items?.length) return null;
  const today = dayStamp(now);
  const due = items.filter(item => item.dueAt >= now - 30 * DAY && item.dueAt < now + 365 * DAY)
    .sort((a, b) => a.dueAt - b.dueAt).map(item => ({ siteId: 'bartin-department', item }));
  const program = departmentPrograms(due).find(p => dayStamp(p.lastDay) >= today);
  if (!program) return null;
  const upcoming = dayStamp(program.dueAt) > today;
  return { title: program.title, first: program.dueAt, last: program.lastDay,
    studyStart: upcoming ? program.dueAt - STUDY_LEAD_DAYS * DAY : null,
    studyEnd: upcoming ? program.dueAt - DAY : null };
}

function periodEvent(program, now) {
  // iCalendar'da tam günlük etkinliğin bitiş tarihi hariçtir.
  return ['BEGIN:VEVENT', `UID:${hash('period/' + program.id).slice(0, 32)}@unitakip`, `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${dayStamp(program.dueAt)}`, `DTEND;VALUE=DATE:${dayStamp(program.lastDay + DAY)}`,
    ...(program.draft ? ['STATUS:TENTATIVE'] : []), `SUMMARY:${escapeText(program.period)}`,
    `DESCRIPTION:${escapeText(program.schedule.join('\n'))}`, 'CATEGORIES:Sınav dönemi',
    'COLOR:orange', 'TRANSP:TRANSPARENT', 'END:VEVENT'];
}

/**
 * Çalışma etkinliği sınavdan iki hafta önce başlar ve sınav gününe kadar görünür.
 * Takvim hatırlatması ilk günün 09.00 saatindedir.
 */
function studyEvents(due, now) {
  const exams = due.filter(({ item }) => item.kind === 'exam' && Number.isFinite(item.dueAt));
  const exact = exams.filter(({ item }) => !item.allDay);
  const today = dayStamp(now), out = [];
  for (const { site, siteId, item } of exams) {
    if (item.allDay && exact.some(({ item: other }) => other.dueAt >= item.dueAt && other.dueAt < (item.endAt || item.dueAt + DAY))) continue;
    const end = dayStamp(item.dueAt);
    if (end <= today) continue;
    const start = dayStamp(item.dueAt - STUDY_LEAD_DAYS * DAY);
    const when = item.allDay ? `${dateFmt.format(item.dueAt)} başlıyor` : `${dateFmt.format(item.dueAt)} · ${timeFmt.format(item.dueAt)}`;
    const name = item.title || 'Sınav';
    const description = item.schedule ? item.schedule.join('\n') :
      [`${name}${item.course && !item.allDay ? ` (${item.course})` : ''}: ${when}. ${STUDY_LEAD_DAYS / 7} hafta kaldı; bugün bir çalışma planı çıkar.`, site].filter(Boolean).join('\n');
    out.push('BEGIN:VEVENT', `UID:${hash(`study/${siteId}/${item.id}`).slice(0, 32)}@unitakip`, `DTSTAMP:${stamp(now)}`,
      `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${escapeText(`Çalışmaya başla · ${name}`)}`,
      `DESCRIPTION:${escapeText(description)}`,
      'CATEGORIES:Çalışma', 'COLOR:blue', 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT9H', `DESCRIPTION:${escapeText(`Çalışmaya başla · ${name}`)}`, 'END:VALARM', 'END:VEVENT');
  }
  return out;
}

/** Son 30 gün ve önümüzdeki 365 gündeki son tarihler. Teslim tarihli kayıtlar son tarihte biten 30 dakikalık blok olur. */
export function buildCalendar(state, now = Date.now(), view = 'all') {
  const study = view === 'study', dates = view === 'dates';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UniTakip//Son tarihler//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${study ? 'UniTakip · Çalışma' : dates ? 'UniTakip · Sınav ve teslim' : 'UniTakip'}`,
    ...(study || dates ? [`X-APPLE-CALENDAR-COLOR:${study ? '#007AFF' : '#FF9500'}`] : []),
    study ? 'X-WR-CALDESC:Sınav öncesi çalışma dönemleri' : 'X-WR-CALDESC:Takip edilen sitelerdeki ödev\\, quiz ve sınav tarihleri', 'X-WR-TIMEZONE:Europe/Istanbul',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  const due = deadlines(state, state.sites || [], now - 30 * DAY, now + 365 * DAY);
  for (const { site, siteId, item } of study ? [] : due) {
    // Kişisel finaller aşağıda tek şeritte listelenir. Panel ve e-posta her dersi ayrı izler.
    if (siteId === 'bartin-department' && item.kind === 'exam' && !item.allDay && examType(item.title) === 'Final') continue;
    const label = LABELS[item.kind] || 'Son tarih';
    const deadline = item.kind === 'assignment' || item.kind === 'quiz';
    const start = deadline ? item.dueAt - 30 * 60000 : item.dueAt, end = deadline ? item.dueAt : item.dueAt + 60 * 60000;
    const link = safeLink(item.url);
    const summary = dates && siteId === 'bartin-department' && item.course
      ? `${item.course} · ${examType(item.title)}${item.draft ? ' (Taslak)' : ''}`
      : `${deadline ? 'Son teslim' : label} · ${item.title || label}`;
    const times = item.allDay
      ? [`DTSTART;VALUE=DATE:${dayStamp(start)}`, `DTEND;VALUE=DATE:${dayStamp(item.endAt)}`]
      : [`DTSTART:${stamp(start)}`, `DTEND:${stamp(item.endAt || end)}`];
    lines.push('BEGIN:VEVENT', `UID:${hash(`${siteId}/${item.id}`).slice(0, 32)}@unitakip`, `DTSTAMP:${stamp(now)}`,
      ...times, ...(item.draft ? ['STATUS:TENTATIVE'] : []), `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText([`${label} · ${site}${item.course ? ` · ${item.course}` : ''}`, link].filter(Boolean).join('\n'))}`,
      ...(link ? [`URL:${link}`] : []), ...(item.location ? [`LOCATION:${escapeText(item.location)}`] : []), `CATEGORIES:${escapeText(label)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  const programs = departmentPrograms(due).map(program => ({ ...program, schedule: programSchedule(program.group) }));
  if (!study) for (const program of programs) {
    if (program.type === 'Final') lines.push(...periodEvent(program, now));
  }
  if (!dates) {
    const studyDue = due.filter(({ siteId }) => siteId !== 'bartin-department');
    for (const item of programs) studyDue.push({ site: 'BTBS', siteId: 'bartin-department', item });
    lines.push(...studyEvents(studyDue, now));
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
