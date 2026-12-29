import { countdown } from "../../lib/countdown.js";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, useMotionValueEvent } from "motion/react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";

import { dayOf, tone, useTimestamp } from "../lib/time.js";
import { useStore } from "../lib/store.jsx";
import { calm, clamp, cn } from "../lib/utils.js";
import { Button } from "./ui/primitives.jsx";
import { EASE } from "./motion.jsx";
import { DaySlider } from "./DaySlider.jsx";
import { SceneCtx } from "./shell.jsx";
import { SCENES, cover } from "../lib/scenes.js";
import { riders } from "../lib/sky-gl.js";
import { COLORS, heightAt, overRock, slopeAt } from "../lib/trail.js";

const DAYS = 14;
// Kısa telefonda kaydırıcı başlığın hemen altındadır (ufuk.css): kart ona değmesin diye alçalır.
const low = window.matchMedia("(max-width: 760px) and (max-height: 735px) and (orientation: portrait)");
let flown = false; // Kamera yolu yalnız ilk açılışta baştan sona geçer; sonraki dönüşlerde sayfa geçişi yeter.
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/*
  Geriye giden takvim. Gün i, bakış noktasından z = i - cam kadar uzakta durur ve gerçek perspektifle küçülür:
  s = 1 / (1 + k·z). Bir gün seçilince cam o güne yürür; yol, sayılar ve kartlar birlikte kayar.
  Yükseklik formülden değil fotoğraftan gelir (lib/trail.js): yol sırtın üstünde yürür.
*/
function project(z, w, h, land) {
  const phone = w <= 1140, s = 1 / Math.max(0.3, 1 + (phone ? 0.34 : 0.3) * z);
  const x0 = phone ? 0.11 : 0.062, xf = phone ? 1.2 : 1.16;
  const x = (xf - (xf - x0) * s) * w, u = (x - land.x) / land.W, y = land.y + heightAt(u) * land.H;
  return { s, x, u, y: phone ? y - Math.max(0, land.y + heightAt((x0 * w - land.x) / land.W) * land.H - Math.min(0.77 * h, h - 186)) : y };
}

/* Rakam yolun üstünde ayakta durur: tabanı zemine basar, kartın direği tepesinden çıkar.
   Yazı tipinin ölçüsü: taban çizgisi satırın 0,855'inde, rakamın boyu punto × 0,71. */
const BASE = 0.855, CAP = 0.71;
const digit = (s, phone) => Math.max(phone ? 13 : 14, (phone ? 40 : 50) * s);

function stopsFor(EVENTS) {
  const by = new Map();
  for (const e of EVENTS) { const i = Math.floor(e.d); by.set(i, [...(by.get(i) || []), e]); }
  return [...by].map(([i, list]) => ({ i, list }));
}

/** Kartın o uzaklıktaki ölçüleri. Uzaktakiler tek satırlık etikete iner. */
function shape(stop, z, a, phone, title, tight) {
  const tiny = a.s < 0.56, pad = clamp((phone ? 13 : 17) * a.s, 8, 17), fs = clamp(23 * Math.pow(a.s, 1.25), 12.5, phone ? 18.5 : 23);
  const front = smooth(0.75, 0.1, Math.abs(z)), full = phone ? 224 : 282;
  const wide = tiny ? clamp(title.length * 6.4 + pad * 2, 96, 168) : phone ? full : 190 + (full - 190) * smooth(0.5, 1, a.s);
  const lines = tiny || tight ? 1 : Math.min(2, Math.ceil((title.length * fs * 0.53) / (wide - pad * 2)));
  const tall = pad * 1.7 + fs * 1.12 * lines + (tiny ? 18 : 18 + pad * 0.42) + front * (76 + (tight ? 0 : Math.min(1, stop.list.length - 1) * 42));
  return { tiny, pad, fs, front, wide, tall, stem: digit(a.s, phone) * CAP + (phone ? 6 + 6 * a.s : 9 + 14 * a.s) };
}

/** Bakış her güne geldiğinde kartların çakışmadan durduğu yükseklikler; aradaki anlar bunların arasından geçer. */
function layout(w, h, STOPS, land, tight) {
  const phone = w <= 1140;
  return Array.from({ length: DAYS }, (_, c) => {
    const put = [], lift = {};
    // Ayakta duran rakamlar da yer kaplar: kart komşu günün rakamının üstüne inmez.
    const feet = Array.from({ length: DAYS }, (_, i) => i).filter((i) => i >= c).map((i) => { const a = project(i - c, w, h, land), d = digit(a.s, phone); return { i, l: a.x - d * 0.62, r: a.x + d * 0.62, top: a.y - d * CAP - (STOPS.some((e) => e.i === i) ? 13 : 0) }; });
    for (const st of STOPS) {
      const z = st.i - c; if (z < 0) { lift[st.i] = 0; continue; }
      const a = project(z, w, h, land), b = shape(st, z, a, phone, st.list[0].t, tight), x = a.x + clamp(-16, 14 - a.x, w - 14 - b.wide - a.x);
      let bottom = a.y - b.stem;
      for (const f of feet) if (f.i !== st.i && x < f.r + 4 && f.l < x + b.wide + 4 && bottom > f.top - 7 && bottom - b.tall < f.top) bottom = f.top - 7;
      for (let k = 0; k < 8; k++) {
        const hit = put.find((p) => x < p.x + p.w + 10 && p.x < x + b.wide + 10 && bottom > p.top - 10 && bottom - b.tall < p.bottom + 10);
        if (!hit) break;
        bottom = hit.top - 11;
      }
      put.push({ x, w: b.wide, top: bottom - b.tall, bottom });
      lift[st.i] = a.y - b.stem - bottom;
    }
    return lift;
  });
}

export function Road({ picked, onPick, events, onOpen, onMore, switcher }) {
  const box = useRef(null), canvas = useRef(null), drag = useRef(null);
  const [size, setSize] = useState({ w: 1440, h: 960, head: [] });
  const mv = useMotionValue(calm() || flown ? picked : picked - 2.4), [cam, setCam] = useState(mv.get());
  const { done, toggle, statusBusy } = useStore();
  // Today, İstanbul'da gün değiştiğinde Road'u yeni gün anahtarıyla açar.
  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => dayOf(i)), []);
  const staticDay = calm() ? picked : null;
  const t = useTimestamp(30000), scene = useContext(SceneCtx), color = COLORS[scene.split("@")[1]], bright = SCENES[scene].tone === "acik";
  // Fotoğrafın ekrandaki yeri: yolun her noktası buna göre dağın üstüne düşer.
  const land = useMemo(() => cover(size.w, size.sky || size.h, SCENES[scene]), [size, scene]);
  useMotionValueEvent(mv, "change", setCam);

  useEffect(() => {
    const el=box.current, hero=el.closest(".hero"), heading=hero.querySelector(".today-head");
    // Yer, giriş hareketinden etkilenmeyen yerleşimden okunur: başlık o sırada hâlâ yukarı kayıyor olabilir.
    const place=c=>{let x=0,y=0;for(let e=c;e&&e!==hero;e=e.offsetParent){x+=e.offsetLeft;y+=e.offsetTop;}return [x,y];};
    const read = () => {
      // Başlığın iki yanı ayrı ölçülür: kart yalnızca gerçekten üstüne bineceği yazıdan kaçar.
      const [x0,y0]=place(el), head=[...heading.children].map(c=>{const [x,y]=place(c);return [x-x0,x-x0+c.offsetWidth,y-y0+c.offsetHeight]});
      setSize({w:el.clientWidth,h:el.clientHeight,sky:document.querySelector(".sky")?.clientHeight,head,tight:low.matches});
    };
    const ro = new ResizeObserver(read);
    ro.observe(el);
    ro.observe(heading);
    low.addEventListener("change", read);
    return () => { ro.disconnect(); low.removeEventListener("change", read); };
  }, []);
  useEffect(() => {
    flown = true;
    if (calm()) { mv.set(picked); return; }
    if (mv.get() === picked) return;
    // Uzak gün uzun bir yürüyüştür; kaydırıcı bırakıldığında kalan yarım gün kısa sürer.
    const c = animate(mv, picked, { duration: Math.abs(mv.get() - picked) < 0.6 ? 0.4 : 1.25, ease: EASE });
    return () => c.stop();
  }, [picked, mv]);

  // Noktalı yol: üstünde yavaşça ilerleyen ışıkla tuvale çizilir.
  useEffect(() => {
    const cv = canvas.current, x = cv.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1), { w, h } = size;
    cv.width = w * dpr; cv.height = h * dpr;
    let raf = 0, visible = false, lastPaint = 0;
    const sync = () => {
      if (!visible || document.hidden) {
        cancelAnimationFrame(raf); raf = 0; lastPaint = 0;
      } else if (!raf) raf = requestAnimationFrame(paint);
    };
    const paint = (now) => {
      raf = 0;
      if (staticDay === null) {
        sync();
        const interval = mv.isAnimating() ? (w <= 760 ? 30 : 12) : (w <= 760 ? 63 : 30);
        if (!raf || (lastPaint && now - lastPaint < interval)) return;
      }
      lastPaint = now;
      const c = mv.get(), step = w <= 1140 ? 0.1 : 0.072;
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
      for (let z = Math.ceil((c - 0.9) / step) * step - c; z < 26; z += step * (z > 9 ? 3 : z > 3 ? 2 : 1)) {
        const a = project(z, w, h, land); if (a.x < -20 || a.x > w + 20) continue;
        const glow = Math.pow(0.5 + 0.5 * Math.sin((z + c) * 1.15 - now / 900), 10), r = Math.max(1.05, (3.3 + glow * 1.5) * a.s);
        // İz yere yatıktır: uzaklaştıkça basılır. Gündüz karda çukur, karanlıkta ışık gibi durur.
        const flat = 0.5 + 0.12 * a.s, spot = (dx, dy, k, fill, alpha) => { x.globalAlpha = alpha; x.fillStyle = fill; x.beginPath(); x.ellipse(a.x + dx, a.y + dy, r * k, r * k * flat, 0, 0, 7); x.fill(); };
        if (bright) spot(0, r * 0.42, 1.18, color.kenar, 0.85 * Math.min(1, a.s * 1.6)); else spot(0, 0, 3.4, color.kenar, (w <= 1140 ? 0.04 : 0.09) + glow * 0.18);
        spot(0, 0, 1, color.iz, bright ? 0.78 + glow * 0.22 : 0.95);
      }
    };
    const io = new IntersectionObserver(es => { visible = es.at(-1).isIntersecting; sync(); });
    io.observe(cv);
    document.addEventListener("visibilitychange", sync);
    return () => { cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener("visibilitychange", sync); };
  }, [size, mv, staticDay, land, color, bright]);

  // Bakış oynadıkça yol, üstünde durduğu sırtla aynı miktarda kayar.
  const ride = useRef(null);
  useEffect(() => {
    let lx = 0, ly = 0;
    const go = (mx, my) => { if (!ride.current) return; const dx = -mx * 0.36 * land.W, dy = -my * 0.36 * land.H; if (Math.abs(dx - lx) + Math.abs(dy - ly) < 0.15) return; lx = dx; ly = dy; ride.current.style.transform = `translate3d(${dx.toFixed(1)}px,${dy.toFixed(1)}px,0)`; };
    riders.add(go);
    return () => riders.delete(go);
  }, [land]);

  const stops = useMemo(() => stopsFor(events), [events]);
  const marked = useMemo(() => new Set(stops.map((s) => s.i)), [stops]);
  const lifts = useMemo(() => layout(size.w, size.h, stops, land, size.tight), [size, stops, land]);
  const jump = (dir) => {
    const next = dir > 0 ? stops.find((s) => s.i > picked) : [...stops].reverse().find((s) => s.i < picked);
    if(next) onPick(next.i);
    else if(dir<0 && picked) onPick(0);
  };
  const { w, h, tight } = size, phone = w <= 1140;

  return (
    <div ref={box} className="road" style={{ "--iz": color.iz, "--isik": color.isik, "--kart": color.kart, "--kenar": color.kenar }} role="region" aria-label="14 günlük takvim"
      onKeyDown={(e) => { if (e.key === "ArrowRight") onPick(Math.min(DAYS - 1, picked + 1)); if (e.key === "ArrowLeft") onPick(Math.max(0, picked - 1)); }}
      onPointerDown={(e) => { if (!e.target.closest("button,a,.day-slider")) drag.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => { const d = drag.current; drag.current = null; if (d && Math.abs(e.clientX - d.x) > 40 && Math.abs(e.clientX - d.x) > Math.abs(e.clientY - d.y)) jump(e.clientX < d.x ? 1 : -1); }}>
      <div ref={ride} className="ride">
      <canvas ref={canvas} aria-hidden="true" />

      {days.map((d, i) => {
        const z = i - cam, a = project(z, w, h, land), size = digit(a.s, phone);
        const o = clamp(1 + z * 1.6, 0, 1) * (a.x > w - 8 ? 0 : 1);
        if (o===0 || z > .5 && a.x-project(z-1,w,h,land).x < 26) return null;
        const has = stops.some((s) => s.i === i);
        return (
          <button key={i} type="button" className={cn("date", picked === i && "on", overRock(a.u) && "rock")} aria-pressed={picked === i} onClick={() => onPick(i)}
            aria-label={`${d.n} ${d.month} ${d.week}${has ? ", kayıt var" : ""}`}
            style={{ transform: `translate(${a.x}px, ${a.y - size * BASE + 1.5 * a.s}px) translateX(-50%)`, fontSize: size, opacity: o, zIndex: 40 - i }}>
            <i className="foot" style={{ rotate: `${slopeAt(a.u, land).toFixed(1)}deg` }} />
            {has && picked !== i && <i className="mark-day" style={{ width: 9 * a.s + 2, height: 9 * a.s + 2 }} />}<b>{d.n}</b>{(size > 21) && <small style={{ fontSize: Math.max(12.5, size * 0.33) }}>{i === 0 ? "Bugün" : size > 32 && !phone ? d.week : d.w}</small>}
          </button>
        );
      })}

      {stops.map((st) => {
        const { i, list } = st, z = i - cam, a = project(z, w, h, land);
        // Telefonda yalnızca öndeki günün kartı açılır; öbür günlerin üstünde ışık durur.
        const ahead = stops.filter(s=>s.i >= Math.floor(cam) && s.i < i).length;
        const o = clamp(1 + z * 2.2, 0, 1) * (phone ? 1 - smooth(0.3, 0.75, Math.abs(z)) : ahead >= (w < 1120 ? 2 : 4) || a.x > w - 35 ? 0 : 1);
        if (o <= 0) return null;
        const c = clamp(cam, 0, DAYS - 1), lo = Math.floor(c), hi = Math.ceil(c), up = lifts[lo][i] + (lifts[hi][i] - lifts[lo][i]) * smooth(0, 1, c - lo);
        const open = list.filter((e) => !done[e.id]), first = open[0] || list[0], all = !open.length;
        const { tiny, pad, fs, front, wide, ...b } = shape(st, z, a, phone, first.t, tight), stem = b.stem + up, x = clamp(-16, 14 - a.x, w - 14 - wide - a.x);
        if(z>.5 && size.head.some(([l,r,bottom])=>a.x+x<r+16 && a.x+x+wide>l-16 && a.y-stem-b.tall<bottom+16)) return null;
        return (
          <div key={i} className="stop" style={{ transform: `translate(${a.x}px, ${a.y - stem}px)`, opacity: o, zIndex: 60 - i }}>
            <i style={{ height: Math.max(0, stem - digit(a.s, phone) * CAP - (picked === i ? 4 : 9 + 5 * a.s)) }} />
            <motion.div className="plum" style={{ width: wide, left: x, padding: `${pad * 0.8}px ${pad}px ${pad * 0.9}px`, borderRadius: clamp(20 * a.s, 12, 20) }}
              onClick={() => picked !== i && onPick(i)}>
              {!tiny && <span className="top2" style={{ fontSize: clamp(13 * a.s, 12, 13) }}><span className="clip">{list.length > 1 && front < 0.5 ? `${list.length} kayıt` : first.k + ", " + first.s}</span><span style={{ color: all ? "var(--ok)" : "var(--t1)" }}>{all ? "Yapıldı" : first.record.allDay ? "Tüm gün" : countdown(first.record.dueAt, t).short}</span></span>}
              <button type="button" onClick={() => picked === i ? onOpen(first.record) : onPick(i)} className="block w-full text-left">
                <strong className={cn(tiny && "whitespace-nowrap", tight && "one-line", all && "line-through opacity-80")} style={{ fontSize: fs, marginTop: tiny ? 0 : pad * 0.42 }}>{first.t}</strong>
                {tiny && <span className="clip block" style={{ fontSize: 12.5, color: "var(--t1)", marginTop: 2 }}>{all ? "Yapıldı" : first.record.allDay ? "Tüm gün" : countdown(first.record.dueAt, t).short}</span>}
              </button>
              {front > 0.02 && (
                <div style={{ display: "grid", gridTemplateRows: `${front}fr`, opacity: front }}><div style={{ overflow: "hidden", minHeight: 0 }}>
                  <span className="block" style={{ marginTop: 5, fontSize: 13.5, color: "var(--ink2)" }}>{first.c}</span>
                  {list.length > 1 && !tight && <button type="button" className="more" onClick={onMore}>+{list.length - 1} kayıt, hepsini gör</button>}
                  <div className="done-row">{first.record.kind === "assignment" ? <Button disabled={!!statusBusy} size="sm" icon={Check} onClick={(ev) => { ev.stopPropagation(); toggle(first.id, all ? null : ev.currentTarget.getBoundingClientRect(), "#FFB08E"); }}>{all ? "Geri al" : "Yaptım"}</Button> : <Button size="sm" onClick={() => onOpen(first.record)}>Ayrıntılar</Button>}{list.length > 1 && tight && <button type="button" className="rest" aria-label={`${list.length - 1} kayıt daha, hepsini gör`} onClick={onMore}>+{list.length - 1} kayıt</button>}</div>
                </div></div>
              )}
            </motion.div>
          </div>
        );
      })}

      {!stops.some((s) => s.i === picked) && Math.abs(cam - picked) < 0.4 && (
        <div className="stop" style={{ transform: `translate(${project(0, w, h, land).x}px, ${project(0, w, h, land).y - 64}px)`, zIndex: 70 }}>
          <i style={{ height: 59 - digit(1, phone) * CAP }} />
          <motion.div className="plum" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ left: -16, width: "max-content", maxWidth: 280, padding: "14px 20px", borderRadius: 20 }}>Bu güne kayıtlı bir şey yok.</motion.div>
        </div>
      )}

      </div>
      <div className="road-nav" style={size.head.length ? { "--heading-end": Math.max(...size.head.map(([, , y]) => y)) + "px" } : undefined}>
        {switcher}
        <button type="button" className="round" aria-label="Önceki kayıt" disabled={picked===0} onClick={() => jump(-1)}><ChevronLeft size={20} /></button>
        <DaySlider cam={mv} at={cam} picked={picked} onPick={onPick} days={days} marked={marked} />
        <button type="button" className="round" aria-label="Sonraki kayıt" disabled={!stops.length || picked >= stops.at(-1).i} onClick={() => jump(1)}><ChevronRight size={20} /></button>
      </div>
    </div>
  );
}
