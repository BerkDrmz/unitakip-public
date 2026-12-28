import assert from "node:assert/strict";
import test from "node:test";
import { combinedRecords, deadlineBucket, deadlineUrgency, deadlineView } from "../ui/src/lib/deadlines.js";

const tasks = [
  { id: "a", platform: "classroom", kind: "assignment", title: "Ağlar", done: true, files: [{ title: "Grup.pdf" }] },
  { id: "b", platform: "classroom", kind: "assignment", title: "Proje", done: false, body: "Ağlar" },
  { id: "c", platform: "sanal", kind: "assignment", title: "Rapor", course: "Görsel Programlama" },
  { id: "d", platform: "sanal", kind: "quiz", title: "Kısa sınav", links: [{ title: "Ağlar" }] },
  { id: "e", platform: "ubys", kind: "exam", title: "Final", fields: { salon: "B-204" } },
  { id: "f", platform: "ubys", kind: "announcement", title: "Final programı" },
];
const ids = filters => deadlineView(tasks, filters).filtered.map(task => task.id);

test("Duyuru ekleri ve son tarih aranır, aynı duyuru iki kez sayılmaz ve gerçek ödev ile sınav ayrı kalır", () => {
  const sites = [{ id: "ubys", name: "ÜBYS", announcements: [
    { id: "program", date: "29.12.2026", title: "Final programı", category: "exam" },
    { id: "rapor", date: "3.1.2027", title: "Grup ödevi", deadline: "06.01.2027 16:30", links: [{ type: "Excel" }] },
  ] }];
  const rows = combinedRecords(sites, [
    { id: "ubys/program", kind: "announcement" }, { id: "ubys/1", kind: "assignment", title: "Grup ödevi" }, tasks[4],
  ]);
  assert.deepEqual(deadlineView(rows).counts, { all: 4, assignment: 1, exam: 1, announcement: 2 });
  assert.deepEqual(deadlineView(rows, { kind: "announcement" }).filtered.map(t => t.id), ["ubys/rapor", "ubys/program"]);
  assert.deepEqual(deadlineView(rows, { query: "ÜBYS Excel 16:30" }).filtered.map(t => t.id), ["ubys/rapor"]);
  assert.deepEqual(deadlineView(rows, { kind: "assignment" }).filtered.map(t => t.id), ["ubys/1"]);
});

test("Sınav programı duyurusu sınav sayılmaz, kısa sınav ve final birlikte listelenir", () => {
  assert.deepEqual(deadlineView(tasks).counts, { all: 6, assignment: 3, exam: 2, announcement: 1 });
  assert.deepEqual(ids({ kind: "exam" }), ["d", "e"]);
  assert.deepEqual(ids({ kind: "announcement" }), ["f"]);
  assert.deepEqual(deadlineView(tasks, { platform: "ubys" }).counts, { all: 2, assignment: 0, exam: 1, announcement: 1 });
});

test("Ödev durumları ayrıdır, Sınav ve Tümü sekmelerini kısıtlamaz", () => {
  for (const [status, id] of [["done", "a"], ["open", "b"], ["unmarked", "c"]]) {
    assert.deepEqual(ids({ status, kind: "assignment" }), [id]);
    assert.deepEqual(ids({ status, kind: "exam" }), ["d", "e"]);
    assert.equal(ids({ status }).length, tasks.length);
  }
});

test("Arama dosya, ders, bağlantı, açıklama ve alanlara ulaşır, yakın eşleşme site sınırını aşmaz", () => {
  assert.deepEqual(ids({ query: "ağlar grup.pdf" }), ["a"]);
  assert.deepEqual(ids({ query: "ağlar" }), ["a", "b", "d"]);
  assert.deepEqual(ids({ query: "B-204" }), ["e"]);
  assert.deepEqual(ids({ query: "Görsel Programlama" }), ["c"]);
  const result = deadlineView(tasks, { query: "Ağlar Proje", platform: "sanal" });
  assert.equal(result.partial, true);
  assert.deepEqual(result.filtered.map(item => item.id), ["d"]);
  assert.equal(result.counts.exam, 1);
});

test("Devam eden sınav dönemi bitiş gününe kadar Bugün grubunda kalır", () => {
  const dueAt = Date.parse("2027-01-11T00:00:00+03:00");
  const endAt = Date.parse("2027-01-17T00:00:00+03:00");
  const exam = { kind: "exam", dueAt, endAt, allDay: true };
  assert.equal(deadlineBucket(exam, dueAt - 1), "tomorrow");
  assert.equal(deadlineBucket(exam, endAt - 1), "today");
  assert.equal(deadlineUrgency(exam, endAt - 1).label, "Devam ediyor");
  assert.equal(deadlineBucket(exam, endAt), "past");
  assert.equal(deadlineUrgency(exam, endAt).past, true);
  assert.equal(deadlineBucket({ dueAt, allDay: true }, dueAt + 1), "today");
  assert.equal(deadlineBucket({ dueAt }, dueAt + 1), "past");
  assert.equal(deadlineBucket({}, dueAt), "undated");
});
