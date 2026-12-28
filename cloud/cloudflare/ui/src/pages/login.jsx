import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { Brand } from "../components/brand.jsx";
import { ThemeToggle } from "../components/theme-switch.jsx";
import { Button } from "../components/ui/primitives.jsx";
import { DrawRule, RevealText } from "../components/motion.jsx";
import { post } from "../lib/api.js";
import { cn } from "../lib/utils.js";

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

function AgendaCards() {
  const cards = [
    { id: "lms", label: "Ders sitesi", dot: "bg-[#38c2b1]", title: "Veri Yapıları", meta: "Ödev · 2 gün kaldı", tone: "bg-warm" },
    { id: "obs", label: "Öğrenci bilgi sistemi", dot: "bg-[#77a0ff]", title: "Algoritmalar", meta: "Vize notu açıklandı", tone: "bg-cool" },
    { id: "news", label: "Duyuru sayfası", dot: "bg-[#eab35a]", title: "Türk Dili", meta: "Yeni sunum eklendi", tone: "bg-accent" },
  ];
  return (
    <div className="mx-auto grid w-full max-w-sm gap-1.5 perspective-[1100px]" aria-hidden>
      {cards.map((c, i) => (
        <div
          key={c.id}
          className="relative rounded-[1.25rem] border border-white/10 bg-[#202024]/90 p-4 shadow-[0_24px_48px_-24px_rgb(0_0_0/0.8)] backdrop-blur-sm motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-soft motion-safe:hover:[transform:translateZ(16px)_rotateX(3deg)]"
          style={{ left: (i - 1) * 14, zIndex: 3 - i, rotate: ["-3deg", "2deg", "-1.5deg"][i] }}
        >
          <div className="flex items-center gap-2 text-[0.6875rem] font-semibold tracking-[0.14em] text-white/55 uppercase">
            <span className={cn("size-1.5 rounded-full", c.dot)} />
            {c.label}
          </div>
          <p className="mt-2 text-lg font-semibold text-[#f4f4f5]">{c.title}</p>
          <p className="mt-1 flex items-center gap-2 text-sm text-white/65">
            <span className={cn("size-1.5 rounded-full", c.tone)} />
            {c.meta}
          </p>
        </div>
      ))}
    </div>
  );
}

/** İstanbul saati (dakikada bir); giriş panelindeki konsol satırı için. */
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

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <section className="relative m-3 hidden overflow-hidden rounded-[1.75rem] bg-[#121214] p-10 xl:p-12 text-[#f4f4f5] lg:flex lg:flex-col">
        {/* Panel içi zemin: noktalı ızgara ve köşeden yayılan iki renkli ışıma (süs). */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgb(255_255_255/0.07)_1px,transparent_1.25px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_30%_40%,#000_35%,transparent_80%)]"
        />
        <div aria-hidden className="pointer-events-none absolute -top-40 -right-40 size-[34rem] rounded-full bg-[#77a0ff]/15 blur-[110px]" />
        <div aria-hidden className="pointer-events-none absolute -bottom-48 -left-32 size-[28rem] rounded-full bg-[#38c2b1]/10 blur-[110px]" />
        <div className="relative flex items-center gap-2.5">
          <Brand className="[&_path]:stroke-[#0b0b0d] [&_rect]:fill-[#f4f4f5]" compact />
          <span className="text-[1.0625rem] leading-none font-semibold tracking-[-0.015em]">Kadran</span>
          <span className="ml-auto font-mono text-[0.6875rem] tracking-[0.12em] text-white/45 uppercase tabular">İstanbul · {clock}</span>
        </div>
        <div className="relative my-auto py-8">
          <div className="flex items-center gap-3 font-mono text-[0.6875rem] tracking-[0.12em] text-white/50 uppercase">
            <span className="rounded-full bg-white px-2.5 py-1 font-medium text-[#0b0b0d]">01</span>
            Kişisel takip paneli
            <DrawRule className="ml-1 h-px flex-1 bg-white/15" />
          </div>
          <h1 className="mt-6 max-w-[14ch] font-display text-[3.5rem] leading-[1] font-semibold tracking-[-0.045em] xl:text-[4.5rem]">
            <RevealText delay={0.1}>
              Gündemin, <em className="text-white/45">tek bir</em> sayfada.
            </RevealText>
          </h1>
          <p className="mt-6 max-w-md text-[0.9375rem] leading-relaxed text-white/65">
            Derslerini, haberleri ve seçtiğin web sayfalarını tek yerden takip et. Yeni bir ödev, not veya haber geldiğinde bildirim al.
          </p>
          <div className="mt-10">
            <AgendaCards />
          </div>
        </div>
        <p className="relative flex items-center gap-2 text-xs text-white/50">
          <ShieldCheck className="size-4" aria-hidden /> Giriş kodu yalnızca kayıtlı e-posta adresine gönderilir.
        </p>
      </section>

      <section className="flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Brand className="lg:invisible" />
          <ThemeToggle className="-mr-2" />
        </div>
        <div className="mx-auto my-auto w-full max-w-[25rem] py-12">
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
        <p className="text-center text-xs text-ink-3 lg:hidden">Okul şifren bu panelde istenmez ve saklanmaz.</p>
      </section>
    </main>
  );
}
