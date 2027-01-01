import { daysUntil } from "../dates.js";
import { bucketOf, search, urgency } from "./format.js";

function dateKey(value) {
  const parts = /^(\d{1,2})[./](\d{1,2})[./](\d{4})(.*)$/.exec(value || "");
  return parts ? `${parts[3]}-${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}${parts[4]}` : value || "";
}

// İki kaynaktan görünen sınav duyurularını id ile birleştir. Yayın tarihi,
// dosya veya ödev kelimesi tek başına bir duyuruyu teslim kaydına dönüştürmez.
export function combinedRecords(sites = [], tasks = []) {
  const notices = new Map(), stories = new Map(), grouped = new Set();
  for (const site of sites) {
    for (const item of site.announcements || []) {
      const id = `${site.id}/${item.id}`.slice(0, 500);
      const first = stories.get(item.story);
      if (first) {
        grouped.add(id);
        first.siteName += " · " + site.name;
        if (item.url && item.url !== first.url && !first.links?.some(link => link.url === item.url)) {
          first.links = [...(first.links || []), { title: site.name, url: item.url }];
        }
        continue;
      }
      const notice = { ...item, id, kind: "announcement", platform: site.id, siteName: site.name };
      notices.set(id, notice);
      if (item.story) stories.set(item.story, notice);
    }
  }
  const deadlines = [];
  for (const task of tasks) {
    if (deadlineKind(task) !== "announcement") deadlines.push(task);
    else if (!notices.has(task.id) && !grouped.has(task.id)) notices.set(task.id, task);
  }
  return [...[...notices.values()].sort((a, b) => dateKey(b.date).localeCompare(dateKey(a.date))), ...deadlines];
}

// Sınav programını bildiren duyuru da exams içinde gelir. Sınav sayısına ekleme.
export function deadlineKind(task) {
  if (task.kind === "assignment") return "assignment";
  return ["quiz", "exam", "event"].includes(task.kind) ? "exam" : "announcement";
}

const assignmentStatus = task => task.done === true ? "done" : task.done === false ? "open" : "unmarked";

export function deadlineView(tasks, { platform = "all", query = "", kind = "all", status = "all" } = {}) {
  const terms = [...new Set(search(query).trim().split(/\s+/).filter(Boolean))];
  const exact = [], near = [];
  for (const task of tasks) {
    if (platform !== "all" && platform !== task.platform) continue;
    if (!terms.length) {
      exact.push(task);
      continue;
    }
    const value = search([
      task.title, task.course, task.siteName, task.body, task.deadline, ...(task.links || []).map(link => [link.title, link.type].join(" ")),
      ...(task.files || []).map(file => file.title), ...Object.values(task.fields || {}),
    ].join(" "));
    const hits = terms.filter(term => value.includes(term)).length;
    if (hits === terms.length) exact.push(task);
    else if (terms.length >= 2 && hits === terms.length - 1) near.push(task);
  }

  // Her sekmenin sayısı o sekmeye geçince görülecek sonuçla eşleşsin.
  const counts = {};
  let filtered = [], partial = false;
  for (const tab of ["all", "assignment", "exam", "announcement"]) {
    const accepts = task => tab === "all" || (deadlineKind(task) === tab &&
      (tab !== "assignment" || status === "all" || assignmentStatus(task) === status));
    const matches = exact.filter(accepts);
    const items = matches.length ? matches : near.filter(accepts);
    counts[tab] = items.length;
    if (tab === kind) {
      filtered = items;
      partial = !matches.length && items.length > 0;
    }
  }
  return { counts, filtered, partial };
}

// Bir sınav döneminin bitişi ilk hariç gündür. Başladığı gün geçmişe taşıma.
function inProgress(task, now) {
  return task.dueAt && task.dueAt <= now && (task.endAt > now ||
    (task.allDay && !task.endAt && daysUntil(task.dueAt, now) === 0));
}

export const deadlineBucket = (task, now) =>
  inProgress(task, now) ? "today" : bucketOf(task.dueAt, now);

export const deadlineUrgency = (task, now) => inProgress(task, now)
  ? { tone: "accent", label: "Devam ediyor", past: false, ongoing: true, days: 0 }
  : urgency(task.dueAt, now);
