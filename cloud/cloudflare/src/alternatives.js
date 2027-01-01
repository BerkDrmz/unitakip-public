// Only public, publisher-advertised links. No search provider, guessed endpoints or session replay.
import { validPublicTarget } from './web-announcements.js';
import { decodedPath } from './text-links.js';
import { hash } from './hash.js';

const DAY = 86400000;
const MAX = 5;
const RETENTION = 30 * DAY;
const PRIORITY = ['feed', 'archive', 'source', 'docs'];
const FORMATS = new Set(['application/rss+xml', 'application/atom+xml']);
const ARCHIVE = /\/(?:duyuru(?:lar)?|duyuru-arsiv|announcements?|notices|haberler|news|updates|changelog|releases|blog)(?:\.html?)?\/?$/i;
const FEED = /\/(?:(?:feed|rss2?|atom)(?:\.(?:xml|rss|atom))?|[^/]+\.(?:rss|atom))\/?$/i;
const DOCS = /\/(?:open-data|acik-veri|api-docs|api\/docs|developers|developer\/docs)\/?$/i;
const SENSITIVE = /(?:^|[/.;_-])(?:account|oauth2?|login|logout|giris|register|session|private|password|auth|unsubscribe|activate|token|admin|reset-password|api-key|settings|profile|users?|callback|download|redirect|shared?|invite|signout|sign-in)(?=$|[/.;_-])/i;

function target(href, base) {
  if (typeof href !== 'string' || !href.trim() || href.length > 640 || /[\\\x00-\x20#]/.test(href)) return;
  try {
    const url = new URL(href, base);
    if (!validPublicTarget(url) || url.href.length > 640 ||
        (url.search && !/^\?feed=(?:rss2?|atom)$/i.test(url.search))) return;
    const path = decodedPath(url);
    if (SENSITIVE.test(path) || /[%\\;@?#\x00-\x1f]|[a-zA-Z0-9_-]{40,}|\d{9,}/.test(path)) return;
    return url;
  } catch { return; }
}

function key(url) { return url.origin + url.pathname.replace(/\/+$/, '') + url.search; }
const identity = site => hash([site.base_url, site.type, (site.pages || []).map(p => p?.url)]);
function fresh(state, site, now) {
  const data = state.sourceHints?.[site.id];
  return data && data.at <= now && now - data.at < RETENTION && data.identity === identity(site) ? data : null;
}

// Links from other domains are shown for inspection only, never fetched by discovery.
export function advertisedLinks($, page, header = '') {
  const result = new Map();
  const base = new URL(page);
  function offer(href, kind) {
    const url = target(href, base);
    if (!url || key(url) === key(base) || /(?:comments?|yorum)/i.test(url.pathname)) return;
    const old = result.get(url.href);
    if (!old || PRIORITY.indexOf(kind) < PRIORITY.indexOf(old.kind)) result.set(url.href, { kind, url: url.href });
  }
  // HTTP Link values are untrusted. Accept only complete, simple declarations.
  for (const link of String(header || '').slice(0, 4096).split(/,(?=\s*<)/).slice(0, 12)) {
    const href = link.match(/^\s*<([^<>]+)>/i)?.[1];
    if (href && /;\s*rel\s*=\s*"?alternate"?(?:;|\s|$)/i.test(link) &&
        /;\s*type\s*=\s*"?application\/(?:rss|atom)\+xml"?(?:;|\s|$)/i.test(link)) offer(href, 'feed');
  }
  if ($ && !$('feed,rss').length) {
    $('link[href],a[href],blockquote[cite]').slice(0, 500).each((_, node) => {
      const link = $(node);
      if (node.name === 'blockquote') return offer(link.attr('cite'), 'source');
      const href = link.attr('href');
      const rel = (link.attr('rel') || '').toLowerCase().split(/\s+/);
      const type = (link.attr('type') || '').split(';')[0].trim().toLowerCase();
      if (rel.includes('alternate') && FORMATS.has(type)) {
        if (!/comments?|yorum/i.test(link.attr('title') || '')) offer(href, 'feed');
        return;
      }
      if (rel.includes('service-doc') || rel.includes('service-desc')) return offer(href, 'docs');
      if (node.name !== 'a') return;
      const label = (link.attr('aria-label') || link.attr('title') || link.text()).trim().slice(0, 96);
      if (/comments?|yorum/i.test(label)) return;
      let kind;
      if (FEED.test(href) || /^(?:rss(?: 2\.0)?|atom|rss feed|rss akışı)$/i.test(label)) kind = 'feed';
      else if (ARCHIVE.test(href)) kind = 'archive';
      else if (DOCS.test(href) || /^(?:API (?:docs|documentation|belgeleri)|açık veri|open data)$/i.test(label)) kind = 'docs';
      else if (rel.includes('via') || /^(?:asıl kaynak|kaynak|orijinal kaynak|original source|source|resm[iî] duyuru)$/i.test(label)) kind = 'source';
      if (kind && !link.closest('form,template,[hidden],[aria-hidden="true"]').length) offer(href, kind);
    });
  }
  return [...result.values()].sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind)).slice(0, MAX);
}

function collect(state, site, now, links, home = false) {
  const old = fresh(state, site, now);
  const entries = new Map();
  for (const item of [...links.map(link => ({ ...link, at: now, home })), ...(old?.entries || [])]) {
    if (now - item.at < RETENTION && !entries.has(item.url)) entries.set(item.url, item);
  }
  const store = state.sourceHints ||= {};
  store[site.id] = {
    identity: identity(site), at: now, homeAt: home ? now : old?.homeAt || 0,
    entries: [...entries.values()].sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind)).slice(0, MAX),
  };
}

function rememberIndex(state, origin, now, links) {
  for (const sibling of state.sites || []) {
    if (!sibling.paused && URL.canParse(sibling.base_url) && new URL(sibling.base_url).origin === origin) {
      collect(state, sibling, now, links, true);
    }
  }
}

// Called only for an anonymous document that has already passed the regular login checks.
export function watchPublicLinks(state, id, client, platform, now) {
  const site = state.sites?.find(s => s.id === id);
  if (!site || site.paused || platform.type !== 'webpages' || platform.token ||
      platform.cookies?.length || platform.session_check_url || site.preset) return;
  let remaining = 3;
  client.observeHeader = (url, header) => {
    const links = advertisedLinks(null, url, header);
    if (links.length) collect(state, site, now, links);
  };
  client.observePublic = (response, $) => {
    if (remaining-- <= 0) return;
    const links = advertisedLinks($, response.url, response.headers?.get?.('link'));
    if (!links.length) return;
    const url = new URL(response.url);
    if (url.href === url.origin + '/') rememberIndex(state, url.origin, now, links);
    else collect(state, site, now, links);
  };
}

export const sourceFailure = code => ['blocked','site','network','partial','maintenance','size'].includes(code);

export function alternativeSources(state, site, now = Date.now()) {
  const data = fresh(state, site, now);
  if (!URL.canParse(site.base_url)) return { links: [], checkedAt: null };
  const base = new URL(site.base_url);
  const codex = base.origin === 'https://opentherank.com' && /^\/(?:[a-z]{2}\/)?codex-reset\/?$/i.test(base.pathname);
  if (!data?.entries?.length && !codex) return { links: [], checkedAt: data?.homeAt || null };
  const known = new Set();
  for (const entry of state.sites || []) {
    for (const value of [entry.base_url, ...(entry.pages || []).map(page => page?.url)]) {
      if (URL.canParse(value)) known.add(key(new URL(value)));
    }
  }
  const available = [];
  // The publisher explicitly credits this account. It is a manual reference, not a feed.
  if (codex && !known.has('https://x.com/thsottiaux')) {
    available.push({ kind: 'source', url: 'https://x.com/thsottiaux', via: 'reference', addable: false });
    known.add('https://x.com/thsottiaux');
  }
  for (const item of data?.entries || []) {
    const url = target(item.url, base);
    if (!url || known.has(key(url)) || !PRIORITY.includes(item.kind) || !(item.at <= now && now - item.at < RETENTION)) continue;
    known.add(key(url));
    available.push({ kind: item.kind, url: url.href, via: item.home ? 'home' : 'page',
      addable: url.origin === base.origin && ['archive', 'feed'].includes(item.kind) && !site.preset });
  }
  return { links: available.slice(0, MAX), checkedAt: data?.homeAt || null };
}

// A separate public homepage can advertise an alternative when a deep link fails.
// One origin per completed round, at most once a day per origin. Never try guessed paths.
export async function searchHomepage(state, failed, now, read) {
  const origins = new Set();
  for (const site of state.sites || []) {
    const at = fresh(state, site, now)?.homeAt;
    if (at && now - at < DAY && URL.canParse(site.base_url)) origins.add(new URL(site.base_url).origin);
  }
  for (const site of state.sites || []) {
    if (site.paused || !failed.has(site.id) || !URL.canParse(site.base_url)) continue;
    const url = new URL(site.base_url);
    if (origins.has(url.origin) || !validPublicTarget(url) ||
        alternativeSources(state, site, now).links.some(item => item.addable)) continue;
    const home = url.origin + '/';
    let links = [];
    try {
      const { $, headers } = await read(home);
      links = advertisedLinks($, home, headers?.get?.('link'));
    } catch { /* A missing public index never replaces the original failure. */ }
    rememberIndex(state, url.origin, now, links);
    return;
  }
}
