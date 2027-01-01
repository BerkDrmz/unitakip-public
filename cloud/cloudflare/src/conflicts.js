import { queueNotice } from './core.js';
import { deadlines, isAssignmentDone } from './health.js';
import { hash } from './hash.js';

const MINUTE = 60000, WEEK = 7 * 86400000, NEAR = 30 * MINUTE;
const PREFIX = 'conflicts/';
const label = { exam: 'Sınav', class: 'Ders', assignment: 'Teslim', quiz: 'Quiz kapanışı' };
const fold = value => String(value || '').toLocaleLowerCase('tr').normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').trim();

function slot(item) {
  const { kind, dueAt } = item;
  if (!Object.hasOwn(label, kind) || !Number.isFinite(dueAt) || item.allDay || item.dueFromText ||
      item.done || item.cancelled || item.dismissed || !item.title) return;
  const deadline = kind === 'assignment' || kind === 'quiz'; // Moodle reports timeclose, not the start of the quiz.
  const duration = item.endAt - dueAt;
  if (!deadline && item.endAt != null && !(duration > 0 && duration <= 12 * 3600000)) return;
  const name = [item.course, item.title].filter(Boolean).map(s => String(s).trim());
  if (name.length === 2 && fold(name[1]).includes(fold(name[0]))) name.shift();
  const title = name.join(' · ').slice(0, 160);
  // The same personal exam can be present on both ÜBYS and the department timetable.
  const exam = kind === 'exam' && fold(item.course || item.title)
    .replace(/\b(?:taslak|final|vize|butunleme|mazeret|ara|sinavi?|exam|midterm)\b/g, '').replace(/\s+/g, ' ').trim();
  const key = JSON.stringify([kind, dueAt, exam || fold(title) || item.id]);
  return { key, deadline, info: { title, label: label[kind], dueAt, ...(!deadline && duration > 0 ? { endAt: item.endAt } : {}) } };
}

function findPairs(state, now, rows) {
  const slots = new Map();
  function add(item) {
    if (!(item.dueAt > now && item.dueAt <= now + WEEK)) return;
    const entry = slot(item);
    if (entry && (!slots.has(entry.key) || entry.info.endAt > (slots.get(entry.key).info.endAt || 0))) slots.set(entry.key, entry);
  }
  for (const { item, siteId } of rows) if (!isAssignmentDone(state, siteId, item)) add(item);
  for (const site of state.sites || []) if (!site.paused) {
    for (const lesson of state.platforms[site.id]?.classSlots || []) add({ ...lesson, kind: 'class' });
  }
  const sorted = [...slots.values()].sort((a, b) => a.info.dueAt - b.info.dueAt || a.key.localeCompare(b.key));
  const conflicts = [], nearby = [];
  // Keep only still-active sessions and the last 30 minutes of deadlines. Cap both
  // the dashboard payload and the mail digest even when a whole course closes at once.
  let active = [];
  for (const current of sorted) {
    const start = current.info.dueAt;
    active = active.filter(({ info, deadline }) => deadline ? info.dueAt + NEAR >= start : info.endAt > start || info.dueAt === start);
    for (const previous of active) {
      const a = previous.info, b = current.info;
      const bothDue = previous.deadline && current.deadline;
      const close = bothDue && a.dueAt !== start;
      if (close && nearby.length >= 6) continue;
      if (!bothDue && previous.deadline && a.dueAt !== start) continue;
      const reason = close ? 'Teslim saatleri yakın' : bothDue ? 'Teslim saatleri aynı'
        : previous.deadline || current.deadline ? 'Teslim saati çakışıyor' : 'Saatler çakışıyor';
      const id = hash([previous.key, current.key]).slice(0, 20);
      (close ? nearby : conflicts).push({ id, reason, close, a, b });
      if (conflicts.length === 12) return conflicts;
    }
    active.push(current);
  }
  return [...conflicts, ...nearby].slice(0, 12);
}

/** Personal dated items only. The general academic calendar never represents attendance. */
export function scheduleConflicts(state, now = Date.now(), calendarGroups) {
  return findPairs(state, now, deadlines(state, state.sites || [], now + 1, now + WEEK + 1, calendarGroups));
}

const when = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const clock = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit' });
const line = item => `${when.format(item.dueAt)}${item.endAt ? '–' + clock.format(item.endAt) : ''} · ${item.label} · ${item.title}`;

/** Share the reminder scan. Near misses are panel-only. One outbox entry keeps the
 * original retry delay and contains only pairs not previously delivered. */
export function queueConflictWarnings(state, now = Date.now(), windowItems) {
  const delivered = new Set();
  for (const [key, sentAt] of Object.entries(state.notices)) if (key.startsWith(PREFIX)) {
    if (now - sentAt > 2 * WEEK) delete state.notices[key];
    else for (const id of key.slice(PREFIX.length).split('.')) delivered.add(id);
  }
  const pending = Object.values(state.pending).find(change => change.noticeKey?.startsWith(PREFIX));
  const current = state.reminders === false ? [] : windowItems ? findPairs(state, now, windowItems) : scheduleConflicts(state, now);
  const fresh = current.filter(pair => !pair.close && !delivered.has(pair.id));
  if (!fresh.length) {
    if (pending) delete state.pending[pending.id];
    return 0;
  }
  const key = PREFIX + fresh.map(pair => pair.id).join('.');
  const title = fresh.length === 1 ? `Çakışma uyarısı · ${when.format(fresh[0].b.dueAt)}` : `Takviminde ${fresh.length} yeni çakışma var`;
  const body = fresh.map(({ reason, a, b }) => [reason, line(a), line(b)].join('\n')).join('\n\n');
  if (pending) {
    pending.noticeKey = key;
    Object.assign(pending.item, { title, body });
    return 0;
  }
  queueNotice(state, key, 'system', title, body, now, { once: true });
  return 1;
}
