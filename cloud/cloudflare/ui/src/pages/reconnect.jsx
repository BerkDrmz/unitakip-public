import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, CircleCheck, ExternalLink, KeyRound, LockKeyhole, MessageSquareText, TriangleAlert } from "lucide-react";
import { Button, Card, Empty } from "../components/ui/primitives.jsx";
import { ClassroomConnect } from "../components/classroom-connect.jsx";
import { waitingAccounts } from "../components/connect-accounts.jsx";
import { RefreshSessionCommand } from "../components/refresh-session-command.jsx";
import { post } from "../lib/api.js";
import { siteTestFailure } from "../lib/meta.js";
import { connectedHere } from "../lib/router.js";
import { PageHeader } from "./page-header.jsx";

const inputClass =
  "block w-full rounded-2xl border border-rule-strong bg-paper px-3.5 py-3 text-base text-ink placeholder:text-ink-3/70 disabled:bg-wash disabled:text-ink-3";

const MESSAGES = {
  credentials: "Kullanıcı adı veya şifre kabul edilmedi. Kontrol edip yeniden dene.",
  code: "Doğrulama kodu kabul edilmedi. Telefonuna gelen son kodu gir.",
  expired: "Giriş süresi doldu. Kullanıcı adı ve şifreyle baştan başla.",
  unsupported: "Bu site panelden girişi desteklemiyor. Bilgisayarda oturumunu yenilemek için Siteler bölümündeki komutu kullan.",
  network: "Site şu anda yanıt vermiyor. Biraz sonra yeniden dene.",
  blocked: "Site Kadran’ın isteğini reddetti. Siteler bölümünden bağlantıyı daha sonra tekrar test et.",
  rate_limit: "Çok fazla deneme yapıldı. 15 dakika sonra yeniden dene.",
  busy: "Bir kontrol sürüyor. Birkaç saniye sonra yeniden dene.",
  site: "Siteye giriş yapılamadı. Biraz sonra yeniden dene.",
};

/**
 * Oturumu düşen bir siteye panelden yeniden giriş. Uyarı e-postasındaki bağlantı (#/baglan/<site>) burayı açar.
 * Şifre ve kod yalnızca bu istekte buluta gider, hiçbir yerde saklanmaz.
 */
export function ReconnectPage({ data, siteId, onDone, onBack, onNext }) {
  const site = (data.sites || []).find((entry) => entry.id === siteId);
  const [step, setStep] = useState("password"); // password | code | done
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pages, setPages] = useState(null); // ÜBYS girişinde bulunan sayfa sayısı

  if (!site)
    return (
      <Empty icon={TriangleAlert} title="Site bulunamadı">
        Bağlantıdaki site artık takip edilmiyor olabilir. Siteler sayfasından kontrol edebilirsin.
      </Empty>
    );

  if (site.error === "blocked" || siteTestFailure(site) === "blocked") {
    return (
      <Empty icon={TriangleAlert} title="Erişim engellendi">
        Site Kadran’ın isteğini reddetti. Siteler bölümünden bağlantıyı tekrar test edebilirsin.
        <a className="block mt-3 underline" href="#/siteler">Sitelere dön</a>
      </Empty>
    );
  }

  const first = !site.lastSuccess;
  if (site.type === "classroom") {
    return (
      <div className="mx-auto max-w-lg">
        <PageHeader eyebrow={first ? "Hesabını bağla" : "Yeniden bağlan"} title={site.name}>Classroom hesabını bağlayıp takibi sürdür.</PageHeader>
        <Card className="p-5"><ClassroomConnect site={site} /></Card>
      </div>
    );
  }

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = step === "code" ? { id: site.id, code } : { id: site.id, username, password };
    setPassword("");
    try {
      const result = await post("/api/sites/login", payload);
      if (result.step === "code") {
        setStep("code");
        setCode("");
      } else {
        connectedHere.add(site.id);
        setStep("done");
        setPages(result.pages ?? null);
        onDone?.();
      }
    } catch (failure) {
      setError(MESSAGES[failure.code] || failure.message);
      if (failure.code === "expired") setStep("password");
      if (failure.code === "code") setCode("");
    } finally {
      setBusy(false);
    }
  };

  const moodle = site.type === "moodle";
  const waiting = waitingAccounts(data.sites || []).filter((account) => !site.url?.startsWith(account.url.replace(/\/$/, "")));
  const ubys = site.preset === "bartin-ubys";
  const projectDirectory = data.macProjectDirectory || null;
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader eyebrow={first ? "Hesabını bağla" : "Yeniden bağlan"} title={site.name}>
        {step === "done"
          ? "Bağlantı kuruldu."
          : first ? `${site.hostname} hesabınla giriş yap.` : `Takibi sürdürmek için ${site.hostname} oturumunu yenile.`}
      </PageHeader>

      {step === "password" && !moodle && (
        <Card className="mb-4 p-5 sm:p-6">
          <details open={(ubys && !first) || undefined}>
            <summary className="cursor-pointer font-semibold text-ink">
              {ubys ? "e-Devlet ile bağlan" : "Bilgisayarda tarayıcıyla giriş"}
            </summary>
            <RefreshSessionCommand site={site} projectDirectory={projectDirectory} />
            {!ubys && (
              <p className="mt-3 text-sm leading-relaxed text-ink-2">
                Açılan tarayıcıda siteye giriş yap. Komut, oturumu Cloudflare’a aktarmadan önce onayını alır.
              </p>
            )}
          </details>
        </Card>
      )}
      <Card className="p-5 sm:p-6">
        <AnimatePresence mode="wait" initial={false}>
          {step === "done" ? (
            <motion.div key="done" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <p className="flex items-center gap-2 text-base font-semibold text-cool">
                <CircleCheck className="size-5" aria-hidden /> Bağlantı sağlandı
              </p>
              <p className="text-sm leading-relaxed text-ink-2">
                {pages > 0 ? `Dönem notların ve ${pages - 1} dersin bulundu. ` : ""}Oturum kaydedildi. Takip açıksa Kadran şimdi siteyi kontrol eder.
              </p>
              {pages === 0 && (
                <p role="status" className="rounded-2xl bg-wash px-3.5 py-3 text-sm leading-relaxed text-ink-2">
                  Ders listen otomatik bulunamadı. ÜBYS’de <strong>Ders İşlemlerim</strong> sayfasını aç, adresini kopyala ve <strong>Siteler → ÜBYS → Düzenle</strong> bölümündeki sayfa listesine yapıştır. Sonra buradan bir kez daha bağlan.
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                {waiting.length > 0 && <Button icon={ArrowRight} onClick={onNext}>Öteki hesaplarını bağla</Button>}
                <Button variant="outline" icon={ArrowLeft} onClick={onBack}>
                  Sitelere dön
                </Button>
              </div>
            </motion.div>
          ) : (
            <motion.form key={step} onSubmit={submit} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              {step === "password" ? (
                <>
                  {ubys && /^https:\/\//.test(site.url || "") && (
                    <div className="rounded-2xl bg-wash px-3.5 py-3 text-sm leading-relaxed text-ink-2">
                      <h2 className="font-semibold text-ink">ÜBYS şifresiyle bağlan</h2>
                      <p className="mt-1">Okul şifreni oluşturmak veya yenilemek için ÜBYS’de “Giriş yapamıyor musunuz?” bağlantısını kullan.</p>
                      <a
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1.5 font-medium text-ink underline underline-offset-4"
                      >
                        <ExternalLink className="size-4" aria-hidden /> ÜBYS giriş sayfasını aç
                      </a>
                    </div>
                  )}
                  <div>
                    <label htmlFor="reconnect-user" className="mb-1.5 block text-sm font-medium">
                      {ubys ? "ÜBYS kullanıcı adı" : "Kullanıcı adı"}
                    </label>
                    <input
                      id="reconnect-user"
                      className={inputClass}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      maxLength={200}
                      disabled={busy}
                    />
                  </div>
                  <div>
                    <label htmlFor="reconnect-password" className="mb-1.5 block text-sm font-medium">
                      {ubys ? "ÜBYS şifresi" : "Site şifresi"}
                    </label>
                    <input
                      id="reconnect-password"
                      type="password"
                      className={inputClass}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                      maxLength={200}
                      disabled={busy}
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label htmlFor="reconnect-code" className="mb-1.5 flex items-center gap-2 text-sm font-medium">
                    <MessageSquareText className="size-4 text-ink-3" aria-hidden /> Telefonuna gelen doğrulama kodu
                  </label>
                  <input
                    id="reconnect-code"
                    className={`${inputClass} font-mono tracking-[0.3em]`}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\s/g, "").slice(0, 10))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    required
                    disabled={busy}
                  />
                  <p className="mt-2 text-xs leading-relaxed text-ink-3">Kod birkaç dakika geçerlidir. Gelmediyse geri dönüp yeniden giriş yap.</p>
                </div>
              )}
              {error && (
                <p role="alert" className="flex items-start gap-2 rounded-2xl bg-hot-soft/60 px-3.5 py-2.5 text-sm text-hot">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {error}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" size="lg" busy={busy} icon={step === "code" ? KeyRound : LockKeyhole}>
                  {step === "code" ? "Doğrula" : "Bağlan"}
                </Button>
                {step === "code" && (
                  <Button type="button" variant="ghost" onClick={() => { setStep("password"); setError(""); }} disabled={busy}>
                    Baştan başla
                  </Button>
                )}
              </div>
              <p className="text-xs leading-relaxed text-ink-3">
                {moodle
                  ? "Giriş, Moodle'ın resmi mobil uygulama yöntemiyle yapılır. "
                  : "Giriş bilgilerin yalnızca bu giriş için siteye iletilir. "}
                Açılan oturum şifreli olarak saklanır. Şifren ve doğrulama kodun saklanmaz.
              </p>
            </motion.form>
          )}
        </AnimatePresence>
      </Card>
    </div>
  );
}
