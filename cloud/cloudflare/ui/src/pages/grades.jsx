import { useEffect } from "react";
import { formatEcts } from "../../../src/academic.js";
import { gradeDetails } from "../lib/peaks.js";
import { clean } from "../lib/format.js";
import { platformLabel } from "../lib/meta.js";
import { cn } from "../lib/utils.js";
import { Ground } from "../ufuk/ground.jsx";
import { Reveal } from "../ufuk/components/motion.jsx";
import { useStore } from "../ufuk/lib/store.jsx";

const blank = (v) => !v || /^[-–—\s]*$/.test(clean(v));

function Exam({ entry, onOpen }) {
  if (entry.placeholder) return (
    <div className="exam" data-exam="Mazeret">
      <span>Mazeret</span><span className="dim text-right" aria-label="Mazeret notu yok">—</span>
    </div>
  );
  const f = entry.record.fields || {};
  const notes = entry.waiting ? [] : [
    !blank(f["Standart Sapma"]) && `Standart sapma ${clean(f["Standart Sapma"])}`,
    !blank(f["Harf Notu Aralığı"]) && `Harf aralığı ${clean(f["Harf Notu Aralığı"])}`,
  ].filter(Boolean);
  return (
    <button type="button" className="exam" data-exam={entry.label} onClick={() => onOpen(gradeDetails(entry))}>
      <span className="wrap-anywhere">{["Final", "Mazeret"].includes(entry.label) ? entry.label : clean(f["Sınav Adı"] || entry.label)}</span>
      {entry.waiting ? <span className="dim small text-right">{entry.display}</span> : <b className="tnum">{entry.display}</b>}
      {notes.length > 0 && <span className="dim small wrap-anywhere">{notes.join(", ")}</span>}
    </button>
  );
}

function Course({ course, lit, onOpen }) {
  const { credits } = course;
  return (
    <section className={cn("glass h-full", lit && "lit")} data-course={course.course} data-course-id={course.id}>
      <h2 className="wrap-anywhere">{clean(course.course)}</h2>
      <p className="dim small">{[platformLabel(course.platform), credits.length === 1 && `${formatEcts(credits[0])} AKTS`].filter(Boolean).join(", ")}</p>
      {course.entries.map((e) => <Exam key={e.id} entry={e} onOpen={onOpen} />)}
      {course.entries.some((e) => e.record?.surveyRequired) && <p className="dim small mt-2">Güncel sınav ayrıntılarını görmek için ÜBYS’de ders anketini tamamla.</p>}
    </section>
  );
}

export function GradesPage({ onOpen }) {
  const { link, courses } = useStore();
  const { courseId, jump } = link.notlar || {};
  // Dağa basınca o dersin kutusu görünür alana gelir.
  useEffect(() => {
    if (!jump) return;
    const t = setTimeout(() => [...document.querySelectorAll("[data-course]")].find((el) => el.dataset.courseId === courseId)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 60);
    return () => clearTimeout(t);
  }, [jump, courseId]);
  if (!courses.length) return <Ground view="grades"><div className="cards3"><section className="glass"><h2>Henüz not yok</h2><p className="dim">Notlar sitelerde yayımlandıkça burada görünür. Yeni bir not açıklandığında e-posta gelir.</p></section></div></Ground>;
  return (
    <Ground view="grades">
      <div className="cards3 courses">
        {courses.map((c, i) => <Reveal key={c.id} i={Math.min(i, 6)}><Course course={c} lit={!!jump && c.id === courseId} onOpen={onOpen} /></Reveal>)}
      </div>
    </Ground>
  );
}
