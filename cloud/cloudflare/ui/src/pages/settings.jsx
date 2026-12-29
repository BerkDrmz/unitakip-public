import { useState } from "react";
import { CalendarDays, Check, Copy, LogOut, Mail, RotateCw } from "lucide-react";
import { CalendarSetup } from "../components/calendar-setup.jsx";
import { Button, Sheet, buttonVariants } from "../components/ui/primitives.jsx";
import { VersionUpdate } from "../components/version-update.jsx";
import { calendarLinks } from "../lib/calendar-links.js";
import { intervalLabel, relative, time } from "../lib/format.js";
import { setTheme, useTheme } from "../lib/theme.js";
import { Ground, Meter, Row, Section, Switch } from "../ufuk/ground.jsx";
import { Button as Pill, Tabs } from "../ufuk/components/ui/primitives.jsx";

const count = (value) => Number(value).toLocaleString("tr-TR");
const megabytes = (bytes) => `${(bytes / 1024 ** 2).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB`;

function SheetRow({ title, children, control, stack = false }) {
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
      <SheetRow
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
      </SheetRow>
    </>
  );
}

/** Takvim penceresi: iki renkli kurulum, tek bağlantı, yenileme ve kapatma. */
function CalendarSheet({ data, busy, onAction, platform, onPlatform, onClose }) {
  const calendar = data.calendar;
  return (
    <Sheet title="Takvime ekle" eyebrow="Takvim aboneliği" onClose={onClose}>
      <div className="@container divide-y divide-rule/70">
        <CalendarSetup key={platform} platform={platform} onPlatform={onPlatform} calendar={calendar} program={data.calendarProgram} busy={busy} onAction={onAction} />
        {!calendar ? (
          <SheetRow title="Yalnızca bağlantı oluştur" control={<Button variant="outline" size="sm" busy={busy} onClick={() => onAction("calendar", { action: "enable" })}>Bağlantı oluştur</Button>}>
            İlk adım kişisel bağlantını da oluşturur. Tek renk veya başka bir uygulama için yalnızca bağlantı oluşturabilirsin.
          </SheetRow>
        ) : <ManualCalendar platform={platform} key={calendar.path} calendar={calendar} busy={busy} onAction={onAction} />}
      </div>
    </Sheet>
  );
}

/** Ayarlar'ın altı: iki sütunda bütün tercihler. */
export function SettingsPage({ update, data, active, working, busy, onAction, onTestMail, onLogout }) {
  const { mode } = useTheme(), usage = data.usage, locked = busy || working || !data.liveEnabled;
  const [platform, setPlatform] = useState(() => /Android/i.test(navigator.userAgent) ? "android" : "apple");
  const [sheet, setSheet] = useState(null);
  const split = usage && (usage.resuming ? "Şu an bir tarama bölündü, kalan siteler sonraki kontrolde okunacak."
    : usage.deferred ? `Bugün ${count(usage.deferred)} tarama bölündü ve sonraki kontrolde tamamlandı.` : "");
  return (
    <>
      <Ground view="settings"><div className="cols">
        <div className="grid min-w-0 content-start gap-13">
          <Section title="Takip">
            <Row title="Otomatik takip" text={active ? `Açık. Son kontrol ${relative(data.lastFullAt)}.` : "Kapalı. Yeni değişikliklerden haberin olmaz."}>
              <Switch label="Otomatik takip" checked={active} disabled={locked} onChange={(on) => onAction(on ? "resume" : "pause")} />
            </Row>
            <Row title="Kontrol sıklığı" text={`Şu an ${intervalLabel(data.intervalMinutes)}.${data.nextFullAt && active ? ` Sonraki ${time(data.nextFullAt)}.` : ""}`}>
              <Tabs plain label="Kontrol sıklığı" items={[[10, "10 dk"], [30, "30 dk"], [60, "1 sa"], [120, "2 sa"]]} value={data.intervalMinutes}
                onChange={(v) => !busy && !working && v !== data.intervalMinutes && onAction("settings", { intervalMinutes: v })} />
            </Row>
          </Section>
          <Section title="Görünüm">
            <Row title="Tema" text="Manzaralar günün vaktine göre değişir. Gün akışında sayfanın zemini de ona uyar.">
              <Tabs plain label="Tema" items={[["system", "Gün akışı"], ["light", "Aydınlık"], ["dark", "Karanlık"]]} value={mode} onChange={(id) => setTheme(id)} />
            </Row>
          </Section>
          <Section title="Bildirimler">
            <Row title="Bildirim adresi" text={data.profile.email}><Pill size="sm" variant="line" icon={Mail} onClick={onTestMail}>Deneme gönder</Pill></Row>
            <Row title="Son teslim hatırlatması" text="Ödev, quiz ve sınavların son tarihine 24 saat ve 3 saat kala e-posta gelir.">
              <Switch label="Son teslim hatırlatması" checked={data.reminders !== false} disabled={locked} onChange={(on) => onAction("settings", { reminders: on })} />
            </Row>
          </Section>
        </div>
        <div className="grid min-w-0 content-start gap-13">
          {usage && (
            <Section title="Cloudflare kullanımı" note="bugün">
              <Meter title="Tek kontrolde en yüksek" value={`${count(usage.peak)} / ${count(usage.limit)} istek`} part={usage.peak / usage.limit}
                text={[`${count(usage.runs)} kontrol, ${count(usage.requests)} site isteği, ${count(usage.mails)} e-posta.`, usage.retryRuns > 0 && `Bağlantı sorunları için ${count(usage.retryRuns)} ek kontrol yapıldı.`, split].filter(Boolean).join(" ")} />
              {usage.rowsWritten != null && (
                <Meter title="Depolama yazımı" value={`${count(usage.rowsWritten)} / ${count(usage.rowsLimit)}`} part={usage.rowsWritten / usage.rowsLimit}
                  text={["Sayaç 03.00’te sıfırlanır.", usage.yesterdayRows != null && `Dün ${count(usage.yesterdayRows)}.`, usage.databaseSize != null && `Veritabanı ${megabytes(usage.databaseSize)} / ${Math.round(usage.storageLimit / 1024 ** 3)} GB.`].filter(Boolean).join(" ")} />
              )}
            </Section>
          )}
          <Section title="Takvim aboneliği">
            <Row title="İki renkli takvim" text="Sınav ve teslimler turuncu, 14 gün önceden çalışma hatırlatması mavi.">
              <Tabs plain label="Takvim" items={[["apple", "Apple"], ["android", "Android"]]} value={platform} onChange={setPlatform} />
            </Row>
            <Row title={platform === "android" ? "Android takvimi" : "Apple Takvim"} text="Sınav programı yayımlandığında tarihler kendiliğinden güncellenir.">
              <Pill size="sm" variant="line" icon={CalendarDays} onClick={() => setSheet("calendar")}>{data.calendar ? "Takvimi yönet" : "Takvime ekle"}</Pill>
            </Row>
          </Section>
          <Section title="Hesap">
            <Row title="Sürüm" text="Kurulu sürüm güncel mi, buradan bak."><Pill size="sm" variant="line" onClick={() => setSheet("version")}>Güncellemeleri kontrol et</Pill></Row>
            <Row title="Oturum" text="Bu cihazda 30 gün açık kalır, kullandıkça uzar."><Pill size="sm" variant="line" icon={LogOut} onClick={onLogout}>Çıkış yap</Pill></Row>
          </Section>
        </div>
      </div></Ground>
      {sheet === "calendar" && <CalendarSheet data={data} busy={busy} onAction={onAction} platform={platform} onPlatform={setPlatform} onClose={() => setSheet(null)} />}
      {sheet === "version" && <Sheet title="Sürüm" onClose={() => setSheet(null)}><VersionUpdate update={update} /></Sheet>}
    </>
  );
}
