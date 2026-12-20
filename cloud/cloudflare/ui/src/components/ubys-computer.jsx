import { useRef, useState } from "react";
import { Check, ClipboardCopy, Download } from "lucide-react";
import { Button } from "./ui/primitives.jsx";
import { useCopy } from "./use-copy.js";
import helper from "../windows/unitakip-ubys.py?raw";

const command = String.raw`py -3 -I .\unitakip-ubys.py`;

function downloadHelper() {
  const script = helper.replace('"__UNITAKIP_PANEL__"', JSON.stringify(window.location.origin));
  const url = URL.createObjectURL(new Blob([script], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "unitakip-ubys.py";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function WindowsLogin() {
  const [copied, copy] = useCopy();
  const ref = useRef(null);
  return (
    <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-2">
      <p>
        İlk kullanımda <a className="font-medium underline underline-offset-4" href="https://www.python.org/downloads/windows/" target="_blank" rel="noreferrer">Python 3.12 veya üzerini</a> kur.
        Yardımcıyı bu bilgisayara bir kez indir ve sakla.
      </p>
      <Button type="button" icon={Download} size="sm" variant="outline" onClick={downloadHelper}>
        Windows yardımcısını indir
      </Button>
      <p>Dosyanın bulunduğu klasörde adres çubuğuna <strong>powershell</strong> yazıp Enter’a bas. Açılan pencereye bu komutu yapıştır.</p>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={ref} readOnly value={command} aria-label="PowerShell komutu" onFocus={e => e.target.select()}
          className="min-w-0 basis-56 grow rounded-xl border border-rule bg-paper px-3 py-2 font-mono text-xs text-ink" />
        <Button type="button" size="sm" icon={copied === "ok" ? Check : ClipboardCopy} onClick={() => copy(command, ref.current)}>
          {copied === "ok" ? "Kopyalandı" : "Kopyala"}
        </Button>
      </div>
      {copied === "fail" && <p role="status">Komutu seçip Ctrl+C ile kopyala.</p>}
      <ol className="list-decimal space-y-1.5 ps-5">
        <li>Enter’a bas. İlk kurulum için onay istenirse <strong>e</strong> yaz. Panel adresinin sana ait olduğunu kontrol et.</li>
        <li>Açılan UniTakip penceresinde Gmail kodunla giriş yap.</li>
        <li>ÜBYS’de <strong>e-Devlet ile Giriş</strong>’i seç. Bilgilerini yalnızca <strong>giris.turkiye.gov.tr</strong> ekranına gir.</li>
        <li>ÜBYS’ye dönünce PowerShell’de Enter’a bas. Oturumu kendi paneline aktarmak için <strong>e</strong> yazıp Enter’a bas.</li>
      </ol>
    </div>
  );
}

export function UbysComputer({ children }) {
  const [windows, setWindows] = useState(() => /Windows/i.test(navigator.userAgent));
  return (
    <div className="mt-3">
      <div className="flex gap-1 rounded-xl bg-wash p-1" role="group" aria-label="Bilgisayar seçimi">
        {["Mac / Linux", "Windows"].map((name, index) => (
          <button key={name} type="button" aria-pressed={windows === Boolean(index)} onClick={() => setWindows(Boolean(index))}
            className="min-h-10 flex-1 rounded-lg px-2 py-1 text-sm font-medium text-ink-2 aria-pressed:bg-card aria-pressed:text-ink aria-pressed:shadow-sm">
            {name}
          </button>
        ))}
      </div>
      {windows ? <WindowsLogin /> : (
        <>
          {children}
          <ol className="mt-4 list-decimal space-y-2 ps-5 text-sm leading-relaxed text-ink-2">
            <li>ÜBYS’de <strong>e-Devlet ile Giriş</strong>’i seç. Bilgilerini yalnızca <strong>giris.turkiye.gov.tr</strong> ekranına gir.</li>
            <li>ÜBYS’ye döndüğünde giriş algılanmazsa Terminal’de <strong>Enter</strong>’a bas.</li>
            <li>Cloudflare’a aktarmak için <strong>e</strong> yazıp Enter’a bas.</li>
          </ol>
        </>
      )}
    </div>
  );
}
