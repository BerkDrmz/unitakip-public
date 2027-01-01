import { MonitorError, safeURL, cookieHeader, updateCookies, pdfURL } from './core.js';
import { validPublicTarget } from './web-announcements.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// İptal işlemi de takılabilir. Yönlendirmeyi veya asıl hata yanıtını bekletmesin.
async function discard(stream) {
  try { await stream?.cancel(); } catch {}
}

async function readBytes(reader, limit) {
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) throw new MonitorError('size', 'Yanıt boyutu sınırı aşıldı.');
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

export class SiteClient {
  constructor(platform, { fetcher = (...args) => fetch(...args), clock = Date.now, pause = sleep, deadline = Date.now() + 240000, budget = null, minIntervalMs = 1500 } = {}) {
    // budget: aynı çalışmadaki bütün sitelerin paylaştığı { used, limit } sayacı (Cloudflare alt istek sınırı).
    Object.assign(this, { platform, fetcher, clock, pause, deadline, budget });
    this.minIntervalMs = Number.isFinite(minIntervalMs) ? Math.max(1000, minIntervalMs) : 1500;
    this.cookies = structuredClone(platform.cookies || []);
    this.last = 0;
    // Art arda yanıt vermeyen istek sayısı. Site çökmüşse her sayfayı üçer kez denemek hem siteyi yorar hem de
    // dış istek payını tüketip "site çok büyük" diye yanlış uyarıya yol açar; ikinci başarısızlıktan sonra tek deneme yapılır.
    this.failures = 0;
  }

  async request(url, options = {}) {
    let target = safeURL(url, this.platform.base_url);
    const method = (options.method || 'GET').toUpperCase();
    // Moodle bir alt dizinde de kurulu olabilir (ör. /moodle/webservice/...). Yalnızca okuma servis uç noktası.
    if (method !== 'GET' && !(method === 'POST' && options.moodle && new URL(target).pathname.endsWith('/webservice/rest/server.php'))) {
      throw new MonitorError('unsafe', 'Yazma isteği engellendi.');
    }
    let retries = 0;
    for (let redirects = 0; redirects <= 4;) {
      if (this.platform.trackingMode && !validPublicTarget(new URL(target))) {
        throw new MonitorError('unsafe', 'Gizli anahtar veya işlem içeren sayfa isteği engellendi.');
      }
      const wait = Math.max(0, this.minIntervalMs - (this.clock() - this.last));
      if (this.clock() + wait >= this.deadline - 20000) throw new MonitorError('deadline', 'Çalışma süresi doldu.');
      // Yönlendirmeler ve yeniden denemeler de birer dış istektir. Pay dolunca site hatası üretmeden durulur.
      await this.pause(wait);
      this.last = this.clock();
      const remaining = this.deadline - 20000 - this.last;
      if (remaining <= 0) throw new MonitorError('deadline', 'Çalışma süresi doldu.');
      if (this.budget) {
        if (this.budget.used >= this.budget.limit) throw new MonitorError('quota', 'Bu çalışmanın dış istek payı doldu; kalanlar sonraki kontrolde okunur.');
        this.budget.used++;
      }
      const abort = new AbortController();
      let response, reader, timer;
      // Bazı akışlar abort() sonrasında da bekler. Başlık ve gövde aynı süreyi paylaşır.
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new MonitorError('network', 'Site yanıtı zaman aşımına uğradı.'));
          abort.abort();
        }, Math.min(remaining, options.timeoutMs ?? 25000));
      });
      try {
        if (/^https:\/\/[^/?#]+\/?$/i.test(target)) this.requestedHome = true;
        const pending = this.fetcher(target, {
          method, redirect: 'manual', signal: abort.signal,
          headers: { Accept: options.moodle ? 'application/json' : '*/*',
            'User-Agent': this.platform.user_agent || 'UniTakip/0.1 (personal read-only monitor)',
            ...(options.pdfProbe?.tag && { 'If-None-Match': options.pdfProbe.tag }),
            ...(!options.publicIndex && { Cookie: cookieHeader(this.cookies, target, this.clock()) }),
            ...(options.payload ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
          ...(options.payload ? { body: new URLSearchParams(options.payload).toString() } : {}),
        });
        response = await Promise.race([timeout, Promise.resolve(pending).then(result => {
          if (abort.signal.aborted) void discard(result.body);
          return result;
        })]);
        if (response.status === 429 || response.headers.has('retry-after')) this.retryLater = true;
        // An optional file check may never follow a redirect, request a login
        // or accept a partial response as a replacement for an archived PDF.
        if (options.pdfProbe && response.status === 304) {
          void discard(response.body);
          return { status: 304 };
        }
        if (options.pdfProbe && response.status !== 200) throw new MonitorError('site', 'PDF kontrol edilemedi.');
        if (response.status === 403 && response.headers.has('link')) this.observeHeader?.(target, response.headers.get('link'));
        if (options.publicIndex && response.status !== 200) throw new MonitorError('site', 'Genel dizin okunamadı.');
        // Tarayıcı doğrulaması ve herkese açık sayfadaki 403, oturumun düştüğünü göstermez.
        // Engelleme yanıtının çerezleri ve içeriği takip durumuna geçmesin.
        if (response.headers.get('cf-mitigated') === 'challenge' ||
            (response.status === 403 && !response.headers.has('www-authenticate') &&
              (this.platform.trackingMode || this.platform.type === 'webpages' && !this.platform.cookies?.length ||
                new URL(target).origin === 'https://ubys.bartin.edu.tr'))) {
          throw new MonitorError('blocked', 'Site otomatik kontrole erişim vermedi.');
        }
        if ([401, 403].includes(response.status)) throw new MonitorError('auth', 'Yeniden giriş gerekiyor.');
        if ([301, 302, 303, 307, 308].includes(response.status)) {
          void discard(response.body);
          const location = response.headers.get('location');
          if (!location || method !== 'GET' || ++redirects > 4) {
            throw new MonitorError(this.platform.trackingMode ? 'site' : 'auth', 'Yönlendirme tamamlanamadı.');
          }
          const next = safeURL(new URL(location, target).href, this.platform.base_url);
          this.cookies = updateCookies(this.cookies, { 'set-cookie': response.headers.getSetCookie() }, target, this.clock());
          target = next;
          continue;
        }
        if (response.status === 408 || response.status === 429 || response.status >= 500) throw new MonitorError('network', 'Site geçici olarak erişilemiyor.');
        if (response.status >= 400) throw new MonitorError('site', 'Sayfa erişilemiyor.');
        const type = response.headers.get('content-type') || '';
        if (options.pdfMetadata && (/^application\/pdf\b/i.test(type) || /^application\/octet-stream\b/i.test(type) && pdfURL(target))) {
          void discard(response.body);
          this.cookies = updateCookies(this.cookies, { 'set-cookie': response.headers.getSetCookie() }, target, this.clock());
          this.failures = 0;
          return { status: response.status, url: target, headers: response.headers, text: '', pdf: true };
        }
        const limit = options.pdfProbe ? options.pdfProbe.limit : options.publicIndex ? 512 * 1024 : (options.binary ? 20 : 8) * 1024 * 1024;
        if (Number(response.headers.get('content-length')) > limit) throw new MonitorError('size', 'Yanıt boyutu sınırı aşıldı.');
        reader = response.body?.getReader();
        const bytes = reader ? await Promise.race([timeout, readBytes(reader, limit)]) : new Uint8Array();
        if (!options.pdfProbe) this.cookies = updateCookies(this.cookies, { 'set-cookie': response.headers.getSetCookie() }, target, this.clock());
        this.failures = 0;
        return { status: response.status, url: target, headers: response.headers, bytes,
          text: options.binary ? '' : new TextDecoder().decode(bytes) };
      } catch (error) {
        void discard(reader || response?.body);
        if (error instanceof MonitorError && error.code !== 'network') throw error;
        // Sunucunun bekleme talebine saniyeler içinde tekrar istekle karşılık verme.
        if (response?.status === 429 || response?.status === 503 && response.headers.has('retry-after')) {
          throw new MonitorError('network', 'Site daha sonra tekrar kontrol edilecek.');
        }
        if (this.clock() >= this.deadline - 20000) throw new MonitorError('deadline', 'Çalışma süresi doldu.');
        // Platformun kendi sınırı: yeniden denemek payı daha da tüketir ve "siteye ulaşılamıyor" diye yanlış uyarı üretir.
        if (/subrequest/i.test(String(error?.message || ''))) throw new MonitorError('quota', 'Cloudflare dış istek sınırına ulaşıldı.');
        if (++retries >= (options.attempts ?? (this.failures >= 2 ? 1 : 3))) { this.failures++; throw new MonitorError('network', 'Siteye bağlanılamadı.'); }
      } finally {
        clearTimeout(timer);
        reader?.releaseLock();
      }
      await this.pause(1000 * 2 ** (retries - 1));
    }
    throw new MonitorError('network', 'Site yanıtı alınamadı.');
  }
}
