import { useRef } from "react";
import { animate, motion, useTransform } from "motion/react";
import { EASE } from "./motion.jsx";
import { calm, clamp, cn } from "../lib/utils.js";

/**
 * 14 günlük yolun kaydırma çubuğu. Top, kameranın yerini (`cam`) doğrudan taşır: yol, sayılar ve kartlar
 * parmakla birlikte kayar, bırakınca en yakın güne oturur. Kaydı olan günlerin noktası renklidir.
 */
export function DaySlider({ cam, at, picked, onPick, days, marked }) {
  const bar = useRef(null), hold = useRef(null), last = days.length - 1;
  const x = useTransform(cam, (v) => `${(clamp(v, 0, last) / last) * 100}%`);
  const near = clamp(Math.round(at), 0, last), day = days[near];
  // Topun ortası ilk ve son noktada çubuğun ucundan yarım top içeride durur.
  const spot = (e) => { const r = bar.current.getBoundingClientRect(), thumb = bar.current.querySelector(".thumb").offsetWidth, pad = (r.height - bar.current.querySelector(".thumb").offsetHeight) / 2; return clamp((e.clientX - r.left - pad - thumb / 2) / (r.width - pad * 2 - thumb), 0, 1) * last; };
  const settle = () => {
    if (!hold.current) return;
    // Yalnız dokunulduysa basılan güne gidilir; top oraya varmadan parmak kalkmış olabilir.
    const to = clamp(Math.round(hold.current.moved ? cam.get() : hold.current.day), 0, last);
    hold.current = null;
    if (to !== picked) onPick(to); else if (calm()) cam.set(to); else animate(cam, to, { duration: 0.35, ease: EASE });
  };
  return (
    <div ref={bar} className="day-slider" role="slider" tabIndex={0} aria-label="Günü kaydır" aria-valuemin={0} aria-valuemax={last} aria-valuenow={near}
      aria-valuetext={`${day.n} ${day.month} ${day.week}${marked.has(near) ? ", kayıt var" : ""}`}
      onKeyDown={(e) => { const to = { Home: 0, End: last }[e.key]; if (to !== undefined) { e.preventDefault(); onPick(to); } else if (e.key.startsWith("Arrow")) e.preventDefault(); }}
      onPointerDown={(e) => {
        if (e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const to = spot(e), grab = cam.get() - to;
        // Topun üstüne basıldıysa olduğu yerden tutulur; boş yere basıldıysa top oraya gelir.
        const onThumb = Math.abs(grab) * ((bar.current.clientWidth - 40) / last) < 24;
        cam.stop();
        hold.current = { off: onThumb ? grab : 0, x: e.clientX, day: onThumb ? cam.get() : to, moved: false };
        if (!onThumb) { if (calm()) cam.set(to); else animate(cam, to, { duration: 0.28, ease: EASE }); }
      }}
      onPointerMove={(e) => {
        const h = hold.current;
        if (!h || (!h.moved && Math.abs(e.clientX - h.x) < 3)) return;
        h.moved = true; cam.stop(); cam.set(clamp(spot(e) + h.off, 0, last));
      }}
      onPointerUp={settle} onPointerCancel={settle}>
      <span className="days" aria-hidden="true">{days.map((d, i) => <i key={i} className={cn(marked.has(i) && "has")} />)}</span>
      <span className="rail" aria-hidden="true"><motion.span className="run" style={{ x }}><b className="thumb">{day.n}</b></motion.span></span>
    </div>
  );
}
