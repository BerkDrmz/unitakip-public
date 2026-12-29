import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { CalendarDays, ArrowRight, Newspaper, CornerDownLeft, Monitor, Moon, RefreshCw, Search, Sun } from "lucide-react";
import { PlatformDot } from "./ui/primitives.jsx";
import { kindLabel } from "./agenda.jsx";
import { EASE_OUT } from "./motion.jsx";
import { clean, day, time } from "../lib/format.js";
import { examParts, ROUTES, platformLabel } from "../lib/meta.js";
import { setTheme } from "../lib/theme.js";
import { cn } from "../lib/utils.js";

/** Türkçe harfleri sadeleştirir: "odev" yazan "Ödev"i, "sinav" yazan "Sınav"ı bulur. */
const FOLD = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };
const fold = (value) =>
  clean(value).toLocaleLowerCase("tr").normalize("NFC").replace(/[çğıöşüâîû]/g, (c) => FOLD[c]).replace(/\u0307/g, "");

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/**
 * Komut paleti (⌘K / Ctrl+K ya da "/"): sayfalara git, duyurularda ara, kontrol başlat, görünümü değiştir.
 * Klavyeyle tamamen kullanılır (↑ ↓ seç, ↵ aç, Esc kapat). Yerel <dialog> ile odak sayfanın içinde hapsolur.
 */
export function CommandPalette({ tasks, sites, materials, now, active, working, onClose, onNavigate, onOpenTask, onCheck }) {
  const ref = useRef(null);
  const listRef = useRef(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listId = useId();

  useEffect(() => {
    const el = ref.current;
    el.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      el.close();
    };
  }, []);

  const groups = useMemo(() => {
    const q = fold(query.trim());
    const match = (...values) => !q || values.some((v) => fold(v).includes(q));
    const pages = ROUTES.map((r, i) => ({
      id: `page-${r.id}`,
      icon: r.icon,
      label: r.label,
      meta: String(i + 1).padStart(2, "0"),
      run: () => onNavigate(r.id),
      keep: match(r.label, r.title, r.keywords),
    })).filter((x) => x.keep);
    const open = tasks
      .filter((t) => t.kind !== "grade" && t.done !== true)
      .filter((t) => (q ? match(t.title, t.course, kindLabel(t.kind), platformLabel(t.platform)) : t.dueAt && t.dueAt >= now))
      // Önce yaklaşanlar (en yakın başta), sonra geçmiştekiler (en yeni başta), en sonda tarihsizler
      .sort((a, b) => {
        const rank = (t) => (!t.dueAt ? 2 : t.dueAt >= now ? 0 : 1);
        return rank(a) - rank(b) || (rank(a) === 0 ? a.dueAt - b.dueAt : (b.dueAt || 0) - (a.dueAt || 0));
      })
      .slice(0, q ? 8 : 5)
      .map((t) => ({
        id: `task-${t.id}`,
        dot: t.platform,
        label: clean(examParts(t)?.name || t.title),
        sub: examParts(t)?.type || clean(t.course) || platformLabel(t.platform),
        meta: t.dueAt ? `${day(t.dueAt)} · ${time(t.dueAt)}` : kindLabel(t.kind),
        run: () => onOpenTask(t),
      }));
    const actions = [
      { id: "act-news", icon: Newspaper, label: "Akış, haberler", run: () => onNavigate("akis"), keep: match("akış haberler rss web sayfa değişiklikleri") },
      { id: "act-month", icon: CalendarDays, label: "Aylık takvimi aç", run: () => onNavigate("bugun/ay"), keep: match("ay aylık takvim ajanda sınav tarihleri") },
      active && !working && { id: "act-check", icon: RefreshCw, label: "Şimdi kontrol et", run: onCheck, keep: match("şimdi kontrol et tara yenile") },
      { id: "act-light", icon: Sun, label: "Aydınlık görünüm", run: () => setTheme("light"), keep: match("aydınlık açık tema görünüm light") },
      { id: "act-dark", icon: Moon, label: "Karanlık görünüm", run: () => setTheme("dark"), keep: match("karanlık koyu tema görünüm dark") },
      { id: "act-system", icon: Monitor, label: "Gün akışı görünümü", run: () => setTheme("system"), keep: match("sistem tema görünüm otomatik") },
    ].filter((x) => x && x.keep);
    // Duyurular ve dosyalar yalnızca yazınca aranır; liste açılışta kalabalık olmaz.
    const notices = q ? (sites || []).flatMap((s) => (s.announcements || []).map((a) => ({ ...a, site: s })))
      .filter((a) => match(a.title, a.course, a.body, a.site.name)).slice(0, 6)
      .map((a) => ({ id: `notice-${a.site.id}-${a.id}`, dot: a.site.id, label: clean(a.title), sub: clean(a.course) || a.site.name, meta: a.date || "Duyuru", run: () => onNavigate(`duyurular/ara/${encodeURIComponent(clean(a.title))}`) })) : [];
    const files = q ? (materials || []).filter((f) => match(f.title, f.course, f.assignmentTitle)).slice(0, 6)
      .map((f) => ({ id: `file-${f.id}`, dot: f.platform, label: clean(f.title), sub: clean(f.course) || platformLabel(f.platform), meta: f.download ? "İndir" : "Aç", run: () => { if (f.download) window.location.assign(f.download); else window.open(f.url, "_blank", "noopener,noreferrer"); } })) : [];
    // Bir sayfanın adı yazılıyorsa o sayfa en üstte durur; Enter dosyayı değil sayfayı açar.
    const named = (page) => q.length > 2 && fold(page.label).startsWith(q);
    const direct = pages.filter(named);
    return [
      ["Sayfa", direct],
      [q ? "Ödevler ve sınavlar" : "Yaklaşanlar", open],
      ["Duyurular", notices],
      ["Dosyalar", files],
      ["Sayfalar", pages.filter((page) => !named(page))],
      ["Eylemler", actions],
    ].filter(([, items]) => items.length);
  }, [query, tasks, sites, materials, now, active, working, onNavigate, onOpenTask, onCheck]);

  const flat = groups.flatMap(([, items]) => items);
  const current = Math.min(index, Math.max(0, flat.length - 1));
  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const choose = (item) => {
    if (!item) return;
    onClose();
    // Palet kapanıp odak sayfaya döndükten sonra çalışır (açılan pencere kendi odağını alsın)
    setTimeout(item.run, 0);
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown" || (e.key === "n" && e.ctrlKey)) {
      e.preventDefault();
      setIndex((current + 1) % Math.max(1, flat.length));
    } else if (e.key === "ArrowUp" || (e.key === "p" && e.ctrlKey)) {
      e.preventDefault();
      setIndex((current - 1 + flat.length) % Math.max(1, flat.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(flat[current]);
    }
  };

  let n = -1;
  return (
    <dialog
      ref={ref}
      className="palette"
      aria-label="Komut paleti"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, y: -10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.32, ease: EASE_OUT }}
        className="overflow-hidden rounded-[1.5rem] border border-rule bg-card/95 shadow-float backdrop-blur-xl"
      >
        <div className="flex items-center gap-3 border-b border-rule px-5">
          <Search className="size-[1.1rem] shrink-0 text-ink-3" strokeWidth={1.9} aria-hidden />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Sayfa, ödev, ders ya da eylem ara"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={flat[current] ? `${listId}-${flat[current].id}` : undefined}
            aria-autocomplete="list"
            className="h-14 min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-ink-3"
          />
          <kbd className="hidden rounded-md border border-rule px-1.5 py-0.5 font-mono text-[0.625rem] text-ink-3 sm:block">ESC</kbd>
        </div>
        <div ref={listRef} id={listId} role="listbox" aria-label="Sonuçlar" className="max-h-[min(26rem,60dvh)] overflow-y-auto overscroll-contain p-2">
          {!flat.length && <p className="px-3 py-10 text-center text-sm text-ink-3">“{query}” için bir şey bulunamadı.</p>}
          {groups.map(([title, items]) => (
            <div key={title} role="group" aria-label={title} className="pb-1">
              <p className="eyebrow px-3 pt-2.5 pb-1.5">{title}</p>
              {items.map((item) => {
                n += 1;
                const selected = n === current;
                const at = n;
                return (
                  <div
                    key={item.id}
                    id={`${listId}-${item.id}`}
                    role="option"
                    aria-selected={selected}
                    onPointerMove={() => at !== current && setIndex(at)}
                    onClick={() => choose(item)}
                    className={cn(
                      "relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm",
                      selected ? "text-ink" : "text-ink-2",
                    )}
                  >
                    {selected && (
                      <motion.span
                        layoutId="palette-active"
                        className="absolute inset-0 rounded-xl bg-wash"
                        transition={{ type: "spring", stiffness: 600, damping: 42 }}
                      />
                    )}
                    <span className="relative grid size-7 shrink-0 place-items-center rounded-lg border border-rule bg-card">
                      {item.icon ? <item.icon className="size-3.5" strokeWidth={1.9} aria-hidden /> : <PlatformDot platform={item.dot} />}
                    </span>
                    <span className="relative min-w-0 flex-1">
                      <span className="block truncate font-medium">{item.label}</span>
                      {item.sub && <span className="block truncate text-xs text-ink-3">{item.sub}</span>}
                    </span>
                    {item.meta && <span className="relative shrink-0 font-mono text-[0.6875rem] text-ink-3 tabular">{item.meta}</span>}
                    <ArrowRight
                      className={cn("relative size-3.5 shrink-0 transition-all duration-200", selected ? "translate-x-0 opacity-100" : "-translate-x-1 opacity-0")}
                      aria-hidden
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-4 border-t border-rule px-5 py-2.5 font-mono pointer-coarse:hidden text-[0.625rem] tracking-[0.06em] text-ink-3 uppercase">
          <span className="flex items-center gap-1.5">
            <kbd className="rounded border border-rule px-1">↑</kbd>
            <kbd className="rounded border border-rule px-1">↓</kbd> seç
          </span>
          <span className="flex items-center gap-1.5">
            <CornerDownLeft className="size-3" aria-hidden /> aç
          </span>
          <span className="ml-auto">{isMac ? "⌘" : "Ctrl"} K</span>
        </div>
      </motion.div>
    </dialog>
  );
}
