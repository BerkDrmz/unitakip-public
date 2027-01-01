import { useMemo, useState } from "react";
import { Mail } from "lucide-react";
import { daysUntil } from "../dates.js";
import { LinkedText } from "../components/linked-text.jsx";
import { inTab } from "../lib/activity.js";
import { clean, longDay, time } from "../lib/format.js";
import { platformLabel } from "../lib/meta.js";
import { Ground, Nothing, Section } from "../ufuk/ground.jsx";
import { Reveal } from "../ufuk/components/motion.jsx";
import { Button } from "../ufuk/components/ui/primitives.jsx";
import { useStore } from "../ufuk/lib/store.jsx";

const STEP = 40;
const dayLabel = (at, now) => { if (!at) return "Tarihsiz"; const d = daysUntil(at, now); return d === 0 ? "Bugün" : d === -1 ? "Dün" : longDay(at); };

/** Bildirimler'in altı: gün gün geçmiş ve e-posta adresi. */
export function ActivityPage({ data, onTestMail, now }) {
  const { link } = useStore(), { filter = "all", sel } = link.bildirimler || {}, [limit, setLimit] = useState(STEP);
  const list = useMemo(() => (data.activity || []).filter((e) => inTab(e, filter)).sort((a, b) => (b.sentAt || 0) - (a.sentAt || 0)), [data.activity, filter]);
  const days = new Map();
  for (const e of list.slice(0, limit)) { const d = dayLabel(e.sentAt, now); days.set(d, [...(days.get(d) || []), e]); }
  return (
    <Ground view="updates"><div className="flex flex-wrap gap-x-[clamp(32px,6vw,86px)] gap-y-12">
      <div className="min-w-0 flex-[999_1_560px] max-[640px]:basis-full">
        {filter === "all" && data.catchups?.length > 0 && (
          <Section title="Kaçırdıklarım" small className="mb-9">
            <p className="dim small mb-2">Bağlantı geri geldiğinde son tam kontrole göre bulunan değişiklikler.</p>
            {data.catchups.map(({ site, at, from, count, items }) => (
              <details key={site} className="border-b border-rule py-2 wrap-anywhere">
                <summary className="cursor-pointer py-2 font-medium">{platformLabel(site)} · {count} değişiklik</summary>
                <p className="dim small">{longDay(from)} {time(from)} → {longDay(at)} {time(at)}</p>
                <ul className="my-2 space-y-1 text-sm">
                  {items.map((item, i) => <li key={i}>{[item.type === "new" ? "Yeni" : "Güncellendi", item.course, item.title].filter(Boolean).join(" · ")}</li>)}
                </ul>
                {count > items.length && <p className="dim small">ve {count - items.length} değişiklik daha</p>}
              </details>
            ))}
          </Section>
        )}
        {[...days].map(([day, rows]) => (
          <Section key={day} title={day} small className="mb-9">
            {rows.map((e, i) => {
              const detail = clean(e.detail || "").trim().replace(/^Not: — → /, ""), short = detail.length <= 26 && !detail.includes("\n");
              return (
                <Reveal key={e.id} i={Math.min(i, 6)} className={`row ${sel === e.id ? "lit" : ""}`}>
                  <span className="mono dim w-[52px] shrink-0">{e.sentAt ? time(e.sentAt) : ""}</span>
                  <span className="grow"><strong className="wrap-anywhere"><LinkedText text={clean(e.title)} /></strong><span className="dim small">{[platformLabel(e.platform), clean(e.course)].filter(Boolean).join(", ")}</span>{detail && !short && <span className="dim small mt-1.5 whitespace-pre-line wrap-anywhere"><LinkedText text={detail} /></span>}</span>
                  {detail && short && <span className="text-right font-medium" style={{ color: "var(--t2)" }}>{detail}</span>}
                </Reveal>
              );
            })}
          </Section>
        ))}
        {!list.length && !(filter === "all" && data.catchups?.length) && <Nothing>{filter === "all" ? "Bir şey değiştiğinde burada ve e-posta kutunda görünecek." : "Bu türde bildirim yok."}</Nothing>}
        {list.length > limit && <Button variant="line" onClick={() => setLimit(limit + STEP)}>Daha eskileri göster</Button>}
      </div>
      <Reveal as="aside" className="max-w-[420px] min-w-0 flex-[1_1_300px]"><h2 className="text-[26px]!">Bir şey değişirse haberin olur.</h2><p className="dim mt-3.5! mb-5!">Yeni ödevler, dosyalar, not değişiklikleri ve bağlantı uyarıları şu adrese gelir:</p><div className="text-[18px] font-medium wrap-anywhere">{data.profile.email}</div><p className="mt-2! mb-6!" style={{ color: data.pending ? "var(--t2)" : "var(--ink2)" }}>{data.pending ? `${data.pending} bildirim gönderilmeyi bekliyor` : "Bekleyen bildirim yok"}</p><Button variant="line" icon={Mail} onClick={onTestMail}>Deneme e-postası gönder</Button></Reveal>
    </div></Ground>
  );
}
