import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleDashed,
  ClipboardCopy,
  FileText,
  Globe,
  KeyRound,
  Minus,
  Newspaper,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Rss,
  ScanSearch,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button, Card, Chip, Empty, PlatformDot, SearchField, Segmented, Sheet } from "../components/ui/primitives.jsx";
import { AnnouncementLinks, AnnouncementTitle } from "../components/announcement-links.jsx";
import { ClassroomConnect } from "../components/classroom-connect.jsx";
import { RefreshSessionCommand, useCopy } from "../components/refresh-session-command.jsx";
import { clean, relative } from "../lib/format.js";
import { FEATURE_KEYS, FEATURE_NAMES, platformHealth, siteTestFailure } from "../lib/meta.js";
import { buildAdaptationPrompt } from "../lib/prompt.js";
import { cn } from "../lib/utils.js";
import { PageHeader } from "./page-header.jsx";
import { isWebSource, SiteUpdates } from "./updates.jsx";

/*
  Takip edilen siteler. Burada gösterilen her şey panel projeksiyonundan gelir: gizli alan
  (token, çerez, e-posta) yoktur. Yetenekler sunucudaki `capabilities` ile aynı kaynaktan okunur;
  arayüz bir sitenin ne yapabildiğini kendisi tahmin etmez (yalnızca form önizlemesinde kaba bir
  ipucu verir ve kayıttan sonra sunucunun dediği gösterilir).
*/

const LEVEL = {
  full: { label: "Tam", tone: "cool", icon: Check },
  partial: { label: "Kısmi", tone: "warm", icon: CircleDashed },
  none: { label: "Yok", tone: "idle", icon: Minus },
};

const TYPE_LABEL = { moodle: "Moodle", webpages: "Web sayfası", classroom: "Google Classroom" };

const TEST_LABEL = { ...FEATURE_NAMES, news: "Haber" };
const TRACKING_OPTIONS = [
  ["auto", "Otomatik", ScanSearch, "Okul siteleri tanınır. Diğer sitelerde RSS, Atom, başlıklar veya sayfa metni izlenir."],
  ["news", "Haberler", Newspaper, "RSS, Atom veya haber başlıkları aranır. Başlıklar ayrı okunamazsa sayfa metni izlenir."],
  ["page", "Sayfa", FileText, "Sayfadaki metin ve tablolar izlenir. Haber başlıkları ayrı kayıtlara bölünmez."],
];

function hostname(value) {
  const address = value.trim();
  try {
    return new URL(/^https?:\/\//i.test(address) ? address : "https://" + address.replace(/^\/\//, "")).hostname;
  } catch {
    return "";
  }
}

const TEST_MESSAGES = {
  classroom_setup: ["Classroom bağlantısı kurulmalı", "Apps Script ile bir defa bağlan. Okul hesabı izin verirse ödevler, materyaller ve duyurular düzenli aktarılır."],
  classroom_waiting: ["İlk Classroom aktarımı bekleniyor", "Apps Script projesinde startUniTakip işlevini çalıştır."],
  classroom_sync: ["Classroom aktarımı gecikti", "Apps Script projesinde syncUniTakip işlevini çalıştır veya yürütme geçmişine bak."],
  classroom_policy: ["Classroom erişim izni gerekiyor", "Google Cloud projesinde Classroom API’yi ve okul hesabının uygulamaya izin verdiğini kontrol et."],
  network: [
    "Siteye ulaşılamadı",
    "Adres yanlış olabilir, site geçici olarak kapalı olabilir ya da yalnızca okul ağından açılıyor olabilir. Bulut kontrolü okul ağının dışından yapılır.",
  ],
  auth: [
    "Giriş gerekiyor",
    "Oturum yok veya süresi dolmuş. Site şifrenle panelden ya da bilgisayarındaki tarayıcıdan yeniden bağlanabilirsin.",
  ],
  site: [
    "Sayfa yapısı tanınmadı",
    "Sayfa okundu ama seçili bağlantı türü içeriği anlayamadı. Bu site için uyarlama gerekebilir.",
  ],
  maintenance: ["Site bakımda", "Site bakım sayfası gösteriyor. Biraz sonra yeniden test et."],
  size: ["Sayfa çok büyük", "Sayfa 8 MB sınırını aşıyor. Daha dar bir sayfa adresi seç."],
  deadline: ["Süre doldu", "Site zamanında yanıt vermedi. Biraz sonra yeniden dene."],
  unsafe: [
    "Başka bir alan adına yönlendiriyor",
    "Siteyi tarayıcında aç. Adres değişiyorsa açılan son HTTPS adresini ekle. Merkezi giriş gerekiyorsa okul hesabınla bağlan.",
  ],
  config: ["Kurulum eksik", "Site tanımı eksik veya geçersiz. Adresi, bağlantı türünü ve izlenecek sayfaları kontrol et."],
  partial: ["Kısmen okundu", "Bazı bölümler okunamadı; okunabilenler aşağıda."],
  gate: [
    "Site anket veya onay ekranı gösteriyor",
    "Site bütün sayfalarında aynı ekranı (zorunlu anket, sözleşme onayı vb.) gösteriyor. Siteye kendi tarayıcından girip formu tamamla; takip kendiliğinden devam eder.",
  ],
  quota: [
    "Çok fazla sayfa izleniyor",
    "Cloudflare ücretsiz planda tek çalışmada en fazla 50 dış istek yapılabilir. Bu site tek başına bu payı aşıyor; izlenen sayfa sayısını azalt (en fazla 40) ya da siteyi ikiye böl.",
  ],
};

/** Hata kodu yerine giriş adımı gösterilecek durumlar. */
const needsLogin = (site) => site.error === "auth" || site.login === "missing" || siteTestFailure(site) === "auth";

/* ------------------------------------------------------------------ Yetenek matrisi */
function CapabilityGrid({ capabilities, wants = [] }) {
  const keys = [...FEATURE_KEYS, "pageChanges"];
  return (
    <div>
    <p className="mb-2 text-xs leading-relaxed text-ink-3">Destek düzeyi, içerik takibi ve bildirim kapsamını gösterir. Dosyaların nereden açıldığı ve teslim durumu aşağıda ayrıca belirtilir.</p>
    <ul className="@container grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-rule bg-rule sm:grid-cols-3" aria-label="Desteklenen özellikler">
      {keys.map((key) => {
        const cap = capabilities?.[key] || { level: "none", note: "" };
        const level = LEVEL[cap.level] || LEVEL.none;
        const Icon = level.icon;
        const wanted = wants.includes(key);
        return (
          <li key={key} className="flex min-w-0 flex-col gap-1.5 bg-card px-3 py-3 wrap-anywhere">
            <span className="flex flex-wrap items-center justify-between gap-2 @max-[30rem]:flex-col @max-[30rem]:items-start">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                {FEATURE_NAMES[key]}
                {wanted && (
                  <span className="size-1.5 rounded-full bg-accent" title="Takip etmek istediğin özellik" aria-label="istenen" />
                )}
              </span>
              <Chip tone={level.tone}>
                <Icon className="size-3" aria-hidden />
                {level.label}
              </Chip>
            </span>
            {cap.note && <span className="text-xs leading-snug text-ink-3">{cap.note}</span>}
          </li>
        );
      })}
    </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ Claude / Codex ile uyarlama */
function AdaptationPanel({ site, code, unsupported, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const [copied, copy] = useCopy();
  const ref = useRef(null);
  const prompt = useMemo(() => {
    // İstek belirtilmişse yalnızca istenip desteklenmeyenler; belirtilmemişse desteklenmeyen her şey.
    const wants = site.wants?.length ? site.wants : unsupported;
    const missing = unsupported.filter((key) => wants.includes(key));
    return buildAdaptationPrompt({ name: site.name, url: site.url, type: site.type }, { wants, code, unsupported: missing });
  }, [site.name, site.url, site.type, site.wants, code, unsupported]);
  return (
    <div className="rounded-2xl border border-dashed border-rule-strong">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left hover:bg-wash/60"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
          <Sparkles className="size-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Claude / Codex ile uyarlama</span>
          <span className="block text-xs text-ink-3">Bu site için adaptörü kendi bilgisayarında geliştirmek üzere hazır prompt</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-ink-3 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-3 px-4 pb-4">
              <ol className="space-y-1.5 text-sm leading-relaxed text-ink-2">
                <li>
                  <span className="mr-2 font-display text-ink-3">01</span>Projeyi bilgisayarında Claude Code veya Codex ile aç.
                </li>
                <li>
                  <span className="mr-2 font-display text-ink-3">02</span>Aşağıdaki promptu yapıştır; adaptörü geliştirip testleri çalıştırsın.
                </li>
                <li>
                  <span className="mr-2 font-display text-ink-3">03</span>Sonucu kendin kontrol et ve kendi Cloudflare hesabına dağıt.
                </li>
              </ol>
              <textarea
                ref={ref}
                readOnly
                value={prompt}
                rows={9}
                aria-label="Uyarlama promptu"
                className="block w-full resize-y rounded-2xl border border-rule bg-paper px-3 py-2.5 font-mono text-xs leading-relaxed text-ink-2"
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" icon={copied === "ok" ? Check : ClipboardCopy} onClick={() => copy(prompt, ref.current)}>
                  {copied === "ok" ? "Kopyalandı" : "Promptu kopyala"}
                </Button>
                <span className="text-xs leading-snug text-ink-3" role="status">
                  {copied === "fail"
                    ? "Kopyalanamadı; metni seçip elle kopyala."
                    : "Şifre, token, çerez, e-posta ve sorgu parametreleri prompta eklenmez."}
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ Son test sonucu */
function TestResult({ test, historical = false, initialized = false }) {
  if (!test) return null;
  const message = test.code ? TEST_MESSAGES[test.code] : null;
  const counts = Object.entries(test.counts || {}).filter(([, n]) => n > 0);
  return (
    <div className="rounded-2xl bg-wash/70 px-4 py-3.5" aria-live="polite">
      {historical && <p className="mb-2 text-xs text-ink-3">Önceki bağlantı testi · Güncel takip durumu yukarıda.</p>}
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Chip tone={historical ? "idle" : test.ok ? "cool" : test.code === "partial" ? "warm" : "hot"} dot>
          {test.ok ? "Test başarılı" : message ? message[0] : "Test başarısız"}
        </Chip>
        <span className="text-xs text-ink-3">{relative(test.at)}</span>
        {test.items > 0 && <span className="text-xs text-ink-3">· {test.items} öğe okundu</span>}
      </p>
      {message && !test.ok && !historical && <p className="mt-2 text-sm leading-relaxed text-ink-2">{message[1]}</p>}
      {counts.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {counts.map(([key, n]) => (
            <Chip key={key} tone="calm">
              {TEST_LABEL[key] || key} · {n}
            </Chip>
          ))}
        </p>
      )}
      {test.preview?.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-ink-3 uppercase">Bulunan içerikten örnekler</p>
          <ul className="divide-y divide-rule/60 rounded-2xl border border-rule bg-card">
            {test.preview.map((item, i) => (
              <li key={i} className="flex items-baseline gap-3 px-3 py-2">
                <span className="w-16 shrink-0 text-xs text-ink-3">{TEST_LABEL[item.kind] || "Öğe"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm wrap-anywhere">{clean(item.title) || "Başlıksız"}</span>
                  {item.course && <span className="block text-xs wrap-anywhere text-ink-3">{clean(item.course)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {test.ok && test.counts?.pageChanges > 0 && !test.counts?.announcements && !test.counts?.news && (
        <p className="mt-2 text-sm text-ink-3">Sayfa metni izleniyor. Değişiklikler sayfa bazında bildirilir.</p>
      )}
      {test.ok && test.items > 0 && !initialized && (
        <p className="mt-2 text-sm text-ink-3">İlk tarama mevcut içeriği kaydeder. Bildirimler sonraki değişikliklerle başlar.</p>
      )}
      {test.ok && !test.items && (
        <p className="mt-2 text-sm text-ink-3">Bağlantı kuruldu ama okunabilen bir öğe bulunmadı. Sayfa giriş gerektiriyor ya da içerik JavaScript ile yükleniyor olabilir.</p>
      )}
    </div>
  );
}

const needsReconnect = site => !site.paused && site.type !== "classroom" && needsLogin(site);

/* ------------------------------------------------------------------ Site kartı */
function SiteCard({ site, active, busy, highlight, navigate, onTest, onEdit, onTogglePause, onRemove, projectDirectory }) {
  const failedTest = siteTestFailure(site);
  const health = platformHealth({ ...site, error: site.error || failedTest, initialized: Boolean(site.lastSuccess) }, active);
  const unsupported = useMemo(
    () => FEATURE_KEYS.filter((key) => site.capabilities?.[key]?.level === "none"),
    [site.capabilities],
  );
  const wantedMissing = (site.wants || []).filter((key) => unsupported.includes(key));
  const code = site.error || failedTest || (needsReconnect(site) ? "auth" : null);
  const login = needsLogin(site);
  const classroom = site.type === "classroom";
  const problem = Boolean(code && !login) || wantedMissing.length > 0;
  const [showAdapt, setShowAdapt] = useState(false);
  const adaptable = !classroom && (problem || showAdapt);

  const reconnect = needsReconnect(site);
  const web = isWebSource(site);
  const news = site.updates?.some(item => item.kind === "news") || site.lastTest?.counts?.news;
  const testVisible = highlight || failedTest;
  const announcements = site.announcements || [];
  return (
    <Card as="article" className={cn("p-4 sm:p-5", reconnect && "xl:col-span-2 xl:grid xl:grid-cols-2 xl:items-start xl:gap-6", site.paused && "opacity-80", highlight && "border-accent/50")} aria-labelledby={`site-${site.id}`}>
      <div className="min-w-0">
        <header className="flex flex-wrap items-start gap-x-4 gap-y-3">
          <PlatformDot platform={site.id} className="mt-2.5 size-2.5" />
          <div className="min-w-0 flex-1">
            <h2 id={`site-${site.id}`} className="scroll-mt-28 font-display text-lg leading-snug font-semibold wrap-anywhere text-balance">
              {site.name}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
              {site.url ? (
                <a
                  href={site.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-w-0 items-center gap-1 font-medium wrap-anywhere text-ink-2 underline-offset-4 hover:underline"
                >
                  {site.hostname}
                  <ArrowUpRight className="size-3" aria-hidden />
                </a>
              ) : (
                <span>Adres yok</span>
              )}
              <span aria-hidden>·</span>
              <span>{web ? (news || site.trackingMode === "news" ? "Haber takibi" : "Sayfa takibi") : TYPE_LABEL[site.type] || site.type}</span>
              {site.preset && (
                <>
                  <span aria-hidden>·</span>
                  <span>Hazır şablon</span>
                </>
              )}
              {site.origin !== "panel" && (
                <>
                  <span aria-hidden>·</span>
                  <span title="Bu site bilgisayarındaki yapılandırmadan aktarıldı">Yerel yapılandırma</span>
                </>
              )}
            </p>
          </div>
          {/* Dar ekranda durum etiketi uzun site adlarını sıkıştırmasın diye alt satıra iner */}
          <div className="order-last w-full pl-[1.625rem] sm:order-none sm:w-auto sm:pl-0">
            <Chip tone={health.tone} dot size="md">
              {health.label}
            </Chip>
          </div>
        </header>

        <p className="mt-3 text-xs text-ink-3">
          {site.lastSuccess ? `Son başarılı kontrol ${relative(site.lastSuccess)}` : "Henüz takip kontrolünden geçmedi"}
          {site.items ? ` · ${site.items} kayıt` : ""}
          {site.retryReason === "session" ? " · Site giriş istedi. Oturum otomatik olarak tekrar kontrol edilecek."
            : site.retryReason === "structure" ? " · İçerik yeniden okunacak. Son kayıtlar korunuyor."
            : site.retrying ? " · Geçici bağlantı sorunu. Son kayıtlar korunuyor." : site.partialCount ? ` · ${site.partialCount} bölüm okunamadı` : ""}
          {site.type === "webpages" && site.pagesCount ? ` · ${site.pagesCount} sayfa izleniyor` : ""}
        </p>

        {web ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-wash/70 px-3 py-2">
            <Rss className="size-4 shrink-0 text-accent" aria-hidden />
            <p className="min-w-0 flex-1 text-sm text-ink-2">
              {site.updates?.length
                ? `${site.updates.length} kayıt`
                : "İlk başarılı taramadan sonra kayıtlar burada görünür."}
              {site.updatesMail === false && <span className="block text-xs text-ink-3">Haber ve değişiklik e-postaları kapalı</span>}
            </p>
            {site.updates?.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => navigate("siteler/haberler/" + encodeURIComponent(site.id))}>Haberleri aç</Button>
            )}
          </div>
        ) : (
          <details className="mt-3">
            <summary className="cursor-pointer py-2 text-sm font-medium text-ink-2">
              Takip kapsamı
              <span className="ml-2 text-xs font-normal text-ink-3">
                {Object.keys(FEATURE_NAMES).filter(key => ["full", "partial"].includes(site.capabilities?.[key]?.level))
                  .map(key => FEATURE_NAMES[key]).join(" · ")}
              </span>
            </summary>
            <CapabilityGrid capabilities={site.capabilities} wants={site.wants} />
          </details>
        )}

        {site.preset === "bartin-ubys" && site.id === "ubys" && !login && !site.paused && (
          <details className="mt-4 rounded-2xl border border-rule px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold">e-Devlet ile bağlan · Mac / Windows</summary>
            <RefreshSessionCommand site={site} projectDirectory={projectDirectory} />
          </details>
        )}

        {classroom && (site.login !== "ok" || code === "classroom_policy" || site.classroomSyncAt) && (
          <div className="mt-4 rounded-2xl border border-rule px-4 py-3">
            <ClassroomConnect site={site} />
          </div>
        )}

        {announcements.length > 0 && (
          <details className="mt-4 rounded-2xl border border-rule px-4 py-3">
            <summary className="cursor-pointer text-sm font-semibold">Duyurular ({announcements.length})</summary>
            <ul className="mt-2 divide-y divide-rule/60">
              {announcements.map(({ id, title, date, url, course, files = [], links = [] }) => (
                <li key={id} className="py-2 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words"><AnnouncementTitle title={title} url={url} files={files} links={links} /></span>
                    {date && <span className="shrink-0 text-xs text-ink-3">{date}</span>}
                  </div>
                  {course && <p className="mt-0.5 text-xs wrap-anywhere text-ink-3">{clean(course)}</p>}
                  <AnnouncementLinks url={url} files={files} links={links} />
                </li>
              ))}
            </ul>
          </details>
        )}

        {busy === "test" && <p className="mt-4 text-sm text-ink-3" role="status">Bağlantı kontrol ediliyor…</p>}
        {site.lastTest && busy !== "test" && (
          <details key={site.lastTest.at} className="mt-2" open={Boolean(testVisible)}>
            <summary className="cursor-pointer py-2 text-sm font-medium text-ink-2">Son bağlantı testi</summary>
            <TestResult test={site.lastTest} initialized={Boolean(site.lastSuccess)} historical={Boolean(site.lastTest?.at && site.lastSuccess > site.lastTest.at)} />
          </details>
        )}

        {adaptable && (
          <div className="mt-4">
            <AdaptationPanel site={site} code={code === "auth" ? null : code} unsupported={unsupported} defaultOpen={showAdapt} />
          </div>
        )}

        <footer className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-rule pt-3 pointer-coarse:[&_button]:min-h-11">
          <Button size="sm" icon={RefreshCw} busy={busy === "test"} disabled={Boolean(busy)} onClick={() => onTest(site)}>
            Bağlantıyı test et
          </Button>
          <Button variant="outline" size="sm" icon={Pencil} disabled={Boolean(busy)} onClick={() => onEdit(site)}>
            Düzenle
          </Button>
          <Button
            variant="ghost"
            size="sm"
            icon={site.paused ? Play : Pause}
            busy={busy === "pause"}
            disabled={Boolean(busy)}
            onClick={() => onTogglePause(site)}
          >
            {site.paused ? "Sürdür" : "Duraklat"}
          </Button>
          {!classroom && !adaptable && (
            <Button variant="ghost" size="icon-sm" className="pointer-coarse:min-w-11" icon={Sparkles} aria-label="Uyarlama promptu" title="Uyarlama promptu" onClick={() => setShowAdapt(true)} />
          )}
          <Button variant="danger" size="icon-sm" icon={Trash2} aria-label="Kaldır" title="Kaldır" disabled={Boolean(busy)} onClick={() => onRemove(site)} className="ml-auto pointer-coarse:min-w-11" />
        </footer>
      </div>
      {(code || wantedMissing.length > 0) && (
        <div className={cn("mt-4 min-w-0 space-y-3", reconnect && "xl:mt-0")}>
          {code && !site.paused && (
            <div className={cn("rounded-2xl px-4 py-3.5", login ? "bg-hot-soft/60" : "bg-warm-soft/60")} role="note">
              <p className={cn("flex items-center gap-2 text-sm font-semibold", login ? "text-hot" : "text-warm")}>
                {login ? <KeyRound className="size-4" aria-hidden /> : <TriangleAlert className="size-4" aria-hidden />}
                {(TEST_MESSAGES[code] || ["Kontrol gerekli"])[0]}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">
                {(TEST_MESSAGES[code] || [null, "Son kontrolde bir sorun oluştu. Bağlantıyı test ederek ayrıntıyı görebilirsin."])[1]}
              </p>
              {login && !classroom && (
                <>
                  <div className="mt-3">
                    <Button size="sm" icon={KeyRound} onClick={() => { window.location.hash = `/baglan/${encodeURIComponent(site.id)}`; }}>
                      Panelden yeniden bağlan
                    </Button>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-ink-2">
                    {site.preset === "bartin-ubys"
                      ? "e-Devlet ile giriş için bilgisayarını seç. Girişi kendi tarayıcında tamamla."
                      : "Panelden giriş olmazsa bu komutu terminalde çalıştır. Girişi sen tamamlarsın. Aktarımdan önce onayın istenir."}
                  </p>
                  <RefreshSessionCommand site={site} projectDirectory={projectDirectory} />
                </>
              )}
            </div>
          )}
          {wantedMissing.length > 0 && (
            <p className="flex items-start gap-2 rounded-2xl bg-wash/70 px-4 py-3 text-sm leading-relaxed text-ink-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warm" aria-hidden />
              <span>
                İstediğin <strong className="font-semibold text-ink">{wantedMissing.map((key) => FEATURE_NAMES[key]).join(", ")}</strong> bu
                bağlantıyla ayrı kayıt olarak okunamıyor. Sayfadaki değişiklikler yine bildirilir, ancak{" "}
                {wantedMissing.map((key) => FEATURE_NAMES[key].toLocaleLowerCase("tr")).join(" veya ")} olarak ayrıştırılmaz.
              </span>
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ Ekle / düzenle */
// Kaydetmeden önceki kaba ipucu; kayıttan sonra sunucunun yetenek matrisi gösterilir.
function roughCapabilities(type) {
  const L = (level, note) => ({ level, note });
  if (type === "moodle")
    return {
      announcements: L("full", "Moodle web servisi"),
      files: L("full", "Ders dosyaları"),
      assignments: L("full", "Ödevler ve teslim tarihleri"),
      exams: L("full", "Quiz ve takvim"),
      grades: L("full", "Not defteri"),
      pageChanges: L("none", "Gerekmez"),
    };
  return {
    announcements: L("none", "Yalnızca sayfa değişimi"),
    files: L("partial", "Sayfadaki dosya bağlantıları"),
    assignments: L("none", "Tanınmaz"),
    exams: L("none", "Tanınmaz"),
    grades: L("none", "Tanınmaz"),
    pageChanges: L("full", "Metin ve tablo değişimi"),
  };
}

function Field({ label, hint, children, htmlFor }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-3 uppercase">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-xs leading-relaxed text-ink-3">{hint}</p>}
    </div>
  );
}

const inputClass =
  "block w-full rounded-2xl border border-rule-strong bg-paper px-3.5 py-2.5 text-base text-ink placeholder:text-ink-3/70 disabled:bg-wash disabled:text-ink-3";

function SiteSheet({ site, presets, onClose, onSave }) {
  const editing = Boolean(site);
  const locked = editing && site.origin !== "panel";
  const pagesLocked = locked || (editing && site.localPages);
  const available = presets.filter((p) => !p.added);
  const [preset, setPreset] = useState(site?.preset || null);
  const [name, setName] = useState(site?.name || "");
  const initialURL = site?.editURL || site?.url || "";
  const [url, setUrl] = useState(initialURL);
  const addressChanged = editing && url.trim() !== initialURL;
  const initialType = site?.type === "classroom" ? "webpages" : site?.type || "";
  const [type, setType] = useState(initialType);
  const [mode, setMode] = useState(site?.trackingMode || "auto");
  const [updatesMail, setUpdatesMail] = useState(site?.updatesMail !== false);
  const host = hostname(url);
  const matchedPreset = host && presets.find(item => item.url && hostname(item.url) === host);
  const knownHost = matchedPreset || host === "btbs.bartin.edu.tr" || host === "fen.bartin.edu.tr";
  const connected = editing && !addressChanged && site.login && site.login !== "not_needed";
  const canChooseMode = !pagesLocked && !connected && !knownHost && (!preset || addressChanged) && type !== "moodle";
  const trackingMode = canChooseMode ? mode : "auto";
  const academic = trackingMode === "auto";
  const initialPages = (site?.pages || []).join("\n");
  const [editedPages, setEditedPages] = useState(null);
  const pages = editedPages ?? (addressChanged ? "" : initialPages);
  const [wants, setWants] = useState(site?.wants || []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useRef(null);
  // Hata formun sonunda; uzun formda görünür alana kaydırılır (ekran okuyucu role="alert" ile duyurur).
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [error]);

  const choosePreset = (p) => {
    if (!p) {
      setPreset(null);
      setType("");
      setName("");
      setUrl("");
      setEditedPages(null);
      return;
    }
    setPreset(p.id);
    setName(p.name);
    setUrl(p.url);
    setType(p.type);
    setEditedPages(null);
  };
  const preview = editing && type === site.type ? site.capabilities : roughCapabilities(type);
  const missing = wants.filter((key) => preview[key]?.level === "none");

  async function submit(e) {
    e.preventDefault();
    setError("");
    if (busy) return;
    if (!url.trim()) {
      setError("Eklemek istediğin sitenin adresini yaz.");
      return;
    }
    setBusy(true);
    try {
      await onSave({
        ...(editing ? { id: site.id } : {}),
        ...(preset && !editing ? { preset } : {}),
        name: name.trim(),
        ...(!editing || addressChanged ? { base_url: url.trim() } : {}),
        ...(type && (!addressChanged || type !== initialType) ? { type } : {}),
        ...(type !== "moodle" && !pagesLocked && (!editing || editedPages !== null)
          ? { pages: pages.split(/\s*\n\s*/).map((v) => v.trim()).filter(Boolean) }
          : {}),
        ...(canChooseMode ? { trackingMode, updatesMail } : {}),
        wants: academic ? wants : [],
      });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Sheet
      title={editing ? `${site.name} sitesini düzenle` : "Yeni site ekle"}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Vazgeç
          </Button>
          <Button type="submit" form="site-form" icon={Check} busy={busy}>
            {editing ? "Kaydet" : "Ekle"}
          </Button>
        </>
      }
    >
      <form id="site-form" onSubmit={submit} onChange={() => error && setError("")} className="space-y-6" noValidate>
        <Field
          label="Site adresi"
          htmlFor="site-url"
          hint={
            locked
              ? "Bu site bilgisayarındaki yapılandırmadan geliyor; adres ve tür orada değiştirilir."
              : "Ders sitesi, haber sayfası veya RSS / Atom bağlantısını yapıştır."
          }
        >
          <input
            id="site-url"
            type="url"
            inputMode="url"
            className={inputClass}
            value={url}
            disabled={locked || Boolean(preset && !editing)}
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="https://ornek.com/haberler"
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>

        {knownHost && !locked && (!editing || addressChanged) && !type && (
          <div role="status" className="flex items-center gap-2 rounded-xl bg-cool-soft px-3 py-2.5 text-sm font-medium text-cool">
            <Check className="size-4 shrink-0" aria-hidden />
            {matchedPreset ? `${matchedPreset.name} için hazır bağlantı kullanılacak.` : "Akademik duyurular ve sınav programları izlenecek."}
          </div>
        )}
        {canChooseMode && (
          <fieldset>
            <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">Takip biçimi</legend>
            <div className="grid grid-cols-3 gap-2">
              {TRACKING_OPTIONS.map(([id, label, Icon]) => (
                <label key={id} className={cn(
                  "flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-1 py-3 text-xs font-medium transition-colors sm:text-sm",
                  "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent has-[:focus-visible]:ring-offset-2",
                  mode === id ? "border-accent bg-accent-soft text-accent" : "border-rule bg-card text-ink-2 hover:bg-wash",
                )}>
                  <input type="radio" className="sr-only" name="trackingMode" value={id} checked={mode === id}
                    onChange={() => setMode(id)} aria-describedby="tracking-hint" />
                  <Icon className="size-5" strokeWidth={1.75} aria-hidden />
                  {label}
                </label>
              ))}
            </div>
            <p id="tracking-hint" className="mt-2 text-sm leading-relaxed text-ink-2">
              {TRACKING_OPTIONS.find(([id]) => id === trackingMode)?.[3]}
            </p>
            <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 border-t border-rule pt-3 text-sm font-medium">
              <input type="checkbox" name="updatesMail" checked={updatesMail} disabled={busy}
                aria-describedby="updates-mail-hint" onChange={event => setUpdatesMail(event.target.checked)}
                className="size-5 shrink-0 cursor-pointer accent-accent" />
              Haber ve sayfa değişikliklerini e-postayla bildir
            </label>
            <p id="updates-mail-hint" aria-live="polite" className="mt-1 pl-8 text-xs leading-relaxed text-ink-3">
              {updatesMail
                ? "İlk tarama sessizdir. Sonraki değişiklikler için e-posta alırsın."
                : "Bu sitenin yeni haberleri ve sayfa değişiklikleri yalnızca Haberler bölümünde görünür. Sıradaki e-postalar yine gelebilir. Akademik ve diğer bildirimler etkilenmez."}
            </p>
          </fieldset>
        )}

        <details open={editing || undefined} className="rounded-2xl border border-rule px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">İsteğe bağlı ayarlar</summary>
          <div className="mt-4 space-y-6">
            {!editing && available.length > 0 && (
              <fieldset>
                <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">Hazır seçenekler · isteğe bağlı</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[null, ...available].map((p) => {
                    const selected = (p?.id || null) === preset;
                    return (
                      <label
                        key={p?.id || "custom"}
                        className={cn(
                          "flex cursor-pointer flex-col gap-0.5 rounded-2xl border px-4 py-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                          selected ? "border-ink bg-card shadow-[0_0_0_3px_var(--accent-soft)]" : "border-rule hover:border-ink-3",
                        )}
                      >
                        <input type="radio" name="preset" checked={selected} onChange={() => choosePreset(p)} className="sr-only" />
                        <span className="text-sm font-semibold">{p ? p.name : "Kendi sitem"}</span>
                        <span className="text-xs leading-snug text-ink-3">
                          {p ? p.description : "Ders sitesi, haber sitesi veya herkese açık bir sayfa."}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}

            <Field label="Site adı" htmlFor="site-name">
              <input
                id="site-name"
                className={inputClass}
                value={name}
                maxLength={60}
                autoComplete="off"
                placeholder="Boş kalırsa site adresi kullanılır"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>

            {academic && <fieldset disabled={locked || Boolean(preset && !editing)}>
              <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">Bağlantı türü</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  ...(!editing ? [["", "Otomatik", "Kadran bilinen siteler için hazır şablonu kullanır."]]: []),
                  ["moodle", "Moodle", "Moodle tabanlı ders siteleri. Duyuru, dosya, ödev, sınav ve not yapısal okunur. Bilgisayarında bir kez giriş (token) gerekir."],
                  ["webpages", "Genel web sayfası", "Sayfanın metni, tabloları ve dosya bağlantıları. Değişimi görür; not veya ödevin anlamını bilmez."],
                ].map(([id, label, text]) => (
                  <label
                    key={id}
                    className={cn(
                      "flex cursor-pointer flex-col gap-0.5 rounded-2xl border px-4 py-3 transition-colors",
                      type === id ? "border-ink bg-card shadow-[0_0_0_3px_var(--accent-soft)]" : "border-rule hover:border-ink-3",
                      "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                    )}
                  >
                    <input type="radio" name="type" value={id} checked={type === id} onChange={() => setType(id)} className="sr-only" />
                    <span className="text-sm font-semibold">{label}</span>
                    <span className="text-xs leading-snug text-ink-3">{text}</span>
                  </label>
                ))}
              </div>
            </fieldset>}

            {type !== "moodle" && (
              <Field
                label="İzlenecek sayfalar"
                htmlFor="site-pages"
                hint={
                  pagesLocked
                    ? "Sayfa listesi bilgisayarındaki yapılandırmadan geliyor; orada düzenlenir."
                    : "Aynı siteden en fazla 10 adres ekleyebilirsin. Her satıra tam adres veya /duyurular gibi bir yol yaz. Boş bırakırsan site varsayılanları kullanılır."
                }
              >
                {pagesLocked ? (
                  <p className="rounded-2xl bg-wash px-3.5 py-2.5 text-sm text-ink-3">{site?.pagesCount || 0} sayfa yerel yapılandırmada tanımlı.</p>
                ) : (
                  <textarea
                    id="site-pages"
                    rows={3}
                    className={cn(inputClass, "font-mono text-xs leading-relaxed")}
                    value={pages}
                    spellCheck={false}
                    placeholder={"https://obs.ornek-universite.edu.tr/duyurular\nhttps://obs.ornek-universite.edu.tr/takvim"}
                    onChange={(e) => setEditedPages(e.target.value)}
                  />
                )}
              </Field>
            )}

            {academic && <fieldset>
              <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">Akademik içerik tercihleri</legend>
              <div className="flex flex-wrap gap-2">
                {FEATURE_KEYS.map((key) => {
                  const on = wants.includes(key);
                  const level = LEVEL[preview[key]?.level] || LEVEL.none;
                  return (
                    <label
                      key={key}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                        on ? "border-ink bg-ink text-paper" : "border-rule-strong hover:border-ink-3",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={on}
                        onChange={() => setWants((list) => (on ? list.filter((k) => k !== key) : [...list, key]))}
                      />
                      {FEATURE_NAMES[key]}
                      <span className={cn("text-xs", on ? "text-paper/70" : "text-ink-3")}>{level.label}</span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-3">
                “Tam / Kısmi / Yok”, seçtiğin bağlantı türünün içerik takibi ve bildirim kapsamını gösterir. Dosya indirme ve ödev teslimi ayrı işlemlerdir.
              </p>
              {missing.length > 0 && (
                <p className="mt-3 flex items-start gap-2 rounded-2xl bg-warm-soft/60 px-4 py-3 text-sm leading-relaxed text-ink-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warm" aria-hidden />
                  <span>
                    {missing.map((key) => FEATURE_NAMES[key]).join(", ")} bu bağlantı türüyle okunamaz. Yine de ekleyebilirsin; sayfa değişimleri
                    bildirilir. Sonra karttaki “Claude / Codex ile uyarlama” ile siteye özel adaptör geliştirebilirsin.
                  </span>
                </p>
              )}
            </fieldset>}

            {type === "moodle" && !locked && (
              <p className="rounded-2xl bg-wash/70 px-4 py-3 text-sm leading-relaxed text-ink-2">
                Moodle için ekledikten sonra bilgisayarında bir kez giriş yapman gerekir; kart sana komutu gösterecek. Şifren bu panele girilmez.
              </p>
            )}

          </div>
        </details>

        {error && (
          <p ref={errorRef} role="alert" className="rounded-2xl bg-hot-soft px-4 py-3 text-sm text-hot">
            {error}
          </p>
        )}
      </form>
    </Sheet>
  );
}

function RemoveSheet({ site, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      title={`${site.name} kaldırılsın mı?`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            variant="danger"
            className="bg-hot-soft"
            icon={Trash2}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await onConfirm(site);
              if (!ok) setBusy(false);
            }}
          >
            Kaldır
          </Button>
        </>
      }
    >
      <ul className="space-y-2 text-[0.9375rem] leading-relaxed text-ink-2">
        <li>Bu siteye ait kayıtlar, bekleyen bildirimler ve son test sonucu panelden silinir.</li>
        <li>Arşive alınmış dosyalar ve geçmiş bildirim kayıtları kalır.</li>
        <li>
          Site bilgisayarındaki yapılandırmada da tanımlıysa bir sonraki aktarımda kendiliğinden geri eklenmez. Giriş bilgilerini tamamen
          silmek için yerel yapılandırmadan da kaldırıp paketi yeniden yükle.
        </li>
      </ul>
      <p className="mt-4 text-sm text-ink-3">İstersen sonra yeniden ekleyebilirsin; ilk kontrol yine sessiz başlangıç olur.</p>
    </Sheet>
  );
}

const GOOGLE_RESULTS = {
  linked: "Google hesabı bağlandı. Takip açıksa Classroom taraması başlayacak.",
  denied: "Google izni tamamlanmadı. Classroom kartından tekrar bağlanabilirsin.",
  expired: "Google bağlantısının süresi doldu. Classroom kartından yeniden başla.",
  policy: "Google, Classroom erişimine izin vermedi. İzinleri ve okul hesabı ayarlarını kontrol et.",
  setup: "Classroom için Google Cloud kurulumu gerekiyor.",
  busy: "Bir tarama sürdüğü için Google bağlantısı tamamlanamadı. Tarama bitince tekrar dene.",
  failed: "Google bağlantısı tamamlanamadı. Classroom kartından tekrar bağlanabilirsin.",
};

/* ------------------------------------------------------------------ Sayfa */
export function SitesPage({ data, now, active, onSiteAction, navigate, routeParam, onCheck, working }) {
  const sites = data.sites || [];
  const presets = data.presets || [];
  const [selected, setEditing] = useState(null);
  const editing = routeParam === "ekle" ? "new" : selected;
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState("");
  const closeForm = () => {
    setEditing(null);
    if (routeParam === "ekle") navigate("siteler");
  };
  const [removing, setRemoving] = useState(null);
  const [googleResult] = useState(() => new URLSearchParams(window.location.hash.split("?")[1]).get("classroom"));
  useEffect(() => {
    if (googleResult) window.history.replaceState(window.history.state, "", "#/siteler");
  }, [googleResult]);
  const [busy, setBusy] = useState({}); // id → "test" | "pause"

  const run = async (site, kind, action, payload, options) => {
    setBusy((b) => ({ ...b, [site.id]: kind }));
    try {
      return await onSiteAction(action, payload, options);
    } finally {
      setBusy((b) => ({ ...b, [site.id]: null }));
    }
  };

  const term = query.trim().toLocaleLowerCase("tr");
  const visible = sites.filter(site => {
    if (filter === "web" && !isWebSource(site)) return false;
    if (filter === "issues" && (site.paused || !(site.error || siteTestFailure(site) || site.retrying || site.partialCount))) return false;
    return !term || [site.name, site.hostname].join(" ").toLocaleLowerCase("tr").includes(term);
  }).sort((a, b) => Number(needsReconnect(b)) - Number(needsReconnect(a)));
  const showNews = routeParam === "haberler" || routeParam?.startsWith("haberler/");
  const sourceId = showNews ? routeParam.slice("haberler/".length) : "";
  const healthy = sites.filter((s) => active && s.lastSuccess && !s.paused && !s.error && !s.retrying && !s.partialCount && !siteTestFailure(s)).length;
  return (
    <>
      <PageHeader
        eyebrow="Bağlantılar"
        title="Takip edilen siteler"
        className="mb-5 lg:mb-6"
        actions={
          (sites.length > 0 || showNews) && (
            <>
              {sites.length > 0 && onCheck && (
                <Button className="hidden lg:inline-flex" icon={RefreshCw} variant="outline" busy={working}
                  disabled={!active || Object.values(busy).some(Boolean)} onClick={onCheck}>
                  {working ? "Kontrol ediliyor" : "Şimdi kontrol et"}
                </Button>
              )}
              <Button icon={Plus} onClick={() => showNews ? navigate("siteler/ekle") : setEditing("new")}>Site ekle</Button>
            </>
          )
        }
      >
        {showNews
          ? "Takip ettiğin sitelerin son haberleri ve sayfa değişiklikleri. Kaynağı açmak için bir başlık seç."
          : <>
              {sites.length > 0 && (active ? `${sites.length} siteden ${healthy} tanesi bağlı. ` : "Takip şu an kapalı. ")}
              Eklediğin ders siteleri, haber kaynakları ve web sayfaları otomatik test edilir.
            </>}
      </PageHeader>

      <Segmented
        label="Siteler görünümü"
        value={showNews ? "haberler" : "siteler"}
        options={[["siteler", "Site yönetimi"], ["haberler", "Haberler"]]}
        onChange={view => navigate(view === "haberler" ? "siteler/haberler" : "siteler")}
        className="mb-4 max-sm:w-full"
      />

      {Object.hasOwn(GOOGLE_RESULTS, googleResult) && (
        <p role="status" className="mb-4 rounded-2xl border border-rule bg-card px-4 py-3 text-sm text-ink-2">
          {GOOGLE_RESULTS[googleResult]}
        </p>
      )}

      {showNews ? (
        <SiteUpdates sites={sites.filter(isWebSource)} sourceId={sourceId} now={now} navigate={navigate} />
      ) : (
        <>
          {sites.length > 0 && (
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Segmented value={filter} onChange={setFilter} label="Site süzgeci"
                options={[["all", "Tümü"], ["web", "Web"], ["issues", "Uyarılar"]]} />
              <SearchField value={query} onChange={setQuery} placeholder="Site veya adres ara" className="sm:w-72" />
            </div>
          )}
          {visible.length ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 xl:items-start">
              {visible.map((site) => (
                <SiteCard
                  key={site.id}
                  site={site}
                  active={active}
                  navigate={navigate}
                  highlight={highlight === site.id}
                  projectDirectory={data.macProjectDirectory}
                  busy={busy[site.id]}
                  onTest={(s) => {
                    setHighlight(s.id);
                    return run(s, "test", "test", { id: s.id });
                  }}
                  onEdit={(s) => setEditing(s)}
                  onTogglePause={(s) => run(s, "pause", s.paused ? "resume" : "pause", { id: s.id })}
                  onRemove={(s) => setRemoving(s)}
                />
              ))}
            </div>
          ) : sites.length ? (
            <Card reveal={false}>
              <Empty icon={Globe} title={filter === "issues" && !term ? "Güncel bağlantı uyarısı yok" : "Bu seçimle eşleşen site yok"}>
                {filter === "web" && !term ? "Haber sitesi, RSS veya Atom adresi ya da herkese açık bir sayfa ekleyebilirsin." : "Diğer siteleri görmek için Tümü’nü seçip aramayı temizleyebilirsin."}
              </Empty>
            </Card>
          ) : (
            <Card className="p-2">
              <Empty icon={Globe} title="İlk siteni ekle">
                Derslerinin yanında haber sitelerini, RSS ve Atom kaynaklarını veya herkese açık sayfaları da izleyebilirsin.
              </Empty>
              <div className="-mt-6 flex justify-center pb-10">
                <Button icon={Plus} onClick={() => setEditing("new")}>
                  Site ekle
                </Button>
              </div>
            </Card>
          )}

          <Card className="mt-8 p-5 sm:p-7">
            <h2 className="font-display text-lg font-semibold">Nasıl çalışır?</h2>
            <dl className="mt-4 grid gap-5 sm:grid-cols-3">
              {[
                ["Haberler ve web sayfaları", "Herkese açık bir HTTPS adresi ekle. Haberleri ve sayfa değişikliklerini Haberler bölümünde bulabilirsin. İlk tarama bildirim göndermez."],
                [
                  "Giriş isteyen siteler",
                  "Girişi bilgisayarında kendi tarayıcınla yaparsın; oturum şifreli olarak kendi Cloudflare hesabına aktarılır. Bulut tarayıcı açmaz, CAPTCHA veya SMS doğrulamasını aşmaz.",
                ],
                [
                  "Okunamayan siteler",
                  "İçerik yalnızca JavaScript ile yükleniyorsa sitenin doğrudan RSS veya Atom adresini dene. Gerekirse karttaki uyarlama aracını kullanabilirsin.",
                ],
              ].map(([title, text]) => (
                <div key={title}>
                  <dt className="text-sm font-semibold">{title}</dt>
                  <dd className="mt-1 text-sm leading-relaxed text-ink-3">{text}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </>
      )}

      {editing && (
        <SiteSheet
          site={editing === "new" ? null : editing}
          presets={presets}
          onClose={closeForm}
          onSave={async (payload) => {
            const result = await onSiteAction("save", payload, { throwOnError: true, retryBusy: true });
            closeForm();
            if (result?.site) {
              const id = result.site;
              setHighlight(id);
              setFilter("all");
              setQuery("");
              requestAnimationFrame(() => document.getElementById(`site-${id}`)?.scrollIntoView({ block: "start" }));
              void run({ id }, "test", "test", { id }, { retryBusy: true });
            }
            return result;
          }}
        />
      )}
      {removing && (
        <RemoveSheet
          site={removing}
          onClose={() => setRemoving(null)}
          onConfirm={async (site) => {
            const result = await onSiteAction("remove", { id: site.id });
            if (result) setRemoving(null);
            return Boolean(result);
          }}
        />
      )}
    </>
  );
}
