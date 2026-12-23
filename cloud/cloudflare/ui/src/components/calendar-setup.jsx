import { useRef, useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";
import { calendarLinks } from "../lib/calendar-links.js";
import { day } from "../lib/format.js";
import { Button, Segmented } from "./ui/primitives.jsx";

const range = (start, end) => day(start) === day(end) ? day(start) : [day(start), day(end)].join(" – ");

export function CalendarSetup({ calendar, program, busy, onAction, platform, onPlatform }) {
  const android = platform === "android";
  const trigger = useRef(null);
  const [opened, setOpened] = useState(null);
  const [failed, setFailed] = useState(false);
  const stage = calendar && opened?.path === calendar.path ? opened.step : 0;

  function openFeed(path, step) {
    if (!trigger.current) return;
    const links = calendarLinks(path, step === 1 ? "study" : "dates", platform, window.location.origin);
    if (!links) {
      setFailed(true);
      return;
    }
    try {
      if (!__LOCAL_PREVIEW__) window.location.assign(links.app);
      // A native app does not report whether the user accepted the subscription.
      setOpened({ path, step });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  function advance() {
    if (stage === 2) {
      setOpened(null);
      setFailed(false);
    } else if (calendar) {
      openFeed(calendar.path, stage + 1);
    } else {
      onAction("calendar", { action: "enable" }, result => openFeed(result?.calendar?.path, 1));
    }
  }

  return (
    <div className="space-y-3 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[0.9375rem] font-semibold">İki renkli takvim</h3>
        <Segmented
          label="Takvim uygulaması"
          value={platform}
          options={[["apple", "Apple"], ["android", "Android"]]}
          onChange={value => { if (!busy) onPlatform(value); }}
        />
      </div>
      <p className="text-sm text-ink-2">
        {program ? program.title : "Derslerinle eşleşen sınav programı yayımlandığında tarihler otomatik güncellenir."}
      </p>
      <ul className="space-y-2 text-sm">
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="size-2.5 rounded-full bg-[#007aff]" aria-hidden />
          Çalışmaya başla
          <span className="ml-auto text-ink-3">{program?.studyStart ? range(program.studyStart, program.studyEnd) : program ? "Dönem başladı" : "14 gün önce"}</span>
        </li>
        <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="size-2.5 rounded-full bg-[#ff9500]" aria-hidden />
          Sınav ve teslim
          {program && <span className="ml-auto text-ink-3">{range(program.first, program.last)}</span>}
        </li>
      </ul>
      <p className="text-sm leading-relaxed text-ink-3">
        {android ? (
          <>Telefonda <a href="https://icsx5.bitfire.at/" rel="noreferrer" target="_blank" className="font-medium text-ink underline">ICSx⁵</a> kurulu olmalı. Bağlantıları bu uygulamada açıp kaydet. </>
        ) : "Apple Takvim’de iki abonelik için de iCloud’u seç. "}
        Renk sorulursa çalışma için mavi, sınavlar için turuncu seç.
      </p>
      <p className="text-sm leading-relaxed text-ink-2" aria-live="polite">
        {stage === 0 ? "Önce çalışma takvimini onayla. Sonra buraya dönüp aynı düğmeyle sınav takvimini aç."
          : stage === 1 ? "Çalışma takvimini onayladıysan şimdi sınav ve teslim takvimini ekle."
          : "Takvim uygulamanda iki UniTakip aboneliğini kontrol et. İkisi de görünüyorsa kurulum tamam."}
      </p>
      {__LOCAL_PREVIEW__ && <p className="text-sm text-ink-3">Demo modunda takvim uygulaması açılmaz.</p>}
      <Button ref={trigger} className="w-full" busy={busy} onClick={advance} icon={stage === 1 ? ArrowRight : CalendarDays}>
        {stage === 0 ? "1/2 · Çalışmayı ekle" : stage === 1 ? "2/2 · Sınavları ekle" : "Başa dön"}
      </Button>
      {stage > 0 && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => openFeed(calendar.path, stage)}>
          {stage === 1 ? "Çalışmayı tekrar aç" : "Sınavları tekrar aç"}
        </Button>
      )}
      {failed && <p role="alert" className="text-sm text-hot">Takvim açılamadı. Sayfayı yenileyip tekrar dene.</p>}
      <p className="text-xs leading-relaxed text-ink-3">
        “Tümü” zaten ekliyse yeni takvimleri kontrol ettikten sonra eski aboneliği kaldır.
      </p>
    </div>
  );
}
