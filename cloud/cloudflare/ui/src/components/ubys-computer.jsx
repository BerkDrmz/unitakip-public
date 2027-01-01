import { useRef, useState } from "react";
import { Check, ClipboardCopy, Download } from "lucide-react";
import { Button } from "./ui/primitives.jsx";
import { useCopy } from "./use-copy.js";
import helper from "../windows/unitakip-ubys.py?raw";
import bootstrap from "../windows/bootstrap.ps1?raw";
import helperURL from "../windows/unitakip-ubys.py?url&no-inline";
import { windowsCommand } from "../windows/command.js";

const manualCommand = String.raw`py -3 -I .\unitakip-ubys.py`;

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
  const details = useRef(null);
  const command = windowsCommand(bootstrap, window.location.origin, helperURL, __UBYS_HELPER_SHA256__);
  async function copyCommand() {
    if (!await copy(command, ref.current)) {
      details.current.open = true;
      ref.current.focus();
      ref.current.select();
    }
  }
  return (
    <div className="mt-3 space-y-3 text-sm leading-relaxed text-ink-2">
      {command ? (
        <>
          <p>Başlat menüsünden <strong>PowerShell</strong>’i aç. Komutu yapıştırıp Enter’a bas.</p>
          <Button type="button" className="w-full" icon={copied === "ok" ? Check : ClipboardCopy} onClick={copyCommand}>
            {copied === "ok" ? "Kopyalandı" : "PowerShell komutunu kopyala"}
          </Button>
          {copied === "fail" && <p role="status">Seçili komutu Ctrl+C ile kopyala.</p>}
          <p className="text-xs leading-relaxed text-ink-3">
            Komut gerekirse WinGet ve Python’u kurar, Playwright’ı hazırlar ve giriş ekranını açar. Windows kurulum için onay isteyebilir.
          </p>
          <details ref={details}>
            <summary className="cursor-pointer text-xs font-medium text-ink-2">Komutu incele</summary>
            <textarea ref={ref} readOnly value={command} rows={6} spellCheck={false} aria-label="PowerShell komutu"
              onFocus={event => event.target.select()}
              className="mt-2 block w-full break-all rounded-xl border border-rule bg-paper px-3 py-2 font-mono text-xs text-ink" />
          </details>
        </>
      ) : <p>Tek komut için kendi panelinin HTTPS adresini aç.</p>}
      <ol className="list-decimal space-y-1.5 ps-5">
        <li>Açılan Kadran penceresinde panel adresini kontrol et ve Gmail kodunla giriş yap.</li>
        <li>ÜBYS’de <strong>e-Devlet ile Giriş</strong>’i seç. Bilgilerini yalnızca <strong>giris.turkiye.gov.tr</strong> ekranına gir.</li>
        <li>ÜBYS’ye dönünce PowerShell’de Enter’a bas. Aktarım adresini kontrol et ve onaylamak için <strong>e</strong> yazıp Enter’a bas.</li>
      </ol>
      <details className="border-t border-rule pt-3" open={!command || undefined}>
        <summary className="cursor-pointer text-sm font-medium text-ink">Otomatik kurulum olmazsa elle kur</summary>
        <p className="my-2">
          <a className="font-medium underline underline-offset-4" href="https://www.python.org/downloads/windows/" target="_blank" rel="noreferrer">Python 3.12 veya üzerini</a> kur.
          Yardımcıyı indir. Dosyanın bulunduğu klasörde adres çubuğuna <strong>powershell</strong> yazıp Enter’a bas.
        </p>
        <Button type="button" icon={Download} size="sm" variant="outline" onClick={downloadHelper}>Windows yardımcısını indir</Button>
        <p className="mt-2">Şu komutu çalıştır ve kurulum sorularını onayla.</p>
        <code className="block break-all rounded-xl bg-wash p-2 text-xs">{manualCommand}</code>
      </details>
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
            <li>Yükleme bitince Siteler’de ÜBYS için <strong>Bağlantıyı test et</strong>’e bas. Bulut doğrulamasını burada görebilirsin.</li>
          </ol>
        </>
      )}
    </div>
  );
}
