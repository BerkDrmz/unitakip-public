import { useState } from "react";
import { motion } from "motion/react";
import { Bell, LogOut, Menu, Plus, RefreshCw, Search } from "lucide-react";
import { Brand } from "./brand.jsx";
import { ThemeSwitch, ThemeToggle } from "./theme-switch.jsx";
import { Button, PlatformDot, Sheet } from "./ui/primitives.jsx";
import { MOBILE_ROUTES, ROUTES, platformHealth } from "../lib/meta.js";
import { relative } from "../lib/format.js";
import { cn } from "../lib/utils.js";
import { useDaypart } from "../lib/daypart.js";
import { isMac } from "./command-palette.jsx";

/**
 * Menü etiketi: üzerine gelince harfler sırayla yukarı yuvarlanır, alttan aynısı gelir (kopya text-shadow ile çizilir,
 * DOM'da tek metin var). Ekran okuyucu görünmez kopyayı değil, düz etiketi okur.
 */
function RollText({ text }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="roll">
        {[...text].map((ch, i) => (
          <span key={i} className="roll-ch" style={{ "--i": i }}>
            {ch}
          </span>
        ))}
      </span>
    </>
  );
}

function NavCount({ value }) {
  if (!value) return null;
  return (
    <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-hot px-1.5 text-[0.6875rem] font-bold text-paper tabular">
      {value > 99 ? "99+" : value}
    </span>
  );
}

function StatusCard({ data, active, working, issues, onOpen }) {
  return (
    <div className="relative rounded-2xl border border-rule bg-card/80 p-4 transition-colors hover:border-rule-strong [@media(max-height:925px)]:py-3">
      <div className="flex items-center gap-2 text-[0.8125rem] font-semibold">
        <span
          className={cn(
            "size-2 rounded-full",
            !active ? "bg-ink-3" : issues ? "bg-warm text-warm" : "bg-cool text-cool",
            active && "live-dot",
          )}
          aria-hidden
        />
        {!active ? "Takip duraklatıldı" : working ? "Şu an kontrol ediliyor" : issues ? `${issues} site ilgi bekliyor` : "Takip açık"}
      </div>
      <button onClick={onOpen} className="absolute inset-0 rounded-2xl" aria-label="Site durumlarını aç" />
      <ul className="mt-3 space-y-1.5 [@media(max-height:925px)]:hidden">
        {data.platforms.slice(0, 5).map((p) => {
          const h = platformHealth(p, active);
          return (
            <li key={p.id} className="flex items-center gap-2 text-xs text-ink-2">
              <PlatformDot platform={p.id} />
              <span className="truncate">{p.name}</span>
              <span className={cn("ml-auto shrink-0", h.tone === "cool" ? "text-ink-3" : h.tone === "hot" ? "text-hot" : "text-warm")}>
                {h.tone === "cool" ? relative(p.lastSuccess) : h.label}
              </span>
            </li>
          );
        })}
      </ul>
      {data.platforms.length > 5 && <p className="mt-2 text-xs text-ink-3 [@media(max-height:925px)]:hidden">+{data.platforms.length - 5} site daha</p>}
      {!data.platforms.length && <p className="mt-2 text-xs text-ink-3">Henüz site eklenmedi.</p>}
    </div>
  );
}

export function Shell({ route, navigate, data, active, working, onCheck, checkBusy, onLogout, onSearch, preview, children }) {
  const part = useDaypart();
  const [more, setMore] = useState(false);
  const issues = data.platforms.filter(p => !p.paused && platformHealth(p, active).tone !== "cool").length;
  const counts = { bildirimler: data.pending, siteler: active ? issues : 0 };
  const select = id => {
    setMore(false);
    navigate(id);
  };
  const extras = ROUTES.filter(item => !MOBILE_ROUTES.includes(item));
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <button type="button" onClick={() => document.getElementById("main")?.focus()}
        className="sr-only z-50 rounded-full bg-ink px-4 py-2 text-paper focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        İçeriğe geç
      </button>

      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-rule px-5 py-7 lg:flex [@media(max-height:840px)]:py-4">
        <button onClick={() => select("bugun")} className="flex items-center justify-between px-2" aria-label="Kadran ana sayfa">
          <Brand />
          {preview && <span className="rounded-lg bg-wash px-1.5 py-1 text-[0.64rem] font-semibold text-ink-3">Demo</span>}
        </button>
        <button
          onClick={onSearch}
          className="group mt-7 flex min-h-10 [@media(max-height:840px)]:mt-4 items-center gap-2.5 rounded-xl border border-rule bg-card/70 px-3 text-sm text-ink-3 transition-colors hover:border-rule-strong hover:text-ink"
        >
          <Search className="size-4" strokeWidth={1.9} aria-hidden />
          Ara ya da git
          <kbd className="ml-auto rounded-md border border-rule px-1.5 py-0.5 font-mono text-[0.625rem] tracking-[0.04em]" aria-hidden>
            {isMac ? "⌘K" : "Ctrl K"}
          </kbd>
        </button>
        <nav aria-label="Ana menü" className="mt-4 flex flex-col gap-1 [@media(max-height:840px)]:gap-0">
          {ROUTES.map((r, i) => {
            const current = route === r.id;
            return (
              <button
                key={r.id}
                onClick={() => navigate(r.id)}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "group row-sweep relative flex h-10 items-center [@media(max-height:770px)]:h-9 gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                  current ? "text-ink" : "text-ink-3 hover:text-ink",
                )}
              >
                {current && (
                  <motion.span
                    layoutId="rail-active"
                    className="absolute inset-0 rounded-xl bg-wash"
                    transition={{ type: "spring", stiffness: 480, damping: 38 }}
                  />
                )}
                <span className={cn("relative font-mono text-[0.6875rem] tabular", current ? "text-accent" : "text-ink-3")}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="relative transition-transform duration-300 ease-[var(--ease-out)] group-hover:translate-x-1">
                  <RollText text={r.label} />
                </span>
                <span className="relative ml-auto">
                  <NavCount value={counts[r.id]} />
                </span>
              </button>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3 pt-4 [@media(max-height:840px)]:space-y-2">
          <div className="flex items-center justify-between px-2">
            <span className="text-xs font-semibold text-ink-3">Görünüm</span>
            <ThemeSwitch layoutId="theme-rail" />
          </div>
          <StatusCard issues={issues} data={data} active={active} working={working} onOpen={() => select("siteler")} />
          <div className="flex items-center gap-3 rounded-2xl px-2 py-1">
            <span className="grid size-9 place-items-center rounded-full bg-wash font-display text-sm font-semibold uppercase">
              {(data.profile.email || "u").slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[0.8125rem] font-semibold">Hesabım</p>
              <p className="truncate text-xs text-ink-3" title={data.profile.email}>
                {data.profile.email}
              </p>
            </div>
            <Button variant="ghost" size="icon-sm" onClick={onLogout} aria-label="Çıkış yap" icon={LogOut} />
          </div>
        </div>
      </aside>

      <div className="relative min-w-0">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[34rem]"
          style={{ backgroundImage: `radial-gradient(ellipse 47% 90% at 90% 18%, color-mix(in oklab, ${part.glow} 7%, transparent), transparent),
            radial-gradient(ellipse 38% 58% at 28% 8%, color-mix(in oklab, ${part.glow2} 4%, transparent), transparent)` }} />
        {/* Mobil üst çubuk */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-rule/70 bg-paper/90 px-4 backdrop-blur-md max-[360px]:gap-0 max-[360px]:px-2 lg:hidden">
          <Brand />
          {preview && <span className="ml-1 rounded-full bg-warm-soft max-[400px]:hidden px-2 py-0.5 text-[0.625rem] font-bold text-warm">ÖNİZLEME</span>}
          <div className="ml-auto flex items-center gap-0.5">
            <Button variant="ghost" size="icon" aria-label="Ara ya da git" onClick={onSearch}>
              <Search className="size-[1.15rem]" />
            </Button>
            <ThemeToggle />
            <Button
              variant="ghost"
              size="icon"
              aria-label={working ? "Kontrol ediliyor" : "Şimdi kontrol et"}
              onClick={onCheck}
              disabled={!active || checkBusy || working}
            >
              <RefreshCw className={cn("size-[1.15rem]", (working || checkBusy) && "spin")} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={data.pending ? `Bildirimler, ${data.pending} bekleyen` : "Bildirimler"}
              onClick={() => navigate("bildirimler")}
              className="relative"
            >
              <Bell className="size-[1.15rem]" />
              {data.pending > 0 && <span className="absolute top-2.5 right-2.5 size-2 rounded-full bg-hot ring-2 ring-paper" />}
            </Button>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[76rem] px-4 pt-4 pb-28 focus:outline-none sm:px-6 sm:pt-6 lg:px-8 lg:pt-10 lg:pb-16 xl:px-12 xl:pt-12">
          {working && (
            <div role="status" className="mb-6 rounded-2xl bg-wash px-4 py-3 text-sm">
              <p className="flex items-center gap-2 font-semibold">
                <RefreshCw className="size-4 shrink-0 spin" aria-hidden />
                {data.checkProgress ? `${data.checkProgress.completed}/${data.checkProgress.total} site kontrolü tamamlandı` : "Kontrol başlatılıyor"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-3">
                {data.checkProgress?.current
                  ? `${data.platforms.find((site) => site.id === data.checkProgress.current)?.name || "Site"} okunuyor.`
                  : data.checkProgress && data.checkProgress.completed >= data.checkProgress.total
                    ? "Sonuçlar ve bildirimler tamamlanıyor."
                    : "Sonuçlar kendiliğinden yenilenir; bu sayfayı açık tutman gerekmez."}
              </p>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobil alt sekme çubuğu: içerik altında pb-28 ile rezerve edilmiş alan, üstüne binmez */}
      <nav
        aria-label="Ana menü"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-rule bg-card/95 pt-1 pb-safe backdrop-blur-xl lg:hidden"
      >
        {MOBILE_ROUTES.map((r) => {
          const current = route === r.id;
          return (
            <button
              key={r.id}
              onClick={() => navigate(r.id)}
              aria-current={current ? "page" : undefined}
              className={cn(
                "relative flex h-14 flex-col items-center justify-center gap-1 text-[0.625rem] font-medium transition-colors sm:text-[0.6875rem]",
                current ? "text-accent" : "text-ink-3",
              )}
            >
              {current && <motion.span layoutId="mobile-current" className="absolute top-0 h-0.5 w-9 rounded-full bg-accent" />}
              <r.icon className="relative size-5" strokeWidth={current ? 2.1 : 1.7} aria-hidden />
              <span className="relative">{r.label}</span>
            </button>
          );
        })}
        <button onClick={() => setMore(true)} aria-expanded={more} aria-haspopup="dialog"
          className={cn("flex h-14 flex-col items-center justify-center gap-1 text-[0.625rem] font-medium",
            extras.some(r => r.id === route) ? "text-accent" : "text-ink-3")}>
          <Menu className="size-5" aria-hidden />Menü
        </button>
      </nav>
      {more && <Sheet title="Menü" onClose={() => setMore(false)}>
        <div className="grid grid-cols-2 gap-2 py-2 max-[360px]:grid-cols-1">
          {extras.map(item =>
            <button key={item.id} onClick={() => select(item.id)} aria-current={route === item.id ? "page" : undefined}
              className={cn("flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-medium",
                route === item.id ? "bg-accent-soft text-accent" : "bg-wash")}>
              <item.icon className="size-4" aria-hidden />{item.label}
            </button>)}
        </div>
        <Button className="mt-2 w-full" icon={Plus} onClick={() => select("siteler/ekle")}>Site ekle</Button>
      </Sheet>}
    </div>
  );
}
