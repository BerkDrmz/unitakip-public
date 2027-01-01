import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { Check, CloudOff, Info, X } from "lucide-react";
import { BrandMark } from "./components/brand.jsx";
import { scrollToTop, useSpotlight } from "./components/motion.jsx";
import { UfukShell as Shell } from "./ufuk/Horizon.jsx";
import { LEAVE_MS, enter, leave, settle } from "./ufuk/lib/passage.js";
import { UpdateNotice, useKadranUpdate } from "./components/version-update.jsx";
import { TaskSheet, TestMailSheet } from "./components/sheets.jsx";
import { CommandPalette } from "./components/command-palette.jsx";
import { conserveData } from "./lib/display-budget.js";
import { useLiveFavicon } from "./lib/live-favicon.js";
import { createDashboardRefresh, dashboardDelay, validDashboard } from "./lib/dashboard-recovery.js";
import { discardPoster, rememberOpening } from "./lib/opening.js";
import { loadDashboard, post, ERROR, SESSION_ENDED } from "./lib/api.js";
import { ROUTES, setSites, siteList } from "./lib/meta.js";
import { useHashRoute } from "./lib/router.js";
import { cn } from "./lib/utils.js";
import { FlowPage } from "./pages/flow.jsx";
import { ActivityPage } from "./pages/activity.jsx";
import { RouteContext } from "./pages/page-header.jsx";
import { LoginPage } from "./pages/login.jsx";
import { TodayPage } from "./pages/today.jsx";

const loaders = {
  siteler: () => import("./pages/sites.jsx").then(m => ({ default: m.SitesPage })),
  baglan: () => import("./pages/reconnect.jsx").then(m => ({ default: m.ReconnectPage })),
  ayarlar: () => import("./pages/settings.jsx").then(m => ({ default: m.SettingsPage })),
  notlar: () => import("./pages/grades.jsx").then(m => ({ default: m.GradesPage })),
  dosyalar: () => import("./pages/files.jsx").then(m => ({ default: m.FilesPage })),
  duyurular: () => import("./pages/announcements.jsx").then(m => ({ default: m.AnnouncementsPage })),
};
const SitesPage = lazy(loaders.siteler);
const ReconnectPage = lazy(loaders.baglan);
const SettingsPage = lazy(loaders.ayarlar);
const GradesPage = lazy(loaders.notlar);
const FilesPage = lazy(loaders.dosyalar);
const AnnouncementsPage = lazy(loaders.duyurular);

// Bir bölüm yüklenemezse menü, takvim ve diğer sekmeler kullanılabilir kalsın.
class PageBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="rounded-2xl border border-rule bg-card p-6">
        <p className="font-semibold">Bu bölüm açılamadı.</p>
        <p className="mt-1 text-sm text-ink-2">Bağlantını kontrol edip sayfayı yenileyebilirsin.</p>
        <button className="mt-4 rounded-xl bg-accent px-4 py-2 text-sm text-on-accent" onClick={() => window.location.reload()}>
          Sayfayı yenile
        </button>
      </div>
    );
  }
}

const PREVIEW = __LOCAL_PREVIEW__;

/** Dakika değişiminde ve teslim süresi dolduğunda arayüzü yenile. Ağ isteği yapmaz. */
function useNow(tasks) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const refreshClock = () => setNow(Date.now());
    const nextMinute = now + 60000 - now % 60000;
    const wakeAt = tasks.reduce((next, task) =>
      !task.done && task.dueAt >= now ? Math.min(next, task.dueAt + 1) : next, nextMinute);
    const timer = setTimeout(refreshClock, Math.max(0, wakeAt - Date.now()));
    const onVisible = () => { if (!document.hidden) refreshClock(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [now, tasks]);
  return now;
}

function Toast({ toast, onClose }) {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          key={toast.id}
          role={toast.error ? "alert" : "status"}
          popover="manual"
          ref={(el) => { if (el && !el.matches(":popover-open")) el.showPopover?.(); }} // Açık pencerenin de üstünde görünür.
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "fixed inset-x-4 top-auto bottom-28 z-50 mx-auto my-0 flex w-auto max-w-md items-center gap-3 rounded-2xl px-4 py-3.5 text-sm shadow-float lg:bottom-28",
            toast.error ? "bg-hot text-paper" : "bg-ink text-paper",
          )}
        >
          {toast.error ? <Info className="size-4 shrink-0" /> : <Check className="size-4 shrink-0" />}
          <span className="flex-1">{toast.message}</span>
          <button onClick={onClose} aria-label="Kapat" className="-mr-1 grid size-8 place-items-center rounded-full hover:bg-paper/15">
            <X className="size-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Dashboard({ data, refresh, onLogout }) {
  // Site kaydı (adlar, renkler, süzgeçler) her panel verisiyle güncellenir; site sayısı kuruluma göre değişir.
  setSites(data.sites || data.platforms);
  useSpotlight();
  const [target, navigate, targetParam] = useHashRoute(data.sites);
  const reduce = useReducedMotion();
  // Menü seçimi anında değişir. Eski sayfaya yeni sitenin veya aramanın parametresini vermeyiz.
  const [{ route, routeParam }, setPage] = useState({ route: target, routeParam: targetParam });
  const order = (id) => { const i = ROUTES.findIndex((r) => r.id === id); return i < 0 ? ROUTES.length : i; };
  const way = order(target) < order(route) ? -1 : 1; // Menüde sola gidilirse kamera geri uçar.

  useLayoutEffect(() => {
    const showPage = () => setPage({ route: target, routeParam: targetParam });
    if (reduce || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      settle();
      if (target !== route || targetParam !== routeParam) showPage();
      return;
    }
    if (target === route) {
      // Hızlıca geri dönüldüğünde yarım kalmış uçuşu bitir. Aynı sayfadaki filtreler geçiş başlatmaz.
      if (previousRoute.current === route && document.documentElement.dataset.gecis?.endsWith("cik")) settle();
      if (targetParam !== routeParam) showPage();
      return;
    }
    // Kamera kalkarken bölümü yüklemeye başla. Hataları sayfanın PageBoundary bileşeni gösterir.
    loaders[target]?.().catch(() => {});
    leave(way);
    const timer = setTimeout(showPage, LEAVE_MS);
    return () => clearTimeout(timer);
  }, [target, targetParam, route, routeParam, reduce]);

  // Öteki bölümlerin kodu, panel açıldıktan sonra boş anda sırayla gelir; ilk girişte beklenmez.
  useEffect(() => {
    if (conserveData()) return;
    let off = false;
    const timer = setTimeout(async () => { for (const load of Object.values(loaders)) { if (off || document.hidden || conserveData()) return; await load().catch(() => {}); } }, 1500);
    return () => { off = true; clearTimeout(timer); };
  }, []);

  const previousRoute = useRef(route);
  useLayoutEffect(() => {
    if (previousRoute.current !== route) enter(scrollToTop);
    else scrollToTop();
    if (previousRoute.current !== route && !document.querySelector("dialog[open]")) {
      document.getElementById("main")?.focus({ preventScroll: true });
    }
    previousRoute.current = route;
  }, [route, routeParam]);

  const [task, setTask] = useState(null);
  const [testOpen, setTestOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  // Ayrıntı penceresinin üzerinde ikinci bir diyalog açma.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (e.repeat || document.querySelector("dialog[open]:not(.palette)")) return;
        setPaletteOpen((open) => !open);
        return;
      }
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !document.querySelector("dialog[open]")) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  // Ödev durumu işaretleri sunucuya yazılana dek ekranda hemen görünür (iyimser güncelleme).
  const [marks, setMarks] = useState({});
  const [statusBusy, setStatusBusy] = useState(false);

  const active = data.armed && data.liveEnabled;
  const working = data.checking || Boolean(data.manualRequestedAt);

  // Sekme başlığı ve tarayıcı geçmişi hangi sayfada olunduğunu göstersin
  useEffect(() => {
    const previous = document.title;
    document.title = `${route === "baglan" ? "Yeniden bağlan" : ROUTES.find((r) => r.id === route)?.title || "Kontrol merkezi"} · Kadran`;
    return () => {
      document.title = previous;
    };
  }, [route]);

  // Ödevler + sınavlar (sınav duyuruları dahil) tek ajanda listesinde, kimliğe göre tekilleştirilmiş
  const tasks = useMemo(() => {
    const map = new Map();
    for (const t of [...(data.tasks || []), ...(data.exams || [])]) if (!map.has(t.id)) map.set(t.id, t);
    for (const [id, done] of Object.entries(marks)) {
      const t = map.get(id);
      if (!t) continue;
      const { done: _previous, ...rest } = t;
      map.set(id, done === null ? rest : { ...rest, done });
    }
    return [...map.values()];
  }, [data.tasks, data.exams, marks]);
  const now = useNow(tasks);
  const openTask = task && (tasks.find((t) => t.id === task.id) || task);
  // Yapılmamış en yakın teslim: sekme simgesinde canlı geri sayım
  const nextTask = useMemo(
    () => tasks.filter((t) => t.kind !== "grade" && t.done !== true && t.dueAt && t.dueAt >= now).sort((a, b) => a.dueAt - b.dueAt)[0],
    [tasks, now],
  );
  useLiveFavicon(nextTask, now);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5500);
    return () => clearTimeout(t);
  }, [toast]);
  const notify = (message, error = false) => setToast({ id: Date.now(), message, error });

  async function action(name, payload = {}, onSaved) {
    setBusy(true);
    try {
      const result = await post(`/api/${name}`, payload);
      onSaved?.(result);
      notify(
        name === "check" || name === "resume"
          ? "Kontrol başlatıldı. Sonuçlar bu ekranda kendiliğinden yenilenecek."
          : name === "pause"
            ? "Takip duraklatıldı."
            : name === "calendar"
              ? payload.action === "disable"
                ? "Takvim bağlantısı kapatıldı."
                : payload.action === "rotate"
                  ? "Yeni takvim bağlantısı hazır; eskisi artık çalışmaz."
                  : "Takvim bağlantısı hazır."
              : "Ayarların kaydedildi.",
      );
      await refresh();
    } catch (e) {
      notify(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function markTask(id, done) {
    setMarks((previous) => ({ ...previous, [id]: done }));
    setStatusBusy(id);
    try {
      // Takip turu sürerken bulut kaydı kilitlidir; kısa aralıklarla yeniden denenir.
      for (const [attempt, delay] of [0, 2500, 7500, 15000].entries()) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        try {
          await post("/api/assignment-status", { id, done });
          break;
        } catch (error) {
          if (error.code !== "busy" || attempt === 3) throw error;
        }
      }
      notify(done === true ? "Ödev yapıldı olarak işaretlendi." : done === false ? "Ödev yapılmadı olarak işaretlendi." : "İşaret kaldırıldı.");
      await refresh();
      return { ok: true };
    } catch (e) {
      const message = e.code ? e.message : "Ödev durumu kaydedilemedi. Bağlantını kontrol edip yeniden dene.";
      notify(message, true);
      return { ok: false, message };
    } finally {
      setMarks(({ [id]: _done, ...rest }) => rest);
      setStatusBusy(false);
    }
  }

  const SITE_MESSAGES = {
    save: "Site kaydedildi.",
    pause: "Site duraklatıldı; diğer siteler takip edilmeye devam eder.",
    resume: "Site yeniden takipte.",
    remove: "Site kaldırıldı.",
  };
  async function siteAction(name, payload, { throwOnError = false, retryBusy = false } = {}) {
    try {
      let result;
      const delays = retryBusy ? [0, 2500, 7500, 15000] : [0];
      for (const [attempt, delay] of delays.entries()) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        try {
          result = await post(`/api/sites/${name}`, payload);
          break;
        } catch (error) {
          if (error.code !== "busy" || attempt === delays.length - 1) throw error;
        }
      }
      const inspection = result?.inspection;
      notify(
        inspection
          ? inspection.ok ? "Site kaydedildi. Bağlantı doğrulandı."
            : inspection.code === "auth" ? "Site kaydedildi. Bağlanmak için giriş yap."
            : ["blocked", "network", "deadline", "maintenance"].includes(inspection.code)
              ? "Site kaydedildi. Takip açıkken tekrar denenecek." : "Site kaydedildi. Ayrıntıları site kartında görebilirsin."
          : name === "test"
          ? result.ok
            ? `Bağlantı testi başarılı: ${result.items} öğe okundu.`
            : "Bağlantı testi tamamlandı; sorunun ayrıntısı kartta."
          : SITE_MESSAGES[name],
        name === "test" && !result.ok,
      );
      await refresh();
      return result || { ok: true };
    } catch (e) {
      if (throwOnError) throw e;
      notify(e.message, true);
      return null;
    }
  }

  async function sendTest(choice) {
    const names = choice === "all" ? siteList().filter((s) => !s.paused).map((s) => s.id) : [choice];
    let sent = 0;
    for (const name of names) {
      try {
        await post(`/api/test-email?platform=${name}`);
        sent++;
      } catch {
        /* sayım aşağıda bildiriliyor */
      }
    }
    setTestOpen(false);
    notify(
      sent === names.length
        ? `${sent} deneme e-postası gönderildi. Gelen kutuna bakabilirsin.`
        : `${sent}/${names.length} e-posta gönderildi. Kalanları biraz sonra yeniden dene.`,
      sent !== names.length,
    );
    await refresh();
  }

  const update = useKadranUpdate(PREVIEW);
  const flow = route === "akis" || (route === "siteler" && routeParam.startsWith("haberler"));
  const common = { data, now, onOpen: setTask };
  return (
    <Shell
      route={route} routeParam={routeParam} target={target} targetParam={targetParam} way={way} tasks={tasks} now={now} onOpen={setTask} onMark={markTask} statusBusy={statusBusy}
      navigate={navigate}
      data={data}
      active={active}
      working={working}
      checkBusy={busy}
      onCheck={() => action("check")}
      onLogout={onLogout}
      onSearch={() => setPaletteOpen(true)}
      preview={PREVIEW}
    >
      <UpdateNotice update={update} settings={route === "ayarlar"} />
        <div className="sayfa" key={route}>
          <RouteContext.Provider value={route}>
            <PageBoundary>
              <Suspense fallback={<p role="status" className="py-8 text-sm text-ink-3">Bölüm yükleniyor…</p>}>
                {route === "bugun" && (
                  <TodayPage {...common} tasks={tasks} active={active} />
                )}
                {(route === "duyurular" || route === "teslimler") && (
                  <AnnouncementsPage deadlinesOnly={route==="teslimler"} {...common} tasks={tasks} routeParam={routeParam} navigate={navigate}
                    onRetake={(key, codes) => action("exam-selection", { key, codes })} retakeBusy={busy} />
                )}
                {route === "notlar" && <GradesPage {...common} />}
                {route === "dosyalar" && <FilesPage {...common} />}
                {flow && <FlowPage key={routeParam} data={data} now={now} source={routeParam.split("/")[1] || ""} />}
                {route === "siteler" && !flow && <SitesPage now={now} navigate={navigate} routeParam={routeParam} data={data} active={active} onSiteAction={siteAction} />}
                {route === "baglan" && (
                  <ReconnectPage key={routeParam} data={data} siteId={routeParam} onDone={() => refresh()} onBack={() => navigate("siteler")} onNext={() => navigate("siteler/bagla")} />
                )}
                {route === "bildirimler" && <ActivityPage {...common} onTestMail={() => setTestOpen(true)} />}
                {route === "ayarlar" && (
                  <SettingsPage
                    update={update}
                    data={data}
                    active={active}
                    working={working}
                    busy={busy}
                    onAction={action}
                    onTestMail={() => setTestOpen(true)}
                    onLogout={onLogout}
                  />
                )}
              </Suspense>
            </PageBoundary>
            {route === "baglan" && <footer className="@container mt-16 border-t border-rule pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[0.6875rem] tracking-[0.06em] text-ink-3 uppercase">
                <span>Kadran · İstanbul saati</span>
                <button className="hit-area uppercase hover:text-accent" onClick={() => scrollToTop(true)}>Başa dön ↑</button>
              </div>
            </footer>}
          </RouteContext.Provider>
        </div>

      {openTask && <TaskSheet task={openTask} onClose={() => setTask(null)} onStatus={markTask} statusBusy={statusBusy} now={now} />}
      {paletteOpen && (
        <CommandPalette
          sites={data.sites} materials={data.materials}
          tasks={tasks}
          now={now}
          active={active}
          working={working}
          onClose={closePalette}
          onNavigate={navigate}
          onOpenTask={setTask}
          onCheck={() => action("check")}
        />
      )}
      {testOpen && <TestMailSheet email={data.profile.email} onClose={() => setTestOpen(false)} onSend={sendTest} />}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </Shell>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [phase, setPhase] = useState("loading");
  const [error, setError] = useState("");
  const [logoutFailed, setLogoutFailed] = useState(false);
  const mounted = useRef(true);
  const sequence = useRef(0);
  const lastFetch = useRef(0);
  const resumeAt = useRef(0);
  const [failures, setFailures] = useState(0);
  const lastInput = useRef(Date.now());
  const opened = useRef(false); // Panel bu sekmede açıldı mı: biten oturum ile ilk giriş ayrılsın.

  const readDashboard = useCallback(async (signal) => {
    const requestId = ++sequence.current;
    lastFetch.current = Date.now();
    try {
      const result = await loadDashboard(signal);
      if (!validDashboard(result)) throw new Error("Panel verileri eksik geldi. Bağlantı yeniden denenecek.");
      if (mounted.current && requestId === sequence.current && !signal?.aborted) {
        rememberOpening("panel");
        resumeAt.current = 0;
        setFailures(0);
        setData(result);
        opened.current = true;
        setPhase("ready");
        setError("");
      }
    } catch (e) {
      if (signal?.aborted || e.name === "AbortError" || !mounted.current || requestId !== sequence.current) return;
      if (e.status === 401) rememberOpening("giris");
      if (e.code === "unauthorized" && e.status === 401) {
        resumeAt.current = 0;
        setFailures(0);
        setData(null);
        setLogoutFailed(false);
        setError(opened.current ? ERROR.unauthorized : "");
        opened.current = false;
        setPhase("login");
      } else {
        // Geçici bir bağlantı hatası oturumun kapandığı anlamına gelmez: giriş ekranı yalnızca sunucu
        // "oturum yok" dediğinde gösterilir, yoksa kullanıcı gereksiz yere yeni kod ister.
        discardPoster();
        const wait = Number(e.retryAfter);
        resumeAt.current = Number.isFinite(wait) && wait > 0 ? Date.now() + Math.min(86400000, wait * 1000) : 0;
        setFailures(n => Math.min(n + 1, 7));
        setError(e.message);
        setPhase((p) => (p === "ready" ? "ready" : "offline"));
      }
    }
  }, []);
  const refresh = useMemo(() => createDashboardRefresh(readDashboard), [readDashboard]);
  const refreshAfterWrite = useCallback(() => refresh(undefined, "write"), [refresh]);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    refresh(controller.signal);
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [refresh]);

  useEffect(() => {
    const ended = () => refresh(undefined, "session");
    window.addEventListener(SESSION_ENDED, ended);
    return () => window.removeEventListener(SESSION_ENDED, ended);
  }, [refresh]);

  // Son etkileşim zamanı: açık unutulan sekme Cloudflare isteği harcamasın diye yenileme seyreltilir.
  useEffect(() => {
    const touch = () => {
      lastInput.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"];
    events.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    return () => events.forEach((name) => window.removeEventListener(name, touch));
  }, []);

  // Tek zamanlayıcı hem ilk açılıştaki hem açık paneldeki kesintileri yönetir.
  // Çevrimdışıyken veya sekme gizliyken istek yapma. Yazma işlemlerini tekrarlama.
  useEffect(() => {
    if (phase !== "ready" && phase !== "offline") return;
    const checking = Boolean(data?.checking || data?.manualRequestedAt);
    const controller = new AbortController();
    let timer;
    const available = () => document.visibilityState === "visible" && navigator.onLine !== false;
    const schedule = () => {
      clearTimeout(timer);
      if (controller.signal.aborted || !available()) return;
      const delay = dashboardDelay(failures, checking, Date.now() - lastInput.current >= 300000);
      timer = setTimeout(poll, Math.max(delay, resumeAt.current - Date.now()));
    };
    const poll = async () => {
      clearTimeout(timer);
      if (available() && Date.now() >= resumeAt.current) await refresh(controller.signal);
      schedule();
    };
    const resume = () => {
      if (available() && (failures || Date.now() - lastFetch.current > 15000)) void poll();
      else schedule();
    };
    schedule();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", resume);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", resume);
    };
  }, [phase, failures, data?.checking, data?.manualRequestedAt, refresh]);

  async function logout() {
    setLogoutFailed(false);
    try {
      await post("/auth/logout");
      rememberOpening("giris");
      sequence.current++;
      opened.current = false;
      setData(null);
      setError("");
      setPhase("login");
    } catch {
      setLogoutFailed(true);
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      {phase === "loading" ? (
        <div className="grid min-h-dvh place-items-center" role="status" aria-label="Yükleniyor">
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
            className="flex flex-col items-center gap-4"
          >
            <BrandMark className="size-12" />
            <span className="font-display text-[0.9375rem] text-ink-3">Ajandan hazırlanıyor…</span>
          </motion.div>
        </div>
      ) : phase === "offline" ? (
        <div className="grid min-h-dvh place-items-center px-6" role="alert">
          <div className="flex max-w-sm flex-col items-center gap-4 text-center">
            <CloudOff className="size-8 text-warm" aria-hidden />
            <h1 className="font-display text-lg font-semibold">Panele şu anda ulaşılamıyor</h1>
            <p className="text-sm leading-relaxed text-ink-2">
              Bağlantıyı otomatik olarak yeniden deneyeceğiz. Oturumun açıksa panel kendiliğinden açılacak.
            </p>
            <button
              onClick={() => refresh()}
              className="rounded-xl border border-rule-strong px-4 py-2 text-sm font-semibold hover:bg-wash"
            >
              Yeniden dene
            </button>
          </div>
        </div>
      ) : phase === "login" ? (
        <LoginPage onLogin={refreshAfterWrite} initialError={error} preview={PREVIEW} />
      ) : (
        <>
          <Dashboard data={data} refresh={refreshAfterWrite} onLogout={logout} />
          {(error || logoutFailed) && (
            <div
              role="alert"
              className="fixed inset-x-4 top-20 z-50 mx-auto flex max-w-lg items-center gap-3 rounded-2xl bg-warm-soft px-4 py-3 text-sm text-warm shadow-float"
            >
              <CloudOff className="size-4 shrink-0" />
              <span className="flex-1">{logoutFailed
                ? "Çıkış tamamlanamadı. Bağlantıyı kontrol edip yeniden dene."
                : "Bağlantı geçici olarak kesildi. Son alınan veriler gösteriliyor."}</span>
              <button onClick={logoutFailed ? logout : () => refresh()} className="font-semibold underline-offset-4 hover:underline">
                Yeniden dene
              </button>
            </div>
          )}
        </>
      )}
    </MotionConfig>
  );
}
