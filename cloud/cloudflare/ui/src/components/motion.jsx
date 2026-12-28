import { cloneElement, isValidElement, useEffect, useRef, useState } from "react";
import { animate, motion, useInView, useMotionValue, useReducedMotion, useScroll, useSpring } from "motion/react";
import { cn } from "../lib/utils.js";

export const EASE_OUT = [0.23, 1, 0.32, 1];
export const EASE_IN_OUT = [0.65, 0, 0.35, 1];

/**
 * Kelimeyi maskenin altından yükseltir. Maske yalnızca ALT kenardan keser (clip-path); üstteki Türkçe işaretler
 * (Ö, Ü, İ, Ş noktaları) ve sıkı harf aralığında taşan son harf hiçbir anda kesilmez. Kelime yerine oturunca maske
 * tamamen kalkar, böylece yazı tipi ya da boyut sonradan değişse de harfler yarım kalmaz.
 */
const WORD_MASK = "inset(-0.6em -0.3em 0 -0.3em)";
function RevealWord({ children, delay, duration }) {
  const [done, setDone] = useState(false);
  return (
    <span
      className="inline-block max-w-full pb-[0.22em] -mb-[0.22em] align-bottom"
      style={done ? undefined : { clipPath: WORD_MASK, WebkitClipPath: WORD_MASK }}
    >
      <motion.span
        className={cn("inline-block max-w-full", !done && "will-change-transform")}
        initial={{ y: "140%" }}
        animate={{ y: "0%" }}
        transition={{ duration, ease: EASE_OUT, delay }}
        onAnimationComplete={() => setDone(true)}
      >
        {children}
      </motion.span>
    </span>
  );
}

/** Metni kelimelere ayırıp her kelimeyi maskenin altından yükseltir. <em> gibi iç öğeler korunur. */
export function RevealText({ children, delay = 0, stagger = 0.028, duration = 0.38 }) {
  const reduce = useReducedMotion();
  if (reduce) return children;
  let index = 0;
  const wrap = (node) => {
    if (typeof node === "string" || typeof node === "number") {
      return String(node)
        .split(/(\s+)/)
        .map((part, i) => {
          if (!part) return null;
          if (/^\s+$/.test(part)) return part;
          const order = index++;
          return (
            <RevealWord key={`w${order}-${i}`} delay={delay + order * stagger} duration={duration}>
              {part}
            </RevealWord>
          );
        });
    }
    if (Array.isArray(node)) return node.map((child, i) => <WrapKey key={i}>{wrap(child)}</WrapKey>);
    if (isValidElement(node) && node.props?.children !== undefined) return cloneElement(node, {}, wrap(node.props.children));
    return node;
  };
  return <>{wrap(children)}</>;
}
const WrapKey = ({ children }) => children;

/** Görünür alana girince bir kez yumuşakça belirir. */
export function Reveal({ as = "div", children, delay = 0, y = 10, className, ...props }) {
  const Tag = motion[as] || motion.div;
  const reduce = useReducedMotion();
  return (
    <Tag
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={reduce ? { duration: 0 } : { duration: 0.34, ease: EASE_OUT, delay }}
      {...props}
    >
      {children}
    </Tag>
  );
}

/** Sayı görünür olunca sıfırdan değerine sayar. */
export function CountUp({ value, duration = 0.44 }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  const reduce = useReducedMotion();
  const target = Number(value) || 0;
  const [shown, setShown] = useState(reduce ? target : 0);
  const previous = useRef(shown);
  useEffect(() => {
    if (reduce || !inView) {
      if (reduce) {
        previous.current = target;
        setShown(target);
      }
      return undefined;
    }
    const controls = animate(previous.current, target, { duration, ease: EASE_OUT, onUpdate: (v) => {
      previous.current = Math.round(v);
      setShown(previous.current);
    } });
    return () => controls.stop();
  }, [inView, target, reduce, duration]);
  return (
    <span ref={ref} className="tabular">
      <span aria-hidden>{Number.isFinite(Number(value)) ? shown : value}</span>
      <span className="sr-only">{value}</span>
    </span>
  );
}

export function scrollToTop(smooth = false) {
  const animateScroll = smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: animateScroll ? "smooth" : "instant" });
}

/** İmleç yaklaştıkça hafifçe ona doğru çekilen sarmalayıcı (yalnızca fareli cihazlarda). */
export function Magnetic({ children, strength = 0.07, className }) {
  const ref = useRef(null);
  const x = useMotionValue(0), y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 260, damping: 18, mass: 0.4 }), sy = useSpring(y, { stiffness: 260, damping: 18, mass: 0.4 });
  const reduce = useReducedMotion();
  const fine = typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;
  if (reduce || !fine) return <span className={cn("inline-flex", className)}>{children}</span>;
  return (
    <motion.span
      ref={ref}
      className={cn("inline-flex", className)}
      style={{ x: sx, y: sy }}
      onPointerMove={(e) => {
        const r = ref.current.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * strength);
        y.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.span>
  );
}

const GLYPHS = "ABCDEFGHİJKLMNOPRSTUVYZ0123456789/·_";
/**
 * Harfleri rastgele karakterlerden "çözülerek" yerine oturan metin (Koval SEO'daki etiketler gibi). Ekran okuyucu
 * asıl metni okur; değişen karakterler gizlidir.
 */
export function Scramble({ text, delay = 0, duration = 0.32, className }) {
  const reduce = useReducedMotion();
  const value = String(text ?? "");
  const [shown, setShown] = useState(reduce ? value : "");
  useEffect(() => {
    if (reduce) {
      setShown(value);
      return undefined;
    }
    let frame, start;
    const timer = setTimeout(() => {
      const tick = (time) => {
        start ??= time;
        const progress = Math.min(1, (time - start) / (duration * 1000));
        const settled = Math.floor(progress * value.length);
        setShown(
          value
            .split("")
            .map((ch, i) => (i < settled || ch === " " ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
            .join(""),
        );
        if (progress < 1 && frame !== undefined) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, delay * 1000);
    // Sekme arka plandayken animasyon kareleri durur; metin her durumda süresi dolunca doğru hâline oturur.
    const settle = setTimeout(() => {
      cancelAnimationFrame(frame); // geç gelen bir kare çözülmüş metni yeniden karıştırmasın
      frame = undefined;
      setShown(value);
    }, (delay + duration) * 1000 + 120);
    return () => {
      clearTimeout(timer);
      clearTimeout(settle);
      cancelAnimationFrame(frame);
    };
  }, [value, delay, duration, reduce]);
  return (
    <span className={className}>
      <span className="sr-only">{value}</span>
      <span aria-hidden>{shown || value}</span>
    </span>
  );
}

/**
 * Sayfa geçiş perdesi: beş koyu dilim soldan sağa kademeli olarak aşağıdan yükselip ekranı kaplar (panjur), sayfa adı
 * harf harf maskeden çıkar, ardından dilimler yukarı çekilir (≈0,9 sn, CSS: styles.css .curtain-*). İçerik son dilim
 * ekranı kapladıktan sonra değişir; yazı katmanı ortadaki dilimle aynı anda kırpıldığından açılan sayfanın üstünde asılı kalmaz.
 */
const SLATS = 5;
const SLAT_STAGGER_MS = 20;
/** Dilim ekranı süresinin %30'unda kaplar (820 ms × 0,3 = 246 ms) + son dilimin gecikmesi (4 × 20 ms) < 330 ms. */
export const PAGE_COVER_MS = 330;
export function PageCurtain({ curtain, onDone }) {
  // Animasyon bitiş olayı gelmezse (sekme arka planda vb.) perde ekranda asılı kalmasın.
  useEffect(() => {
    if (!curtain) return undefined;
    const timer = setTimeout(onDone, 1500);
    return () => clearTimeout(timer);
  }, [curtain, onDone]);
  if (!curtain) return null;
  const letters = Array.from(curtain.label);
  return (
    <div key={curtain.target} aria-hidden className="motion-reduce:hidden pointer-events-none fixed inset-0 z-[90]">
      <div className="absolute inset-0 flex">
        {Array.from({ length: SLATS }, (_, i) => (
          <span
            key={i}
            className="curtain-slat -mr-px h-full flex-1 bg-[#0b0b0d]"
            style={{ animationDelay: `${i * SLAT_STAGGER_MS}ms` }}
            onAnimationEnd={i === SLATS - 1 ? onDone : undefined}
          />
        ))}
      </div>
      <div
        className="curtain-slat absolute inset-0 flex flex-col justify-between p-5 font-mono text-[#f4f4f5] sm:p-8 lg:pl-[calc(17rem+2rem)]"
        style={{ animationDelay: `${2 * SLAT_STAGGER_MS}ms` }}
      >
        <div>
          <div className="flex justify-between text-[0.6875rem] tracking-[0.12em] uppercase opacity-60">
            <span>Kadran / takip paneli</span>
            <span className="tabular">{curtain.index}</span>
          </div>
          <span className="curtain-line mt-3 block h-px origin-left bg-white/25" />
        </div>
        {/* Maske, Türkçe işaretlere ve alt uzantılara (ğ, ş, ç, y) pay bırakır. */}
        <p
          className="-mb-[0.25em] flex flex-wrap pt-[0.15em] pr-[0.1em] pb-[0.25em] font-sans text-[clamp(2.5rem,8vw,6.5rem)] leading-none font-semibold tracking-[-0.05em]"
          style={{ clipPath: "inset(0)" }}
        >
          {letters.map((letter, i) => (
            <span
              key={i}
              className="curtain-letter inline-block whitespace-pre"
              style={{ animationDelay: `${Math.min(i * 16, 160)}ms` }}
            >
              {letter}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}

/**
 * Kartlarda imleci izleyen ışık: tek bir belge dinleyicisi, imlecin altındaki .spotlight öğesine konumu CSS değişkeni
 * olarak yazar (React yeniden çizimi yok). Yalnızca fareli cihazlarda ve hareket azaltma kapalıyken.
 */
export function useSpotlight() {
  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    let frame = 0, last;
    const move = (event) => {
      if (!query.matches) return;
      last = event;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const el = last.target instanceof Element ? last.target.closest(".spotlight, .dot-glow") : null;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const x = last.clientX - r.left;
        const y = last.clientY - r.top;
        el.style.setProperty("--mx", `${x}px`);
        el.style.setProperty("--my", `${y}px`);
        if (el.classList.contains("deadline-card") && r.width && r.height) {
          el.style.setProperty("--tilt-x", `${(0.5 - y / r.height) * 3}deg`);
          el.style.setProperty("--tilt-y", `${(x / r.width - 0.5) * 3}deg`);
        }
      });
    };
    document.addEventListener("pointermove", move, { passive: true });
    return () => {
      document.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, []);
}

/** Sağ kenarda kaydırma ilerleme rayı (yalnızca geniş ekranda). */
export function ScrollRail() {
  const { scrollYProgress } = useScroll();
  const scaleY = useSpring(scrollYProgress, { stiffness: 220, damping: 30, mass: 0.3 });
  return (
    <div aria-hidden className="pointer-events-none fixed top-1/2 right-4 z-30 hidden h-40 w-[3px] -translate-y-1/2 rounded-full bg-rule xl:block">
      <motion.span className="absolute inset-0 origin-top rounded-full bg-ink" style={{ scaleY }} />
    </div>
  );
}

/** Görününce soldan sağa çizilen ince çizgi (dizin listelerindeki noktalı ayraç gibi). */
export function DrawRule({ className, dotted = false }) {
  return (
    <motion.span
      aria-hidden
      className={cn("block h-px origin-left", dotted ? "rule-dotted" : "bg-rule", className)}
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true }}
      transition={{ duration: 0.38, ease: EASE_IN_OUT }}
    />
  );
}

/** Köşe "+" işaretleri (ince çizgili bloklar için süs; ekran okuyucudan gizli). */
export function CornerMarks({ className }) {
  const mark = "pointer-events-none absolute size-2.5 text-ink-3/60";
  const plus = (
    <svg viewBox="0 0 10 10" className="size-full" aria-hidden>
      <path d="M5 0v10M0 5h10" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
  return (
    <span aria-hidden className={cn("pointer-events-none absolute inset-0", className)}>
      <span className={cn(mark, "-top-[5px] -left-[5px]")}>{plus}</span>
      <span className={cn(mark, "-top-[5px] -right-[5px]")}>{plus}</span>
      <span className={cn(mark, "-bottom-[5px] -left-[5px]")}>{plus}</span>
      <span className={cn(mark, "-right-[5px] -bottom-[5px]")}>{plus}</span>
    </span>
  );
}
