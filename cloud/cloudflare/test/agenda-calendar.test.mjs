import assert from "node:assert/strict";
import test from "node:test";
import { calendarDay } from "../ui/src/dates.js";
import { agendaDays, agendaEntries, dateForDay, firstAgendaDay, keyboardDay, monthWindow, moveMonth, waveTasks } from "../ui/src/lib/agenda-calendar.js";

const at = (date, clock = "00:00") => Date.parse(`${date}T${clock}:00+03:00`);
const key = (date) => calendarDay(at(date));

test("İstanbul gece yarısında ay ve yıl değişir, aynı günün tüm kayıtları saat sırasındadır", () => {
  const first = key("2026-12-31");
  const midnight = at("2027-01-01");
  const exam = { id: "e", kind: "exam", dueAt: at("2027-01-01", "09:30"), location: "B-203", endAt: at("2027-01-01", "11:00") };
  const entries = agendaEntries([
    exam,
    { id: "y", kind: "assignment", done: true, dueAt: midnight },
    { id: "x", dueAt: midnight - 1 },
    { id: "n", dueAt: null },
    { id: "m", dueAt: NaN },
    { id: "v", dueAt: 1e20 },
  ]);
  const days = agendaDays(entries, first, 3);
  assert.equal(entries.length, 3);
  assert.deepEqual(days.map(({ items }) => items.map((item) => item.id)), [["x"], ["y", "e"], []]);
  assert.equal(days[1].items[1], exam);
  assert.equal(calendarDay(dateForDay(first)), first);
  assert.equal(firstAgendaDay(entries, midnight), key("2027-01-01"));
});

test("Takvim haftası pazartesiyle başlar, pazarla biter ve gerekli tüm satırları içerir", () => {
  const visible = monthWindow(key("2026-08-19"));
  assert.deepEqual(visible, {
    first: key("2026-08-01"), end: key("2026-09-01"), start: key("2026-07-27"), length: 42,
  });
  assert.equal(monthWindow(key("2027-02-10")).length, 28);
  assert.equal(monthWindow(key("2024-02-29")).length, 35);
});

test("Klavye ve ay okları farklı ay uzunluklarını, artık günü ve yıl sonunu korur", () => {
  const jan = key("2024-01-31");
  assert.equal(moveMonth(jan, 1), key("2024-02-29"));
  assert.equal(moveMonth(key("2027-03-31"), -1), key("2027-02-28"));
  assert.equal(keyboardDay(jan, "PageUp"), key("2023-12-31"));
  assert.equal(keyboardDay(jan, "PageDown"), key("2024-02-29"));
  assert.equal(keyboardDay(jan, "ArrowRight"), key("2024-02-01"));
  assert.equal(keyboardDay(jan, "ArrowUp"), jan - 7);
  assert.equal(keyboardDay(jan, "Home"), key("2024-01-29"));
  assert.equal(keyboardDay(jan, "End"), key("2024-02-04"));
  assert.equal(keyboardDay(jan, "Tab"), null);
});

test("Sınav dönemi son gün dahil görünür, bitiş gece yarısında bir gün fazla çizilmez", () => {
  const period = { id: "p", kind: "exam", allDay: true, dueAt: at("2026-12-30"), endAt: at("2027-01-04") };
  const entries = agendaEntries([period]);
  const start = key("2027-01-01");
  const days = agendaDays(entries, start, 4);
  assert.deepEqual(days.map(({ items }) => items.length), [1, 1, 1, 0]);
  assert.equal(firstAgendaDay(entries, at("2027-01-01", "23:10")), start);
  assert.deepEqual(waveTasks(entries, start, 14), [period]);
  assert.deepEqual(waveTasks(entries, key("2027-01-04"), 14), []);
});

test("Yoğunluk grafiği bitmiş işleri atlar ve son günün gece yarısında durur", () => {
  const last = { id: "son", dueAt: at("2027-01-14", "23:59") };
  const entries = agendaEntries([
    { dueAt: at("2026-12-31", "23:59") },
    { done: true, dueAt: at("2027-01-01", "09:30") },
    last, { dueAt: at("2027-01-15") },
  ]);
  assert.deepEqual(waveTasks(entries, key("2027-01-01"), 14), [last]);
});

test("İlk seçim geçmiş, tarihsiz ve tamamlanmış kaydı atlar, iki hafta boşsa bugün açılır", () => {
  const now = at("2027-01-01", "10:10");
  const tasks = [{ dueAt: now - 1 }, {}, { done: true, dueAt: now + 60000 }, { dueAt: at("2027-01-15") }];
  assert.equal(firstAgendaDay(agendaEntries(tasks), now), calendarDay(now));
  tasks.push({ dueAt: at("2027-01-14", "23:59") });
  assert.equal(firstAgendaDay(agendaEntries(tasks), now), key("2027-01-14"));
});
