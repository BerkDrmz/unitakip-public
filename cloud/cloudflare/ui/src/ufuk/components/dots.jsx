import { useVakit } from "../../lib/vakit.js";
import { useEffect, useRef } from "react";
import { calm } from "../lib/utils.js";
import { fetchImage } from "../lib/sky-gl.js";

/** Metni yarım ton nokta ızgarasına çevirir; her hücrenin doluluğu nokta büyüklüğüdür. */
function sample(text, rows, mono) {
  const k = 6, size = rows * k * 1.32, c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true });
  const font = `600 ${size}px 'Geist Variable', Inter, sans-serif`;
  x.font = font;
  const slot = (ch) => (mono ? (ch === ":" ? 0.3 : 0.635) * size : x.measureText(ch).width - 0.045 * size);
  const width = [...text].reduce((a, ch) => a + slot(ch), 0);
  const cols = Math.ceil(width / k) + 1;
  c.width = cols * k; c.height = rows * k;
  x.font = font; x.textAlign = mono ? "center" : "left"; x.textBaseline = "alphabetic";
  let at = 0;
  for (const ch of text) { const w = slot(ch); x.fillText(ch, mono ? at + w / 2 : at, rows * k * 0.965 - (mono && ch === ":" ? size * 0.09 : 0)); at += w; }
  const d = x.getImageData(0, 0, c.width, c.height).data, out = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    let s = 0;
    for (let y = 0; y < k; y++) for (let z = 0; z < k; z++) s += d[((r * k + y) * c.width + q * k + z) * 4 + 3];
    out[r * cols + q] = s / (k * k * 255);
  }
  return { cols, out };
}

/**
 * Noktalı yazı. Metin değişince yalnızca değişen noktalar büyür ya da küçülür.
 * `photo` verilirse noktalar o manzaranın renklerini alır.
 */
export function Dots({ text, rows = 18, mono = false, photo, instant = false, label = text, className = "", role = "img" }) {
  const ref = useRef(null), st = useRef(null);

  useEffect(() => {
    const cv = ref.current, x = cv.getContext("2d"), s = { cur: null, to: null, cols: 1, raf: 0, seen: false, t: 0, im: null, ready: !photo, W: 0, color: "" };
    st.current = s;
    // Ölçü ve renk dalganın her karesinde değil, yalnız değişebilecekleri anda okunur.
    const read = () => { s.W = cv.clientWidth; s.color = getComputedStyle(cv).color; };
    const paint = () => {
      if (!s.seen || !s.cur || !s.ready) return;
      const W = s.W, dpr = Math.min(2, window.devicePixelRatio || 1), cell = W / s.cols;
      if (!W) return;
      const w = Math.round(W * dpr), h = Math.round(cell * rows * dpr);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, cell * rows);
      x.fillStyle = s.color; x.beginPath();
      for (let i = 0; i < s.cur.length; i++) {
        const v = s.cur[i]; if (v < 0.03) continue;
        const r = Math.min(0.5, Math.sqrt(v) * 0.47) * cell, a = ((i % s.cols) + 0.5) * cell, b = (Math.floor(i / s.cols) + 0.5) * cell;
        x.moveTo(a + r, b); x.arc(a, b, r, 0, 6.2832);
      }
      x.fill();
      if (s.im) {
        x.globalCompositeOperation = "source-in";
        const H = cell * rows, iw = s.im.width, ih = iw * (H / W);
        x.drawImage(s.im, 0, s.im.height * 0.34, iw, Math.min(ih, s.im.height * 0.5), 0, 0, W, H);
        x.globalCompositeOperation = "source-over";
      }
    };
    const draw = () => { if (s.seen && s.cur && s.ready) { read(); paint(); } };
    const step = () => {
      if (instant || calm()) {
        s.raf = 0; s.first = false; s.cur = s.to.slice(); draw();
        return;
      }
      // Açılıştaki dalgayı koru, saniye değişiminde yalnız kısa geçiş çiz.
      const blend = s.first ? 0.19 : 0.36;
      s.t += 1; let busy = false;
      for (let i = 0; i < s.cur.length; i++) {
        const d = s.to[i] - s.cur[i];
        // İlk açılışta noktalar soldan sağa belirir.
        if (s.first && s.t < (i % s.cols) * (46 / s.cols)) { busy = true; continue; }
        if (Math.abs(d) > 0.004) { s.cur[i] += d * blend; busy = true; } else s.cur[i] = s.to[i];
      }
      if (s.W) paint(); else draw();
      if (busy) s.raf = requestAnimationFrame(step); else { s.raf = 0; s.first = false; }
    };
    s.run = () => { if (s.ready && s.seen && s.to && !s.raf) { s.W = 0; s.raf = requestAnimationFrame(step); } };
    s.draw = draw;
    let timer, off = false;
    const io = new IntersectionObserver((es) => {
      s.seen = es.at(-1).isIntersecting;
      if (!s.seen) {
        cancelAnimationFrame(s.raf); s.raf = 0;
        return;
      }
      if (!s.entered) {
        s.entered = true; s.first = true;
      }
      // Yatay rafta ve sayfa dışında yalnız son değeri hazırla.
      if (s.pending) s.pending();
      else s.run();
    });
    io.observe(cv);
    // Fotoğraf yazı görünmeden biraz önce iner; renk gelmeden yazı çizilmez, böylece önce beyaz görünmez.
    const near = photo && new IntersectionObserver((es) => {
      if (!es.at(-1).isIntersecting) return;
      near.disconnect();
      const start = (im) => { if (!off) { s.im = im; s.ready = true; s.run(); } };
      fetchImage(photo).then(start, () => start(null));
    }, { rootMargin: "800px 0px" });
    if (near) near.observe(cv);
    const ro = new ResizeObserver(draw); ro.observe(cv);
    const mo = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(draw, 950); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { off = true; clearTimeout(timer); cancelAnimationFrame(s.raf); io.disconnect(); if (near) near.disconnect(); ro.disconnect(); mo.disconnect(); };
  }, [rows, photo, instant]);

  useEffect(() => {
    let off = false;
    const put = () => {
      if (off) return;
      const s = st.current;
      if (!s.seen && (instant || s.cur)) { s.pending = put; return; }
      s.pending = null;
      const a = sample(text, rows, mono);
      if (!s.cur || s.cols !== a.cols) { s.cur = new Float32Array(a.out.length); s.cols = a.cols; ref.current.style.aspectRatio = `${a.cols} / ${rows}`; }
      s.to = a.out; s.run();
    };
    if (document.fonts.check("600 40px 'Geist Variable'")) put(); else document.fonts.load("600 40px 'Geist Variable'", text).then(put, put);
    return () => { off = true; };
  }, [text, rows, mono, photo, instant]);

  // Vakit değişince yazının rengi de değişir; noktalar geçişin sonunda yeni renkle çizilir.
  const vakit = useVakit();
  useEffect(() => { const t = setTimeout(() => st.current?.draw(), 700); return () => clearTimeout(t); }, [vakit]);

  return <canvas ref={ref} className={`dots ${className}`} role={role} aria-label={label} />;
}
