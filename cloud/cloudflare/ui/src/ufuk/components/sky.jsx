import { useEffect, useRef } from "react";
import { SCENES, cover } from "../lib/scenes.js";
import { createSky } from "../lib/sky-gl.js";
import { calm } from "../lib/utils.js";

/** "Kadran" yazısı: gölgelendirici bunu dağların arkasına yerleştirir. */
async function drawWord(el, light, above) {
  await document.fonts.load("500 200px 'Geist Variable'", "Kadran").catch(() => {});
  const w = el.clientWidth, h = el.clientHeight, k = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext("2d");
  x.scale(k, k);
  const size = 200;
  x.font = `500 ${size}px 'Geist Variable', Inter, sans-serif`;
  if ("letterSpacing" in x) x.letterSpacing = `${-0.07 * size}px`;
  const m = x.measureText("Kadran").width;
  const fit = Math.min((w * 0.92 / m) * size, h * 0.62);
  x.font = `500 ${fit}px 'Geist Variable', Inter, sans-serif`;
  if ("letterSpacing" in x) x.letterSpacing = `${-0.07 * fit}px`;
  x.textAlign = "center"; x.fillStyle = "#fff";
  const r = cover(w, h, SCENES["giris@aksam"]);
  // Harflerin ayağı sırtın biraz altında kalır; dağ onları gerçekten örter.
  let foot = r.y + r.H * (w < 760 ? 0.405 : w < h ? 0.47 : 0.565);
  // Kısa telefonda altındaki yazıya binmesin: üstteki boş gökyüzüne çıkar.
  if (above && window.innerWidth <= 820) foot = Math.min(foot, above.getBoundingClientRect().top - el.getBoundingClientRect().top - 18);
  x.fillText("Kadran", w / 2 - 0.035 * fit, foot);
  return [c, light ? [0.05, 0.11, 0.18] : [1, 0.965, 0.93], light ? [0.16, 0.27, 0.4] : [1, 0.8, 0.68]];
}

/** `above`: büyük yazının üstüne binmemesi gereken öğe (seçici). */
export function Sky({ scene, tone, word, above, way = 1 }) {
  const box = useRef(null), sky = useRef(null);
  const s = SCENES[scene], light = s.tone === "acik";

  useEffect(() => {
    sky.current = createSky(box.current, { still: calm() });
    const move = (e) => { if (e.pointerType !== "touch") sky.current?.pointer(e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5); };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); sky.current?.destroy(); sky.current = null; };
  }, []);

  useEffect(() => { sky.current?.ground(tone); }, [tone]);
  useEffect(() => { sky.current?.show(scene, way); }, [scene]);
  useEffect(() => {
    // Manzara sayfanın içindedir ve tarayıcının kendi kaydırmasıyla gider; burada yalnız bakış açısı bildirilir.
    const on = () => sky.current?.scroll(window.scrollY);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  useEffect(() => {
    if (!word) { sky.current?.word(null); return; }
    let off = false, timer = 0;
    const copy = above ? document.querySelector(above) : null;
    const put = () => drawWord(box.current, light, copy).then((a) => { if (!off) sky.current?.word(...a); });
    const later = () => { clearTimeout(timer); timer = setTimeout(put, 150); };
    put();
    window.addEventListener("resize", later);
    // Alttaki kart büyüyünce (kod girme adımı) yazı da yukarı kayar.
    let first = true;
    const size = copy?.nextElementSibling && new ResizeObserver(() => { if (first) first = false; else later(); });
    if (size) size.observe(copy.nextElementSibling);
    return () => { off = true; clearTimeout(timer); window.removeEventListener("resize", later); if (size) size.disconnect(); };
  }, [word, light, above]);

  return <div ref={box} className="sky" aria-hidden="true" />;
}
