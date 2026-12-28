import { useState } from "react";
import { ArrowRight, ArrowUpRight, FileText, Newspaper, Plus, Rss, Search } from "lucide-react";
import { Button, Card, Empty, FilterChips, PlatformDot, SearchField, SectionTitle, Segmented } from "../components/ui/primitives.jsx";
import { daysUntil } from "../dates.js";
import { longDay, relative, time } from "../lib/format.js";
import { cn } from "../lib/utils.js";
import { PageHeader, Toolbar } from "./page-header.jsx";

const KINDS = [["all", "Tümü"], ["news", "Haberler"], ["page", "Değişiklikler"]];
const STEP = 24;

// Akışın metnini doğrudan metin düğümleriyle göster. Kaynak HTML'sini ve resimlerini yükleme.
function articleURL(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch { /* Adresi okunamayan kayıtta metni koru. */ }
  return null;
}

export function isWebSource(site) {
  return Boolean(site.updates?.length || site.lastTest?.counts?.news || ["news", "page"].includes(site.trackingMode));
}

function entries(sites) {
  return sites.flatMap(site => (site.updates || []).map(item => ({
    ...item,
    site,
    at: item.publishedAt || item.detectedAt || 0,
  }))).sort((a, b) => b.at - a.at);
}

function UpdateRow({ item, now, compact = false }) {
  const { site, title, at, kind, body } = item;
  const href = articleURL(item.url);
  const Link = href ? "a" : "div";
  const Icon = kind === "news" ? Newspaper : FileText;
  return (
    <li>
      <Link
        {...(href ? { href, target: "_blank", rel: "noopener noreferrer" } : {})}
        className={cn(
          "group flex items-start gap-3 rounded-xl px-3 py-4 wrap-anywhere sm:gap-4",
          href && "transition-colors hover:bg-wash/75 focus-visible:bg-wash",
          compact && "px-2 py-3",
        )}
      >
        {!compact && (
          <span className={cn("mt-0.5 hidden size-10 shrink-0 place-items-center rounded-xl sm:grid",
            kind === "news" ? "bg-accent-soft text-accent" : "bg-wash text-ink-2")}>
            <Icon className="size-5" strokeWidth={1.75} aria-hidden />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
            <span className="inline-flex min-w-0 items-center gap-2 font-medium text-ink-2">
              <PlatformDot platform={site.id} />{site.name}
            </span>
            {site.paused && <span>Takip duraklatıldı</span>}
            {!compact && <span>· {kind === "news" ? "Haber" : "Sayfa takibi"}</span>}
            {at > 0 && (
              <time className="ml-auto tabular" dateTime={new Date(at).toISOString()} title={longDay(at) + " · " + time(at)}>
                {relative(at, now)}
              </time>
            )}
          </div>
          <p className={cn("font-semibold tracking-tight text-ink", compact ? "line-clamp-2 text-sm" : "text-base leading-snug")}>
            {title || site.name}
          </p>
          {!compact && body && body !== title &&
            <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-ink-2">{body}</p>}
        </div>
        {href && <ArrowUpRight className="mt-1 size-4 shrink-0 text-ink-3 transition-colors group-hover:text-accent" aria-hidden />}
      </Link>
    </li>
  );
}

export function UpdatesPreview({ data, now, navigate }) {
  const latest = entries(data.sites || []).slice(0, 3);
  if (!latest.length) return null;
  return (
    <Card className="p-5 sm:p-7" aria-labelledby="latest-updates">
      <SectionTitle
        id="latest-updates"
        index="04"
        title="Son gelişmeler"
        aside={
          <button onClick={() => navigate("akis")}
            className="hit-area inline-flex items-center gap-1.5 text-[0.8125rem] font-semibold text-ink-2 hover:text-ink">
            Akış <ArrowRight className="size-3.5" aria-hidden />
          </button>
        }
      />
      <ul className="divide-y divide-rule">
        {latest.map(item => <UpdateRow key={item.site.id + "/" + item.id} item={item} now={now} compact />)}
      </ul>
    </Card>
  );
}

function groupLabel(at, now) {
  if (!at) return "Tarih belirtilmemiş";
  const offset = daysUntil(at, now);
  return offset === 0 ? "Bugün" : offset === -1 ? "Dün" : longDay(at);
}

export function UpdatesPage({ data, now, navigate, routeParam }) {
  const [kind, setKind] = useState("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(STEP);
  const sites = (data.sites || []).filter(isWebSource);
  const source = sites.find(site => site.id === routeParam);
  const items = entries(sites);
  const term = query.trim().toLocaleLowerCase("tr");
  const results = items.filter(item =>
    (!source || item.site.id === source.id) &&
    (kind === "all" || item.kind === kind) &&
    (!term || [item.title, item.body, item.site.name, item.site.hostname].join(" ").toLocaleLowerCase("tr").includes(term))
  );
  const groups = new Map();
  for (const item of results.slice(0, limit)) {
    const label = groupLabel(item.at, now);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }

  return (
    <>
      <PageHeader
        eyebrow="Web takibi"
        title="Akış"
        actions={
          <>
            <Button variant="outline" onClick={() => navigate("siteler")}>Siteleri yönet</Button>
            <Button icon={Plus} onClick={() => navigate("siteler/ekle")}>Site ekle</Button>
          </>
        }
      >
        {items.length
          ? "Takip ettiğin sitelerin son haberleri ve sayfa değişiklikleri. Bir kaydı seçerek kaynağına gidebilirsin."
          : "Haber sitesi, RSS veya Atom akışı ya da herkese açık bir web sayfası ekle."}
      </PageHeader>
      {items.length > 0 && (
        <Toolbar>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Segmented label="İçerik türü" value={kind} options={KINDS} onChange={value => { setKind(value); setLimit(STEP); }} />
            <SearchField value={query} onChange={value => { setQuery(value); setLimit(STEP); }} placeholder="Başlık, içerik veya site ara" className="sm:w-72" />
          </div>
          <FilterChips
            label="Kaynak"
            value={source?.id || ""}
            onChange={id => { setLimit(STEP); navigate(id ? "akis/" + encodeURIComponent(id) : "akis"); }}
            options={[["", "Tüm kaynaklar"], ...sites.map(site => [site.id, site.name, site.id])]}
          />
        </Toolbar>
      )}
      <p role="status" className="sr-only">{results.length} kayıt</p>
      <div className="space-y-7">
        {[...groups].map(([label, rows]) => (
          <section key={label}>
            <SectionTitle title={label} className="mb-3" />
            <Card reveal={false} className="px-1.5 py-1 sm:px-3 sm:py-2">
              <ul className="divide-y divide-rule/80">
                {rows.map(item => <UpdateRow key={item.site.id + "/" + item.id} item={item} now={now} />)}
              </ul>
            </Card>
          </section>
        ))}
        {results.length > limit && (
          <div className="flex justify-center">
            <Button variant="outline" onClick={() => setLimit(value => value + STEP)}>Daha fazla göster</Button>
          </div>
        )}
        {!results.length && (
          <Card reveal={false}>
            {items.length ? (
              <Empty icon={Search} title="Bu filtrelerle kayıt bulunamadı">Aramayı veya kaynak seçimini değiştirebilirsin.</Empty>
            ) : sites.length ? (
              <Empty icon={Rss} title="Henüz kayıt yok">İlk başarılı taramadan sonra içerikler burada görünür. Takip durumunu Siteler’den kontrol edebilirsin.</Empty>
            ) : (
              <Empty icon={Newspaper} title="İlk haber kaynağını ekle">Site adresini yapıştır. Başlıklar okunamazsa sayfa metnindeki değişiklikleri takip edebilirsin.</Empty>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
