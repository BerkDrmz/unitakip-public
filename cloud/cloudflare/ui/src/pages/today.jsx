import { useMemo } from "react";
import { ArrowUpRight, Link2, PauseCircle, TriangleAlert } from "lucide-react";
import { AnnouncementLinks } from "../components/announcement-links.jsx";
import { connected } from "../components/connect-accounts.jsx";
import { daysUntil } from "../dates.js";
import { clean, relative, shortDate } from "../lib/format.js";
import { healthColor, platformHealth, platformLabel } from "../lib/meta.js";
import { latestAnnouncements, latestNotifications } from "../lib/today.js";
import { Fold, Ground, Nothing } from "../ufuk/ground.jsx";
import { ConflictStrip } from "../ufuk/components/ConflictStrip.jsx";
import { Count, Reveal } from "../ufuk/components/motion.jsx";
import { Mark } from "../ufuk/components/shell.jsx";
import { Button } from "../ufuk/components/ui/primitives.jsx";
import { useStore } from "../ufuk/lib/store.jsx";

const WEEK = 7;
const weekdayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", weekday: "short" });
const MONDAY_OFFSET = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
const from = (item) => [platformLabel(item.platform), clean(item.course)].filter(Boolean).join(", ");

/** Bugün'ün altı: sayılar, bildirimler, duyurular ve siteler. Teslimler yukarıdaki takvimde durur. */
export function TodayPage({ data, tasks, active, now }) {
  const { setLink } = useStore();
  const issues = data.platforms.filter((p) => active && !p.paused && (p.error || p.initialized) && platformHealth(p, active).tone !== "cool");
  const reconnect = issues.length === 1 && issues[0].error === "auth" ? issues[0] : null;
  const soon = tasks.filter((t) => t.done !== true && t.dueAt >= now && daysUntil(t.dueAt, now) < WEEK).length;
  const published = (data.grades || []).filter((g) => g.status === "published").length;
  const files = data.materials || [], fresh = files.filter((m) => m.publishedAt && now - m.publishedAt < WEEK * 86400000).length;
  const since = MONDAY_OFFSET[weekdayFmt.format(now)] ?? 0;
  const week = tasks.filter((t) => { if (t.kind !== "assignment" || !t.dueAt) return false; const d = daysUntil(t.dueAt, now); return d >= -since && d <= 6 - since; });
  const notifications = useMemo(() => latestNotifications(data.activity), [data.activity]);
  const announcements = useMemo(() => latestAnnouncements(data.sites, tasks), [data.sites, tasks]);
  const stats = [
    ["#/teslimler", <Count key="a" to={soon} />, "yaklaşan kayıt, önümüzdeki 7 gün"],
    ["#/notlar", <Count key="b" to={published} />, "açıklanan not"],
    ["#/dosyalar", <Count key="c" to={fresh || files.length} />, fresh ? "yeni dosya, son 7 gün" : "takip edilen dosya"],
    ["#/teslimler/odev", <span key="d"><Count to={week.filter((t) => t.done === true).length} /><span className="dim">/{week.length}</span></span>, "bu haftaki ödevlerden yapılan"],
  ];

  return (
    <Ground view="today">
      {!(data.sites || []).some(connected) ? (
        <Reveal role="status" className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-[var(--line)] pb-6">
          <Link2 size={20} aria-hidden="true" />
          <span className="min-w-0 flex-1 basis-56 text-[17px]">Henüz bir hesap bağlı değil. Bağlayınca ödevlerin, sınavların ve notların burada görünür.</span>
          <Button as="a" size="sm" href="#/siteler/bagla">Hesaplarını bağla</Button>
        </Reveal>
      ) : (!active || issues.length > 0) && (
        <Reveal role="status" className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-[var(--line)] pb-6">
          {active ? <TriangleAlert size={20} style={{ color: "var(--t1)" }} aria-hidden="true" /> : <PauseCircle size={20} aria-hidden="true" />}
          <span className="min-w-0 flex-1 basis-56 text-[17px]">
            {!active ? "Siteler şu an kontrol edilmiyor. Yeni ödev ve notlardan haberin olmaz."
              : reconnect ? `${reconnect.name} yeniden giriş istiyor.`
                : issues.map((p) => `${p.name}: ${platformHealth(p, active).label.toLocaleLowerCase("tr")}`).join(", ")}
          </span>
          <Button as="a" size="sm" variant="line" href={!active ? "#/ayarlar" : reconnect ? `#/baglan/${encodeURIComponent(reconnect.id)}` : "#/siteler"}>{!active ? "Takibi aç" : reconnect ? "Bağlan" : "Ayrıntılar"}</Button>
        </Reveal>
      )}
      <ConflictStrip conflicts={data.conflicts} now={now} />
      <div className="stats">
        {stats.map(([href, n, text], i) => <Reveal key={text} i={i}><a href={href} className="block"><b>{n}</b><span className="dim mt-3 block">{text}</span></a></Reveal>)}
      </div>

      <div className="folds">
        <Fold id="feed" title="Bildirimler" href="#/bildirimler">
          {notifications.map((n) => (
            <a key={n.id} className="row" href="#/bildirimler" onClick={() => setLink("bildirimler", { sel: n.id, filter: "all" })}>
              <span className="grow"><strong className="wrap-anywhere">{clean(n.title)}</strong><span className="dim small">{from(n)}</span></span><span className="dim small whitespace-nowrap">{relative(n.sentAt, now)}</span>
            </a>
          ))}
          {!notifications.length && <Nothing>Bir şey değiştiğinde burada ve e-posta kutunda görünecek.</Nothing>}
        </Fold>
        <Fold id="notices" title="Duyurular" href="#/duyurular/duyuru">
          {announcements.map((a) => (
            <div key={a.id} className="notice">
              <a className="row" href="#/duyurular/duyuru" onClick={() => setLink("duyurular", { sel: a.id })}>
                <span className="grow"><strong className="wrap-anywhere">{clean(a.title)}</strong><span className="dim small">{from(a)}{a.deadline ? `, son tarih ${shortDate(a.deadline)}` : ""}</span></span><span className="dim small whitespace-nowrap">{shortDate(a.date)}</span>
              </a>
              {(a.files?.length > 0 || a.links?.length > 0) && <AnnouncementLinks url={a.url} files={a.files} links={a.links} />}
            </div>
          ))}
          {!announcements.length && <Nothing>Henüz duyuru yok.</Nothing>}
        </Fold>
        <Fold id="platforms" title="Siteler" link="Yönet" href="#/siteler">
          {data.platforms.map((p) => {
            const h = platformHealth(p, active), login = p.error === "auth" && !p.paused;
            return (
              <div key={p.id} className="row">
                <i className="lamp" style={{ background: healthColor(h) }} />
                <a className="grow" href={login ? `#/baglan/${encodeURIComponent(p.id)}` : "#/siteler"} onClick={() => setLink("siteler", { sel: p.id })}><strong className="wrap-anywhere">{p.name}</strong><span className="dim small">{p.lastSuccess ? `Son kontrol ${relative(p.lastSuccess, now)}` : "Henüz kontrol edilmedi"}{p.partialCount ? `, ${p.partialCount} bölüm eksik` : ""}</span></a>
                <span className="small text-right" style={{ color: healthColor(h) }}>{h.label}</span>
                {p.url && <a className="round" href={p.url} target="_blank" rel="noreferrer" aria-label={`${p.name} sitesini aç`}><ArrowUpRight size={18} aria-hidden="true" /></a>}
              </div>
            );
          })}
          {!data.platforms.length && <Nothing>Henüz site eklenmedi. <a className="underline underline-offset-4" href="#/siteler/ekle">İlk siteni ekle</a></Nothing>}
        </Fold>
      </div>
      <Mark />
    </Ground>
  );
}
