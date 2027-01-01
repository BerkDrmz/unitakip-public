import { getDocumentProxy } from 'unpdf';
import { fetchableURL, isPdfAttachment, pdfURL, queueNotice } from './core.js';
import { hash } from './hash.js';
import { validPublicTarget } from './web-announcements.js';

// A single rotation across the account, not one extra request per site.
export const PDF_INTERVAL = 6 * 3600000;
export const PDF_LIMIT = 1024 * 1024;
const WATCH_LIMIT = 12;
const clean = value => String(value || '').slice(0, 2048).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
  .trim().split(/\s+/).map(word => /@|https?:\/\/|\b\d{9,}\b|(?:token|password|secret|api_key)=/i.test(word) ? '…' : word).join(' ');

export function pdfChanges(state) {
  return Object.values(state.platforms || {}).flatMap(record => record.pdfChanges || [])
    .sort((a, b) => b.at - a.at).slice(0, 12);
}

// Only download links which the user's own site already exposed. Never replay
// browser controls, a logged download action, another host's URL or a signed URL.
function targetOf(platform, file) {
  try {
    if (file.browserOnly || file.size > PDF_LIMIT || !isPdfAttachment(file)) return;
    const url = new URL(fetchableURL(file.url));
    const base = new URL(platform.base_url);
    if (url.origin !== base.origin || !validPublicTarget(url)) return;
    url.hash = '';
    if (platform.type === 'moodle') {
      if (!platform.token || !/\/webservice\/pluginfile\.php(?:\/|$)/i.test(url.pathname)) return;
    } else if (platform.type !== 'webpages' || !(pdfURL(url.href) ||
        file.extension === 'pdf' && url.href === base.href ||
        /\/(?:download[^/]*|attachments?)(?:\/|$)/i.test(url.pathname))) return;
    return url.href;
  } catch { return; }
}

export function nextPdf(state, active, now, available = () => true) {
  if (!state.armed || !state.startedAt || now - (state.pdfCheckAt || state.startedAt) < PDF_INTERVAL) return;
  const sites = Object.keys(active).filter(site => {
    const record = state.platforms[site];
    return !active[site].paused && ['webpages', 'moodle'].includes(active[site].type) && record?.items &&
      record.lastSuccess && record.lastSuccess <= now && now - record.lastSuccess < PDF_INTERVAL &&
      !record.error && !record.partial?.length && !record.healthIncident && !record.networkRetryAt &&
      !record.readRetry && !record.ubysAuthCheck;
  }).sort((a, b) => (state.platforms[a].pdfCheckedAt || 0) - (state.platforms[b].pdfCheckedAt || 0));
  for (const site of sites) {
    const record = state.platforms[site], seen = new Set();
    let best;
    entries: for (const entry of Object.values(record.items).reverse()) {
      if (entry.missingSince || !entry.item) continue;
      for (const file of entry.item.files || []) {
        const url = targetOf(active[site], file);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        const id = hash(url), key = hash(`${site}/${file.url}/${file.version}`);
        const previous = record.pdfWatch?.[id], checked = previous?.at || 0;
        if (!state.fileJobs[key] && !(state.archive[key]?.size > PDF_LIMIT) && now - checked >= PDF_INTERVAL &&
            (!best || checked < best.checked)) {
          // Occasionally compare bytes even if an origin keeps reusing a stale ETag.
          const tag = previous?.verifiedAt && now - previous.verifiedAt < 86400000 ? previous.etag : undefined;
          best = { site, file, item: entry.item, url, id, key, checked, tag };
        }
        if (seen.size >= WATCH_LIMIT) break entries;
      }
    }
    if (best && available(site)) return best;
  }
}

function remember(record, id, sample) {
  const watch = record.pdfWatch ||= {};
  delete watch[id];
  watch[id] = sample;
  const keys = Object.keys(watch);
  if (keys.length > WATCH_LIMIT) delete watch[keys[0]];
}

export function markPdfCheck(state, candidate, now) {
  const record = state.platforms[candidate.site];
  state.pdfCheckAt = record.pdfCheckedAt = now;
  // A broken file or a 304 must not monopolize the next turn.
  remember(record, candidate.id, { ...record.pdfWatch?.[candidate.id], at: now });
}

export function completePdf(bytes) {
  if (!bytes?.length || bytes.length > PDF_LIMIT) return false;
  const decoder = new TextDecoder();
  return /^\s*%PDF-[12]\.\d/.test(decoder.decode(bytes.subarray(0, 64))) &&
    /startxref\s+\d+\s+%%EOF\s*$/.test(decoder.decode(bytes.subarray(-1024)));
}

// Archived versions are read locally only when the digest changes. For files
// without an archive retain a small, sanitized excerpt in the encrypted state.
async function sampleText(bytes) {
  if (!completePdf(bytes) || bytes.length > 512 * 1024) return;
  let doc;
  try {
    doc = await getDocumentProxy(bytes.slice(), { useWasm: false, isEvalSupported: false, useWorkerFetch: false, verbosity: 0 });
    const pages = [];
    for (let i = 1; i <= Math.min(2, doc.numPages); i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(clean(content.items.slice(0, 256).map(part => part.str?.slice(0, 512)).join(' ')).slice(0, 512));
    }
    return { count: doc.numPages, pages };
  } catch { /* Images, encrypted or unsupported PDFs still have byte fingerprints. */ }
  finally { if (doc) await doc.cleanup().catch(() => {}); }
}

function difference(before, after) {
  const unavailable = 'PDF değişti. Metin karşılaştırılamadı.';
  if (!before || !after) return unavailable;
  if (before.count !== after.count) return `Sayfa sayısı ${before.count} → ${after.count}`;
  if (!before.pages.some((page, i) => page && after.pages[i])) return unavailable;
  for (const [index, page] of before.pages.entries()) {
    const next = after.pages[index];
    if (!page || !next || page === next) continue;
    let i = 0;
    while (page[i] && page[i] === next[i]) i++;
    const excerpt = text => (i > 35 ? '…' : '') + text.slice(Math.max(0, i - 35), i + 55) + (text.length > i + 55 ? '…' : '');
    return `${index + 1}. sayfa · ${excerpt(page)} → ${excerpt(next)}`;
  }
  return 'PDF değişti. Okunabilen metin örneğinde fark bulunamadı.';
}

export async function observePdf(state, platform, job, store, now, { bytes, sha, headers, archived }) {
  const { platform: site, file, item, key } = job, record = state.platforms[site];
  const url = targetOf(platform, file);
  if (!record || !url || !completePdf(bytes)) return false;
  const id = hash(url), previous = record.pdfWatch?.[id], prior = previous?.sha || state.archive[key]?.sha;
  const changed = prior && prior !== sha;
  const tag = headers?.get('etag');
  const sample = { at: now, sha, ...(/^"[!#-~]{1,120}"$/.test(tag) ? { etag: tag, verifiedAt: now } : {}) };
  if (!archived) sample.text = prior === sha ? previous?.text : await sampleText(bytes);
  if (changed) {
    let before = previous?.text;
    if (!before && archived) {
      try { before = await sampleText(await store.read(`file/${prior}`)); } catch { /* no previous text */ }
    }
    const summary = difference(before, before && archived ? await sampleText(bytes) : sample.text);
    const title = clean(file.name || item.title).slice(0, 180) || 'PDF', course = clean(item.course).slice(0, 120);
    const event = { id: hash([site, id, prior, sha, now]), site, title, course, at: now, summary };
    record.pdfChanges = [event, ...(record.pdfChanges || [])].slice(0, 12);
    // If the source also announced this update, keep its existing mail.
    const announced = Object.values(state.pending).some(change => change.platform === site &&
      change.item.files?.some(other => other.url === file.url));
    if (!announced) queueNotice(state, `pdf/${event.id}`, site, `PDF güncellendi · ${title}`,
      [course, 'Aynı bağlantıdaki PDF değişti. Ayrıntıları Kadran’da görebilirsin.'].filter(Boolean).join('\n'), now, { once: true });
  }
  remember(record, id, sample);
  return Boolean(changed);
}
