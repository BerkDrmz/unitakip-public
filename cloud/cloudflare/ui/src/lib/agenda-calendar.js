import { calendarDay } from "../dates.js";

const DAY = 86400000;

// Yerel saat dilimine bağlı Date işlemlerinden kaçın. Bu değer yalnızca tarihi
// biçimlendirmek içindir. Saatleri her zaman asıl kayıttan gösteririz.
export const dateForDay = (key) => new Date(key * DAY);
const mondayIndex = (key) => (dateForDay(key).getUTCDay() + 6) % 7;

export function monthStart(key, offset = 0) {
  const date = dateForDay(key);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1) / DAY;
}

export function moveMonth(key, offset) {
  const day = dateForDay(key).getUTCDate();
  return Math.min(monthStart(key, offset) + day - 1, monthStart(key, offset + 1) - 1);
}

export function monthWindow(key) {
  const first = monthStart(key);
  const start = first - mondayIndex(first);
  const end = monthStart(key, 1);
  return { first, start, end, length: Math.ceil((end - start) / 7) * 7 };
}

export function keyboardDay(key, command) {
  switch (command) {
    case "ArrowLeft": return key - 1;
    case "ArrowRight": return key + 1;
    case "ArrowUp": return key - 7;
    case "ArrowDown": return key + 7;
    case "Home": return key - mondayIndex(key);
    case "End": return key + 6 - mondayIndex(key);
    case "PageUp": return moveMonth(key, -1);
    case "PageDown": return moveMonth(key, 1);
    default: return null;
  }
}

export function agendaEntries(tasks) {
  const entries = [];
  for (const task of tasks) {
    if (!Number.isFinite(task.dueAt) || !Number.isFinite(new Date(task.dueAt).getTime())) continue;
    const first = calendarDay(task.dueAt);
    // Tam günlük sınav döneminde endAt, etkinlikten sonraki ilk günün başlangıcıdır.
    const last = task.allDay && task.endAt > task.dueAt && Number.isFinite(new Date(task.endAt).getTime())
      ? calendarDay(task.endAt - 1)
      : first;
    entries.push({ task, first, last });
  }
  return entries.sort((a, b) => a.task.dueAt - b.task.dueAt);
}

// Yalnızca görünür günleri üret. Çok uzun dönemler bile en fazla bir ekran yer kaplar.
export function agendaDays(entries, start, length) {
  const days = Array.from({ length }, (_, index) => ({ key: start + index, items: [] }));
  for (const { task, first, last } of entries) {
    if (first >= start + length) break;
    for (let key = Math.max(start, first); key <= last && key < start + length; key++) {
      days[key - start].items.push(task);
    }
  }
  return days;
}

// Birkaç güne yayılan sınav dönemi görünür aralığa taşarsa grafikte bir kez say.
export function waveTasks(entries, start, length) {
  return entries
    .filter(({ task, first, last }) => !task.done && first < start + length && last >= start)
    .map(({ task }) => task);
}

export function firstAgendaDay(entries, now) {
  const today = calendarDay(now);
  const upcoming = entries.find(({ task, last }) =>
    task.done !== true && (task.dueAt >= now || (task.allDay && last >= today)));
  return upcoming && upcoming.first < today + 14 ? Math.max(today, upcoming.first) : today;
}
