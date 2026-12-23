import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ChevronRight, GraduationCap } from "lucide-react";
import { formatEcts } from "../../../src/academic.js";
import { examDisplayValue, gradeCounts, groupByCourse } from "../grade-groups.js";
import { Card, Chip, Empty, FilterChips, PlatformDot, SearchField, Segmented } from "../components/ui/primitives.jsx";
import { clean, search } from "../lib/format.js";
import { platformLabel, platformOptions } from "../lib/meta.js";
import { cn } from "../lib/utils.js";
import { PageHeader, Toolbar } from "./page-header.jsx";

const isBlank = (v) => /^[-–—]*$/.test(clean(v).trim());

const scoreStyle = "font-display text-lg leading-none font-semibold tabular";

function ExamScore({ value, status }) {
  const score = examDisplayValue(clean(value), status);
  return <span className={/^\d+(?:[,.]\d+)?$/.test(score) ? scoreStyle : undefined}>{score}</span>;
}

function GradeEntry({ entry, onOpen }) {
  const blank = isBlank(entry.value);
  const result = blank ? (entry.status === "record" ? "Kayıt" : "Bekleniyor") : clean(entry.value);
  return (
    <li>
      <button
        onClick={() => onOpen(entry.record)}
        className="group flex w-full items-center gap-2 rounded-2xl px-2 py-3 text-left transition-colors hover:bg-wash/70"
        aria-label={`${entry.label}: ${result} — ayrıntıyı aç`}
      >
        <span className="min-w-0 flex-1 text-sm wrap-anywhere text-ink-2">{clean(entry.label)}</span>
        {blank ? (
          <Chip tone={entry.status === "record" ? "calm" : "idle"}>{result}</Chip>
        ) : (
          <span className={cn(scoreStyle, "max-w-[45%] text-right wrap-anywhere")}>{result}</span>
        )}
        <ChevronRight className="size-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </button>
    </li>
  );
}

function UbysExamTable({ entries, onOpen }) {
  const columns = ["Sınav", "Not", "Mazeret", "Sınıf Ortalaması"];
  return (
    <div className="mt-3 @container">
      <table className="exam-results w-full table-fixed border-collapse text-left text-xs tabular" aria-label="ÜBYS sınav sonuçları">
        <thead className="border-y border-rule bg-wash/60 text-ink-2">
          <tr>{columns.map(label => (
            <th key={label} scope="col" className="px-2 py-2 font-medium first:w-[32%] last:w-[25%]">{label}</th>
          ))}</tr>
        </thead>
        {entries.map(({ record, id, label, value, status }) => {
          const fields = record.fields;
          const stats = ["Standart Sapma", "Harf Notu Aralığı"].filter(key => !isBlank(fields[key]));
          const average = fields["Sınıf Ortalaması"];
          const published = status === "published";
          return (
            <tbody key={id} className="border-b border-rule/60">
              <tr className="exam-row">
                <th scope="row" className="px-2 py-3 font-medium">
                  <button className="-m-2 p-2 text-left wrap-anywhere underline-offset-4 hover:underline" onClick={() => onOpen(record)}>
                    {clean(label)}
                    {fields["Sınav Adı"] && fields["Sınav Adı"] !== label && (
                      <span className="block font-normal text-ink-2">{clean(fields["Sınav Adı"])}</span>
                    )}
                  </button>
                  <span className={cn("mt-1 block text-[0.6875rem] font-normal", published ? "text-cool" : "text-ink-3")}>
                    {published ? "İlan Edildi" : record.surveyRequired ? "İlan bilgisi kapalı" : "İlan bekleniyor"}
                  </span>
                </th>
                <td className="px-2 py-3 wrap-anywhere">
                  <span aria-hidden="true" className="exam-label text-ink-2">Not</span>
                  <ExamScore value={value} status={status} />
                </td>
                <td className="px-2 py-3 wrap-anywhere">
                  <span aria-hidden="true" className="exam-label text-ink-2">Mazeret</span>
                  <ExamScore value={fields.Mazeret} status={status} />
                </td>
                <td className="px-2 py-3 wrap-anywhere">
                  <span aria-hidden="true" className="exam-label text-ink-2">Sınıf ort.</span>
                  <span>{isBlank(average) ? "—" : clean(average)}</span>
                </td>
              </tr>
              {stats.length > 0 && (
                <tr>
                  <td colSpan={4} className="px-2 pb-3">
                    <dl className="flex flex-wrap gap-x-5 gap-y-1">
                      {stats.map(key => (
                        <div key={key} className="min-w-0">
                          <dt className="text-ink-3">{key}</dt>
                          <dd className="wrap-anywhere">{clean(fields[key])}</dd>
                        </div>
                      ))}
                    </dl>
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
      {entries.some(({ record }) => record.surveyRequired) && (
        <p className="mt-2 px-2 text-xs text-ink-2">Güncel sınav ayrıntılarını görmek için ÜBYS’de ders anketini tamamla.</p>
      )}
    </div>
  );
}

export function GradesPage({ data, onOpen }) {
  const grades = data.grades || [];
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [platform, setPlatform] = useState("all");

  const available = new Set(grades.map(g => g.platform));
  const sites = platformOptions().filter(([id]) => id === "all" || available.has(id));
  const selected = available.has(platform) && sites.length > 2 ? platform : "all";
  const matches = useMemo(() => {
    const q = search(query.trim());
    return grades.filter(g =>
      (selected === "all" || g.platform === selected) &&
      (!q || search(`${g.title} ${g.course} ${g.fields?.["Sınav Adı"] || ""} ${g.fields?.["Sınav Tipi"] || ""}`).includes(q)),
    );
  }, [grades, selected, query]);
  const counts = gradeCounts(matches);
  const courses = useMemo(() => groupByCourse(
    matches.filter(g => status === "all" || g.status === status),
  ), [matches, status]);

  return (
    <>
      <PageHeader eyebrow="Sonuçlar" title="Notlar">
        {counts.published} açıklanmış, {counts.pending} bekleyen not kaydı. Yeni bir not açıklandığında e-posta ile haber verilir.
      </PageHeader>
      <Toolbar>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <SearchField value={query} onChange={setQuery} placeholder="Ders veya sınav ara" className="md:max-w-sm md:flex-1" />
          <Segmented
            label="Durum"
            layoutId="grade-status"
            className="justify-between max-sm:[&>button]:flex-auto max-sm:[&>button]:px-1 max-sm:[&>button>span]:justify-center max-sm:[&>button>span]:gap-1"
            value={status}
            onChange={setStatus}
            options={[
              ["all", "Tümü", counts.all],
              ["published", "Açıklanan", counts.published],
              ["pending", "Bekleyen", counts.pending],
            ]}
          />
        </div>
        <FilterChips label="Site" value={selected} onChange={setPlatform} options={sites} />
      </Toolbar>
      {courses.length ? (
        <motion.div
          className="columns-1 gap-5 md:columns-2 [&>*]:mb-5"
          initial="hidden"
          animate="show"
          variants={{ show: { transition: { staggerChildren: 0.04 } } }}
        >
          {courses.map((c) => {
            const exams = c.entries.filter(e => e.record.ubysExam);
            const others = c.entries.filter(e => !e.record.ubysExam);
            const { published, all } = gradeCounts(c.entries);
            const ects = c.entries.find(({ record }) => Number.isFinite(record.ects))?.record.ects;
            return (
              <motion.div
                key={c.id}
                className="break-inside-avoid"
                variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }}
              >
                <Card as="article" className="p-4 sm:p-5">
                  <header className="mb-2 flex items-start gap-3 px-2 pt-1">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-base leading-snug font-semibold text-balance wrap-anywhere">{clean(c.course)}</h2>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
                        <span className="inline-flex min-w-0 items-center gap-1.5 wrap-anywhere">
                          <PlatformDot platform={c.platform} />
                          {platformLabel(c.platform)}
                        </span>
                        {ects !== undefined && <Chip tone="calm">{formatEcts(ects)} AKTS</Chip>}
                      </div>
                    </div>
                    {all > 0 && (
                      <span
                        aria-label={`${all} nottan ${published} tanesi açıklandı`}
                        className={cn("mt-1 shrink-0 text-xs font-semibold tabular", published === all ? "text-cool" : "text-ink-3")}
                      >
                        {published}/{all}
                      </span>
                    )}
                  </header>
                  {exams.length > 0 && <UbysExamTable entries={exams} onOpen={onOpen} />}
                  <ul className="divide-y divide-rule/60">
                    {others.map((e) => (
                      <GradeEntry key={e.id} entry={e} onOpen={onOpen} />
                    ))}
                  </ul>
                </Card>
              </motion.div>
            );
          })}
        </motion.div>
      ) : (
        <Empty icon={GraduationCap} title="Bu görünümde not yok">
          Notlar sitelerde yayımlandıkça ve kontrol edildikçe burada görünür.
        </Empty>
      )}
    </>
  );
}
