import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronDown, Megaphone, SlidersHorizontal, X } from "lucide-react";
import { AnnouncementLinks, AnnouncementTitle } from "../components/announcement-links.jsx";
import { DeadlineGroups } from "../components/agenda.jsx";
import { Button, Card, Empty, PlatformDot, SearchField, Segmented } from "../components/ui/primitives.jsx";
import { clean } from "../lib/format.js";
import { combinedRecords, deadlineKind, deadlineView } from "../lib/deadlines.js";
import { platformLabel } from "../lib/meta.js";
import { ExamNotices } from "./deadlines.jsx";
import { PageHeader, Toolbar } from "./page-header.jsx";

const PATHS = { all: "", announcement: "duyuru", assignment: "odev", exam: "sinav" };
const initialSearch = param => param.startsWith("ara/") ? param.slice(4) : "";

function NoticeList({ announcements }) {
  return (
    <Card as="div" reveal={false}>
      <ul className="divide-y divide-rule/60 px-4 sm:px-6">
        {announcements.map(({ id, title, course, date, url, files, links, platform, category, deadline }) => (
          <li key={id} className="py-4">
            <p className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs wrap-anywhere text-ink-3">
              <PlatformDot platform={platform} />
              {platformLabel(platform)}{course && <span>· {clean(course)}</span>}
              {date && <span className="ml-auto tabular">{date}</span>}
              {category === "exam" && <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent">Sınav duyurusu</span>}
            </p>
            <h3 className="text-sm font-semibold wrap-anywhere">
              <AnnouncementTitle title={title} url={url} files={files} links={links} />
            </h3>
            {deadline && <p className="mt-1 text-[0.8125rem] text-ink-2">Duyuruda belirtilen son tarih · {deadline}</p>}
            <AnnouncementLinks url={url} files={files} links={links} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

const STATUSES = [
  ["all", "Tüm durumlar"], ["unmarked", "İşaretsiz"], ["open", "Yapılmadı"], ["done", "Yapıldı"],
];

function FilterSelect({ label, value, onChange, options }) {
  return (
    <label className="flex h-11 min-w-0 items-center gap-2 rounded-xl border border-rule bg-card px-3 text-[0.8125rem] focus-within:border-ink-3">
      <span className="shrink-0 text-ink-3">{label}</span>
      <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}
        className="h-full min-w-0 flex-1 appearance-none truncate bg-card font-medium text-ink outline-none">
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      <ChevronDown className="pointer-events-none size-4 shrink-0 text-ink-3" aria-hidden />
    </label>
  );
}

export function AnnouncementsPage({ data, tasks: calendarTasks, onOpen, now, routeParam = "", navigate, onRetake, retakeBusy }) {
  const tasks = useMemo(() => combinedRecords(data.sites, calendarTasks), [data.sites, calendarTasks]);
  const kind = Object.keys(PATHS).find(key => PATHS[key] === routeParam) || "all";
  const [query, setQuery] = useState(() => initialSearch(routeParam));
  const [source, setSource] = useState("all");
  const [status, setStatus] = useState("all");
  const [expanded, setExpanded] = useState(false);
  const [pastOverride, setPastOverride] = useState(null);
  useEffect(() => {
    setPastOverride(null);
    if (routeParam.startsWith("ara/")) setQuery(initialSearch(routeParam));
    if (kind !== "assignment") setStatus("all");
  }, [kind, routeParam]);
  const sites = [...new Set(tasks.map(t => t.platform).filter(Boolean))];
  const platform = sites.length > 1 && sites.includes(source) ? source : "all";
  const showStatus = (kind === "all" || kind === "assignment") && tasks.some(t => t.kind === "assignment");
  const hasFilters = sites.length > 1 || showStatus;
  const activeFilters = [
    ...(platform !== "all" ? [[platformLabel(platform), () => setSource("all")]] : []),
    ...(status !== "all" ? [[STATUSES.find(([id]) => id === status)[1], () => setStatus("all")]] : []),
  ];
  const { filtered, partial, counts } = useMemo(
    () => deadlineView(tasks, { platform, query, kind, status }),
    [tasks, platform, query, kind, status],
  );
  const notices = filtered.filter(t => deadlineKind(t) === "announcement");
  const deadlines = filtered.filter(t => deadlineKind(t) !== "announcement");
  const searching = Boolean(query.trim() || activeFilters.length);
  const showPast = pastOverride ?? searching;
  const changeKind = value => {
    navigate(PATHS[value] ? "duyurular/" + PATHS[value] : "duyurular");
    if (value !== "assignment") setStatus("all");
    setPastOverride(null);
  };
  const reset = () => {
    changeKind("all");
    setSource("all");
    setQuery("");
    setExpanded(false);
  };

  return (
    <>
      <PageHeader eyebrow="Dersler ve kampüs" title="Duyurular"
        className="mb-4 lg:mb-7 lg:[&>.outline-numeral]:text-[6rem]" />
      <Toolbar>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <div className="flex min-w-0 flex-[1_1_19rem] items-center gap-2">
            <SearchField value={query} onChange={value => { setQuery(value); setPastOverride(null); }}
              placeholder="Ders veya başlık ara" className="flex-1 max-[360px]:px-2.5" />
            {hasFilters && (
              <Button icon={SlidersHorizontal} variant={expanded || activeFilters.length ? "primary" : "outline"}
                aria-expanded={expanded} aria-controls="deadline-filters" onClick={() => setExpanded(!expanded)}
                className="h-11 rounded-full px-3.5 max-[360px]:px-3">
                Filtrele
              </Button>
            )}
          </div>
          <Segmented
            label="Tür"
            layoutId="deadline-kind"
            className="max-sm:w-full sm:ml-auto"
            value={kind}
            onChange={changeKind}
            options={[
              ["all", "Tümü", counts.all],
              ["announcement", "Duyuru", counts.announcement],
              ["assignment", "Ödev", counts.assignment],
              ["exam", "Sınav", counts.exam],
            ]}
          />
        </div>
        {hasFilters && (
          <div id="deadline-filters" hidden={!expanded}>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:[&>label]:flex-[1_1_15rem]">
              {sites.length > 1 && (
                <FilterSelect label="Site" value={platform} options={[["all", "Tüm siteler"], ...sites.map(id => [id, platformLabel(id)])]}
                  onChange={value => { setSource(value); setPastOverride(null); }} />
              )}
              {showStatus && (
                <FilterSelect label="Ödev durumu" value={status} options={STATUSES}
                  onChange={value => {
                    setStatus(value);
                    if (value !== "all") changeKind("assignment");
                    setPastOverride(null);
                  }} />
              )}
              <Button variant="ghost" size="sm" onClick={reset}>Sıfırla</Button>
            </div>
          </div>
        )}
        {!expanded && activeFilters.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {activeFilters.map(([label, clear], index) => (
              <button type="button" key={index} aria-label={label + " filtresini kaldır"}
                className="flex min-h-9 max-w-full items-center gap-2 rounded-full bg-wash px-3 text-[0.8125rem] font-medium hover:text-accent"
                onClick={() => { clear(); setPastOverride(null); }}>
                <span className="truncate">{label}</span><X className="size-3.5 shrink-0" aria-hidden />
              </button>
            ))}
          </div>
        )}
      </Toolbar>
      <p role="status" className={partial ? "mb-4 text-sm text-ink-2" : "sr-only"}>
        {partial ? "Tam eşleşme bulunamadı. Benzer kayıtlar gösteriliyor." : `${filtered.length} kayıt`}
      </p>
      {(kind === "all" || kind === "exam") && (
        <ExamNotices retakeChoices={data.retakeChoices} unreadExamPrograms={data.unreadExamPrograms}
          onRetake={onRetake} retakeBusy={retakeBusy} />
      )}
      {notices.length > 0 && (
        <section className="mb-7" aria-label="Duyuru listesi">
          {kind === "all" && (
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="font-display font-semibold">Son duyurular</h2>
              {notices.length > 3 && (
                <Button variant="ghost" size="sm" onClick={() => changeKind("announcement")}>
                  Tümünü gör ({notices.length}) <ArrowRight className="size-4" aria-hidden />
                </Button>
              )}
            </div>
          )}
          <NoticeList announcements={kind === "all" ? notices.slice(0, 3) : notices} />
        </section>
      )}
      {deadlines.length > 0 && (
        <section aria-label="Ödevler ve sınavlar">
          {kind === "all" && <h2 className="mb-4 font-display text-lg font-semibold">Ödevler ve sınavlar</h2>}
          <DeadlineGroups tasks={deadlines} onOpen={onOpen} showPast={showPast}
            onTogglePast={() => setPastOverride(!showPast)} now={now} />
        </section>
      )}
      {!filtered.length && (
        <Empty icon={Megaphone} title={searching ? "Eşleşen kayıt yok" : "Bu görünümde kayıt yok"}>
          {(searching || kind !== "all") && (
            <button type="button" className="min-h-11 font-medium text-accent hover:underline" onClick={reset}>
              Aramayı ve filtreleri temizle
            </button>
          )}
        </Empty>
      )}
    </>
  );
}
