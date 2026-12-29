import { clean } from "./format.js";

const titleOrder = new Intl.Collator("tr", { numeric: true });
const SLIDES = ["ppt", "pptx", "odp", "key"];
const extension = (f) => String(f.extension || "").toLowerCase();
export const isSlide = (f) => SLIDES.includes(extension(f));
const FILTERS = [
  ["all", "Tümü", () => true],
  ["odev", "Ödev", (f) => !!f.assignmentTitle],
  ["pdf", "PDF", (f) => extension(f) === "pdf"],
  ["sunum", "Sunum", isSlide],
  ["diger", "Diğer", (f) => extension(f) !== "pdf" && !isSlide(f)],
];
export const fileTabs = (files) => FILTERS.map(([id, label, test]) => [id, label, files.filter(test).length]).filter(([id, , n]) => id === "all" || n).map(([id, label, n]) => [id, `${label} ${n}`]);

/** Dosyaları derslere ayırır; en kalabalık ders başta. Süzgeç dersin yerini değiştirmez. */
export function fileCourses(files = [], filter = "all") {
  const groups = new Map();
  for (const f of files) {
    const course = clean(f.course).trim() || "Ders bilgisi olmayan dosyalar";
    if (!groups.has(course)) groups.set(course, []);
    groups.get(course).push(f);
  }
  const courses = [...groups].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "tr"))
    .map(([course, all]) => ({ course, files: all.sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0) || titleOrder.compare(clean(a.title), clean(b.title))) }));
  return filterFileCourses(courses, filter);
}

// Sıralama dosyalar değişince yapılır. Süzgeçler aynı rafın sıralı alt kümelerini gösterir.
export function filterFileCourses(courses, filter = "all") {
  if (filter === "all") return courses;
  const test = FILTERS.find(([id]) => id === filter)?.[2];
  if (!test) return courses;
  return courses.map(group => {
    const files = group.files.filter(test);
    return files.length === group.files.length ? group : { course: group.course, files };
  });
}
