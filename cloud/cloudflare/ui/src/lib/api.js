// Panel API istemcisi. Sözleşme Worker'daki src/panel.js ve src/panel-auth.js ile aynıdır.
export const ERROR = {
  update_setup: "GitHub güncelleme bağlantısı henüz kurulmadı.",
  update_network: "GitHub’a ulaşılamadı. Biraz sonra yeniden dene.",
  update_access: "GitHub deposunu, iş akışını ve erişim izinlerini kontrol et.",
  update_rejected: "GitHub güncellemeyi başlatmadı. İş akışını ve GitHub istek sınırını kontrol et.",
  update_changed: "Sürüm değişti. Yükleme başlatılmadı. Güncellemeleri tekrar kontrol et.",
  update_diverged: "Depo geçmişi kurulu sürümle uyuşmuyor. Otomatik yükleme durduruldu.",
  update_pending: "Bir güncelleme zaten başlatıldı. Durumunu tekrar kontrol et.",
  classroom_setup: "Classroom için Google Cloud kurulumu gerekiyor.",
  unauthorized: "Oturumun sona erdi. Yeniden giriş yapabilirsin.",
  cooldown: "Yeni kod istemeden önce biraz beklemelisin.",
  rate_limit: "Çok fazla kod istendi. Bir süre sonra yeniden dene.",
  invalid_code: "Kod doğru görünmüyor. Altı haneli kodu kontrol et.",
  code_expired: "Kodun süresi dolmuş veya kullanılmış. Yeni bir kod iste.",
  mail: "E-posta şu anda gönderilemedi. Biraz sonra yeniden dene.",
  busy: "Bir kontrol sürüyor. Tamamlanınca yeniden deneyebilirsin.",
  paused: "Önce takibi yeniden başlatmalısın.",
  disabled: "Takip şu anda kullanılamıyor.",
  setup: "İlk kurulumun tamamlanması gerekiyor.",
  config: "Site bilgileri geçersiz. Adresi ve bağlantı türünü kontrol et.",
  bad_request: "İstek okunamadı. Sayfayı yenileyip yeniden dene.",
};

export const SESSION_ENDED = "kadran:oturum-bitti";

export async function api(path, options = {}) {
  const early = path === "/api/dashboard" && !options.method && globalThis.__initialDashboard;
  if (early) delete globalThis.__initialDashboard;
  const cancelEarly = () => early.controller.abort();
  if (early && options.signal) {
    if (options.signal.aborted) cancelEarly();
    else options.signal.addEventListener("abort", cancelEarly, { once: true });
  }
  let response, data;
  try {
    response = await (early?.first || fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    }));
    try {
      data = await response.json();
    } catch {
      if (response.ok) throw new Error("Sunucuya şu anda ulaşılamıyor. Biraz sonra yeniden dene.");
      data = {};
    }
  } finally {
    if (early) {
      clearTimeout(early.timer);
      options.signal?.removeEventListener("abort", cancelEarly);
    }
  }
  if (!response.ok) {
    data ||= {};
    const error = new Error(
      (data.error === "config" && data.message) || ERROR[data.error] || "Bağlantı kurulamadı. Lütfen yeniden dene.",
    );
    error.status = response.status;
    error.code = data.error;
    const header = response.headers.get("Retry-After");
    error.retryAfter = data.retryAfter ?? (header && (/^\d+$/.test(header) ? +header : (Date.parse(header) - Date.now()) / 1000));
    // Panel açıkken oturum bittiyse App tek bir okumayla doğrulayıp giriş ekranına geçer.
    if (response.status === 401 && data.error === "unauthorized" && path !== "/api/dashboard") globalThis.dispatchEvent?.(new Event(SESSION_ENDED));
    throw error;
  }
  return data;
}

export const post = (path, body = {}) => api(path, { method: "POST", body: JSON.stringify(body) });

// Yalnızca okuma isteğini sınırla. Yazma işlemleri ve e-posta gönderimi otomatik tekrarlanmaz.
export async function loadDashboard(signal, timeoutMs = 15000) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await api("/api/dashboard", { signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error("Panel yanıt vermedi. Bağlantı yeniden denenecek.");
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}
