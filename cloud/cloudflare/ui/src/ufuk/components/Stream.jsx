import { useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { articleURL } from "../../pages/updates.jsx";
import { relative } from "../../lib/format.js";
import { Button } from "./ui/primitives.jsx";

/** Kutup ışığının altında dönen haber halkası: en yeni ortada, sıradakiler iki yanda geride durur. */
export function Stream({ items, now }) {
  const [at, setAt] = useState(0), n = items.length;
  const go = (d) => setAt((at + d + n) % n);
  const place = (i) => { let k = (((i - at) % n) + n) % n; return k > n / 2 ? k - n : k; };
  return (
    <div className="stream" role="region" aria-label="Son haberler" onKeyDown={(e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }}>
      <div className="orbit">
        {items.map((x, i) => {
          const k = place(i), a = Math.abs(k), s = Math.sign(k), front = k === 0, href = articleURL(x.url);
          return (
            <motion.article key={`${x.site.id}/${x.id}`} className="news-card" aria-hidden={a > 2} aria-live={front ? "polite" : undefined} style={{ zIndex: 20 - a, pointerEvents: a > 2 ? "none" : "auto" }}
              initial={{ opacity: 0, x: "-50%", y: 90, z: -500, rotateY: 0 }}
              animate={{ opacity: a > 2 ? 0 : 1, x: `${-50 + s * (a && 84 + (a - 1) * 46)}%`, y: -a * 20, z: -a * 210, rotateY: -s * Math.min(a, 2) * 21 }}
              transition={{ type: "spring", stiffness: 90, damping: 19 }}
              drag={front && n > 1 ? "x" : false} dragSnapToOrigin dragElastic={0.35} dragConstraints={{ left: 0, right: 0 }} onDragEnd={(_, d) => { if (Math.abs(d.offset.x) > 70) go(d.offset.x < 0 ? 1 : -1); }}>
              <div className="float" style={{ animationDelay: `${i * -1.7}s` }}>
                <div className="flex justify-between gap-4"><span className="flex min-w-0 items-center gap-1.5"><span className="clip"><i className={x.kind === "news" ? "kind" : "kind page"} />{x.site.name}</span>{x.sources?.length > 0 && <span className="shrink-0" aria-label={x.sources.length + " ek kaynak"}>+{x.sources.length}</span>}</span><span className="dim whitespace-nowrap">{x.at ? relative(x.at, now) : ""}</span></div>
                <h2>{x.title || x.site.name}</h2>
                {x.body && <p>{x.body}</p>}
                <div className="mt-auto pt-4">{href ? <Button as="a" size="sm" variant={front ? "solid" : "line"} href={href} target="_blank" rel="noopener noreferrer" tabIndex={front ? undefined : -1}>{x.kind === "news" ? "Haberi aç" : "Sayfayı aç"}<ArrowUpRight size={17} aria-hidden="true" /></Button> : <span className="dim">{x.kind === "news" ? "Haber" : "Sayfa değişikliği"}</span>}</div>
              </div>
              {!front && a < 3 && <button type="button" className="absolute inset-0" aria-label={`Öne getir: ${x.title || x.site.name}`} onClick={() => setAt(i)} />}
              <i className="haze" style={{ opacity: Math.min(a, 2) * 0.3 }} />
            </motion.article>
          );
        })}
      </div>
      {n > 1 && <div className="turn"><button type="button" className="round glass" aria-label="Önceki haber" onClick={() => go(-1)}><ChevronLeft size={20} /></button><span className="mono">{at + 1} / {n}</span><button type="button" className="round glass" aria-label="Sonraki haber" onClick={() => go(1)}><ChevronRight size={20} /></button></div>}
    </div>
  );
}
