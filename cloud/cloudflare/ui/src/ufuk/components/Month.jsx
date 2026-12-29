import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { calendarDay } from "../../dates.js";
import { clean, time } from "../../lib/format.js";
import { examParts } from "../../lib/meta.js";
import { useStore } from "../lib/store.jsx";
import { cn } from "../lib/utils.js";
import { EASE } from "./motion.jsx";

const DAY = 86400000, WEEK = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
const KIND = { assignment: ["Ödev", "var(--t1)"], quiz: ["Kısa sınav", "var(--t2)"], exam: ["Sınav", "var(--t2)"], event: ["Etkinlik", "var(--t3)"] };
const fmt = (key, options) => new Date(key * DAY).toLocaleDateString("tr-TR", { timeZone: "UTC", ...options });
const KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** Aylık takvim: solda ay, sağda seçilen günün kayıtları. Geçmiş günler de görünür. */
export function Month({ tasks, now, onOpen, switcher }) {
  const today = calendarDay(now), { done } = useStore(), [sel, setSel] = useState(today);
  const at = new Date(sel * DAY), y = at.getUTCFullYear(), m = at.getUTCMonth();
  const first = Date.UTC(y, m, 1) / DAY, count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), lead = (new Date(first * DAY).getUTCDay() + 6) % 7;
  const by = useMemo(() => {
    const map = new Map();
    for (const t of tasks) if (t.dueAt && KIND[t.kind]) { const k = calendarDay(t.dueAt); map.set(k, [...(map.get(k) || []), t]); }
    for (const list of map.values()) list.sort((a, b) => a.dueAt - b.dueAt);
    return map;
  }, [tasks]);
  const turn = (d) => { const f = Date.UTC(y, m + d, 1) / DAY, last = Date.UTC(y, m + d + 1, 0) / DAY; setSel(today >= f && today <= last ? today : [...by.keys()].filter((k) => k >= f && k <= last).sort((a, b) => a - b)[0] ?? f); };
  const list = by.get(sel) || [], total = Array.from({ length: count }, (_, i) => by.get(first + i)?.length || 0).reduce((a, b) => a + b, 0);
  const onKey = (e) => {
    const step = KEYS[e.key]; if (!step) return;
    e.preventDefault(); const box = e.currentTarget; setSel(sel + step);
    requestAnimationFrame(() => box.querySelector('[aria-pressed="true"]')?.focus());
  };
  return (
    <motion.div className="month" role="region" aria-label="Aylık takvim" initial={{ opacity: 0, rotateX: 38, y: 90, transformPerspective: 1300 }} animate={{ opacity: 1, rotateX: 0, y: 0, transformPerspective: 1300 }} transition={{ duration: 0.9, ease: EASE }}>
      <div className="month-head">
        <h2 aria-live="polite">{fmt(first, { month: "long", year: "numeric" })}<span className="dim">{total ? `${total} kayıt` : "kayıt yok"}</span></h2>
        <div className="flex flex-wrap items-center gap-2">
          {sel !== today && <button type="button" className="btn btn-line btn-sm" onClick={() => setSel(today)}>Bugüne dön</button>}
          {switcher}
          <button type="button" className="round" aria-label="Önceki ay" onClick={() => turn(-1)}><ChevronLeft size={20} /></button>
          <button type="button" className="round" aria-label="Sonraki ay" onClick={() => turn(1)}><ChevronRight size={20} /></button>
        </div>
      </div>
      <div className="month-body">
        <div>
          <div className="week" aria-hidden="true">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
          <div className="days" onKeyDown={onKey}>
            {Array.from({ length: count }, (_, i) => {
              const k = first + i, items = by.get(k) || [], on = k === sel;
              return (
                <button key={k} type="button" style={i ? undefined : { gridColumnStart: lead + 1 }} className={cn("cell", k < today && "past", k === today && "today")} aria-pressed={on} tabIndex={on ? 0 : -1} onClick={() => setSel(k)}
                  aria-label={`${fmt(k, { day: "numeric", month: "long", weekday: "long" })}${items.length ? `, ${items.length} kayıt` : ""}`}>
                  <b>{i + 1}</b>
                  {items.length > 0 && <span className="marks">{items.slice(0, 3).map((t) => <i key={t.id} style={{ background: done[t.id] ? "var(--ok)" : KIND[t.kind][1] }} />)}</span>}
                  {items.length > 0 && <span className="name">{clean(examParts(items[0])?.name || items[0].title || items[0].course)}{items.length > 1 ? ` +${items.length - 1}` : ""}</span>}
                </button>
              );
            })}
          </div>
        </div>
        <div className="day-list" aria-live="polite">
          <h3>{sel === today ? "Bugün, " : ""}{fmt(sel, { day: "numeric", month: "long", weekday: "long" })}</h3>
          <motion.div key={sel} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
            {list.map((t) => (
              <button key={t.id} type="button" className="day-row" onClick={() => onOpen(t)}>
                <i style={{ background: done[t.id] ? "var(--ok)" : KIND[t.kind][1] }} />
                <span><strong className={done[t.id] ? "line-through opacity-75" : ""}>{clean(examParts(t)?.name || t.title || t.course)}</strong><span className="dim">{[t.title && clean(examParts(t) ? examParts(t).place : t.course), done[t.id] ? "yapıldı" : examParts(t)?.type || KIND[t.kind][0]].filter(Boolean).join(", ")}</span></span>
                <span className="dim">{t.allDay ? "Tüm gün" : time(t.dueAt)}</span>
              </button>
            ))}
            {!list.length && <p className="dim">Bu güne kayıtlı bir şey yok.</p>}
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
