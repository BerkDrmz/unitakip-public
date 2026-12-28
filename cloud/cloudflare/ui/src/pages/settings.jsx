import { calendarLinks } from "../lib/calendar-links.js";
import { CalendarSetup } from "../components/calendar-setup.jsx";
import { useState } from "react";
import { ArrowRight, CalendarClock, CalendarDays, Check, Cloud, Copy, Gauge, LogOut, Mail, MailCheck, PackageCheck, Palette, RefreshCw, RotateCw, ShieldCheck } from "lucide-react";
import { VersionUpdate } from "../components/version-update.jsx";
import { ThemeSwitch } from "../components/theme-switch.jsx";
import { PlatformList } from "../components/agenda.jsx";
import { Button, Card, Segmented, Switch, buttonVariants } from "../components/ui/primitives.jsx";
import { intervalLabel, relative, time } from "../lib/format.js";
import { PageHeader } from "./page-header.jsx";

const count = (value) => Number(value).toLocaleString("tr-TR");
const megabytes = (bytes) => `${(bytes / 1024 ** 2).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB`;

function Row({ title, children, control, stack = false }) {
  return (
    <div className={stack ? "flex flex-col gap-3 py-5" : "flex flex-col gap-3 py-5 @min-[27rem]:flex-row @min-[27rem]:items-center @min-[27rem]:justify-between @min-[27rem]:gap-6"}>
      <div className="min-w-0">
        <p className="text-[0.9375rem] font-semibold">{title}</p>
        {children && <p className="mt-1 text-sm leading-relaxed wrap-anywhere text-ink-3">{children}</p>}
      </div>
      {control && <div className="max-w-full shrink-0">{control}</div>}
    </div>
  );
}

function Block({ icon: Icon, title, children }) {
  return (
    <Card className="@container px-5 pt-5 pb-1 sm:px-7 sm:pt-6">
      <h2 className="flex items-center gap-3 font-display text-lg font-semibold">
        <Icon className="size-5 text-ink-3" strokeWidth={1.7} aria-hidden />
        {title}
      </h2>
      <div className="mt-1 divide-y divide-rule/70">{children}</div>
    </Card>
  );
}

const STEPS = [
  ["Düzenli kontrol", "Siteler seçtiğin aralıkla kendi Cloudflare hesabında kontrol edilir; bilgisayarının açık olması gerekmez."],
  ["Yalnızca değişiklikler", "İlk taramadaki mevcut içerikler için toplu e-posta gelmez; sonraki her değişiklik bildirilir."],
  ["Oturum yenileme", "Bir sitede yeniden giriş gerekirse e-postayla haber verilir; diğerleri çalışmaya devam eder."],
];

/** Takvim aboneliği: ödev ve sınav tarihleri Google/Apple Takvim'e kendiliğinden düşer. */
function CalendarBlock({ calendar, program, busy, onAction }) {
  const [platform, setPlatform] = useState(() => /Android/i.test(navigator.userAgent) ? "android" : "apple");
  return (
    <Block icon={CalendarDays} title="Takvim aboneliği">
      <CalendarSetup key={platform} platform={platform} onPlatform={setPlatform} calendar={calendar} program={program} busy={busy} onAction={onAction} />
      {!calendar ? (
        <Row
          title="Yalnızca bağlantı oluştur"
          control={<Button variant="outline" size="sm" busy={busy} onClick={() => onAction("calendar", { action: "enable" })}>Bağlantı oluştur</Button>}
        >
          İlk adım kişisel bağlantını da oluşturur. Tek renk veya başka bir uygulama için yalnızca bağlantı oluşturabilirsin.
        </Row>
      ) : (
        <ManualCalendar platform={platform} key={calendar.path} calendar={calendar} busy={busy} onAction={onAction} />
      )}
    </Block>
  );
}

function ManualCalendar({ calendar, busy, onAction, platform }) {
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState("all");
  const links = calendarLinks(calendar.path, view, platform, window.location.origin);
  const url = links?.url || "";
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  }
  return (
    <>
      <details className="py-4">
        <summary className="cursor-pointer text-sm font-semibold">Tek renk, Google Takvim ve bağlantılar</summary>
        <div className="mt-4 flex flex-col gap-3">
          <label className="flex flex-wrap items-center gap-2 text-sm font-medium">
            Takvim içeriği
            <select value={view} onChange={e => { setView(e.target.value); setCopied(false); }}
              className="min-w-0 max-w-full rounded-lg border border-rule bg-card px-3 py-2 text-sm">
              <option value="all">Tümü</option>
              <option value="dates">Sınavlar ve teslimler</option>
              <option value="study">Çalışmaya başla</option>
            </select>
          </label>
          <p className="text-sm text-ink-3">“Tümü” çalışma, sınav ve teslimleri tek abonelikte birleştirir. Final şeridini açarak dersleri, saatleri ve derslikleri gün gün görebilirsin.</p>
          <label htmlFor="calendar-url" className="text-[0.9375rem] font-semibold">
            Abonelik bağlantın
          </label>
          <input
            id="calendar-url"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
            className="w-full min-w-0 truncate rounded-xl border border-rule bg-card px-3 py-2 font-mono text-xs text-ink-2"
          />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={copied ? Check : Copy} onClick={copy}>
              {copied ? "Kopyalandı" : "Kopyala"}
            </Button>
            <a href={__LOCAL_PREVIEW__ ? undefined : links?.app} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {platform === "android" ? "ICSx⁵ ile aç" : "Apple Takvim’de aç"}
            </a>
          </div>
          <p className="text-sm leading-relaxed text-ink-3">
            Bilgisayarda Google Takvim → Diğer takvimler → + → <span className="font-semibold">URL ile</span> yolunu izleyip bağlantıyı yapıştır. Bağlantını gizli tut. Bağlantıya sahip olanlar takvim ayrıntılarını görebilir.
          </p>
        </div>
      </details>
      <Row
        title="Bağlantıyı yenile veya kapat"
        control={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" icon={RotateCw} busy={busy} onClick={() => onAction("calendar", { action: "rotate" })}>
              Yenile
            </Button>
            <Button variant="danger" size="sm" busy={busy} onClick={() => onAction("calendar", { action: "disable" })}>
              Kapat
            </Button>
          </div>
        }
      >
        Yenilersen mevcut aboneliklerin çalışmayı durdurur. Kullandığın takvimleri yeniden eklemen gerekir.
      </Row>
    </>
  );
}

export function SettingsPage({ update, data, active, working, busy, onAction, onTestMail, onLogout, navigate }) {
  return (
    <>
      <PageHeader eyebrow="Tercihler" title="Ayarlar">
        Takibin ritmi, bağlantıların ve bildirimlerin.
      </PageHeader>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <div className="space-y-6">
          <Block icon={CalendarClock} title="Takip">
            <Row
              title="Otomatik takip"
              control={
                <Switch
                  checked={active}
                  label="Otomatik takip"
                  disabled={busy || working || !data.liveEnabled}
                  onChange={(on) => onAction(on ? "resume" : "pause")}
                />
              }
            >
              {active ? `Açık · son kontrol ${relative(data.lastFullAt)}` : "Kapalı · yeni değişikliklerden haberin olmaz"}
            </Row>
            <Row
              title="Kontrol sıklığı"
              control={
                <Segmented
                  label="Kontrol sıklığı"
                  layoutId="interval"
                  value={data.intervalMinutes}
                  onChange={(v) => !busy && !working && v !== data.intervalMinutes && onAction("settings", { intervalMinutes: v })}
                  options={[
                    [10, "10 dk"],
                    [30, "30 dk"],
                    [60, "1 sa"],
                    [120, "2 sa"],
                  ]}
                />
              }
            >
              Şu an {intervalLabel(data.intervalMinutes)}
              {data.nextFullAt && active ? ` · sonraki ${time(data.nextFullAt)}` : ""}
            </Row>
            <Row
              title="Şimdi kontrol et"
              control={
                <Button variant="outline" size="sm" icon={RefreshCw} busy={working || busy} disabled={!active} onClick={() => onAction("check")}>
                  Başlat
                </Button>
              }
            >
              Beklemeden takip edilen tüm siteleri bir kez kontrol eder.
            </Row>
          </Block>
          {data.usage && (
            <Block icon={Gauge} title="Cloudflare kullanımı">
              <Row
                title="Tek kontrolde en yüksek"
                control={
                  <span className="font-display text-lg font-semibold tabular">
                    {data.usage.peak}
                    <span className="text-base text-ink-3"> / {data.usage.limit}</span>
                  </span>
                }
              >
                Bugün {count(data.usage.runs)} kontrol · {count(data.usage.requests)} site isteği · {count(data.usage.mails)} e-posta.
                Her çalıştırmada sınır {data.usage.limit} istek. Kadran bunun {data.usage.budget} tanesini taramaya ayırıyor.
              </Row>
              <Row
                title="Otomatik yeniden kontrol"
                control={<span className="font-display text-lg font-semibold tabular">{count(data.usage.retryRequests ?? 0)} istek</span>}
              >
                {(data.usage.retryRuns ?? 0) > 0
                  ? `Bağlantı sorunları için bugün ${count(data.usage.retryRuns)} ek kontrol yapıldı. Bu istekler yukarıdaki toplama dahil.`
                  : "Bugün bağlantı sorunları için henüz ek kontrol kaydedilmedi."}
              </Row>
              {data.usage.rowsWritten != null && (
                <Row
                  title="Depolama yazımı"
                  control={
                    <span className="font-display text-lg font-semibold tabular">
                      {count(data.usage.rowsWritten)}
                      <span className="text-base text-ink-3"> / {count(data.usage.rowsLimit)}</span>
                    </span>
                  }
                >
                  Kadran’ın ölçtüğü günlük kullanım %{(100 * data.usage.rowsWritten / data.usage.rowsLimit).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}. Sayaç Türkiye saatiyle 03.00’te sıfırlanır.
                  {data.usage.yesterdayRows != null && ` Dün ${count(data.usage.yesterdayRows)}.`}
                  {data.usage.databaseSize != null &&
                    ` Veritabanı ${megabytes(data.usage.databaseSize)} / ${Math.round(data.usage.storageLimit / 1024 ** 3)} GB.`}
                </Row>
              )}
              <Row title="Sınır koruması">
                {data.usage.resuming
                  ? "Şu an bir tarama payı doldurduğu için bölündü; kalan siteler bir sonraki kontrolde okunacak."
                  : data.usage.deferred
                    ? `Bugün ${data.usage.deferred} kez tarama bölündü ve sonraki kontrolde tamamlandı. İçerik kaybı olmaz; yalnızca bildirim birkaç dakika gecikebilir.`
                    : `Bir kontrol ${data.usage.budget} isteğe ulaşırsa kalan siteler hata üretmeden sonraki kontrole bırakılır.`}{" "}
                Sayaç Cloudflare gününe göre 03.00’te sıfırlanır.
              </Row>
            </Block>
          )}
          <Block icon={Palette} title="Görünüm">
            <Row stack title="Tema" control={<ThemeSwitch withLabels layoutId="theme-settings" />}>
              “Sistem” seçiliyken cihazının aydınlık/karanlık ayarını izler. Seçimin bu tarayıcıda hatırlanır.
            </Row>
          </Block>
          <Block icon={MailCheck} title="Bildirimler">
            <Row title="Bildirim adresi">{data.profile.email}</Row>
            <Row title="Durum e-postaları">İstanbul saatiyle {(data.daytimeReportHours ?? [9, 15]).map(hour => String(hour).padStart(2, "0") + ".00").join(" ve ")} sonrasındaki ilk kontrolde her sitenin durumunu ve son başarılı kontrol saatini alırsın. {data.statusReportHour ?? 21}.00 sonrasında günlük özet gelir. Yeni içerikler ve erişim sorunları ayrıca bildirilir.</Row>
            <Row
              title="Son teslim hatırlatması"
              control={
                <Switch
                  checked={data.reminders !== false}
                  label="Son teslim hatırlatması"
                  disabled={busy || working || !data.liveEnabled}
                  onChange={(on) => onAction("settings", { reminders: on })}
                />
              }
            >
              Ödev, quiz ve sınavların son tarihine 24 saat ve 3 saat kala e-posta gelir. Teslim edip etmediğin okunamadığı için teslim ettiysen hatırlatmayı yok sayabilirsin.
            </Row>
            <Row
              title="Deneme e-postası"
              control={
                <Button variant="outline" size="sm" icon={Mail} onClick={onTestMail}>
                  Gönder
                </Button>
              }
            >
              Bildirimlerin gelen kutuna ulaştığını kontrol et.
            </Row>
          </Block>
        </div>
        <div className="space-y-6">
          <Block icon={Cloud} title="Siteler">
            <div className="py-2">
              <PlatformList platforms={data.platforms} active={active} />
              {!data.platforms.length && <p className="py-3 text-sm text-ink-3">Henüz site eklenmedi.</p>}
            </div>
            <div className="flex flex-col gap-3 py-4 @min-[24rem]:flex-row @min-[24rem]:items-center @min-[24rem]:justify-between">
              <p className="text-sm leading-relaxed text-ink-3">
                Site ekle, bağlantıyı test et veya “Giriş gerekli” görünen bir sitenin oturumunu yenile. Okul şifren bu panelde saklanmaz.
              </p>
              <Button variant="outline" size="sm" className="shrink-0" onClick={() => navigate("siteler")}>
                Siteleri yönet <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </Block>
          <CalendarBlock calendar={data.calendar} program={data.calendarProgram} busy={busy} onAction={onAction} />
          <Block icon={PackageCheck} title="Sürüm">
            <VersionUpdate update={update} />
          </Block>
          <Block icon={ShieldCheck} title="Hesap">
            <Row
              title="Oturum"
              control={
                <Button variant="danger" size="sm" icon={LogOut} onClick={onLogout}>
                  Çıkış yap
                </Button>
              }
            >
              Bu cihazda 30 gün açık kalır; paneli kullandıkça süre uzar.
            </Row>
          </Block>
          <Card className="p-5 sm:p-7">
            <h2 className="font-display text-lg font-semibold">Nasıl çalışır?</h2>
            <ol className="mt-4 space-y-4">
              {STEPS.map(([title, text], i) => (
                <li key={title} className="flex gap-4">
                  <span className="font-display text-lg leading-none text-ink-3 tabular">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <p className="text-sm font-semibold">{title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-ink-3">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
