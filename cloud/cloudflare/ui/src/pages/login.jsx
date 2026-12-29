import { Sky } from "../ufuk/components/sky.jsx";
import { Logo } from "../ufuk/components/shell.jsx";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Mail } from "lucide-react";


import { Button } from "../components/ui/primitives.jsx";
import { RevealText } from "../components/motion.jsx";
import { post } from "../lib/api.js";
import { cn } from "../lib/utils.js";
import { isBright, useVakit } from "../lib/vakit.js";

/** Bekleme süresi: kısa beklemede saniye, kilit gibi uzun beklemede saat/dakika. */
const waitLabel = (seconds) =>
  seconds < 120 ? `${seconds} sn` : seconds < 3600 ? `${Math.ceil(seconds / 60)} dk` : `${Math.ceil(seconds / 3600)} sa`;

/** Panel giriş kodunun uzunluğu (src/panel-auth.js CODE_DIGITS ile aynı). */
const DIGITS = 6;

/** Tek gerçek <input> + DIGITS görsel hücre: yapıştırma, otomatik doldurma ve ekran okuyucu ile uyumlu. */
function CodeInput({ value, onChange, disabled }) {
  const ref = useRef(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="relative" onClick={() => ref.current?.focus()}>
      <input
        ref={ref}
        id="login-code"
        name="code"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, DIGITS))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern={`[0-9]{${DIGITS}}`}
        maxLength={DIGITS}
        disabled={disabled}
        aria-label={`${DIGITS} haneli giriş kodu`}
        className="absolute inset-0 z-10 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-0"
      />
      <div className="grid grid-cols-6 gap-1.5 sm:gap-2" aria-hidden>
        {Array.from({ length: DIGITS }, (_, i) => {
          const char = value[i];
          const current = focused && (i === value.length || (i === DIGITS - 1 && value.length === DIGITS));
          return (
            <div
              key={i}
              className={cn(
                "grid h-12 place-items-center rounded-xl border bg-card text-xl font-semibold sm:h-14 sm:rounded-2xl sm:text-2xl tabular transition-[border-color,box-shadow] duration-150",
                current ? "border-ink shadow-[0_0_0_4px_var(--accent-soft)]" : char ? "border-rule-strong" : "border-rule",
              )}
            >
              {char ? (
                <motion.span initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.15 }}>
                  {char}
                </motion.span>
              ) : current ? (
                <span className="h-7 w-px animate-pulse bg-ink" />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function useIstanbulClock() {
  const format = () => new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(new Date());
  const [value, setValue] = useState(format);
  useEffect(() => {
    const t = setInterval(() => setValue(format()), 15000);
    return () => clearInterval(t);
  }, []);
  return value;
}

export function LoginPage({ onLogin, initialError, preview }) {
  const clock = useIstanbulClock();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError || "");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);
  useEffect(() => {
    if (!cooldown) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function send() {
    setBusy(true);
    setError("");
    try {
      const result = await post("/auth/code");
      setSent(true);
      setCode("");
      setCooldown(result.retryAfter || 60);
    } catch (e) {
      setError(e.message);
      if (e.retryAfter) setCooldown(e.retryAfter);
    } finally {
      setBusy(false);
    }
  }
  async function verify(e) {
    e?.preventDefault();
    if (code.length !== DIGITS) return;
    setBusy(true);
    setError("");
    try {
      await post("/auth/verify", { code });
      await onLogin();
    } catch (err) {
      setError(err.message);
      setCode("");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (code.length === DIGITS && !busy) verify();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const vakit = useVakit(), tone = isBright(vakit) ? "acik" : "koyu";
  return (
    <main className="ufuk-login" data-tone={tone}>
      <div className="ufuk" data-tone={tone}>
        <Sky scene={`giris@${vakit}`} tone={tone} word above=".login-copy" />
        <div className="top in" data-tone={tone}><Logo as="span"/><span>İstanbul · {clock}</span></div>
      </div>
      <p className="login-copy">Derslerin, sınavların ve haberlerin tek bir ufukta.</p>
      <section className="login-paper">
        <div>
          <AnimatePresence mode="wait">
            <motion.div
              key={sent ? "code" : "start"}
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            >
              <p className="eyebrow">{sent ? "Adım 2 / 2" : "Güvenli giriş"}</p>
              <h2 className="mt-2 font-display text-[2.5rem] leading-[1.02] font-semibold tracking-[-0.04em] sm:text-5xl">
                <RevealText>
                  {sent ? (
                    <>
                      Gelen kutuna <em className="text-ink-3">bir bak.</em>
                    </>
                  ) : (
                    <>
                      Hoş <em className="text-ink-3">geldin.</em>
                    </>
                  )}
                </RevealText>
              </h2>
              <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink-2">
                {sent
                  ? `Kayıtlı e-postana ${DIGITS} haneli bir kod gönderdik. Kod 10 dakika geçerli; yazdığın anda giriş yapılır.`
                  : "Paneline ulaşmak için kayıtlı e-posta adresine tek kullanımlık bir giriş kodu gönderelim."}
              </p>
              {sent ? (
                <form onSubmit={verify} className="mt-8 space-y-5">
                  <CodeInput value={code} onChange={setCode} disabled={busy} />
                  <Button type="submit" size="lg" className="w-full" busy={busy} disabled={code.length !== DIGITS}>
                    Panelime git <ArrowRight className="size-4" />
                  </Button>
                  <div className="flex items-center justify-between text-sm">
                    <button type="button" className="text-ink-3 hover:text-ink" onClick={() => setSent(false)}>
                      Geri
                    </button>
                    <button
                      type="button"
                      disabled={busy || cooldown > 0}
                      onClick={send}
                      className="font-semibold text-ink-2 hover:text-ink disabled:font-normal disabled:text-ink-3"
                    >
                      {cooldown > 0 ? `Yeni kod · ${waitLabel(cooldown)}` : "Yeni kod gönder"}
                    </button>
                  </div>
                </form>
              ) : (
                <Button size="lg" className="mt-8 w-full" icon={Mail} busy={busy} onClick={send}>
                  Giriş kodu gönder
                </Button>
              )}
            </motion.div>
          </AnimatePresence>
          {error && (
            <p role="alert" className="mt-5 rounded-xl bg-hot-soft px-4 py-3 text-sm text-hot">
              {error}
            </p>
          )}
          {preview && <p className="mt-5 text-center text-xs text-ink-3">Yerel önizleme · deneme kodu: 123456</p>}
        </div>
        <p className="text-center text-xs text-ink-3 lg:hidden">Okul şifren Kadran’da saklanmaz.</p>
      </section>
    </main>
  );
}
