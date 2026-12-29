import { examMarks } from "../../../src/academic.js";
import { examDisplayValue, groupByCourse } from "../grade-groups.js";
import { clean } from "./format.js";

const scheduled = new Set(["Vize", "Mazeret", "Final"]);

function displayEntry(entry) {
  if (entry.status === "record" && entry.label === "Ders bilgileri") return null;
  const waiting = entry.status !== "published" && scheduled.has(entry.label);
  const text = examDisplayValue(clean(entry.value), entry.status);
  if (waiting) return { ...entry, waiting, display: entry.record.surveyRequired ? "Anket gerekli" : "Bekleniyor" };
  if (entry.status === "pending" || (text === "—" && !scheduled.has(entry.label))) return null;
  return { ...entry, display: text };
}

function score(entries) {
  const last = entries.findLast(e => e.status === "published" && /^\d{1,3}([.,]\d+)?$/.test(e.display));
  return last ? Number(last.display.replace(",", ".")) : -1;
}

// Bazı ÜBYS tablolarında mazeret ayrı sınav, bazılarında vizenin bir sütunu.
// Yalnız kartı düzenle. Kaynak kayıtlar ve açıklanan not sayısı değişmez.
function withMakeup(entries) {
  const separate = entries.filter(e => e.label === "Mazeret");
  if (separate.some(e => e.status === "published" && e.display !== "—")) return entries;
  const midterms = entries.filter(e => e.label === "Vize" && (e.record.ubysExam || e.record.platform === "ubys"));
  if (!midterms.length) return entries;
  const inline = midterms.map(e => ({
    parent: e,
    mark: e.status === "published" ? examMarks(e.record.fields).makeup : "",
  })).filter(e => e.mark !== "");
  if (!inline.length && separate.length) return entries;
  const rows = inline.length ? inline.map(({ parent, mark }) => {
    const id = parent.id + "/mazeret";
    const record = {
      ...parent.record, id, title: "Mazeret", body: "",
      fields: { "Sınav Adı": "Mazeret", "Sınav Notu": mark },
    };
    return { id, label: "Mazeret", status: "published", display: mark, record };
  }) : [{ id: midterms[0].id + "/mazeret", label: "Mazeret", display: "—", placeholder: true }];
  const result = entries.filter(e => e.label !== "Mazeret");
  result.splice(result.indexOf(midterms.at(-1)) + 1, 0, ...rows);
  return result;
}

export function gradeDetails(entry) {
  const fields = Object.fromEntries(Object.entries(entry.record.fields || {}).filter(([name]) =>
    name !== "Sınıf Ortalaması" && !(entry.label === "Vize" && name === "Mazeret")));
  return { ...entry.record, fields };
}

export function gradeCards(grades = []) {
  return groupByCourse(grades).map(course => {
    // AKTS yalnızca dersin kayıt satırında bulunabilir.
    const credits = [...new Set(course.entries.map(e => e.record.ects).filter(Number.isFinite))];
    const entries = course.entries.map(displayEntry).filter(Boolean);
    return { ...course, credits, rank: score(entries), entries: withMakeup(entries) };
  }).filter(c => c.entries.length).sort((a, b) => b.rank - a.rank);
}
