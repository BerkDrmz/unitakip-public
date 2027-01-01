import { useState } from "react";
import { FileText, Newspaper, Plus } from "lucide-react";
import { daysUntil } from "../dates.js";
import { longDay, relative } from "../lib/format.js";
import { Ground, Nothing, Section } from "../ufuk/ground.jsx";
import { Reveal } from "../ufuk/components/motion.jsx";
import { Button } from "../ufuk/components/ui/primitives.jsx";
import { useStore } from "../ufuk/lib/store.jsx";
import { articleURL, entries } from "./updates.jsx";

const STEP = 24;
const dayName = (at, now) => { if (!at) return "Tarih belirtilmemiş"; const d = daysUntil(at, now); return d === 0 ? "Bugün" : d === -1 ? "Dün" : longDay(at); };

/** Akış'ın altı: haberler gün gün. Süzgeç yukarıdaki sahneyle ortaktır. */
export function FlowPage({ data, now, source }) {
  const { link } = useStore(), filter = link.akis?.filter || "all", [limit, setLimit] = useState(STEP);
  const list = entries((data.sites || []).filter((s) => !source || s.id === source)).filter((x) => filter === "all" || x.kind === filter), days = new Map();
  for (const x of list.slice(0, limit)) { const d = dayName(x.at, now); days.set(d, [...(days.get(d) || []), x]); }
  return (
    <Ground view="akis" id="liste">
      <div className="cols">
        {[...days].map(([day, rows]) => (
          <Section key={day} title={day} note={`${rows.length} kayıt`}>
            {rows.map((x, i) => {
              const href = articleURL(x.url), Tag = href ? "a" : "div", Icon = x.kind === "news" ? Newspaper : FileText;
              return <Reveal key={`${x.site.id}/${x.id}`} i={Math.min(i, 6)}><Tag className="row" {...(href && { href, target: "_blank", rel: "noopener noreferrer" })}><span className="ico"><Icon size={18} strokeWidth={1.75} aria-hidden="true" /></span><span className="grow"><strong className="wrap-anywhere">{x.title || x.site.name}</strong><span className="dim small">{x.site.name}, {x.kind === "news" ? "haber" : "sayfa değişikliği"}{x.site.paused ? ", takip duraklatıldı" : ""}</span></span><span className="dim small whitespace-nowrap">{x.at ? relative(x.at, now) : ""}</span></Tag>
                {x.sources?.length > 0 && (
                  <div className="dim small mb-3 flex flex-wrap items-center gap-x-3 wrap-anywhere">
                    <span>Diğer kaynaklar</span>
                    {x.sources.map(s => s.url ? <a key={s.id} className="py-2 underline underline-offset-4" href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a> : <span key={s.id}>{s.name}</span>)}
                  </div>
                )}
              </Reveal>;
            })}
          </Section>
        ))}
      </div>
      {!list.length && <Nothing>{data.sites?.length ? "Bu süzgeçte kayıt yok. İlk başarılı taramadan sonra haberler ve sayfa değişiklikleri burada görünür." : "Haber sitesi veya herkese açık bir sayfa ekleyince değişiklikler burada görünür."}</Nothing>}
      <div className="mt-10 flex flex-wrap gap-2.5">
        {list.length > limit && <Button onClick={() => setLimit(limit + STEP)}>Daha fazla göster</Button>}
        <Button as="a" href="#/siteler/ekle" variant={list.length > limit ? "line" : "solid"} icon={Plus}>Site ekle</Button><Button as="a" variant="line" href="#/siteler">Siteleri yönet</Button>
      </div>
    </Ground>
  );
}
