import { useLayoutEffect, useRef } from "react";
import { calm } from "../lib/utils.js";

/*
  Menüde, sekmede ve listede seçili yerin altındaki yuva. Seçim değişince eski yerinden yenisine kayar.
  Hareketi tarayıcı yürütür: sayfa o sırada kurulurken bile takılmaz, yerleşim yalnız bir kez ölçülür.
*/
const MS = 600, SPEED = Math.sqrt(210 / 0.9); // SPRING ile aynı yay (kritik sönüm).
const EASING = `linear(${Array.from({ length: 31 }, (_, i) => {
  const t = SPEED * (i / 30) * (MS / 1000);
  return i === 30 ? 1 : (1 - (1 + t) * Math.exp(-t)).toFixed(4);
}).join(",")})`;
const left = new Map();

const measure = (el) => {
  const box = el.parentElement;
  return { x: box.offsetLeft, y: box.offsetTop, w: box.offsetWidth, h: box.offsetHeight, at: box.offsetParent, view: window.innerWidth };
};

export function Pill({ id }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current, from = left.get(id);
    left.delete(id);
    // Kayacak bir şey yoksa ölçüm ilk çizimden sonraya kalır; yeni sayfanın kurulmasını uzatmaz.
    let now = from && measure(el), move, timer = 0;
    if (!now) timer = setTimeout(() => { now = measure(el); }, 400);
    if (from && from.at === now.at && from.view === now.view && now.w && now.h && !calm()) {
      const sx = from.w / now.w, sy = from.h / now.h, r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, now.h / 2);
      const timing = { duration: MS, easing: EASING };
      try {
        move = el.animate([{ transform: `translate(${from.x - now.x}px,${from.y - now.y}px) scale(${sx},${sy})` }, { transform: "none" }], timing);
        // Genişlik değişirken köşeler yuvarlak kalır.
        if (Math.abs(sx - 1) > 0.02) el.animate([{ borderRadius: `${r / sx}px / ${r / sy}px` }, { borderRadius: `${r}px` }], timing);
      } catch { /* linear() bilmeyen tarayıcıda yuva doğrudan yerine geçer. */ }
    }
    return () => {
      clearTimeout(timer);
      const spot = { ...(now ?? measure(el)) };
      if (move?.playState === "running") { const m = new DOMMatrix(getComputedStyle(el).transform); spot.x += m.e; spot.y += m.f; spot.w *= m.a; spot.h *= m.d; }
      left.set(id, spot);
      // Yerine yenisi gelmediyse (sayfa kapandı) unut: dönünce eski yerden kaymasın.
      queueMicrotask(() => { if (left.get(id) === spot) left.delete(id); });
    };
  }, [id]);
  return <i ref={ref} className="pill" aria-hidden="true" />;
}
