import { useMemo } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AlertTriangle, ArrowRight, PauseCircle, RefreshCw } from "lucide-react";
import { daysUntil } from "../dates.js";
import { AgendaCalendar, ActivityFeed, PlatformList } from "../components/agenda.jsx";
import { Button, Card, SectionTitle } from "../components/ui/primitives.jsx";
import { relative, time, todayHeading } from "../lib/format.js";
import { platformHealth } from "../lib/meta.js";
import { cn } from "../lib/utils.js";
import { CornerMarks, CountUp, DrawRule, Magnetic, Reveal, RevealText, Scramble } from "../components/motion.jsx";
import { UpdatesPreview } from "./updates.jsx";
import { NextDeadline } from "../components/next-deadline.jsx";
import { useDaypart } from "../lib/daypart.js";
import { NoticeList } from "../components/notice-list.jsx";
import { SectionBody, SectionToggle, useSectionOpen } from "../components/section-collapse.jsx";
import { latestAnnouncements, latestNotifications } from "../lib/today.js";

const WEEK = 7;

function TodaySection({ id, index, title, onView, children }) {
  const [open, setOpen] = useSectionOpen(id);
  return (
    <Card className="px-4 py-2 sm:px-7 sm:py-4" aria-labelledby={id + "-title"}>
      <SectionTitle id={id + "-title"} index={index} title={title} className="mb-0 gap-x-1 sm:gap-x-3"
        aside={
          <div className="-mr-2 flex items-center sm:gap-2">
            <button type="button" onClick={onView} aria-label={title + " · Tümünü gör"}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 text-[0.8125rem] font-semibold text-ink-2 hover:text-ink">
              <span className="max-[440px]:hidden">Tümünü gör</span>
              <span className="hidden min-[360px]:max-[440px]:inline">Tümü</span>
              <ArrowRight className="size-3.5" aria-hidden />
            </button>
            <SectionToggle title={title} controls={id} open={open} setOpen={setOpen} />
          </div>
        }
      />
      <SectionBody id={id} open={open}>
        <div className="pb-1 sm:pt-1">{children}</div>
      </SectionBody>
    </Card>
  );
}

function Headline({ active, issues, today, weekCount }) {
  if (!active)
    return (
      <>
        Takip şu an <em className="text-ink-3">duraklatıldı.</em>
      </>
    );
  // Bağlantı uyarısı ve eylemi tek yerde. Diğer sitelerin teslimlerini başlıkta tut.
  if (today.length) {
    const label = today.every(t => t.kind === "assignment") ? "teslimin"
      : today.every(t => ["exam", "quiz"].includes(t.kind)) ? "sınavın" : "etkinliğin";
    return (
      <>
        Bugün <em className="text-hot">{today.length} {label}</em> var.
      </>
    );
  }
  if (weekCount)
    return (
      <>
        Gelecek 7 günde <em className="text-accent">{weekCount} etkinlik</em> var.
      </>
    );
  if (issues.length) return <>Takip <em className="text-warm">kısmen güncel.</em></>;
  return (
    <>
      Önün açık. <em className="text-cool">Derslerine odaklan.</em>
    </>
  );
}

const statClass = "group min-w-0 py-1 text-left transition-colors hover:text-accent focus-visible:text-accent max-sm:grid max-sm:grid-cols-[auto_1fr] max-sm:items-center max-sm:gap-x-2 max-sm:min-h-12 max-sm:px-2 max-sm:even:border-l max-sm:border-rule sm:border-l sm:border-rule sm:px-5 xl:px-6";
const statValue = "block font-display text-[2rem] leading-none font-semibold tabular max-sm:row-span-2 max-sm:text-[1.45rem] max-[360px]:text-xl";

function Figure({ value, label, hint, onClick }) {
  return (
    <button onClick={onClick} className={statClass}>
      <span className={statValue}>
        <CountUp value={value} />
      </span>
      <span className="block text-[0.8125rem] font-semibold sm:mt-1.5">{label}</span>
      <span className="block text-xs text-ink-3 max-sm:text-[0.6875rem]">{hint}</span>
    </button>
  );
}

const weekdayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", weekday: "short" });
const MONDAY_OFFSET = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/**
 * Haftanın halkası: bu haftanın (Pazartesi–Pazar, İstanbul) ödevlerinden kaçını "Yapıldı" işaretlediğin.
 * Hepsi bittiyse halka yeşile döner ve "Hafta temiz" yazar.
 */
function WeekRing({ tasks, now, onClick }) {
  const reduce = useReducedMotion();
  const since = MONDAY_OFFSET[weekdayFmt.format(now)] ?? 0;
  const week = tasks.filter((t) => {
    if (t.kind !== "assignment" || !t.dueAt) return false;
    const d = daysUntil(t.dueAt, now);
    return d >= -since && d <= 6 - since;
  });
  const done = week.filter((t) => t.done === true).length;
  const total = week.length;
  const ratio = total ? done / total : 0;
  const clear = total > 0 && done === total;
  const R = 17;
  const C = 2 * Math.PI * R;
  return (
    <button onClick={onClick} className={cn(statClass, "sm:flex sm:items-center sm:gap-2 sm:pr-0 xl:gap-3 xl:pr-0")}>
      <svg viewBox="0 0 40 40" className="size-8 shrink-0 -rotate-90 max-sm:hidden xl:size-10" aria-hidden>
        <circle cx="20" cy="20" r={R} fill="none" stroke="var(--rule)" strokeWidth="3" />
        <motion.circle
          cx="20"
          cy="20"
          r={R}
          fill="none"
          stroke={clear ? "var(--cool)" : "var(--accent)"}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          animate={{ strokeDashoffset: C * (1 - ratio) }}
          transition={{ duration: reduce ? 0 : 0.46, ease: [0.23, 1, 0.32, 1], delay: reduce ? 0 : 0.06 }}
          style={{ transition: "stroke 0.6s" }}
        />
      </svg>
      <span className="min-w-0 max-sm:contents">
        <span className={statValue}>
          <CountUp value={done} />
          <span className="text-ink-3">/{total}</span>
        </span>
        <span className={cn("block sm:mt-1.5 text-[0.8125rem] font-semibold", clear && "text-cool")}>{clear ? "Hafta temiz" : "Yapıldı"}</span>
        <span className="block text-xs text-ink-3 max-sm:text-[0.6875rem]">{total ? "bu haftaki ödev" : "bu hafta ödev yok"}</span>
      </span>
    </button>
  );
}

export function TodayPage({ data, tasks: allTasks, active, working, checkBusy, onCheck, onOpen, navigate, now, agendaRequest, openAgenda }) {
  // "Yapıldı" işaretlenen ödevler Duyurular içindeki Ödev filtresinde görünmeye devam eder.
  const tasks = useMemo(() => allTasks.filter((t) => t.done !== true), [allTasks]);
  const issues = data.platforms.filter((p) => active && !p.paused && platformHealth(p, active).tone !== "cool");
  const reconnect = issues.length === 1 && issues[0].error === "auth" ? issues[0] : null;
  const upcoming = useMemo(
    () => tasks.filter((t) => t.dueAt && t.dueAt >= now).sort((a, b) => a.dueAt - b.dueAt),
    [tasks, now],
  );
  const today = upcoming.filter((t) => daysUntil(t.dueAt, now) === 0);
  const weekCount = upcoming.filter((t) => daysUntil(t.dueAt, now) < WEEK).length;
  const published = (data.grades || []).filter((g) => g.status === "published").length;
  const part = useDaypart();
  const recentFiles = (data.materials || []).filter((m) => m.publishedAt && now - m.publishedAt < WEEK * 86400000).length;
  const notifications = useMemo(() => latestNotifications(data.activity), [data.activity]);
  const announcements = useMemo(() => latestAnnouncements(data.sites, allTasks), [data.sites, allTasks]);

  return (
    <div className="space-y-4 sm:space-y-8 xl:space-y-9">
      <header className="grid grid-cols-1 gap-4 min-[720px]:grid-cols-[minmax(0,1fr)_19rem] min-[720px]:items-center xl:gap-8 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div>
          <div className="flex items-center gap-2">
            <span className="chip-ink">01</span>
            <Scramble className="tag max-sm:h-auto max-sm:min-h-6 max-sm:whitespace-normal max-[370px]:px-2 max-[370px]:text-[0.625rem] max-[370px]:tracking-normal" text={`${part.greeting} · ${todayHeading(now)}`} delay={0.05} />
            <DrawRule dotted className="ml-1 hidden min-w-6 flex-1 sm:block" />
          </div>
          <h1 className="mt-3 max-w-[20ch] font-display text-[clamp(1.9rem,8.6vw,2.5rem)] leading-[1.06] font-semibold tracking-[-0.045em] text-balance [word-spacing:0.035em] [overflow-wrap:anywhere] sm:mt-5 lg:text-[clamp(2.65rem,4vw,3.5rem)] xl:text-[3.75rem] 2xl:text-[4rem]">
            <RevealText>{Headline({ active, issues, today, weekCount })}</RevealText>
          </h1>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-ink-3 sm:mt-4 sm:gap-x-3 sm:text-sm">
            <span className="inline-flex items-center gap-2">
              <span className={cn("size-1.5 rounded-full", working ? "live-dot bg-accent text-accent" : active ? "bg-cool" : "bg-ink-3")} />
              {working ? "Şu an kontrol ediliyor" : `Son kontrol ${relative(data.lastFullAt, now)}`}
            </span>
            {active && data.nextFullAt && !working && <span>· Sonraki {time(data.nextFullAt)}</span>}
          </p>
          <Magnetic className="mt-6 hidden w-fit lg:inline-flex">
            <Button className="w-fit" icon={RefreshCw} busy={working || checkBusy} disabled={!active} onClick={onCheck}>
              {working ? "Kontrol ediliyor" : "Şimdi kontrol et"}
            </Button>
          </Magnetic>
        </div>
        <Reveal delay={0.08} y={9} className="min-w-0 sm:max-w-md xl:max-w-none">
          <NextDeadline task={upcoming[0]} onOpen={onOpen} />
        </Reveal>
      </header>

      {(!active || issues.length > 0) && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          role="status"
          className={cn(
            "flex items-center gap-2 rounded-[1.25rem] border px-3 py-2 max-[360px]:flex-wrap sm:gap-3 sm:px-5 sm:py-4",
            !active ? "border-rule bg-card" : issues.some((p) => p.error === "auth") ? "border-hot/30 bg-card" : "border-warm/30 bg-card",
          )}
        >
          {!active ? <PauseCircle className="size-5 shrink-0 text-ink-2" /> : <AlertTriangle className={cn("size-5 shrink-0", issues.some((p) => p.error === "auth") ? "text-hot" : "text-warm")} />}
          <p className="min-w-0 flex-1 text-xs leading-relaxed wrap-anywhere sm:text-sm">
            {!active
              ? "Siteler şu an kontrol edilmiyor. Yeni ödev ve notlardan haberin olmaz."
                : reconnect ? <>{reconnect.name}<span className="max-sm:sr-only"> için yeniden giriş gerekiyor</span></>
                  : issues.map((p) => `${p.name} · ${platformHealth(p, active).label.toLocaleLowerCase("tr")}`).join(" · ")}
          </p>
          <Button variant="outline" size="sm" className="shrink-0 px-2 text-xs max-[360px]:w-full sm:px-3 sm:text-sm"
            onClick={() => navigate(reconnect ? `baglan/${encodeURIComponent(reconnect.id)}` : "siteler")}>
            {reconnect ? "Yeniden bağlan" : "Ayrıntılar"} <ArrowRight className="size-3.5" aria-hidden />
          </Button>
        </motion.div>
      )}

      <Reveal className="relative grid grid-cols-2 gap-y-2 border-y border-rule py-2.5 sm:grid-cols-4 sm:py-5 sm:[&>button:first-of-type]:border-l-0">
        <CornerMarks />
        <Figure value={weekCount} label="Yaklaşan" hint="önümüzdeki 7 gün" onClick={openAgenda} />
        <Figure value={published} label="Açıklanan" hint="not kaydı" onClick={() => navigate("notlar")} />
        <Figure value={recentFiles || (data.materials || []).length} label={recentFiles ? "Yeni dosya" : "Dosya"} hint={recentFiles ? "son 7 gün" : "takip ediliyor"} onClick={() => navigate("dosyalar")} />
        <WeekRing tasks={allTasks} now={now} onClick={() => navigate("duyurular/odev")} />
      </Reveal>

      <section aria-labelledby="agenda-title">
        <AgendaCalendar tasks={allTasks} onOpen={onOpen} now={now} monthRequest={agendaRequest} />
      </section>

      <TodaySection id="feed" index="02" title="Bildirimler" onView={() => navigate("bildirimler")}>
        <ActivityFeed activity={notifications} compact />
      </TodaySection>

      <TodaySection id="notices" index="03" title="Duyurular" onView={() => navigate("duyurular/duyuru")}>
        {announcements.length ? <NoticeList announcements={announcements} /> : (
          <p className="py-6 text-sm text-ink-3">Henüz duyuru yok.</p>
        )}
      </TodaySection>

      <TodaySection id="latest-updates" index="04" title="Son gelişmeler" onView={() => navigate("siteler/haberler")}>
        <UpdatesPreview data={data} now={now} />
      </TodaySection>

      <TodaySection id="platforms" index="05" title="Siteler" onView={() => navigate("siteler")}>
        <PlatformList platforms={data.platforms} active={active} />
      </TodaySection>
    </div>
  );
}
