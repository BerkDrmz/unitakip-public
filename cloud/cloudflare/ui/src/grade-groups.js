import { gradeExamType } from "../../src/academic.js";

const normalized = (value) =>
  String(value || "")
    .normalize("NFC")
    .trim()
    .toLocaleLowerCase("tr");

export function examLabel(record) {
  const fields = record.fields || {};
  const title = String(record.title || "").startsWith(`${record.course} — `)
    ? record.title.slice(record.course.length + 3)
    : record.title;
  return gradeExamType(fields, title);
}

const examOrder = label => ({ Vize: 0, Mazeret: 1, Final: 2, Bütünleme: 3 })[label] ?? 4;

export function gradeValue(record) {
  const fields = record.fields || {};
  for (const key of [
    "Not",
    "Notu",
    "Alınan Not",
    "Puan",
    "Sınav Notu",
    "Sütun 2",
  ]) {
    if (Object.hasOwn(fields, key))
      return String(fields[key] ?? "").trim() || "—";
  }
  return record.status === "pending" ? "—" : "Ayrıntıyı gör";
}

/** Keep course/platform boundaries and every original record; this is display grouping only. */
export function groupGrades(records) {
  const rows = [],
    courses = new Map();
  for (const record of records) {
    const label = examLabel(record);
    if (!label || !record.course?.trim()) {
      rows.push({ id: record.id, type: "single", record });
      continue;
    }
    const key = JSON.stringify([record.platform, normalized(record.course)]);
    let row = courses.get(key);
    if (!row) {
      row = {
        id: `course/${key}`,
        type: "exams",
        course: record.course,
        platform: record.platform,
        records: [],
      };
      courses.set(key, row);
      rows.push(row);
    }
    row.records.push({ label, value: gradeValue(record), record });
  }
  for (const row of courses.values())
    row.records.sort(
      (a, b) => examOrder(a.label) - examOrder(b.label),
    );
  return rows;
}

// ÜBYS puts "Girmedi" in overview rows even before an exam takes place.
export function examDisplayValue(value, status) {
  const text = String(value ?? "").trim();
  if (!text || /^[-–—]+$/.test(text)) return "—";
  if (/^(?:girmedi|gr)(?:\s*\(gr\))?$/.test(normalized(text).replaceAll("ı", "i"))) {
    return status === "published" ? "Girmedi (GR)" : "—";
  }
  return text;
}

export function gradeCounts(records) {
  const published = records.filter(r => r.status === "published").length;
  const pending = records.filter(r => r.status === "pending").length;
  return { all: published + pending, published, pending };
}

/** Ders başına kart görünümü: her kayıt korunur, yalnızca görüntüleme amaçlı gruplanır. */
export function groupByCourse(records) {
  const courses = new Map();
  for (const record of records) {
    const course = String(record.course || "").trim() || "Ders bilgisi olmayan kayıtlar";
    const key = JSON.stringify([record.platform, normalized(course)]);
    if (!courses.has(key)) courses.set(key, { id: key, course, platform: record.platform, entries: [] });
    const courseInfo = record.status === "record" && record.fields?.["Ders Kodu"] && record.fields["Ders Adı"];
    const label = courseInfo ? "Ders bilgileri" : examLabel(record);
    const title = String(record.title || "").startsWith(`${record.course} — `)
      ? record.title.slice(record.course.length + 3)
      : record.title;
    const value = gradeValue(record);
    courses.get(key).entries.push({
      id: record.id,
      label: label || String(title || "Kayıt").replace(/[:\s]+$/, ""),
      value: value === "Ayrıntıyı gör" ? null : value,
      status: record.status,
      record,
    });
  }
  return [...courses.values()]
    .map((c) => ({ ...c, entries: c.entries.sort((a, b) => examOrder(a.label) - examOrder(b.label)) }))
    .sort((a, b) => a.course.localeCompare(b.course, "tr"));
}
