import { Countdown } from "./Countdown.jsx";
import { countdown } from "../../lib/countdown.js";
import { useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, Tabs } from "../components/ui/primitives.jsx";
import { Enter, Rise, SPRING } from "../components/motion.jsx";
import { Dots } from "../components/dots.jsx";
import { Pill } from "./pill.jsx";
import { In } from "../components/shell.jsx";
import { usePlace } from "../lib/use-place.js";
import { useVisible } from "../lib/use-visible.js";
import { day, longDay, urgency } from "../../lib/format.js";
import { dayOf, tone, useTimestamp, when } from "../lib/time.js";
import { useStore } from "../lib/store.jsx";
import { examParts } from "../../lib/meta.js";
import { clamp } from "../lib/utils.js";

export function DeadlinesPage({events:EVENTS,past,onOpen,routeParam,navigate}) {
const category=e=>e.record.kind==="assignment"?"Ödev":"Sınav";
const n = k => EVENTS.filter(e=>category(e)===k).length;
const TABS = [["hepsi", `Tümü ${EVENTS.length}`], ["Ödev", `Ödev ${n("Ödev")}`], ["Sınav", `Sınav ${n("Sınav")}`], ...(past.length?[["gecmis",`Geçmiş ${past.length}`]]:[])];
// Satırın sağındaki kısa süre.
const rest=(e,t)=>e.past?urgency(e.record.dueAt,Date.now()).label:e.record.allDay?"Tüm gün":countdown(e.record.dueAt,t).short;
const shade=e=>e.past?"var(--ink2)":tone(e.d);

/** Teslimler zamanın içine dizilir: en yakını önde, sonrakiler geceye doğru uzaklaşır. */

  const { done, toggle, statusBusy } = useStore(), t = useTimestamp();
  const filter=({odev:"Ödev",sinav:"Sınav",gecmis:"gecmis"})[routeParam]||"hepsi";
  const setFilter=f=>navigate(({Ödev:"teslimler/odev",Sınav:"teslimler/sinav",gecmis:"teslimler/gecmis"})[f]||"teslimler");
  const [sel,setSel]=useState(0);
  const list = filter==="gecmis" ? past : EVENTS.filter((e) => filter === "hepsi" || category(e) === filter), at = Math.min(sel, list.length - 1), {phone}=usePlace();
  const box = useVisible(at);
  const go = (i) => setSel(clamp(i, 0, Math.max(0,list.length-1)));

  return (
    <div className="due">
      <In as="section" className="hero" onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") go(at + (e.key === "ArrowRight" ? 1 : -1)); }}>
        <div className="split" ref={box}>
          <div className="side"><h1><Rise text="Teslimler" /></h1><Enter i={2}><Tabs label="Süz" items={TABS} value={filter} onChange={(f) => { setFilter(f); setSel(0); }} /></Enter><Enter i={3} className="list glass">{!list.length&&<p className="p-5">Yaklaşan kayıt yok.</p>}
            {list.map((e, i) => (
              <button key={e.id} type="button" className={`pick ${done[e.id] ? "is-done" : ""}`} aria-pressed={i === at} onClick={() => go(i)}>
                {i === at && <Pill id="due" />}
                <span className="text-center text-[24px] tracking-[-.04em]">{e.d===null?"?":dayOf(e.d).n}</span>
                <span className="min-w-0"><span className="clip font-medium"><span className="strike">{e.t}</span></span><span className="clip dim text-[13.5px]">{examParts(e.record) ? [e.k, e.c].filter(Boolean).join(", ") : e.c}</span></span>
                <span className="small font-medium" style={{ color: done[e.id] ? "var(--ok)" : shade(e) }}>{done[e.id] ? "Yapıldı" : rest(e,t)}</span>
              </button>
            ))}
          </Enter></div>
          <div className="deck" role="region" aria-label="Seçili teslim">{!list.length&&<p className="glass rounded-3xl p-6">Bu süzgeçte yaklaşan kayıt yok. Tarihi geçen ve tarihsiz kayıtlar Geçmiş sekmesinde.</p>}
            {list.map((e, i) => {
              const k = i - at, front = k === 0, ok = !!done[e.id];
              if (k > 5 || k < -1) return null;
              return (
                <motion.article key={e.id} className="dcard" aria-hidden={!front} inert={!front}
                  initial={{ opacity: 0, x: 260 + k * 60, y: -160, z: -1500, rotateY: -16 }}
                  animate={k < 0 ? { opacity: 0, x: -70, y: 110, z: 330, rotateY: 9 } : { opacity: k > 3 ? 0 : 1, x: k * (phone ? 10 : 112), y: phone ? -k * 29 : -k * 62 - k * k * 8, z: -k * (phone ? 110 : 250), rotateY: k ? -7 : 0 }}
                  transition={{ ...SPRING, stiffness: 120, damping: 21, delay: k > 0 ? k * 0.035 : 0 }} style={{ "--k": Math.max(0, k), zIndex: 20 - k, pointerEvents: front ? "auto" : "none" }}
                  drag={front ? "x" : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.35} onDragEnd={(_, d) => { if (d.offset.x < -70) go(at + 1); if (d.offset.x > 70) go(at - 1); }}>
                  {!front ? <div className="spine"><span className="clip">{e.t}</span><span style={{ color: shade(e) }}>{rest(e,t)}</span></div> : (
                    <>
                      <div className="flex justify-between gap-4"><span className="font-medium" style={{ color: shade(e) }}>{e.past ? [longDay(e.record.dueAt), e.s].filter(Boolean).join(", ") : `${when(e.d)}, ${e.s}`}</span><span>{e.k}</span></div>
                      <h2>{e.t}</h2><div className="dim text-[16px] clip-two">{e.c}</div>
                      {e.past && e.record.dueAt && <><Dots text={day(e.record.dueAt)} rows={17}/><div className="dim">{rest(e,t)}</div></>}
                      {!e.past && !e.record.allDay && !ok && <Countdown event={e} now={t}/>}
                      {!e.past && ok && <div className="mt-5 font-medium">Yapıldı</div>}
                      <div className="mt-5 flex flex-wrap gap-2">
                        {e.record.kind==="assignment" && <Button size="sm" icon={Check} disabled={!!statusBusy} aria-pressed={ok} onClick={ev=>toggle(e.id,ok?null:ev.currentTarget.getBoundingClientRect(),"#FFB08E")}>{ok?"Geri al":"Yapıldı işaretle"}</Button>}
                        <Button size="sm" variant="line" onClick={()=>onOpen(e.record)}>Ayrıntılar <ArrowUpRight size={16}/></Button>
                      </div>
                    </>
                  )}
                </motion.article>
              );
            })}
            <div className="steps"><button type="button" className="round glass" aria-label="Önceki teslim" disabled={at <= 0} onClick={() => go(at - 1)}><ChevronLeft size={20} /></button><span className="mono px-1" aria-live="polite">{at + 1} / {list.length}</span><button type="button" className="round glass" aria-label="Sonraki teslim" disabled={at >= list.length - 1} onClick={() => go(at + 1)}><ChevronRight size={20} /></button></div>
          </div>
        </div>
      </In>
    </div>
  );
}
