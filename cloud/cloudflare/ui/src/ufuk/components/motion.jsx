import { useEffect, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useInView } from "motion/react";
import Lenis from "lenis";
import { useStore } from "../lib/store.jsx";
import { calm, cn } from "../lib/utils.js";

export const EASE = [0.2, 0.8, 0.2, 1];
export const SPRING = { type: "spring", stiffness: 210, damping: 28, mass: 0.9 };

let lenis = null;
/** Yumuşak kaydırma. Hareketi azalt açıksa ya da dokunmatikte tarayıcının kendi kaydırması kalır. */
export function useSmoothScroll() {
  useEffect(() => {
    if (calm()) return;
    lenis = new Lenis({ lerp: 0.12, anchors: true, autoRaf: true });
    return () => { lenis.destroy(); lenis = null; };
  }, []);
}
export const holdScroll = (on) => { if (lenis) on ? lenis.stop() : lenis.start(); document.documentElement.style.overflow = on ? "hidden" : ""; };
export const toTop = () => { if (lenis) lenis.scrollTo(0, { immediate: true, force: true }); else window.scrollTo(0, 0); };
export const scrollTo = (el) => { if (lenis) lenis.scrollTo(el, { offset: -24 }); else el.scrollIntoView(); };

/** Başlık: harfler sırayla sisin içinden yükselir. Ekran okuyucu tek parça metin duyar. */
export function Rise({ text, delay = 0.1, className }) {
  if (calm()) return <span className={className}>{text}</span>;
  return (
    <span className={cn("rise", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split(" ").map((word, w, all) => (
          <span key={w}>
            <span className="rise-w">
              {[...word].map((ch, i) => (
                <span key={i} className="rise-c" style={{ animationDelay: `${(delay + 0.028 * (i + all.slice(0, w).join("").length)).toFixed(3)}s` }}>{ch}</span>
              ))}
            </span>
            {w < all.length - 1 && " "}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Açılışta sırayla gelen parça. `i` kaçıncı sırada olduğunu söyler. */
export function Enter({ i = 0, y = 22, as: Tag = "div", className, style, children, ...rest }) {
  return (
    <Tag className={cn(!calm() && (y ? "enter" : "enter-flat"), className)} style={{ "--from": `${y}px`, animationDelay: `${(0.22 + i * 0.07).toFixed(2)}s`, ...style }} {...rest}>
      {children}
    </Tag>
  );
}

/** Kaydırınca görünen parça. */
export function Reveal({ i = 0, as = "div", className, children, ...rest }) {
  const Tag = motion[as];
  return (
    <Tag className={className} initial={{ opacity: 0, y: 26 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "0px 0px -7% 0px" }}
      transition={{ duration: 0.75, ease: EASE, delay: i * 0.055 }} {...rest}>
      {children}
    </Tag>
  );
}

/** Görününce sıfırdan sayan sayı. */
export function Count({ to, digits = 0, delay = 0, duration = 1.3 }) {
  const ref = useRef(null), seen = useInView(ref, { once: true }), from = useRef(0);
  const text = (v) => v.toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  useEffect(() => {
    if (!seen) return;
    const el = ref.current;
    if (calm()) { el.textContent = text(to); return; }
    const c = animate(from.current, to, { duration, delay, ease: EASE, onUpdate: (v) => { el.textContent = text(v); } });
    from.current = to;
    return () => c.stop();
  }, [to, seen]); // eslint-disable-line
  return <span className="tnum"><span className="sr-only">{text(to)}</span><span ref={ref} aria-hidden="true">{text(calm() ? to : 0)}</span></span>;
}

/** Dilek fenerleri: yapıldı işaretlenen teslim, düğmeden göğe yükselip yıldız kadar küçülür. */
export function Lanterns() {
  const { lanterns, landed } = useStore();
  return (
    <div className="lanterns" aria-hidden="true">
      {lanterns.map((l) => <Lantern key={l.id} {...l} done={() => landed(l.id)} />)}
    </div>
  );
}
function Lantern({ x, y, color, done }) {
  const [side] = useState(() => (Math.random() < 0.5 ? -1 : 1));
  const quiet = calm();
  useEffect(() => { if (quiet) done(); }, []); // eslint-disable-line
  if (quiet) return null;
  const up = -(y + 80);
  return (
    <motion.svg viewBox="0 0 40 52" className="lantern" style={{ left: x - 20, top: y - 34, color }}
      initial={{ opacity: 0, scale: 0.3, y: 14 }}
      animate={{ opacity: [0, 1, 1, 1, 0], scale: [0.3, 1.15, 1, 0.5, 0.2], y: [14, -26, up * 0.35, up * 0.8, up], x: [0, 5 * side, -26 * side, 34 * side, 20 * side], rotate: [0, 3 * side, -5 * side, 4 * side, 0] }}
      transition={{ duration: 5.2, times: [0, 0.1, 0.42, 0.8, 1], ease: "easeInOut" }} onAnimationComplete={done}>
      <path d="M8 14C8 5 14 2 20 2s12 3 12 12l-3 27H11z" fill="currentColor" opacity=".92" />
      <path d="M13 14c0-6 3-9 7-9s7 3 7 9l-2 25h-10z" fill="#FFF6E6" opacity=".75" />
      <path d="M11 41h18l-1.4 4H12.4z" fill="#3A1A10" opacity=".55" />
    </motion.svg>
  );
}
