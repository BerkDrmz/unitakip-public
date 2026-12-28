import test from "node:test";
import assert from "node:assert/strict";
import { latestAnnouncements, latestNotifications } from "../ui/src/lib/today.js";

test("Bugün · yalnızca son beş duyuruyu, yinelenen sınav kaydı olmadan ve ekleriyle gösterir", () => {
  const files = [{ title: "Program", download: "/dosya/1" }];
  const links = [{ title: "Form", url: "https://example.org/form" }];
  const sites = [
    { id: "a", announcements: [
      { id: "1", date: "2.01.2027", category: "exam", files, links },
      { id: "2", date: "31.12.2026" },
      { id: "3", date: "29/12/2026" },
    ] },
    { id: "b", announcements: [
      { id: "1", date: "01/01/2027" },
      { id: "2", date: "30.12.2026" },
      { id: "3", date: "28.12.2026" },
    ] },
  ];
  const tasks = [
    { id: "a/1", kind: "announcement" },
    ...["exam", "quiz", "assignment", "event"].map(kind => ({ kind, id: kind, date: "03.01.2027" })),
  ];
  const items = latestAnnouncements(sites, tasks);
  assert.deepEqual(items.map(item => item.id), ["a/1", "b/1", "a/2", "b/2", "a/3"]);
  assert.deepEqual(items[0].files, files);
  assert.deepEqual(items[0].links, links);
  assert.deepEqual(latestAnnouncements([], tasks.slice(1)), []);
});

test("Bugün · son beş bildirimi gönderim sırasıyla gösterir ve kaynak sırasını korur", () => {
  const activity = Object.freeze([3, 6, 1, 2, 4, 5].map(sentAt => ({ sentAt })));
  assert.deepEqual(latestNotifications(activity).map(item => item.sentAt), [6, 5, 4, 3, 2]);
  assert.deepEqual(latestNotifications(), []);
  assert.deepEqual(latestAnnouncements(), []);
});
