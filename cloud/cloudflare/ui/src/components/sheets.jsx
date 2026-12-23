import { LinkedText } from "./linked-text.jsx";
import { AnnouncementLinks, singleResource } from "./announcement-links.jsx";
import { useState } from "react";
import { ArrowUpRight, CalendarClock, Mail } from "lucide-react";
import { Button, Chip, PlatformDot, Sheet, buttonVariants } from "./ui/primitives.jsx";
import { examDisplayValue } from "../grade-groups.js";
import { kindLabel } from "./agenda.jsx";
import { clean, longDay, time, urgency } from "../lib/format.js";
import { platformLabel, siteList } from "../lib/meta.js";
import { cn } from "../lib/utils.js";

export function TaskSheet({ task, onClose, now = Date.now() }) {
  const u = urgency(task.dueAt, now);
  const isGrade = task.kind === "grade";
  const resource = singleResource(task);
  const hasResources = Boolean(task.files?.length || task.links?.length);
  const primary = resource?.download || resource?.url || (!hasResources && task.url);
  const fields = Object.entries(task.fields || {}).filter(([, v]) => clean(v).trim());
  const feedback = isGrade && fields.find(([key, value]) =>
    /^geri\s*bildirim$/i.test(key) && !/^[-–—]+$/.test(clean(value).trim()),
  );
  const attachmentNames = task.files?.map(file => file.title).join(", ");
  const gridFields = fields.filter(field => field !== feedback && !(field[0] === "Ekler" && field[1] === attachmentNames));
  return (
    <Sheet
      title={<span className="wrap-anywhere"><LinkedText text={clean(task.title)} files={task.files} /></span>}
      onClose={onClose}
      eyebrow={
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="calm" className="h-auto min-h-6 max-w-full rounded-xl py-1 whitespace-normal wrap-anywhere">
            <PlatformDot platform={task.platform} />
            {platformLabel(task.platform)}
          </Chip>
          <Chip tone="calm">{kindLabel(task.kind)}</Chip>
          {!isGrade && task.dueAt && <Chip tone={u.tone}>{u.label}</Chip>}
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
      {task.course && <p className="-mt-1 mb-5 text-[0.9375rem] wrap-anywhere text-ink-2">{clean(task.course)}</p>}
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
        <dl className={cn("mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-rule bg-rule", !isGrade && "sm:grid-cols-3")}>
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
