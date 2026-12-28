import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { Button, Sheet } from "./ui/primitives.jsx";

const statusText = {
  current: "Kadran güncel.",
  available: "Yeni bir sürüm var. Yüklemeden önce onayını isteyeceğiz.",
  pending: "Güncelleme sürüyor. Testler geçerse yeni sürüm yüklenecek.",
  unconfirmed: "GitHub’ın isteği aldığı doğrulanamadı. Durum kontrol edilecek. Yükleme isteği tekrar gönderilmeyecek.",
  failed: "GitHub işlemi başarısız oldu. Ayrıntılara bakıp sürümü tekrar kontrol edebilirsin.",
  unknown: "Yükleme doğrulanamadı. Yeniden denemeden önce GitHub’daki işlemi kontrol et.",
  installed: "Yeni sürüm yüklendi. Değişiklikleri görmek için paneli yenile.",
};

function Revision({ value }) {
  return <code className="font-mono text-sm" title={value}>{value.slice(0, 10)}</code>;
}

export function useKadranUpdate(preview) {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [statusFailures, setStatusFailures] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const active = useRef(null);
  const infoLoaded = useRef(false);
  const load = useCallback(async (action, approval) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(action);
    setError("");
    const timeout = setTimeout(() => controller.abort(), action === "install" ? 50000 : 35000);
    try {
      const result = await api("/api/update", {
        signal: controller.signal,
        ...(action === "info" ? {} : { method: "POST", body: JSON.stringify({ action, ...approval }) }),
      });
      if (active.current === controller) {
        infoLoaded.current = true;
        setInfo(result);
        setStatusFailures(0);
      }
    } catch (err) {
      if (active.current !== controller) return;
      if (action === "discover" && infoLoaded.current) return;
      if (action === "status") {
        const transient = !err.status || err.code === "busy" || (err.status >= 500 && err.code !== "update_access");
        setStatusFailures((n) => transient ? n + 1 : 4);
      } else {
        setInfo((prev) => prev && { ...prev, state: null, latest: null, runUrl: null });
      }
      const message = err.code ? err.message : "Sürüm bilgisi alınamadı. Bağlantını kontrol edip yeniden dene.";
      setError(action === "install" && (!err.code || err.code === "update_network")
        ? "İşlemin başlayıp başlamadığı doğrulanamadı. GitHub Actions’ı kontrol et." : message);
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) {
        active.current = null;
        setBusy("");
      }
    }
  }, []);
  useEffect(() => {
    load(preview ? "info" : "discover");
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [load, preview]);

  const pending = info?.state === "pending" || info?.state === "unconfirmed";
  useEffect(() => {
    if (!pending || busy || statusFailures >= 4) return;
    const timer = setInterval(() => {
      if (!document.hidden) load("status");
    }, 30000 * 2 ** statusFailures);
    return () => clearInterval(timer);
  }, [pending, busy, statusFailures, load]);

  const available = info?.state === "available" && !busy;
  useEffect(() => {
    if (!info?.source || !info.enabled || confirming || pending || error || busy || ["installed", "failed", "unknown"].includes(info.state)) return;
    const discover = () => { if (!document.hidden) load("discover"); };
    const timer = setInterval(discover, 60 * 60 * 1000);
    document.addEventListener("visibilitychange", discover);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", discover);
    };
  }, [info, confirming, pending, busy, error, load]);
  return { info, busy, error, load, pending, available, confirming, setConfirming };
}

export function VersionUpdate({ update }) {
  const { info, busy, error, load, pending, available, setConfirming } = update;
  const check = pending ? "status" : info ? "check" : "info";
  return (
    <div className="space-y-3 py-5 text-sm leading-relaxed wrap-anywhere">
      {info && (
        <div>
          <p className="font-semibold">
            {info.current ? <>Kurulu sürüm · <Revision value={info.current} /></> : "Sürüm bilgisi yok"}
          </p>
          {info.latest && info.latest !== info.current && (
            <p>{pending ? "Hedef" : "GitHub"} · <Revision value={info.latest} /></p>
          )}
          {info.source && <p className="text-ink-3">Sürüm kaynağı · {info.source} / main</p>}
          {info.repository && <p className="text-ink-3">Kurulum · {info.repository} / main</p>}
        </div>
      )}
      <p role="status" className="text-ink-3">
        {busy ? (busy === "install" && !info?.preview ? "Onaylanan sürüm GitHub’a iletiliyor…" : "Sürüm kontrol ediliyor…")
          : info?.preview ? (info.state === "previewed" ? "Deneme tamamlandı. GitHub’a istek gönderilmedi ve hiçbir sürüm yüklenmedi."
            : "Yerel önizleme · Örnek sürümlerle onay adımını deneyebilirsin. Gerçek yükleme yapılmaz.")
          : info && !info.enabled ? <>Panelden güncellemek için <a className="underline" href="https://github.com/BerkDrmz/unitakip-public/blob/main/docs/kadran-update.md" target="_blank" rel="noopener noreferrer">GitHub bağlantısını bir kez kur</a>.</>
          : info && (statusText[info.state] || "GitHub’daki son sürümü kontrol et. Yükleme için onayın gerekir.")}
      </p>
      {error && <p role="alert" className="text-hot">{error}</p>}
      {info?.runUrl && (
        <a className="inline-block underline underline-offset-4" href={info.runUrl} target="_blank" rel="noopener noreferrer">GitHub’da işlemi gör</a>
      )}
      {info?.state === "installed" ? (
        <Button size="sm" onClick={() => window.location.reload()}>Paneli yenile</Button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" busy={!!busy} disabled={info?.enabled === false} onClick={() => load(check)}>
            {pending ? "Durumu kontrol et" : error ? "Tekrar kontrol et" : "Güncellemeleri kontrol et"}
          </Button>
          {available && <Button size="sm" onClick={() => setConfirming(true)}>Güncelle</Button>}
        </div>
      )}
    </div>
  );
}

export function UpdateNotice({ update, settings }) {
  const { info, available, confirming, setConfirming, load, pending, busy, error } = update;
  if (!available || !confirming) {
    if (settings || !info?.source) return null;
    if (busy === "install" || pending || error || ["failed", "unknown"].includes(info.state)) {
      return (
        <div className="mb-5 border-b border-rule pb-4 text-sm" role="status">
          {busy === "install" ? "Güncelleme başlatılıyor…" : error || statusText[info.state]}{" "}
          <a className="underline underline-offset-4" href="#/ayarlar">Ayarlar</a>
        </div>
      );
    }
    if (!available && info.state !== "installed") return null;
    const done = info.state === "installed";
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-4 text-sm">
        <span role="status">{done ? "Yeni sürüm yüklendi." : "Yeni Kadran sürümü hazır."}</span>
        <Button size="sm" onClick={() => done ? window.location.reload() : setConfirming(true)}>
          {done ? "Paneli yenile" : "Güncelle"}
        </Button>
      </div>
    );
  }
  return (
    <Sheet title="Kadran güncellensin mi?" onClose={() => setConfirming(false)}>
      <p className="text-sm wrap-anywhere">{info.preview ? "Yerel önizleme" : `${info.source || info.repository} / main`}</p>
      <p className="mt-2"><Revision value={info.current} /> → <Revision value={info.latest} /></p>
      {info.source && (
        <a className="mt-2 inline-block text-sm underline underline-offset-4"
          href={`https://github.com/${info.source}/compare/${info.current}...${info.latest}`}
          target="_blank" rel="noopener noreferrer">Değişiklikleri GitHub’da incele</a>
      )}
      <p className="mt-4 text-sm leading-relaxed text-ink-2">
        {info.preview
          ? "Bu bir deneme. GitHub’a istek gönderilmez ve canlı panelin değişmez."
          : "GitHub önce testleri çalıştıracak. Testler ve veri bağlantısı kontrolü geçerse mevcut Worker güncellenecek. Kodda yaptığın kişisel değişiklikler bu sürüme taşınmaz."}
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => setConfirming(false)}>Vazgeç</Button>
        <Button onClick={() => {
          setConfirming(false);
          load("install", { confirm: true, current: info.current, revision: info.latest });
        }}>{info.preview ? "Onayı dene" : "Onayla ve güncelle"}</Button>
      </div>
    </Sheet>
  );
}
