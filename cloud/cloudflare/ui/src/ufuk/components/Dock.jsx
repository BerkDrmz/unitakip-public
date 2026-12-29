import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { motion, useSpring, useTransform, useVelocity } from "motion/react";
import { calm } from "../lib/utils.js";
import { glide, lasting } from "../lib/glide.js";

/*
  Alttaki sıvı cam çubuk.
  - Cam: arkadaki görüntü çubuğun kenarında bir mercekteki gibi bükülür. Bükme haritası çubuğun ölçüsünde bir kez çizilir.
    Yalnız Chromium destekler; Safari ve Firefox'ta aynı cam bükmeden, buğulu görünür.
  - Damla: seçili sekmenin işareti. Konumu ölçülmez, sekme sırasından hesaplanır; sayfa kaysa da yerinden oynamaz.
    Hızlanınca uzar, durunca toparlanır. Basılı tutup sürüklenebilir, bırakınca en yakın sekmeye oturur.
    Dokununca gidişi tarayıcı yürütür (lib/glide.js); parmağı izlerken yaylar çalışır.
*/
const GROW = 1.09;
const refracts = typeof navigator !== "undefined" && /Chrom(e|ium)\//.test(navigator.userAgent) && !/Mobile\/.*Safari\/6/.test(navigator.userAgent);

/** Kenara yaklaştıkça içeri doğru artan kayma: kırmızı = yatay, yeşil = dikey, 128 = kayma yok. */
function lensMap(w, h, radius, bezel) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d"), im = x.createImageData(w, h), d = im.data;
  const edge = (px, py) => { const qx = Math.abs(px - w / 2) - (w / 2 - radius), qy = Math.abs(py - h / 2) - (h / 2 - radius); return radius - Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) - Math.min(Math.max(qx, qy), 0); };
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
    const px = i + 0.5, py = y + 0.5, e = edge(px, py), k = e > 0 && e < bezel ? (1 - e / bezel) ** 2.2 : 0, o = (y * w + i) * 4;
    const gx = edge(px + 1, py) - edge(px - 1, py), gy = edge(px, py + 1) - edge(px, py - 1), len = Math.hypot(gx, gy) || 1;
    d[o] = 128 + (gx / len) * k * 127; d[o + 1] = 128 + (gy / len) * k * 127; d[o + 2] = 128; d[o + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c.toDataURL();
}

export function Dock({ items, at, label }) {
  const bar = useRef(null), id = `cam${useId().replace(/[^\w]/g, "")}`, [map, setMap] = useState(null), drag = useRef(null), skip = useRef(false);
  const still = calm(), n = items.length;
  const drop = useRef(null), move = useRef(null);
  const pos = useSpring(at, { stiffness: 380, damping: 37, mass: 0.9 }), speed = useVelocity(pos);
  const press = useSpring(0, { stiffness: 420, damping: 26 }), pull = useSpring(useTransform(speed, (v) => Math.min(1, Math.abs(v) / 14)), { stiffness: 500, damping: 34 });
  const x = useTransform(pos, (p) => `${p * 100}%`);
  const scaleX = useTransform([pull, press], ([v, d]) => 1 + v * 0.34 + d * 0.1), scaleY = useTransform([pull, press], ([v, d]) => 1 - v * 0.1 + d * 0.13);
  const clear = useTransform([pull, press], ([v, d]) => Math.min(1, v * 1.6 + d));

  /** Damla ekranda nerede görünüyorsa oradan `to` sekmesine gider; yalnız bırakılan ve seçilen sekme boy değiştirir. */
  const go = (to) => {
    const el = drop.current;
    if (still || !el?.animate) { pos.jump(to); return; }
    const moving = move.current?.playState === "running";
    const from = moving ? new DOMMatrix(getComputedStyle(el).transform).e / el.offsetWidth : pos.get();
    const tabs = [...bar.current.querySelectorAll(".dock-in")].map((tab, i) => [tab, new DOMMatrix(getComputedStyle(tab).transform).a, i === to ? GROW : 1]);
    pos.jump(to);
    const frames = glide(from, to), timing = { duration: lasting(frames), easing: "linear" };
    if (frames.length < 2) return;
    move.current = el.animate(frames.map(([p, v]) => ({ transform: `translateX(${(p * 100).toFixed(2)}%) scale(${(1 + v * 0.34).toFixed(4)}, ${(1 - v * 0.1).toFixed(4)})` })), timing);
    el.firstElementChild.animate(frames.map(([, v]) => ({ opacity: Math.min(1, v * 1.6) })), timing);
    for (const [tab, a, b] of tabs) if (Math.abs(a - b) > 0.002) tab.animate(frames.map(([, , k]) => ({ transform: `scale(${(a + (b - a) * k).toFixed(4)})` })), timing);
  };
  // İlk çizimde damla doğrudan yerinde durur; sonraki seçimlere kayarak gider.
  const placed = useRef(at);
  useLayoutEffect(() => { if (drag.current?.on || placed.current === at) return; placed.current = at; go(at); }, [at]); // eslint-disable-line

  useLayoutEffect(() => {
    if (!refracts) return;
    const el = bar.current;
    const draw = () => { const w = el.offsetWidth, h = el.offsetHeight; if (w && h) setMap((m) => (m?.w === w && m.h === h ? m : { w, h, url: lensMap(w, h, h / 2, 22) })); };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const spot = (e) => { const r = bar.current.getBoundingClientRect(), cell = (r.width - 14) / n; return Math.max(0, Math.min(n - 1, (e.clientX - r.left - 7) / cell - 0.5)); };
  const end = (e) => {
    const d = drag.current; drag.current = null; press.set(0);
    if (!d?.on) return;
    skip.current = true; setTimeout(() => { skip.current = false; }, 60);
    const to = e.type === "pointercancel" ? at : Math.round(spot(e));
    placed.current = to; go(to);
    if (to !== at) bar.current.querySelectorAll(".dock-tab")[to]?.dispatchEvent(new CustomEvent("sec"));
  };
  return (
    <nav ref={bar} className="dock" aria-label={label} style={map ? { "--cam": `url(#${id})` } : undefined} data-bent={!!map || undefined}
      onPointerDown={(e) => { if (e.button) return; drag.current = { x: e.clientX, on: false }; if (!still && Math.round(spot(e)) === at) press.set(1); }}
      onPointerMove={(e) => { const d = drag.current; if (!d) return; if (!d.on && Math.abs(e.clientX - d.x) > 8) { d.on = true; move.current?.cancel(); if (!still) press.set(1); bar.current.setPointerCapture(e.pointerId); } if (d.on) pos.set(spot(e)); }}
      onPointerUp={end} onPointerCancel={end} onPointerLeave={(e) => { if (drag.current && !drag.current.on) end(e); }}
      onClickCapture={(e) => { if (skip.current && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } }} onDragStart={(e) => e.preventDefault()}>
      {map && (
        <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
          <filter id={id} x="0" y="0" width={map.w} height={map.h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="b" />
            <feImage href={map.url} x="0" y="0" width={map.w} height={map.h} preserveAspectRatio="none" result="m" />
            <feDisplacementMap in="b" in2="m" scale="58" xChannelSelector="R" yChannelSelector="G" result="k" />
            <feColorMatrix in="k" type="saturate" values="1.55" />
          </filter>
        </svg>
      )}
      <motion.i ref={drop} className="drop" aria-hidden="true" style={{ x, scaleX, scaleY, width: `calc((100% - 14px) / ${n})` }}><motion.b style={{ opacity: clear }} /></motion.i>
      {items.map((item, i) => <Tab key={item.label} i={i} pos={pos} active={i === at} {...item} />)}
    </nav>
  );
}

function Tab({ i, pos, active, label, icon: Icon, href, onSelect, badge, ...rest }) {
  const ref = useRef(null), near = useTransform(pos, (p) => Math.max(0, 1 - Math.abs(p - i))), scale = useTransform(near, [0, 1], [1, GROW]);
  useEffect(() => {
    const el = ref.current, go = () => (href ? (location.hash = href) : onSelect());
    el.addEventListener("sec", go);
    return () => el.removeEventListener("sec", go);
  });
  const Tag = href ? "a" : "button";
  return (
    <Tag ref={ref} className="dock-tab" {...(href ? { href, "aria-current": active ? "page" : undefined, draggable: false } : { type: "button", onClick: onSelect, "data-on": active })} {...rest}>
      <motion.span className="dock-in" style={{ scale }}><Icon size={21} aria-hidden="true" /><span>{label}</span></motion.span>
      {badge > 0 && <span className="badge">{badge}</span>}
    </Tag>
  );
}
