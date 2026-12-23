const fold = (value) =>
  String(value ?? "")
    .toLocaleLowerCase("tr")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i");

export function examType(value) {
  const label = fold(value);
  if (/\bmazeret(?:i|li)?\b/.test(label)) return "Mazeret";
  if (/\b(?:butunleme|but\.?|resit)\b/.test(label)) return "Bütünleme";
  if (/\b(?:final|(?:donem|yariyil|yil)\s+sonu)\b/.test(label)) return "Final";
  if (/\b(?:vize|ara\s+sinavi?|midterm)\b/.test(label)) return "Vize";
  return null;
}

export function gradeExamType(fields = {}, title = "") {
  const labels = ["Sınav Adı", "Sınav Türü", "Sınav Tipi", "Sınav", "Değerlendirme Türü", "Sütun 1"];
  const types = labels.map(label => examType(fields[label]));
  return ["Mazeret", "Bütünleme", "Final", "Vize"].find(type => types.includes(type)) || examType(title);
}

export const isUbysOnlineExam = item => item?.kind === "event" && /^exams\/.+\/online\//.test(item.id || "") &&
  item.fields?.["Tür"] === "Çevrimiçi sınav";

export function isExam(item) {
  return (
    ["quiz", "exam"].includes(item?.kind) || isUbysOnlineExam(item) ||
    (["event", "announcement", "forum_post"].includes(item?.kind) &&
      /(?:^|[^a-z])(?:sinav|vize|final|butunleme|mazeret|quiz|midterm|exam)(?:[^a-z]|$)/.test(
        fold(item.title),
      ))
  );
}
export function academicCategory(item) {
  return item?.kind === "grade"
    ? "grade"
    : isExam(item)
      ? "exam"
      : ["file", "material"].includes(item?.kind)
        ? "material"
        : "other";
}
function scoreFields(fields) {
  return Object.entries(fields || {}).filter(
    ([label]) =>
      /(?:^|\s)(?:not|notu|puan|puani|score|grade)(?:$|\s)/.test(fold(label)) &&
      !/not sistemi|not turu|notu? araligi|not tipi/.test(fold(label)),
  );
}

function announcementDate(value) {
  const parts = /^(\d{1,2})[./](\d{1,2})[./](\d{4})\b/.exec(String(value ?? "").trim());
  if (!parts) return false;
  const [, day, month, year] = parts.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

// ÜBYS can create an exam row before either the result or its publication date is visible.
// Older tables without a date column still support numeric marks, including zero.
export function examMarks(fields) {
  const marks = { score: "", makeup: "" };
  if (!Object.hasOwn(fields || {}, "Sınav Notu")) return marks;
  const dated = announcementDate(fields["İlan Tarihi"]);
  if (Object.hasOwn(fields, "İlan Tarihi") && !dated) return marks;
  const numeric = value => /^\d+(?:[,.]\d+)?$/.test(value) && Number(value.replace(",", ".")) <= 100;
  const score = String(fields["Sınav Notu"] ?? "").trim();
  const makeup = String(fields.Mazeret ?? "").trim();
  if (numeric(score) || (dated && /^(?:girmedi|gr)(?:\s*\(gr\))?$/.test(fold(score)))) marks.score = score;
  if (numeric(makeup)) marks.makeup = makeup;
  return marks;
}

export function gradeStatus(fields) {
  if (Object.hasOwn(fields || {}, "Sınav Notu")) {
    const { score, makeup } = examMarks(fields);
    return score || makeup ? "published" : "pending";
  }
  if (fields?.["Ders Kodu"] && fields["Ders Adı"] && Object.hasOwn(fields, "Geçme Notu")) return "record";
  // The two-column ÜBYS overview also says "Girmedi" before an exam is announced.
  if (examType(fields?.["Sütun 1"])) {
    return /^\d+(?:[,.]\d+)?$/.test(String(fields["Sütun 2"] ?? "").trim()) ? "published" : "pending";
  }
  const scores = scoreFields(fields);
  if (!scores.length) return "record";
  return scores.some(
    ([, value]) =>
      !/^(?:[-–—]*|yok|(?:henuz )?(?:not )?(?:aciklanmadi|girilmedi|ilan edilmedi|bekleniyor))$/i.test(
        fold(value).trim(),
      ),
  )
    ? "published"
    : "pending";
}

export function publishedGradeValue(fields) {
  if (Object.hasOwn(fields || {}, "Sınav Notu")) return examMarks(fields).score;
  if (gradeStatus(fields) !== "published") return "";
  const value = fields.Not ?? fields["Sütun 2"] ?? scoreFields(fields)[0]?.[1];
  const result = String(value ?? "").trim();
  return /^[-–—]$/.test(result) ? "" : result;
}

export function gradeCourseName(item) {
  const name = String(item.fields?.["Ders Adı"] || "").trim();
  return name && !/^[-–—]$/.test(name) ? name : String(item.course || "");
}
const courseKey = course => course.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");

export function gradeCredits(item) {
  const value = String(item.fields?.AKTS ?? item.fields?.ECTS ?? "").trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(value)) return undefined;
  const number = Number(value.replace(",", "."));
  return Number.isFinite(number) ? number : undefined;
}

export function courseCreditLookup(items) {
  const creditsByCourse = new Map();
  for (const item of items) {
    if (item.kind !== "grade") continue;
    const name = courseKey(gradeCourseName(item)), credits = gradeCredits(item);
    if (!name || credits === undefined) continue;
    if (!creditsByCourse.has(name)) creditsByCourse.set(name, new Set());
    creditsByCourse.get(name).add(credits);
  }
  return item => {
    const matches = creditsByCourse.get(courseKey(gradeCourseName(item)));
    return gradeCredits(item) ?? (matches?.size === 1 ? matches.values().next().value : undefined);
  };
}

const ectsFormatter = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 6 });
export const formatEcts = value => ectsFormatter.format(value);
