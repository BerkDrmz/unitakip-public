import { test } from "node:test";
import assert from "node:assert/strict";
import { examDisplayValue, examLabel, gradeCounts, gradeValue, groupByCourse, groupGrades } from "../ui/src/grade-groups.js";

test("midterm and final share one course row, preserve actual values and individual detail targets", () => {
  const records = [
    {
      id: "final",
      platform: "ubys",
      course: "Algoritmalar",
      title: "Algoritmalar — Final :",
      fields: { "Sütun 1": "Final :", "Sütun 2": "Girmedi" },
    },
    {
      id: "vize",
      platform: "ubys",
      course: "Algoritmalar",
      title: "Algoritmalar — Vize :",
      fields: { "Sütun 1": "Vize :", "Sütun 2": "0" },
    },
  ];
  const before = JSON.stringify(records),
    rows = groupGrades(records);
  assert.equal(rows.length, 1);
  assert.deepEqual(
    rows[0].records.map((r) => [r.label, r.value, r.record.id]),
    [
      ["Vize", "0", "vize"],
      ["Final", "Girmedi", "final"],
    ],
  );
  assert.equal(JSON.stringify(records), before);
});
test("grouping never merges different platforms/courses, drops duplicates or invents an absent final", () => {
  const records = [
    {
      id: "a",
      platform: "ubys",
      course: "Ders",
      title: "Vize",
      fields: { Not: "85" },
    },
    {
      id: "b",
      platform: "sanal",
      course: "Ders",
      title: "Final",
      fields: { Not: "90" },
    },
    {
      id: "c",
      platform: "ubys",
      course: "Başka Ders",
      title: "Final",
      fields: { Not: "-" },
    },
    {
      id: "d",
      platform: "ubys",
      course: "Ders",
      title: "Vize mazeret",
      fields: { Not: "80" },
    },
    {
      id: "other",
      platform: "ubys",
      course: "Ders",
      title: "Ders toplamı",
      fields: { Not: "85" },
    },
  ];
  const rows = groupGrades(records);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].records.length, 2);
  assert.deepEqual(rows[0].records.map(r => r.label), ["Vize", "Mazeret"]);
  assert.equal(rows.at(-1).type, "single");
});
test("localized exam labels and zero/blank scores remain readable", () => {
  assert.equal(examLabel({ title: "Ara Sınav" }), "Vize");
  assert.equal(examLabel({ title: "Yarıyıl sonu sınavı" }), "Final");
  assert.equal(examLabel({ title: "Finalizasyon çalışması" }), null);
  assert.equal(gradeValue({ fields: { Not: 0 } }), "0");
  assert.equal(gradeValue({ fields: { Not: "" } }), "—");
});

test("unpublished absence placeholders do not look like confirmed absences", () => {
  for (const raw of ["GR", "GİRMEDİ", "Girmedi (GR)"]) {
    assert.equal(examDisplayValue(raw, "pending"), "—");
    assert.equal(examDisplayValue(raw, "record"), "—");
    assert.equal(examDisplayValue(raw, "published"), "Girmedi (GR)");
  }
  assert.equal(examDisplayValue(0, "published"), "0");
  assert.equal(examDisplayValue("75,00", "published"), "75,00");
  assert.equal(examDisplayValue("-", "published"), "—");
});

test("course information remains accessible but is not counted as an exam", () => {
  const course = "Ders";
  const records = [
    { id: "info", course, status: "record", fields: { "Ders Kodu": "D1", "Ders Adı": course } },
    { id: "midterm", course, title: "Vize", status: "published", fields: { "Sınav Notu": "0" } },
    { id: "final", course, title: "Final", status: "pending", fields: { "Sütun 2": "Girmedi" } },
  ];
  const [card] = groupByCourse(records);
  assert.equal(card.entries.length, 3);
  assert.equal(card.entries.at(-1).label, "Ders bilgileri");
  assert.equal(card.entries.at(-1).record, records[0]);
  const counts = { all: 2, published: 1, pending: 1 };
  assert.deepEqual(gradeCounts(records), counts);
  assert.deepEqual(gradeCounts(card.entries), counts);
});
