import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleDashed,
  ClipboardCopy,
  Crosshair,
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
import { Button, Card, Chip, PlatformDot, Segmented, Sheet } from "../components/ui/primitives.jsx";
import { AnnouncementLinks, AnnouncementTitle } from "../components/announcement-links.jsx";
import { ClassroomConnect } from "../components/classroom-connect.jsx";
import { RefreshSessionCommand, useCopy } from "../components/refresh-session-command.jsx";
import { clean, relative } from "../lib/format.js";
import { FEATURE_KEYS, FEATURE_NAMES, healthColor, platformHealth, siteTestFailure } from "../lib/meta.js";
import { buildAdaptationPrompt } from "../lib/prompt.js";
import { cn } from "../lib/utils.js";
import { Ground, Nothing, Section } from "../ufuk/ground.jsx";
import { Reveal } from "../ufuk/components/motion.jsx";
import { Button as Pill, Tabs } from "../ufuk/components/ui/primitives.jsx";
import { useStore } from "../ufuk/lib/store.jsx";
import { ConnectAccounts, connected } from "../components/connect-accounts.jsx";
import { isWebSource } from "./updates.jsx";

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
  ["point", "Nokta", Crosshair, "Herkese açık bir sayfada yalnızca seçtiğin satırın değişimini izle."],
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
  blocked: [
    "Erişim engellendi",
    "Sayfa tarayıcında açılabiliyor olsa da site Kadran’ın isteğini reddetti. Takip açıkken tekrar denenecek.",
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

const POINT_MESSAGES = {
  site: ["İzlenen satır okunamadı", "Düzenle’den yalnızca tek bir satırda geçen sabit bir ifade seç. Eşleşme yoksa veya birden fazla satır eşleşirse önceki değer korunur."],
  auth: ["Bu sayfa giriş istiyor", "Nokta takibi için herkese açık bir sayfa seç. Oturumla izlemek için Düzenle’den Otomatik veya Sayfa moduna geç."],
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
function TestResult({ test, historical = false, initialized = false, point = false }) {
  if (!test) return null;
  const message = point && POINT_MESSAGES[test.code] || TEST_MESSAGES[test.code];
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
      {!historical && test.ubysSession === "verified" && (
        <p className="mt-2 text-sm leading-relaxed text-ink-2">ÜBYS oturumu buluttan doğrulandı.</p>
      )}
      {message && !test.ok && !historical && <p className="mt-2 text-sm leading-relaxed text-ink-2">
        {test.ubysSession === "login" ? "ÜBYS, Kadran’ın oturum kontrolünde yeniden giriş istedi. Bilgisayarda giriş yapmış olsan da bulut bağlantısı kurulamadı."
          : test.ubysSession === "unknown" ? "ÜBYS oturumu doğrulanamadı. Biraz sonra bağlantıyı tekrar test et." : message[1]}
      </p>}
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
        <p className="mt-2 text-sm text-ink-3">{point ? "İfade tek satırla eşleşti. Sadece bu satır izleniyor." : "Sayfa metni izleniyor. Değişiklikler sayfa bazında bildirilir."}</p>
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
const SOURCE_LABELS = { feed: "RSS / Atom", archive: "Duyuru veya haber sayfası", docs: "Veri ve API belgeleri", source: "Duyuru kaynağı" };

function SiteReliability({ value }) {
  if (!value) return <p className="mt-2 text-xs text-ink-3">Site güvenilirliği · Henüz ölçüm yok</p>;
  const { success, failed, incidents, days } = value;
  const total = success + failed;
  const rate = (100 * success / total).toLocaleString("tr-TR", { maximumFractionDigits: 1 });
  return (
    <details className="mt-2 text-sm text-ink-2">
      <summary className="cursor-pointer py-2 font-medium">Site güvenilirliği · %{failed && rate === "100" ? "99,9+" : rate} başarılı okuma</summary>
      <p className="text-xs leading-relaxed">
        Son 30 günde {days} gün ölçüldü. {total} kontrolden {success} tanesi tam, {failed} tanesi eksik veya başarısız.
        {" "}{incidents} kesinti başladı{value.since ? ", sonuncusu sürüyor" : ""}.
        {" "}Bu oran Kadran’ın içerik okuyabilmesini gösterir. Oturum sorunları da dahildir.
      </p>
    </details>
  );
}

function Alternatives({ site, code, onSelect, busy }) {
  const { links = [], checkedAt } = site.alternatives || {};
  const problem = ["blocked", "network", "site", "partial", "maintenance", "size"].includes(code);
  if (!links.length && (!problem || site.paused)) return null;
  return (
    <details className="mt-4 rounded-2xl border border-rule px-4 py-3" open={problem}>
      <summary className="cursor-pointer text-sm font-semibold">
        Alternatif kaynaklar{links.length ? " (" + links.length + ")" : ""}
      </summary>
      {!links.length ? (
        <p className="mt-2 text-sm text-ink-2">
          Henüz uygun bir bağlantı bulunamadı. {checkedAt ? "Ana sayfa da kontrol edildi." : "Takip açıkken Kadran yayımlanan bağlantıları kendisi arar."}
        </p>
      ) : (
        <>
          <p className="mt-2 text-xs text-ink-3">Öneriler aynı içeriği kapsamayabilir. Birini eklersen mevcut takip korunur.</p>
          <ul className="mt-2 divide-y divide-rule">
            {links.map(({ url, kind, via, addable }) => (
              <li key={url} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0 flex-1 basis-44">
                  <span className="block text-sm font-medium">{SOURCE_LABELS[kind]}</span>
                  <a href={url} target="_blank" rel="noopener noreferrer" className="block py-1 text-xs text-accent underline underline-offset-2 wrap-anywhere">
                    {url.replace(/^https:\/\//, "")} <ArrowUpRight className="inline size-3" aria-hidden />
                  </a>
                  <span className="block text-xs text-ink-3">
                    {via === "reference" ? "X’te takip edip zili açabilirsin." : via === "home" ? "Ana sayfada bulundu." : "Sayfada bulundu."}
                    {!addable && " Yalnızca tarayıcıda açılır."}
                  </span>
                </div>
                {addable && <Button size="sm" variant="outline" icon={Plus} disabled={busy}
                  onClick={() => onSelect({ url, name: site.name.slice(0, 46) + (kind === "feed" ? " · Akış" : " · Duyurular") })}>
                  Takibe ekle
                </Button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

function SiteCard({ site, active, busy, highlight, navigate, onTest, onEdit, onTogglePause, onRemove, projectDirectory }) {
  const failedTest = siteTestFailure(site);
  const health = platformHealth({ ...site, error: site.error || failedTest, initialized: Boolean(site.lastSuccess) }, active);
  const unsupported = useMemo(
    () => FEATURE_KEYS.filter((key) => site.capabilities?.[key]?.level === "none"),
    [site.capabilities],
  );
  const wantedMissing = (site.wants || []).filter((key) => unsupported.includes(key));
  const code = site.error || failedTest || (needsReconnect(site) ? "auth" : null);
  const point = site.trackingMode === "point";
  const problemMessage = point && POINT_MESSAGES[code] || TEST_MESSAGES[code];
  const login = !point && needsLogin(site);
  const classroom = site.type === "classroom";
  const problem = Boolean(code && !login) || wantedMissing.length > 0;
  const [showAdapt, setShowAdapt] = useState(false);
  const adaptable = !point && !classroom && code !== "blocked" && (problem || showAdapt);

  const web = point || isWebSource(site);
  const news = site.updates?.some(item => item.kind === "news") || site.lastTest?.counts?.news;
  const testVisible = highlight || failedTest;
  const announcements = site.announcements || [];
  return (
    <Card as="article" className={cn("p-4 sm:p-5", site.paused && "opacity-80", highlight && "border-accent/50")} aria-labelledby={`site-${site.id}`}>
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
              <span>{point ? "Nokta takibi" : web ? (news || site.trackingMode === "news" ? "Haber takibi" : "Sayfa takibi") : TYPE_LABEL[site.type] || site.type}</span>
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
          {site.type === "webpages" && site.pagesCount ? ` · ${site.pagesCount} sayfa` : ""}
        </p>

        <SiteReliability value={site.reliability} />
        <Alternatives site={site} code={code} busy={Boolean(busy)} onSelect={suggestion => onEdit({ suggestion })} />

        {web ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-wash/70 px-3 py-2">
            {point ? <Crosshair className="size-4 shrink-0 text-accent" aria-hidden /> : <Rss className="size-4 shrink-0 text-accent" aria-hidden />}
            <p className="min-w-0 flex-1 text-sm wrap-anywhere text-ink-2">
              {point ? <><strong className="block font-medium">{site.point}</strong>{site.updates?.[0]?.body || "İlk eşleşme bekleniyor."}</> : site.updates?.length
                ? `${site.updates.length} kayıt`
                : "İlk başarılı taramadan sonra kayıtlar burada görünür."}
              {site.updatesMail === false && <span className="block text-xs text-ink-3">Haber ve değişiklik e-postaları kapalı</span>}
            </p>
            {site.updates?.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => navigate("siteler/haberler/" + encodeURIComponent(site.id))}>{point ? "Kaydı aç" : "Haberleri aç"}</Button>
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
            <TestResult test={site.lastTest} point={point} initialized={Boolean(site.lastSuccess)} historical={Boolean(site.lastTest.at && site.lastSuccess > site.lastTest.at || !site.lastTest.ok && !failedTest)} />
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
          {!point && !classroom && !adaptable && code !== "blocked" && (
            <Button variant="ghost" size="icon-sm" className="pointer-coarse:min-w-11" icon={Sparkles} aria-label="Uyarlama promptu" title="Uyarlama promptu" onClick={() => setShowAdapt(true)} />
          )}
          <Button variant="danger" size="icon-sm" icon={Trash2} aria-label="Kaldır" title="Kaldır" disabled={Boolean(busy)} onClick={() => onRemove(site)} className="ml-auto pointer-coarse:min-w-11" />
        </footer>
      </div>
      {(code || wantedMissing.length > 0) && (
        <div className={"mt-4 min-w-0 space-y-3"}>
          {code && !site.paused && !((point || code === "blocked") && failedTest === code) && (
            <div className={cn("rounded-2xl px-4 py-3.5", login ? "bg-hot-soft/60" : "bg-warm-soft/60")} role="note">
              <p className={cn("flex items-center gap-2 text-sm font-semibold", login ? "text-hot" : "text-warm")}>
                {login ? <KeyRound className="size-4" aria-hidden /> : <TriangleAlert className="size-4" aria-hidden />}
                {problemMessage?.[0] || "Kontrol gerekli"}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-ink-2">
                {problemMessage?.[1] || "Son kontrolde bir sorun oluştu. Bağlantıyı test ederek ayrıntıyı görebilirsin."}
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

function pointError(value) {
  return value.trim().length < 2 || !/\p{L}/u.test(value) ? "İzlemek istediğin satırdan en az iki karakterlik sabit bir ifade yaz." : "";
}

function PointField({ value, onChange, suggestions = [], quick = false }) {
  const id = quick ? "new-point" : "site-point";
  return (
    <div className="mt-4 min-w-0">
      <label htmlFor={id} className="mb-2 block font-medium">İzlenecek ifade</label>
      <input id={id} className={quick ? "field" : inputClass} value={value} autoComplete="off"
        required maxLength={80} minLength={2} placeholder="Örn. Son başvuru" aria-describedby={id + "-hint"}
        onChange={e => onChange(e.target.value)} />
      <p id={id + "-hint"} className={quick ? "dim mt-2!" : "mt-2 text-sm leading-relaxed text-ink-2"}>
        Tek bir satırdaki sabit metni yaz. Örneğin “Son başvuru” yazarsan aynı satırdaki tarih değişince haberin olur.
      </p>
      {suggestions.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink-3">Önceki okumadan</span>
        {suggestions.map(label => <button key={label} type="button" onClick={() => onChange(label)}
          className="min-h-11 max-w-full rounded-2xl border border-rule px-3 py-2 text-sm wrap-anywhere hover:bg-wash">{label}</button>)}
      </div>}
    </div>
  );
}

function SiteSheet({ site, suggestion, presets, onClose, onSave }) {
  const editing = Boolean(site);
  const locked = editing && site.origin !== "panel";
  const pagesLocked = locked || (editing && site.localPages);
  const available = presets.filter((p) => !p.added);
  const [preset, setPreset] = useState(site?.preset || null);
  const [name, setName] = useState(site?.name || suggestion?.name || "");
  const initialURL = site?.editURL || site?.url || suggestion?.url || "";
  const [url, setUrl] = useState(initialURL);
  const addressChanged = editing && url.trim() !== initialURL;
  const initialType = site?.type === "classroom" ? "webpages" : site?.type || "";
  const [type, setType] = useState(initialType);
  const [mode, setMode] = useState(site?.trackingMode || "auto");
  const [point, setPoint] = useState(site?.point || "");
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
    if (trackingMode === "point") {
      if (pointError(point)) return setError(pointError(point));
      if (pages.split(/\n/).filter(line => line.trim()).length > 1) return setError("Nokta takibi için İzlenecek sayfalar alanında tek adres bırak.");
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
        ...(canChooseMode ? { trackingMode, updatesMail } : site?.trackingMode === "point" ? { trackingMode: "auto" } : {}),
        ...(trackingMode === "point" ? { point: point.trim() } : {}),
        wants: academic ? wants : [],
      });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Sheet
      title={editing ? `${site.name} sitesini düzenle` : suggestion ? "Alternatif kaynağı ekle" : "Yeni site ekle"}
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
        {suggestion && <p className="text-sm text-ink-2">Ekle’ye bastığında bu adres ayrı bir site olarak kontrol edilecek. Eski sitenin kayıtları değişmeyecek.</p>}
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
            onChange={(e) => {
              setUrl(e.target.value);
              if (editing && !addressChanged) setPoint("");
            }}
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
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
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
            {trackingMode === "point" && <PointField value={point} onChange={setPoint}
              suggestions={!addressChanged && pages === initialPages ? site?.pointSuggestions : []} />}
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
                    : trackingMode === "point" ? "Tek bir adres yaz veya yukarıdaki site adresini izlemek için boş bırak."
                    : "Aynı siteden en fazla 10 adres ekleyebilirsin. Her satıra tam adres veya /duyurular gibi bir yol yaz. Boş bırakırsan site varsayılanları kullanılır."
                }
              >
                {pagesLocked ? (
                  <p className="rounded-2xl bg-wash px-3.5 py-2.5 text-sm text-ink-3">{site?.pagesCount || 0} sayfa yerel yapılandırmada tanımlı.</p>
                ) : (
                  <textarea
                    id="site-pages"
                    rows={trackingMode === "point" ? 1 : 3}
                    className={cn(inputClass, "font-mono text-xs leading-relaxed")}
                    value={pages}
                    spellCheck={false}
                    placeholder={trackingMode === "point" ? "/takvim" : "https://obs.ornek-universite.edu.tr/duyurular\nhttps://obs.ornek-universite.edu.tr/takvim"}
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

/** Yeni site formu. Hazır şablon, sayfa listesi ve kapsam seçimi "Ayrıntılı ekle" penceresindedir. */
function AddSite({ presets, onSave, onDetailed }) {
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState("auto");
  const [point, setPoint] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const host = hostname(url);
  // Bilinen okul adreslerinde takip biçimi sunucuda bellidir.
  const known = Boolean(host) && (presets.some((p) => p.url && hostname(p.url) === host) || host === "btbs.bartin.edu.tr" || host === "fen.bartin.edu.tr");
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!url.trim()) return setError("Eklemek istediğin sitenin adresini yaz.");
    if (!known && mode === "point" && pointError(point)) return setError(pointError(point));
    setError("");
    setBusy(true);
    try {
      await onSave({ name: "", base_url: url.trim(), pages: [], ...(known ? {} : { trackingMode: mode, updatesMail: true }),
        ...(!known && mode === "point" ? { point: point.trim() } : {}), wants: [] });
      setUrl("");
      setPoint("");
      setMode("auto");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} noValidate>
      <label className="mt-6 block"><span className="mb-2 block font-medium">Site adresi</span>
        <input id="site-url" className="field" type="url" inputMode="url" autoComplete="off" autoCapitalize="none" value={url} placeholder="https://ornek.com/haberler"
          aria-invalid={Boolean(error)} aria-describedby={error ? "site-url-error" : "site-url-help"} onChange={(e) => { setUrl(e.target.value); setError(""); }} />
      </label>
      {error && <p id="site-url-error" role="alert" className="mt-3!" style={{ color: "var(--t1)" }}>{error}</p>}
      <p id="site-url-help" className="dim mt-3! mb-5!">Kadran sayfayı kontrol eder. Giriş gerekiyorsa bağlantı adımını gösterir.</p>
      {known ? <p className="dim">Bu adresin takip biçimi hazır, seçmen gerekmiyor.</p>
        : <Tabs plain label="Takip biçimi" className="max-sm:[&_button]:px-2! max-sm:[&_button]:text-sm!"
          items={TRACKING_OPTIONS} value={mode} onChange={setMode} />}
      {!known && mode === "point" && <PointField quick value={point} onChange={value => { setPoint(value); setError(""); }} />}
      <div className="mt-6 flex flex-wrap gap-2.5">
        <Pill type="submit" icon={busy ? RefreshCw : Plus} busy={busy} disabled={busy}>{busy ? "Kontrol ediliyor" : "Siteyi ekle"}</Pill>
        <Pill variant="line" onClick={onDetailed}>Ayrıntılı ekle</Pill>
      </div>
    </form>
  );
}

/** Siteler'in altı: bütün siteler ve ekleme formu. Üstteki panelin düğmeleri de buradaki işlemleri kullanır. */
export function SitesPage({ data, now, active, onSiteAction, navigate, routeParam }) {
  const sites = data.sites || [], presets = data.presets || [];
  const { link, setLink } = useStore(), { cmd } = link.siteler || {};
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [detail, setDetail] = useState(null);
  const [highlight, setHighlight] = useState("");
  const [busy, setBusy] = useState({}); // id → "test" | "pause"
  const form = useRef(null), accounts = useRef(null);
  // İlk hesap bağlanana kadar kendiliğinden, sonra yalnızca istenince görünür.
  const guided = routeParam === "bagla" || !sites.some(connected);
  const open = sites.find((s) => s.id === detail);
  const [googleResult] = useState(() => new URLSearchParams(window.location.hash.split("?")[1]).get("classroom"));
  useEffect(() => {
    if (googleResult) window.history.replaceState(window.history.state, "", "#/siteler");
  }, [googleResult]);
  useEffect(() => setLink("siteler", { busy }), [busy, setLink]);

  const run = async (site, kind, action, payload, options) => {
    setBusy((b) => ({ ...b, [site.id]: kind }));
    try {
      return await onSiteAction(action, payload, options);
    } finally {
      setBusy((b) => ({ ...b, [site.id]: null }));
    }
  };
  // Testin ayrıntısı sitenin penceresinde açılır.
  const test = async (site, options) => {
    setHighlight(site.id);
    const result = await run(site, "test", "test", { id: site.id }, options);
    if (result && result.ok === false) setDetail(site.id);
  };
  const pause = (site) => run(site, "pause", site.paused ? "resume" : "pause", { id: site.id });
  const save = async (payload) => {
    const result = await onSiteAction("save", { ...payload, inspect: true }, { throwOnError: true, retryBusy: true });
    if (result?.site) {
      setLink("siteler", { sel: result.site });
      if (!result.inspection) void test({ id: result.site }, { retryBusy: true }); // Önceki Worker sürümü
      else if (payload.trackingMode === "point" || ["auth", "classroom_setup", "classroom_waiting", "classroom_policy"].includes(result.inspection.code)) {
        setHighlight(result.site);
        setDetail(result.site);
      }
    }
    return result;
  };
  const toForm = () => {
    form.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    form.current?.querySelector("input")?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (routeParam !== "bagla") return;
    const timer = setTimeout(() => accounts.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 450);
    return () => clearTimeout(timer);
  }, [routeParam]);
  useEffect(() => {
    if (routeParam !== "ekle") return;
    const timer = setTimeout(toForm, 450); // Sayfa geçişi bitince kay.
    return () => clearTimeout(timer);
  }, [routeParam]);
  useEffect(() => {
    if (!cmd) return;
    setLink("siteler", { cmd: null });
    const site = sites.find((s) => s.id === cmd.id);
    if (cmd.kind === "add") toForm();
    else if (!site) return;
    else if (cmd.kind === "test") void test(site);
    else if (cmd.kind === "pause") void pause(site);
    else if (cmd.kind === "edit") setEditing(site);
    else if (cmd.kind === "detail") setDetail(site.id);
  }, [cmd]);

  return (
    <>
      <Ground view="sites">
        {Object.hasOwn(GOOGLE_RESULTS, googleResult) && <p role="status" className="border-b border-[var(--line)] pb-6! mb-10!">{GOOGLE_RESULTS[googleResult]}</p>}
        {guided && <div ref={accounts} className="scroll-mt-28"><ConnectAccounts sites={sites} onSiteAction={onSiteAction} navigate={navigate} onOther={toForm} /></div>}
        <div className="cols">
          <Section title="Hepsi" note={`${data.platforms.length} site`}>
            {data.platforms.map((p, i) => {
              const h = platformHealth(p, active), color = healthColor(h), site = sites.find((s) => s.id === p.id);
              return (
                <Reveal key={p.id} i={Math.min(i, 8)}>
                  <button type="button" className="row w-full text-left" aria-label={`${p.name}, ${h.label}, yukarıda göster`}
                    onClick={() => { setLink("siteler", { sel: p.id }); window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }}>
                    <span className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                    <span className="grow"><strong className="wrap-anywhere">{p.name}</strong><span className="dim small wrap-anywhere">{site?.hostname || ""}</span></span>
                    <span className="text-right"><span className="font-medium" style={{ color }}>{h.label}</span><span className="dim small">{p.lastSuccess ? relative(p.lastSuccess, now) : "Henüz okunmadı"}</span></span>
                  </button>
                </Reveal>
              );
            })}
            {!data.platforms.length && <Nothing>Henüz site yok. Ders siteni, bir haber kaynağını ya da herkese açık bir sayfayı ekleyebilirsin.</Nothing>}
          </Section>
          <div ref={form} className="scroll-mt-28"><Section title="Site ekle"><AddSite presets={presets} onSave={save} onDetailed={() => setEditing("new")} />{!guided && <p className="dim mt-6!">ÜBYS, Sanal Öğrenme veya Classroom mu bağlayacaksın? <a className="underline underline-offset-4" href="#/siteler/bagla">Hazır hesapları göster</a></p>}</Section></div>
        </div>
      </Ground>

      {open && !editing && !removing && (
        <Sheet title={open.name} eyebrow="Site ayrıntıları" onClose={() => setDetail(null)}>
          <SiteCard
            site={open} active={active} navigate={navigate} highlight={highlight === open.id} projectDirectory={data.macProjectDirectory} busy={busy[open.id]}
            onTest={test} onEdit={setEditing} onTogglePause={pause} onRemove={setRemoving}
          />
        </Sheet>
      )}
      {editing && (
        <SiteSheet
          site={editing === "new" || editing.suggestion ? null : editing}
          suggestion={editing.suggestion}
          presets={presets}
          onClose={() => setEditing(null)}
          onSave={async (payload) => {
            const result = await save(payload);
            if (editing.suggestion && result?.site) setDetail(result.site);
            setEditing(null);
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
            if (result) { setRemoving(null); setDetail(null); }
            return Boolean(result);
          }}
        />
      )}
    </>
  );
}
