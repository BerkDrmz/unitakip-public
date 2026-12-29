import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, CalendarClock, Check, CircleDashed, Mail } from "lucide-react";
import { Button, Chip, PlatformDot, Sheet, buttonVariants } from "./ui/primitives.jsx";
import { formatEcts } from "../../../src/academic.js";
import { examDisplayValue } from "../grade-groups.js";
import { LinkedText } from "./linked-text.jsx";
import { AnnouncementLinks, singleResource } from "./announcement-links.jsx";
import { DoneChip, kindLabel } from "./agenda.jsx";
import { clean, day, longDay, time, urgency } from "../lib/format.js";
import { examParts, platformLabel, siteList } from "../lib/meta.js";
import { cn } from "../lib/utils.js";

/**
 * "Yapıldı" kaydedilince mühür görünür. Hareket azaltma tercihinde gösterilmez.
 */
const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 + (i % 2 ? 0.18 : -0.12);
  const dist = 58 + (i % 3) * 16;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist * 0.62, size: i % 3 === 0 ? 6 : 4 };
});
function DoneStamp({ onDone }) {
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-0 z-10 grid place-items-center"
      initial={{ opacity: 1 }}
      animate={{ opacity: [1, 1, 0] }}
      transition={{ duration: 1.9, times: [0, 0.78, 1] }}
      onAnimationComplete={onDone}
    >
      <span className="relative grid place-items-center">
        {SPARKS.map((s, i) => (
          <motion.span
            key={i}
            className="absolute rounded-full bg-cool"
            style={{ width: s.size, height: s.size }}
            initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
            animate={{ x: s.x, y: s.y, scale: [0, 1.2, 0], opacity: [1, 1, 0] }}
            transition={{ duration: 0.75, delay: 0.16, ease: [0.23, 1, 0.32, 1] }}
          />
        ))}
        <motion.span
          className="relative rounded-[0.6rem] border-[2.5px] border-cool bg-card/90 px-4 shadow-[0_0_0_4px_var(--card)] pt-1.5 pb-1 text-center font-mono font-bold text-cool uppercase"
          initial={{ scale: 2.4, rotate: -2, opacity: 0, filter: "blur(6px)" }}
          animate={{ scale: [2.4, 0.92, 1], rotate: -9, opacity: 1, filter: "blur(0px)" }}
          transition={{ duration: 0.42, ease: [0.5, 0, 0.75, 0], scale: { duration: 0.5, times: [0, 0.7, 1] } }}
        >
          <span className="block text-[1.35rem] leading-none tracking-[0.14em]">Yapıldı</span>
          <span className="mt-1 block text-[0.5625rem] tracking-[0.2em] opacity-80">{day(Date.now())} · Kadran</span>
        </motion.span>
      </span>
    </motion.span>
  );
}

/** Ödevi kullanıcı kendisi işaretler: yapıldı / yapılmadı; seçili olana yeniden basınca işaret kalkar. */
function DoneControl({ task, onStatus, busy, pending }) {
  const reduce = useReducedMotion();
  const [stamp, setStamp] = useState(0);
  const [error, setError] = useState("");
  const options = [
    [true, "Yapıldı", Check, "border-cool bg-cool-soft text-cool"],
    [false, "Yapılmadı", CircleDashed, "border-warm bg-warm-soft text-warm"],
  ];
  return (
    <div className={cn("relative mb-5 overflow-hidden rounded-2xl border px-4 py-3.5 transition-colors duration-500", !pending && task.done === true ? "border-cool/40 bg-cool-soft/40" : "border-rule")}>
      <AnimatePresence>{stamp > 0 && task.done && !pending && <DoneStamp key={stamp} onDone={() => setStamp(0)} />}</AnimatePresence>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-ink-3">Durumun</p>
          <p role="status" className="font-display text-[0.9375rem] font-semibold">
            {pending ? "Kaydediliyor…" : task.done === true ? "Yaptım olarak işaretli" : task.done === false ? "Yapmadım olarak işaretli" : "Henüz işaretlemedin"}
          </p>
        </div>
        <div role="group" aria-label="Ödev durumu" className="flex gap-2">
          {options.map(([value, label, Icon, active]) => {
            const selected = !pending && task.done === value;
            return (
              <button
                key={label}
                aria-pressed={selected}
                disabled={busy}
                onClick={async (event) => {
                  const button = event.currentTarget;
                  const next = selected ? null : value;
                  setError("");
                  setStamp(0);
                  const result = await onStatus(task.id, next);
                  // Kaydetme sürerken pencere kapatılmış veya başka bir ödev açılmış olabilir.
                  if (!button.isConnected) return;
                  if (!result.ok) {
                    setError(result.message);
                  } else if (next === true) {
                    if (!reduce) setStamp(Date.now());
                    navigator.vibrate?.(12);
                  }
                }}
                className={cn(
                  "flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[0.8125rem] font-medium transition-colors duration-200 disabled:opacity-55 pointer-coarse:h-10",
                  selected ? active : "border-rule bg-card text-ink-2 hover:bg-wash hover:text-ink",
                )}
              >
                <Icon className="size-3.5" strokeWidth={2.2} aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-hot">{error}</p>}
      <p className="mt-2 text-xs text-ink-3">
        {!pending && task.done === true ? "Bu ödev için son teslim hatırlatma e-postası gönderilmez. " : ""}
        Seçili olana yeniden basarsan işaret kalkar.
      </p>
    </div>
  );
}

export function TaskSheet({ task, onClose, onStatus, statusBusy = false, now = Date.now() }) {
  const u = urgency(task.dueAt, now);
  const isGrade = task.kind === "grade";
  const resource = singleResource(task);
  const hasResources = Boolean(task.files?.length || task.links?.length);
  const primary = resource?.download || resource?.url || (!hasResources && task.url);
  const publishedFields = task.fields || {};
  const detailFields = isGrade && Number.isFinite(task.ects)
    ? { AKTS: formatEcts(task.ects),
        ...Object.fromEntries(Object.entries(publishedFields).filter(([key]) => key !== "AKTS" && key !== "ECTS")) }
    : publishedFields;
  const fields = Object.entries(detailFields).filter(([, v]) => clean(v).trim());
  const feedback = isGrade && fields.find(([key, value]) =>
    /^geri\s*bildirim$/i.test(key) && !/^[-–—]+$/.test(clean(value).trim()),
  );
  const attachmentNames = task.files?.map(file => file.title).join(", ");
  const gridFields = fields.filter(field => field !== feedback && !(field[0] === "Ekler" && field[1] === attachmentNames));
  return (
    <Sheet
      title={<span className="wrap-anywhere"><LinkedText text={clean(examParts(task)?.name || task.title)} files={task.files} /></span>}
      onClose={onClose}
      eyebrow={
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="calm" className="h-auto min-h-6 max-w-full rounded-xl py-1 whitespace-normal wrap-anywhere">
            <PlatformDot platform={task.platform} />
            {platformLabel(task.platform)}
          </Chip>
          <Chip tone="calm">{examParts(task)?.type || kindLabel(task.kind)}</Chip>
          {!isGrade && task.dueAt && task.done !== true && <Chip tone={u.tone}>{u.label}</Chip>}
          {statusBusy !== task.id && <DoneChip task={task} />}
        </div>
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Kapat
          </Button>
          {primary && (
            <a href={primary} {...(!resource?.download && { target: "_blank", rel: "noreferrer" })} className={buttonVariants()}>
              {resource?.matchedByName ? "Arşivden indir" : resource?.download ? "Eki indir" : resource ? "Bağlantıyı aç" : "Platformda aç"} <ArrowUpRight className="size-4" />
            </a>
          )}
        </>
      }
    >
      {task.course && !examParts(task) && <p className="-mt-1 mb-5 text-[0.9375rem] wrap-anywhere text-ink-2">{clean(task.course)}</p>}
      {task.ubysExam && task.status !== "published" && (
        <p className="mb-4 text-sm text-ink-2">{task.surveyRequired ? "İlan bilgisi kapalı" : "İlan bekleniyor"}</p>
      )}
      {!isGrade && (
        <div className="mb-5 flex items-center gap-4 rounded-2xl bg-wash/70 px-4 py-3.5">
          <CalendarClock className="size-5 shrink-0 text-ink-3" strokeWidth={1.7} />
          <div>
            <p className="text-xs text-ink-3">{task.allDay ? "Sınav dönemi" : task.kind === "exam" ? "Sınav saati" : "Son tarih"}</p>
            <p className="font-display text-[0.9375rem] font-semibold">
              {task.allDay && task.endAt ? `${longDay(task.dueAt)} – ${longDay(task.endAt - 1)}`
                : task.dueAt ? `${longDay(task.dueAt)} · ${time(task.dueAt)}${task.endAt ? `–${time(task.endAt)}` : ""}` : "Platformda tarih belirtilmemiş"}
            </p>
          </div>
        </div>
      )}
      {task.kind === "assignment" && onStatus && <DoneControl key={task.id} task={task} onStatus={onStatus} busy={Boolean(statusBusy)} pending={statusBusy === task.id} />}
      {hasResources && (
        <section className="mb-5">
          <h3 className="text-xs font-medium text-ink-2">
            {resource?.matchedByName ? "Bu dersin arşivinde aynı adlı dosya" : "Ekler ve bağlantılar"}
          </h3>
          <AnnouncementLinks files={task.files} links={task.links} />
          {task.url && task.url !== resource?.url && (
            <a href={task.url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1.5 px-2 text-xs text-ink-2 hover:underline">
              {platformLabel(task.platform)} sitesinde aç <ArrowUpRight className="size-3.5" />
            </a>
          )}
        </section>
      )}
      {gridFields.length > 0 && (
        <dl className={cn("mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-rule bg-rule", !isGrade && ![2, 4].includes(gridFields.length) && "sm:grid-cols-3")}>
          {gridFields.slice(0, 18).map(([k, v]) => {
            const label = task.ubysExam && k === "Sütun 1" ? "Sınav" : task.ubysExam && k === "Sütun 2" ? "Not" : k;
            const value = task.ubysExam && ["Sınav Notu", "Sütun 2", "Mazeret"].includes(k)
              ? examDisplayValue(clean(v), task.status) : clean(v);
            return (
              <div key={k} className={cn("min-w-0 bg-card px-4 py-3", isGrade && "last:odd:col-span-2")}>
                <dt className={cn("text-xs text-ink-3", isGrade ? "wrap-anywhere" : "truncate")}>{clean(label)}</dt>
                <dd className={cn("mt-0.5 font-display text-[0.9375rem] font-semibold tabular", isGrade ? "wrap-anywhere" : "break-words")} title={value}>
                  <LinkedText text={value} files={task.files} />
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {feedback && (
        <div className="mb-5 rounded-2xl bg-wash/60 px-4 py-3">
          <h3 className="text-xs font-medium text-ink-2">Geri bildirim</h3>
          <p className="mt-1 text-sm leading-relaxed wrap-anywhere whitespace-pre-line"><LinkedText text={clean(feedback[1])} /></p>
        </div>
      )}
      {task.body ? (
        <p className="max-h-72 overflow-y-auto text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-line text-ink-2"><LinkedText text={clean(task.body)} files={task.files} /></p>
      ) : (
        !fields.length && !hasResources && <p className="text-sm text-ink-3">Ek açıklama yok. Ayrıntılar kaynak platformda.</p>
      )}
      <p className="mt-5 text-xs leading-relaxed text-ink-3">
        {isGrade ? "Notlar kaynak platformda son okunan kaydı gösterir." : "Teslim ve katılım durumunu kaynak platformdan doğrula."}
      </p>
    </Sheet>
  );
}

export function TestMailSheet({ email, onClose, onSend }) {
  const [choice, setChoice] = useState(() => (siteList().filter((s) => !s.paused).length > 1 ? "all" : siteList()[0]?.id || "all"));
  const [busy, setBusy] = useState(false);
  const sites = siteList().filter((site) => !site.paused);
  const options = [
    ...(sites.length > 1 ? [["all", "Tüm siteler", `${sites.length} deneme e-postası`]] : []),
    ...sites.map((site) => [site.id, site.name, "1 deneme e-postası"]),
  ];
  return (
    <Sheet
      title="Bir deneme gönderelim."
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            icon={Mail}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              await onSend(choice);
              setBusy(false);
            }}
          >
            Gönder
          </Button>
        </>
      }
    >
      <p className="mb-5 text-[0.9375rem] leading-relaxed text-ink-2">
        Konusu <strong className="font-semibold text-ink">[DENEME]</strong> ile başlayan bir e-posta gelir. Gerçek kayıtların değişmez.
      </p>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">Hangi siteden?</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {options.map(([id, label, hint]) => (
            <label
              key={id}
              className={cn(
                "flex items-center gap-3 rounded-2xl border px-4 py-3 transition-colors",
                choice === id ? "border-ink bg-card shadow-[0_0_0_3px_var(--accent-soft)]" : "border-rule hover:border-ink-3",
              )}
            >
              <input type="radio" name="test-platform" value={id} checked={choice === id} onChange={() => setChoice(id)} className="sr-only" />
              {id === "all" ? (
                <span className="flex -space-x-1" aria-hidden>
                  {sites.slice(0, 4).map((site) => (
                    <PlatformDot key={site.id} platform={site.id} className="ring-2 ring-card" />
                  ))}
                </span>
              ) : (
                <PlatformDot platform={id} />
              )}
              <span className="min-w-0 wrap-anywhere">
                <span className="block text-sm font-semibold">{label}</span>
                <span className="block text-xs text-ink-3">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-5 flex items-center gap-2 rounded-2xl bg-wash px-3 py-2.5 text-sm">
        <Mail className="size-4 shrink-0 text-ink-3" />
        <span className="min-w-0 wrap-anywhere">{email}</span>
      </p>
    </Sheet>
  );
}
