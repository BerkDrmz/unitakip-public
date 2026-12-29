import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SectionBody, SectionToggle, useSectionOpen } from "./section-collapse.jsx";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  Bell,
  BookMarked,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Mail,
  Megaphone,
  Sparkles,
} from "lucide-react";
import { calendarDay } from "../dates.js";
import { agendaDays, agendaEntries, dateForDay, firstAgendaDay, keyboardDay, monthWindow, moveMonth, waveTasks } from "../lib/agenda-calendar.js";
import { deadlineBucket, deadlineUrgency } from "../lib/deadlines.js";
import { BUCKETS, clean, day, dayNumber, longDay, month, relative, shortWeekday, time, weekday } from "../lib/format.js";
import { platformHealth, platformLabel } from "../lib/meta.js";
import { cn } from "../lib/utils.js";
import { LinkedText } from "./linked-text.jsx";
import { Chip, Empty, PlatformDot, SectionTitle, Segmented } from "./ui/primitives.jsx";

/** Kullanıcının ödev için kendi işaretlediği durum (yalnızca ödevler). */
export function DoneChip({ task, className }) {
  if (task.kind !== "assignment" || typeof task.done !== "boolean") return null;
  return task.done ? (
    <Chip tone="cool" className={className}>
      <Check className="size-3" strokeWidth={2.4} aria-hidden /> Yapıldı
    </Chip>
  ) : (
    <Chip tone="warm" className={className}>
      <CircleDashed className="size-3" strokeWidth={2.2} aria-hidden /> Yapılmadı
    </Chip>
  );
}

export const kindLabel = (kind) =>
  ["exam", "quiz", "event"].includes(kind) ? "Sınav" : kind === "assignment" ? "Ödev" : kind === "grade" ? "Not" : "Duyuru";
const KindIcon = ({ kind, className }) => {
  const Icon = ["exam", "quiz", "event"].includes(kind) ? ClipboardCheck : kind === "assignment" ? FileText : kind === "grade" ? GraduationCap : Megaphone;
  return <Icon className={className} aria-hidden strokeWidth={1.7} />;
};

const stagger = {
  hidden: {},
  show: { transition: { staggerChildren: 0.035 } },
};
const rise = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] } },
};

/* ------------------------------------------------------------------ Yük dalgası */
const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" });
/** İstanbul'da bugünün 00:00'ı (ms). */
function startOfDay(now) {
  const p = Object.fromEntries(clockFmt.formatToParts(now).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
  return now - ((p.hour * 60 + p.minute) * 60 + p.second) * 1000 - (now % 1000);
}
const WAVE_W = 1400;
const WAVE_H = 100;
const SAMPLES = 140;
const SIGMA = 0.42; // gün: her teslim yarım günlük bir tepe çizer
const weightOf = (t) => (["exam", "quiz"].includes(t.kind) ? 1.6 : t.kind === "assignment" ? 1 : 0.7);

/**
 * Ajandanın altındaki iş yükü dağı: her teslim, saatine oturan yumuşak bir tepe; üst üste binen teslimler zirve yapar.
 * Çizginin rengi aciliyeti izler (ilk 2 gün kırmızı, 4 güne dek amber, sonrası vurgu). "Şimdi" iğnesi gün içinde
 * dakikası dakikasına ilerler. Teslim "Yapıldı" işaretlenince dağ yumuşakça çöker. Süs; özet ekran okuyucuya yazılır.
 */
function LoadWave({ entries, days, now }) {
  const reduce = useReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const start = startOfDay(now);
  const span = days * 86400000;
  const wave = useMemo(() => {
    const points = waveTasks(entries, calendarDay(start), days)
      .map((t) => ({ x: Math.max(0, (t.dueAt - start) / 86400000), w: weightOf(t) }));
    const ys = Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const x = (i / SAMPLES) * days;
      return points.reduce((sum, p) => sum + p.w * Math.exp(-(((x - p.x) / SIGMA) ** 2) / 2), 0);
    });
    const max = Math.max(...ys);
    const scale = Math.max(max, 1.6);
    const yAt = (v) => WAVE_H - 4 - (v / scale) * (WAVE_H - 14);
    const line = ys.map((v, i) => `${i ? "L" : "M"}${((i / SAMPLES) * WAVE_W).toFixed(1)} ${yAt(v).toFixed(2)}`).join(" ");
    const peak = ys.indexOf(max);
    return { line, area: `${line} L${WAVE_W} ${WAVE_H} L0 ${WAVE_H} Z`, ys, yAt, peak, max, count: points.length };
  }, [entries, start, days]);

  const nowX = ((now - start) / span) * 100;
  const nowY = (wave.yAt(wave.ys[Math.round((nowX / 100) * SAMPLES)] || 0) / WAVE_H) * 100;
  const peakX = (wave.peak / SAMPLES) * 100;
  const peakY = (wave.yAt(wave.max) / WAVE_H) * 100;
  const peakDay = start + Math.min(days - 1, Math.floor((wave.peak / SAMPLES) * days)) * 86400000 + 43200000;
  const showPeak = wave.max >= 1.45 && Math.abs(peakX - nowX) > 3;
  const reveal = reduce ? {} : { initial: { clipPath: "inset(0 100% 0 0)" }, animate: { clipPath: "inset(0 0% 0 0)" }, transition: { duration: 0.4, ease: [0.23, 1, 0.32, 1] } };

  return (
    <div className="relative mt-6 mb-5 h-14">
      <p className="sr-only">
        {wave.count ? `Önümüzdeki ${days} günde ${wave.count} kayıt. En yoğun gün ${weekday(peakDay)}.` : "Yaklaşan ödev veya sınav yok."}
      </p>
      <motion.svg aria-hidden viewBox={`0 0 ${WAVE_W} ${WAVE_H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" {...reveal}>
        <defs>
          <linearGradient id={`wave-tone-${uid}`} gradientUnits="userSpaceOnUse" x1="0" x2={WAVE_W} y1="0" y2="0">
            <stop offset="0" stopColor="var(--hot)" />
            <stop offset={2 / days - 0.01} stopColor="var(--hot)" />
            <stop offset={2 / days + 0.03} stopColor="var(--warm)" />
            <stop offset={4 / days - 0.01} stopColor="var(--warm)" />
            <stop offset={4 / days + 0.04} stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--accent)" />
          </linearGradient>
          <linearGradient id={`wave-fade-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id={`wave-mask-${uid}`}>
            <rect width={WAVE_W} height={WAVE_H} fill={`url(#wave-fade-${uid})`} />
          </mask>
        </defs>
        {/* Gün sınırları: cetvel çentikleri */}
        {Array.from({ length: days + 1 }, (_, i) => (
          <line key={i} x1={(i / days) * WAVE_W} x2={(i / days) * WAVE_W} y1={WAVE_H - 7} y2={WAVE_H} stroke="var(--rule-strong)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        <line x1="0" x2={WAVE_W} y1={WAVE_H - 0.5} y2={WAVE_H - 0.5} stroke="var(--rule)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <motion.path initial={false} animate={{ d: wave.area }} transition={{ duration: reduce ? 0 : 0.35, ease: [0.23, 1, 0.32, 1] }} fill={`url(#wave-tone-${uid})`} opacity="0.16" mask={`url(#wave-mask-${uid})`} />
        <motion.path
          initial={false}
          animate={{ d: wave.line }}
          transition={{ duration: reduce ? 0 : 0.35, ease: [0.23, 1, 0.32, 1] }}
          fill="none"
          stroke={`url(#wave-tone-${uid})`}
          strokeWidth="1.75"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </motion.svg>

      {/* Şimdi iğnesi */}
      <motion.div aria-hidden className="pointer-events-none absolute inset-y-0 w-px" style={{ left: `${nowX}%` }} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
        <span className="absolute inset-y-0 left-0 w-px bg-gradient-to-b from-transparent via-ink/50 to-ink/70" />
        <span className="live-dot absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink text-ink ring-2 ring-paper" style={{ top: `${nowY}%`, left: 0.5 }} />
        <span style={{ transform: `translateX(${nowX < 4 ? "-4px" : nowX > 96 ? "calc(-100% + 4px)" : "-50%"})` }} className="absolute top-full mt-1.5 font-mono text-[0.5625rem] font-semibold tracking-[0.12em] whitespace-nowrap text-ink-2 uppercase">Şimdi {time(now)}</span>
      </motion.div>

      {/* En yoğun an */}
      {showPeak && (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute"
          style={{ left: `${peakX}%`, top: `${peakY}%` }}
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.3 }}
        >
          <span className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-paper" />
          <span className={cn("absolute bottom-1.5 rounded-full border border-rule bg-card px-1.5 py-px font-mono text-[0.625rem] font-semibold tracking-[0.04em] whitespace-nowrap text-ink-2 uppercase shadow-lift",
            peakX < 9 ? "left-0" : peakX > 91 ? "right-0" : "-translate-x-1/2")}>
            En yoğun · {shortWeekday(peakDay)}
          </span>
        </motion.div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Etkileşimli ajanda */
const monthHeading = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", month: "long", year: "numeric" });
const agendaKinds = [
  ["Ödev", "rounded-full bg-cool"],
  ["Sınav", "rotate-45 rounded-[1px] bg-accent"],
  ["Duyuru", "rounded-[1px] bg-ink-3"],
];

function DayMarks({ items, selected = false }) {
  return (
    <span className="flex h-2 items-center justify-center gap-1" aria-hidden>
      {agendaKinds.map(([kind, style]) => items.some((item) => kindLabel(item.kind) === kind) && (
        <span key={kind} className={cn("size-1.5", style, selected && "bg-paper")} />
      ))}
    </span>
  );
}

function dayLabel({ key, items }, today) {
  const at = dateForDay(key);
  const kinds = agendaKinds.map(([kind]) => {
    const count = items.filter((item) => kindLabel(item.kind) === kind).length;
    return count && `${count} ${kind.toLocaleLowerCase("tr")}`;
  }).filter(Boolean);
  return `${longDay(at)} ${weekday(at)}${key === today ? ", bugün" : ""}, ${kinds.join(", ") || "kayıt yok"}`;
}

function MonthGrid({ days, first, end, today, selected, select, controls }) {
  const active = useRef(null);
  const moveFocus = useRef(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (moveFocus.current) active.current?.focus();
    moveFocus.current = false;
  }, [selected]);

  function navigate(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = keyboardDay(selected, event.key);
    if (next == null) return;
    event.preventDefault();
    if (next === selected) return;
    moveFocus.current = true;
    select(next);
  }

  return (
    <div role="grid" aria-label={monthHeading.format(dateForDay(first))} aria-describedby={`${controls}-keys`} onKeyDown={navigate}>
      <div role="row" className="mb-1 grid grid-cols-7 text-center text-xs font-medium text-ink-3">
        {days.slice(0, 7).map(({ key }) => (
          <span key={key} role="columnheader" aria-label={weekday(dateForDay(key))}>
            {shortWeekday(dateForDay(key))}
          </span>
        ))}
      </div>
      {Array.from({ length: days.length / 7 }, (_, row) => (
        <div key={row} role="row" className="grid grid-cols-7">
          {days.slice(row * 7, row * 7 + 7).map((cell) => {
            const { key, items } = cell;
            const isActive = key === selected;
            const outside = key < first || key >= end;
            return (
              <div key={key} role="gridcell" aria-selected={isActive}>
                <button
                  type="button"
                  ref={isActive ? active : null}
                  tabIndex={isActive ? 0 : -1}
                  aria-current={key === today ? "date" : undefined}
                  aria-controls={controls}
                  aria-label={dayLabel(cell, today)}
                  onClick={event => {
                    moveFocus.current = outside;
                    select(key, event.detail > 0);
                  }}
                  className="group grid min-h-11 w-full touch-manipulation place-items-center rounded-xl focus-visible:-outline-offset-2"
                >
                  <span className={cn(
                    "relative isolate flex min-h-10 w-10 max-w-full flex-col items-center justify-center gap-0.5 rounded-xl pt-1 text-sm font-medium tabular transition-colors duration-150",
                    !isActive && "group-hover:bg-wash group-active:bg-accent-soft",
                    outside && "text-ink-3",
                    items.length > 0 && "font-semibold",
                    key === today && !isActive && "bg-accent-soft font-semibold text-accent ring-1 ring-accent/40 ring-inset",
                    isActive && "font-semibold text-paper",
                  )}>
                    {isActive && (
                      <motion.span aria-hidden className="absolute inset-0 -z-10 rounded-xl bg-ink"
                        layoutId={reduce ? undefined : controls + "-selected"}
                        transition={{ type: "spring", stiffness: 660, damping: 44 }} />
                    )}
                    {dayNumber(dateForDay(key))}
                    <DayMarks items={items} selected={isActive} />
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Tek düğme hem tarihi hem de altındaki yoğunluk grafiğinin aynı gününü kapsar. */
function AgendaStrip({ days, entries, selected, select, now, controls }) {
  const scroller = useRef(null);
  const active = useRef(null);
  const moveFocus = useRef(false);
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    const box = scroller.current, button = active.current;
    if (!box || !button) return;
    if (moveFocus.current) button.focus();
    moveFocus.current = false;
    const keepVisible = () => {
      const left = button.offsetLeft;
      if (left < box.scrollLeft || left + button.offsetWidth > box.scrollLeft + box.clientWidth) {
        box.scrollLeft = left + (button.offsetWidth - box.clientWidth) / 2;
      }
    };
    keepVisible();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(keepVisible);
    observer.observe(box);
    return () => observer.disconnect();
  }, [selected]);

  function navigate(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const start = days[0].key, end = days.at(-1).key;
    const target = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: start, End: end }[event.key];
    if (!Number.isInteger(target)) return;
    event.preventDefault();
    if (target !== selected && target >= start && target <= end) {
      moveFocus.current = true;
      select(target);
    }
  }

  return (
    <div ref={scroller} className="no-scrollbar overflow-x-auto">
      <div className="relative min-w-[40rem]">
        <ol className="grid grid-cols-14" aria-label="Önümüzdeki 14 gün" aria-describedby={`${controls}-keys`} onKeyDown={navigate}>
          {days.map((cell, i) => {
            const isSelected = selected === cell.key;
            return (
              <li key={cell.key}>
                <button type="button" ref={isSelected ? active : null} tabIndex={isSelected ? 0 : -1}
                  onClick={event => select(cell.key, event.detail > 0)} aria-pressed={isSelected}
                  aria-label={dayLabel(cell, days[0].key)} aria-controls={controls}
                  aria-current={i === 0 ? "date" : undefined}
                  className="relative isolate w-full rounded-xl px-0.5 pt-1 pb-28 @min-[50rem]:px-1 transition-colors hover:bg-wash/80 focus-visible:-outline-offset-2"
                >
                  {isSelected && (
                    <motion.span aria-hidden layoutId={reduce ? undefined : controls + "-selected-day"}
                      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                      className="pointer-events-none absolute inset-x-1 bottom-7 top-16 -z-10 rounded-b-lg bg-gradient-to-b from-ink/[0.055] to-transparent" />
                  )}
                  <span className={cn(
                    "flex min-h-18 flex-col items-center justify-center gap-1.5 rounded-2xl transition-colors",
                    isSelected ? "bg-ink text-paper" : i === 0 && "ring-1 ring-inset ring-rule-strong",
                  )}>
                    <span className="text-[0.6875rem] font-medium">{i === 0 ? "Bugün" : shortWeekday(dateForDay(cell.key))}</span>
                    <span className="text-xl leading-none font-semibold tabular">{dayNumber(dateForDay(cell.key))}</span>
                    <DayMarks items={cell.items} selected={isSelected} />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="pointer-events-none absolute inset-x-0 bottom-2">
          <LoadWave entries={entries} days={days.length} now={now} />
        </div>
      </div>
    </div>
  );
}

function DayPanel({ id, selected, items, onOpen, nextDays, select }) {
  const reduce = useReducedMotion();
  const heading = useRef(null);
  const moveFocus = useRef(false);
  const at = dateForDay(selected);
  useEffect(() => {
    if (moveFocus.current) heading.current?.focus();
    moveFocus.current = false;
  }, [selected]);
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex min-w-0 flex-col p-4 @min-[28rem]:p-6">
      <h3 ref={heading} tabIndex={-1} id={`${id}-heading`} aria-live="polite" aria-atomic="true" className="flex scroll-mt-24 flex-wrap items-center gap-2 font-display text-lg font-semibold">
        {day(at)} {weekday(at)}
        <span className="rounded-full bg-wash px-2.5 py-1 text-xs font-medium text-ink-2 tabular">{items.length} kayıt</span>
      </h3>
      <motion.div key={selected} initial={reduce ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
        {items.length === 0 ? (
          <p className="pt-3 text-sm text-ink-3">Bu gün için kayıt yok.</p>
        ) : (
          <ul className="-mx-2 mt-2 divide-y divide-rule">
            {items.map((task) => {
              const room = clean(task.location || task.fields?.Derslik || task.fields?.Salon);
              const course = clean(task.course) || platformLabel(task.platform);
              const end = task.endAt > task.dueAt && Number.isFinite(new Date(task.endAt).getTime());
              return (
                <li key={task.id}>
                  <button type="button" onClick={() => onOpen(task)} aria-haspopup="dialog"
                    className="group flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-wash"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
                        <DayMarks items={[task]} />
                        {kindLabel(task.kind)}
                        <span className="font-semibold text-ink tabular">
                          {task.allDay ? "Tüm gün" : `${time(task.dueAt)}${end ? `–${time(task.endAt)}` : ""}`}
                        </span>
                        <DoneChip task={task} />
                      </span>
                      <span className={cn("mt-1.5 block text-[0.9375rem] leading-snug font-semibold wrap-anywhere", task.done && "text-ink-3 line-through")}>
                        {clean(task.title)}
                      </span>
                      <span className="mt-1 block text-[0.8125rem] wrap-anywhere text-ink-3">
                        {[course, room && `Derslik ${room}`].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-ink-3 transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </motion.div>
      {nextDays.length > 0 && (
        <div className="mt-auto pt-6">
          <p className="mb-1 text-xs font-semibold text-ink-3">Sonraki günler</p>
          {nextDays.map(({ first, task }) => (
            <button key={first} type="button" aria-controls={id} aria-label={`${longDay(dateForDay(first))} kayıtlarını göster, ${clean(task.title)}`}
              onClick={() => {
                moveFocus.current = true;
                select(first);
              }}
              className="flex min-h-11 w-full items-center gap-2 border-t border-rule text-left text-[0.8125rem] transition-colors hover:text-accent"
            >
              <span className="w-12 shrink-0 font-medium text-ink-3 tabular">{day(dateForDay(first))}</span>
              <DayMarks items={[task]} />
              <span className="min-w-0 flex-1 truncate">{clean(task.title)}</span>
              <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export function AgendaCalendar({ roadDay, tasks, now = Date.now(), onOpen, monthRequest = 0 }) {
  const id = useId();
  const [open, setOpen] = useSectionOpen("agenda");
  const [mode, setMode] = useState(monthRequest ? "month" : "strip");
  const titleButton = useRef(null);
  const lastMode = useRef(mode);
  useEffect(() => {
    if (!monthRequest) return;
    setOpen(true);
    setMode("month");
    const frame = requestAnimationFrame(() => {
      const button = titleButton.current;
      button?.focus({ preventScroll: true });
      button?.closest("section")?.scrollIntoView({ block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [monthRequest, setOpen]);
  // Başlık ekranın altında kalmışsa yeni görünümü menülerin arasına getir.
  // Ok tuşlarıyla görünüm değiştirirken odak seçili düğmede kalır.
  useLayoutEffect(() => {
    if (lastMode.current === mode) return;
    lastMode.current = mode;
    const section = titleButton.current?.closest("section");
    const dates = section?.querySelector('[role="grid"], ol');
    if (dates && dates.getBoundingClientRect().bottom > window.innerHeight - 86) {
      section.scrollIntoView({ block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }, [mode]);
  const today = calendarDay(now);
  const entries = useMemo(() => agendaEntries(tasks), [tasks]);
  // Bir ödevin durumu değiştiğinde açık gün ve ayrıntı penceresinin odak noktası korunur.
  const [choice, setChoice] = useState(() => firstAgendaDay(entries, now));
  useEffect(()=>{
    if (!roadDay || roadDay.key<today || roadDay.key>=today+14) return;
    setChoice(roadDay.key);
    if(roadDay.expand) setOpen(true);
  },[roadDay,today,setOpen]);
  const inStrip = (key) => key >= today && key < today + 14;
  const monthly = mode === "month";
  const selected = monthly || inStrip(choice) ? choice : firstAgendaDay(entries, now);
  const { start, length, first, end } = monthly ? monthWindow(selected) : { start: today, length: 14 };
  const days = useMemo(() => agendaDays(entries, start, length), [entries, start, length]);
  const items = days[selected - start].items;
  const nextDays = [];
  if (items.length < 3) {
    for (const entry of entries) {
      if (entry.first <= selected || entry.task.done || entry.first === nextDays.at(-1)?.first) continue;
      nextDays.push(entry);
      if (nextDays.length === 2) break;
    }
  }

  function select(key, reveal = false) {
    if (!inStrip(key)) setMode("month");
    setChoice(key);
    if (!reveal) return;
    // Telefonda ayrıntılar ızgaranın altında. Yalnızca dokunulan günün ilk
    // kaydı alt menünün arkasındaysa gerektiği kadar kaydır.
    requestAnimationFrame(() => {
      const panel = document.getElementById(id);
      if (!panel || panel.offsetTop <= panel.previousElementSibling.offsetTop) return;
      const bounds = panel.getBoundingClientRect();
      const hidden = Math.min(bounds.bottom, bounds.top + 160) + 86 - window.innerHeight;
      if (hidden > 0) window.scrollBy({
        top: hidden,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    });
  }

  const navStyle = "grid size-11 place-items-center rounded-full text-ink-2 transition-colors hover:bg-wash hover:text-ink";
  const views = (
    <Segmented label="Takvim görünümü" value={mode} layoutId={id} onChange={(value) => {
      setOpen(true);
      if (value === "strip" && !inStrip(selected)) setChoice(firstAgendaDay(entries, now));
      setMode(value);
    }} options={[["month", "Ay"], ["strip", "14 gün"]]} />
  );
  return (
    <>
      <SectionTitle id="agenda-title" index="01" className="mb-0 gap-x-1 sm:gap-x-3" aside={
        <div className="flex items-center sm:gap-2">
          {views}
          <SectionToggle title="Ajanda" controls={id + "-calendar"} open={open} setOpen={setOpen} />
        </div>
      } title={
        <button ref={titleButton} type="button" aria-controls={id + "-calendar"} aria-pressed={monthly}
          onClick={() => { setOpen(true); setMode("month"); }} className="hit-area group inline-flex items-center gap-2 hover:text-accent">
          Ajanda <CalendarDays aria-hidden className="size-4 text-ink-3 group-hover:text-accent max-[365px]:hidden" />
        </button>
      } />
      <SectionBody id={id + "-calendar"} open={open}>
        <div className={cn("@container mt-2 sm:mt-4", monthly && "rounded-[1.25rem] border border-rule bg-card shadow-lift")}>
          {monthly && (
            <div className="flex flex-wrap items-center justify-between gap-1 border-b border-rule p-2 @min-[28rem]:px-5">
              <h3 className="pl-1 font-display text-base font-semibold @min-[28rem]:text-lg" aria-live="polite">
                {monthHeading.format(dateForDay(selected))}
              </h3>
              <div className="flex items-center">
                <button type="button" aria-label="Önceki ay" onClick={() => select(moveMonth(selected, -1))} className={navStyle}>
                  <ChevronLeft className="size-4" aria-hidden />
                </button>
                <button type="button" aria-label="Bugünü göster" aria-controls={id} onClick={() => select(today)}
                  className="min-h-11 rounded-full px-2 text-sm font-medium text-ink-2 transition-colors hover:bg-wash">Bugün</button>
                <button type="button" aria-label="Sonraki ay" onClick={() => select(moveMonth(selected, 1))} className={navStyle}>
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              </div>
            </div>
          )}
          <div className={cn("grid min-w-0", monthly && "@min-[43rem]:grid-cols-[1.1fr_1fr]")}>
            <div className={cn(
              "min-w-0", monthly && "border-b border-rule px-2 pt-5 pb-4 @min-[28rem]:px-5",
              monthly && "@min-[43rem]:border-r @min-[43rem]:border-b-0",
            )}>
              <p id={`${id}-keys`} className="sr-only">
                {monthly ? "Ok tuşlarıyla günü, Page Up ve Page Down ile ayı değiştir." : "Sağ ve sol ok tuşlarıyla günü değiştir."}
              </p>
              {monthly
                ? <MonthGrid days={days} first={first} end={end} selected={selected} today={today} select={select} controls={id} />
                : <AgendaStrip days={days} entries={entries} selected={selected} select={select} now={now} controls={id} />}
              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-ink-3">
                {agendaKinds.map(([kind, style]) => (
                  <span className="inline-flex items-center gap-2" key={kind}>
                    <span aria-hidden className={cn("size-1.5", style)} />{kind}
                  </span>
                ))}
              </div>
            </div>
            <DayPanel id={id} selected={selected} items={items} onOpen={onOpen} nextDays={nextDays} select={select} />
          </div>
        </div>
      </SectionBody>
    </>
  );
}

/* ------------------------------------------------------------------ Teslim satırı */
export function DeadlineRow({ task, onOpen, now = Date.now(), grouped = false }) {
  const u = deadlineUrgency(task, now);
  const times = task.dueAt && !task.allDay
    ? [time(task.dueAt), task.kind === "exam" && task.endAt && time(task.endAt)].filter(Boolean).join("–")
    : "";
  const label = grouped && !u.ongoing ? times || (u.past ? u.label : "Tüm gün") : u.label;
  const course = clean(task.course) || platformLabel(task.platform);
  return (
    <motion.li variants={rise} layout="position">
      <button
        onClick={() => onOpen(task)}
        className={cn(
          // Ana sayfadaki uzun süre etiketi alta iner. Gruplu listede tarih solda, saat sağda.
          "group row-sweep grid w-full grid-cols-[3.25rem_1fr] items-center gap-x-4 gap-y-2 rounded-2xl px-3 py-3.5 text-left sm:grid-cols-[3.75rem_1fr_auto_1.25rem] sm:gap-y-1 sm:px-4",
          grouped && "grid-cols-[2.75rem_minmax(0,1fr)_auto] gap-x-2.5 px-1 sm:gap-x-4 sm:px-4",
          !grouped && (u.past || task.done === true) && "opacity-70",
        )}
      >
        <span className={cn("flex flex-col items-center justify-center self-stretch border-r border-rule pr-3 sm:self-auto sm:pr-4",
          !grouped && "max-sm:row-span-2")}>
          {task.dueAt ? (
            <>
              <span className="font-display text-xl leading-none font-semibold tabular">{dayNumber(task.dueAt)}</span>
              <span className="mt-0.5 font-mono text-[0.625rem] tracking-[0.08em] text-ink-3 uppercase">{month(task.dueAt)}</span>
            </>
          ) : (
            <span className="font-display text-lg text-ink-3">—</span>
          )}
        </span>
        <span className="min-w-0">
          <span className={cn("block font-medium wrap-anywhere text-ink transition-transform duration-300 ease-[var(--ease-out)] group-hover:translate-x-1", task.done === true && "line-through decoration-ink-3/60")}>{clean(task.title)}</span>
          <span className={cn("mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-ink-3",
            grouped && "max-sm:gap-x-1.5 max-sm:text-xs")}>
            <span className="inline-flex min-w-0 items-center gap-2 wrap-anywhere">
              <PlatformDot platform={task.platform} />
              <span>
                {course}
                {task.kind === "exam" && task.location && task.dueAt && (
                  <> · {!grouped && times && `${times} · `}Derslik {clean(task.location)}</>
                )}
              </span>
            </span>
            <span className="hidden shrink-0 items-center gap-1 sm:inline-flex">
              <span aria-hidden>·</span>
              <KindIcon kind={task.kind} className="size-3.5" />
              {kindLabel(task.kind)}
            </span>
          </span>
        </span>
        <span className={cn("flex items-center gap-1.5 sm:justify-self-end",
          grouped ? "flex-col justify-self-end sm:flex-row" : "col-start-2 flex-wrap justify-self-start sm:col-start-auto")}>
          <DoneChip task={task} className={grouped ? "max-sm:px-2 max-sm:text-[0.625rem]" : undefined} />
          {task.done !== true && (!grouped || Boolean(task.dueAt)) && (
            <Chip tone={u.tone} className={grouped ? "px-2.5 text-xs normal-case max-sm:px-2 max-sm:text-[0.6875rem]" : undefined}>
              {label}
            </Chip>
          )}
          {grouped && <span className="text-xs text-ink-3 sm:hidden">{kindLabel(task.kind)}</span>}
        </span>
        <ChevronRight className="hidden size-4 text-ink-3 transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden />
      </button>
    </motion.li>
  );
}

export function DeadlineList({ tasks, onOpen, now = Date.now(), grouped = false }) {
  return (
    <motion.ul variants={stagger} initial="hidden" animate="show" className="-mx-1 divide-y divide-rule/60 sm:-mx-2">
      {tasks.map((t) => (
        <DeadlineRow key={t.id} task={t} onOpen={onOpen} now={now} grouped={grouped} />
      ))}
    </motion.ul>
  );
}

/** Zaman kovalarına göre gruplanmış ajanda listesi. */
export function DeadlineGroups({ tasks, onOpen, showPast = false, onTogglePast, now = Date.now() }) {
  const groups = useMemo(() => {
    const map = new Map(BUCKETS.map(([id]) => [id, []]));
    for (const t of tasks) map.get(deadlineBucket(t, now)).push(t);
    for (const [id, list] of map)
      list.sort((a, b) => (id === "past" ? (b.dueAt || 0) - (a.dueAt || 0) : (a.dueAt || Infinity) - (b.dueAt || Infinity)));
    return BUCKETS.map(([id, label]) => ({ id, label, items: map.get(id) })).filter((g) => g.items.length);
  }, [tasks, now]);

  // Görünümde yalnızca tarihi geçmiş kayıt varsa (ör. tek site süzgeci) liste boş görünmesin diye açık gelir.
  const onlyPast = groups.length === 1 && groups[0].id === "past";
  return (
    <div className="space-y-5 sm:space-y-7">
      {groups.map((g) =>
        g.id === "past" && !showPast && !onlyPast ? (
          <button
            key={g.id}
            aria-expanded={false}
            onClick={onTogglePast}
            className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-rule-strong px-5 py-4 text-left text-sm text-ink-2 transition-colors hover:border-ink-3 hover:text-ink"
          >
            <span className="font-display text-[0.9375rem]">Tarihi geçenler</span>
            <span className="tabular text-ink-3">{g.items.length}</span>
            <span className="ml-auto text-[0.8125rem] font-medium">Göster</span>
          </button>
        ) : (
          <section key={g.id} aria-labelledby={`bucket-${g.id}`}>
            <div className="mb-1 flex items-baseline gap-3 px-1">
              <h2 id={`bucket-${g.id}`} className="font-display text-base font-semibold">
                {g.label}
              </h2>
              <span className="text-sm text-ink-3 tabular">{g.items.length}</span>
              <span className="rule-dashed h-px flex-1 self-center" aria-hidden />
              {g.id === "past" && !onlyPast && (
                <button onClick={onTogglePast} aria-expanded={true} aria-label="Tarihi geçenleri gizle" className="hit-area text-[0.8125rem] font-medium text-ink-3 hover:text-ink">
                  Gizle
                </button>
              )}
            </div>
            <DeadlineList tasks={g.items} onOpen={onOpen} now={now} grouped />
          </section>
        ),
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Akış */
function ActivityIcon({ entry }) {
  const Icon =
    entry.type === "test"
      ? Mail
      : entry.category === "grade"
        ? GraduationCap
        : entry.category === "exam"
          ? ClipboardCheck
          : entry.category === "material"
            ? BookMarked
            : entry.type === "notice"
              ? Bell
              : Sparkles;
  const tone =
    entry.category === "grade"
      ? "bg-cool-soft text-cool"
      : entry.category === "exam"
        ? "bg-accent-soft text-accent"
        : entry.type === "notice"
          ? "bg-warm-soft text-warm"
          : "bg-wash text-ink-2";
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-2xl", tone)}>
      <Icon className="size-[1.05rem]" strokeWidth={1.8} aria-hidden />
    </span>
  );
}

export function ActivityFeed({ activity, compact = false }) {
  if (!activity.length)
    return (
      <Empty icon={Bell} title="Şimdilik sessiz" className={compact ? "py-8" : undefined}>
        Bir şey değiştiğinde burada ve e-posta kutunda görünecek.
      </Empty>
    );
  return (
    <motion.ol variants={stagger} initial="hidden" animate="show" className="relative space-y-1">
      {activity.map((e) => (
        <motion.li key={e.id} variants={rise} className="flex gap-3.5 rounded-2xl px-2 py-3">
          <ActivityIcon entry={e} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm leading-snug font-medium wrap-anywhere"><LinkedText text={clean(e.title)} /></p>
              <time className="shrink-0 text-xs text-ink-3 tabular" dateTime={e.sentAt ? new Date(e.sentAt).toISOString() : undefined}>
                {compact ? relative(e.sentAt) : time(e.sentAt)}
              </time>
            </div>
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-ink-3">
              {e.platform && e.platform !== "system" && <PlatformDot platform={e.platform} />}
              <span className="min-w-0 wrap-anywhere">
                {platformLabel(e.platform)}
                {e.course ? ` · ${clean(e.course)}` : ""}
              </span>
            </p>
            {e.detail && !compact && (
              <p className="mt-2 rounded-2xl border-l-2 border-rule-strong bg-wash/60 px-3 py-2 text-[0.8125rem] leading-relaxed whitespace-pre-line wrap-anywhere text-ink-2 tabular">
                <LinkedText text={clean(e.detail)} />
              </p>
            )}
          </div>
        </motion.li>
      ))}
    </motion.ol>
  );
}

/* ------------------------------------------------------------------ Platform listesi */
export function PlatformList({ platforms, active }) {
  return (
    <ul className="@container divide-y divide-rule/70">
      {platforms.map((p) => {
        const h = platformHealth(p, active);
        return (
          <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-3.5 @min-[22rem]:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
            <PlatformDot platform={p.id} className="size-2.5" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold wrap-anywhere">{p.name}</p>
              <p className="text-xs text-ink-3">
                {p.lastSuccess ? `Son kontrol ${relative(p.lastSuccess)}` : "Henüz kontrol edilmedi"}
                {p.retrying ? " · Tekrar kontrol planlandı" : p.partialCount ? ` · ${p.partialCount} bölüm eksik` : ""}
              </p>
            </div>
            <Chip tone={h.tone} dot className="justify-self-start @max-[22rem]:col-start-2">
              {h.label}
            </Chip>
            <a
              href={p.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`${p.name} sitesini aç`}
              className="grid size-9 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-wash hover:text-ink @max-[22rem]:col-start-3 @max-[22rem]:row-start-1"
            >
              <ArrowUpRight className="size-4" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
