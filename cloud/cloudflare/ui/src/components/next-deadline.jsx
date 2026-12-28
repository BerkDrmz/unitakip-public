import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, CalendarCheck } from "lucide-react";
import { kindLabel } from "./agenda.jsx";
import { PlatformDot } from "./ui/primitives.jsx";
import { CornerMarks, EASE_OUT } from "./motion.jsx";
import { clean, longDay, time } from "../lib/format.js";
import { platformLabel } from "../lib/meta.js";
import { cn } from "../lib/utils.js";

const WEEK_MS = 7 * 86400000;

/** Saniyede bir güncellenen saat; sekme gizliyken durur (pil ve işlemci harcamaz). */
function useSecond() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer;
    const schedule = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      // Saniye sınırına hizalanır: rakamlar hep aynı anda döner.
      timer = setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, 1000 - (Date.now() % 1000) + 5);
    };
    const onVisible = () => {
      setNow(Date.now());
      schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return now;
}

/** Tek rakam: değiştiğinde eskisi yukarı çıkar, yenisi alttan gelir. Kırpma yalnızca dikeyde. */
function Digit({ value }) {
  const reduce = useReducedMotion();
  return (
    <span className="relative inline-block w-[0.62em] text-center [clip-path:inset(0_-0.2em)]">
      {reduce ? (
        value
      ) : (
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={value}
            className="inline-block"
            initial={{ y: "-36%", opacity: 0 }}
            animate={{ y: "0%", opacity: 1 }}
            exit={{ y: "36%", opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE_OUT }}
          >
            {value}
          </motion.span>
        </AnimatePresence>
      )}
    </span>
  );
}

function Unit({ value, label, pad = 2 }) {
  const digits = String(value).padStart(pad, "0").split("");
  return (
    <span className="flex flex-col items-start">
      <span className="flex font-mono leading-none font-medium tracking-[-0.04em] tabular">
        {digits.map((d, i) => (
          <Digit key={digits.length - i} value={d} />
        ))}
      </span>
      <span className="mt-2 font-mono text-[0.625rem] tracking-[0.12em] text-ink-3 uppercase">{label}</span>
    </span>
  );
}

const Sep = () => (
  <span aria-hidden className="mx-[0.084em] self-start font-mono leading-none text-ink-3/50">
    :
  </span>
);

/**
 * Bugün sayfasının sağındaki canlı sayaç: henüz yapılmamış en yakın teslime kalan süre (gün:saat:dakika:saniye),
 * yedi günlük pencerede ne kadarının geçtiğini gösteren çubuk ve kaydın kısa künyesi. Ekran okuyucuya saniyeler
 * okunmaz; dakikada bir güncellenen özet cümle okunur.
 */
export function NextDeadline({ task, onOpen, className }) {
  const now = useSecond();
  if (!task)
    return (
      <div className={cn("spotlight relative rounded-[1.25rem] border border-rule/70 bg-card/80 p-6 backdrop-blur-sm", className)}>
        <CornerMarks />
        <p className="eyebrow">Sıradaki teslim</p>
        <p className="mt-4 flex items-center gap-2.5 font-display text-xl font-semibold">
          <CalendarCheck className="size-5 text-cool" strokeWidth={1.8} aria-hidden />
          Bekleyen teslim yok
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-3">Sitelerde yeni bir ödev ya da sınav göründüğünde sayaç burada başlar.</p>
      </div>
    );
  const isAssignment = task.kind === "assignment";
  const heading = isAssignment ? "Sıradaki teslim" : kindLabel(task.kind) === "Sınav" ? "Sıradaki sınav" : "Sıradaki duyuru";
  const left = Math.max(0, task.dueAt - now);
  const days = Math.floor(left / 86400000);
  const hours = Math.floor((left % 86400000) / 3600000);
  const minutes = Math.floor((left % 3600000) / 60000);
  const seconds = Math.floor((left % 60000) / 1000);
  const elapsed = Math.min(1, Math.max(0, 1 - left / WEEK_MS));
  const tone = left < 86400000 ? "hot" : left < 3 * 86400000 ? "warm" : "accent";
  const summary = `${days ? `${days} gün ` : ""}${hours} saat ${minutes} dakika kaldı`;
  return (
    <button
      type="button"
      onClick={() => onOpen(task)}
      className={cn(
        "spotlight deadline-card group @container relative w-full rounded-[1.25rem] border border-rule/70 bg-card/80 p-4 text-left backdrop-blur-sm transition-colors hover:border-rule-strong sm:p-6",
        className,
      )}
      aria-label={`${heading}${isAssignment ? ": " + clean(task.title) : ""}, ${summary}. Ayrıntıları aç`}
    >
      <CornerMarks />
      <span className="flex items-center justify-between gap-3">
        <span className="eyebrow flex items-center gap-2">
          <span
            className={cn("live-dot size-1.5 rounded-full", tone === "hot" ? "bg-hot text-hot" : tone === "warm" ? "bg-warm text-warm" : "bg-accent text-accent")}
            aria-hidden
          />
          {heading}
        </span>
        <ArrowUpRight
          className="size-4 text-ink-3 transition-transform duration-300 ease-[var(--ease-out)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink"
          aria-hidden
        />
      </span>
      <span aria-hidden className={cn("mt-3 flex items-start sm:mt-5", days > 99 ? "text-[min(11cqi,2.6rem)]" : days ? "text-[min(12.6cqi,2.6rem)]" : "text-[min(16cqi,2.6rem)]")}>
        {days > 0 && (
          <>
            <Unit value={days} label="gün" pad={days > 99 ? 3 : 2} />
            <Sep />
          </>
        )}
        <Unit value={hours} label="saat" />
        <Sep />
        <Unit value={minutes} label="dk" />
        <Sep />
        <Unit value={seconds} label="sn" />
      </span>
      <span className="sr-only" aria-live="off">
        {summary}
      </span>
      <span aria-hidden className="mt-3 block h-1 overflow-hidden rounded-full bg-wash sm:mt-5">
        <motion.span
          className={cn("block h-full origin-left rounded-full", tone === "hot" ? "bg-hot" : tone === "warm" ? "bg-warm" : "bg-accent")}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: elapsed }}
          transition={{ duration: 0.46, ease: EASE_OUT }}
        />
      </span>
      {isAssignment && (
        <>
          <span className="mt-2.5 block wrap-anywhere font-display text-[1.0625rem] leading-snug font-semibold text-balance sm:mt-4">{clean(task.title)}</span>
          <span className="mt-1.5 flex min-w-0 items-center gap-2 text-[0.8125rem] text-ink-3">
            <PlatformDot platform={task.platform} />
            <span className="min-w-0 wrap-anywhere">{clean(task.course) || platformLabel(task.platform)}</span>
            <span aria-hidden>·</span>
            <span className="shrink-0">{kindLabel(task.kind)}</span>
          </span>
        </>
      )}
      <span className="mt-2 block font-mono text-[0.6875rem] tracking-[0.06em] text-ink-3 uppercase sm:mt-3">
        {longDay(task.dueAt)}{!task.allDay && ` · ${time(task.dueAt)}`}
      </span>
    </button>
  );
}
