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

export function VersionUpdate() {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [statusFailures, setStatusFailures] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const active = useRef(null);
  const load = useCallback(async (action, approval) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(action);
    setError("");
    const timeout = setTimeout(() => controller.abort(), 35000);
    try {
      const result = await api("/api/update", {
        signal: controller.signal,
        ...(action === "info" ? {} : { method: "POST", body: JSON.stringify({ action, ...approval }) }),
      });
      if (active.current === controller) {
        setInfo(result);
        setStatusFailures(0);
      }
    } catch (err) {
      if (active.current !== controller) return;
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
    load("info");
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [load]);

  const pending = info?.state === "pending" || info?.state === "unconfirmed";
  useEffect(() => {
    if (!pending || busy || statusFailures >= 4) return;
    const timer = setInterval(() => {
      if (!document.hidden) load("status");
    }, 30000 * 2 ** statusFailures);
    return () => clearInterval(timer);
  }, [pending, busy, statusFailures, load]);

  const available = info?.state === "available" && !busy;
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
          {info.repository && <p className="text-ink-3">{info.repository} / main</p>}
        </div>
      )}
      <p role="status" className="text-ink-3">
        {busy ? (busy === "install" && !info?.preview ? "Onaylanan sürüm GitHub’a iletiliyor…" : "Sürüm kontrol ediliyor…")
          : info?.preview ? (info.state === "previewed" ? "Deneme tamamlandı. GitHub’a istek gönderilmedi ve hiçbir sürüm yüklenmedi."
            : "Yerel önizleme · Örnek sürümlerle onay adımını deneyebilirsin. Gerçek yükleme yapılmaz.")
          : info && !info.enabled ? "Güncelleme için önce depodaki docs/kadran-update.md rehberini izleyerek GitHub Actions bağlantısını kur."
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
      {available && confirming && (
        <Sheet title="Kadran güncellensin mi?" onClose={() => setConfirming(false)}>
          <p className="text-sm wrap-anywhere">{info.preview ? "Yerel önizleme" : `${info.repository} / main`}</p>
          <p className="mt-2"><Revision value={info.current} /> → <Revision value={info.latest} /></p>
          <p className="mt-4 text-sm leading-relaxed text-ink-2">
            {info.preview
              ? "Bu bir deneme. GitHub’a istek gönderilmez ve canlı panelin değişmez."
              : "GitHub önce testleri çalıştıracak. Testler geçerse bu sürüm Cloudflare’daki paneline yüklenecek."}
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)}>Vazgeç</Button>
            <Button onClick={() => {
              setConfirming(false);
              load("install", { confirm: true, current: info.current, revision: info.latest });
            }}>{info.preview ? "Onayı dene" : "Onayla ve güncelle"}</Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
