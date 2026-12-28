import { load } from 'cheerio/slim';
import { publicResourceHost, safeResourceTarget, SECRET_QUERY } from './text-links.js';

export const PUBLIC_ANNOUNCEMENTS_FORMAT = 'public-announcements-v1:';
export const NEWS_FORMAT = 'public-news-v1:';
// One feed should fit in a single existing mail batch.
const NEWS_LIMIT = 30;
const NEWS_PATH = /(?:^|\/)(?:haber(?:ler)?|news|articles?|posts?|stories|gundem|ekonomi|teknoloji|blog)\/[^/]/i;
const NEWS_CARD = 'article, [itemtype$="/NewsArticle"], .news-item, .news-card, .haber, .haber-item, .entry-title, .post-title, .headline';
const NEWS_HEADING = 'h1,h2,h3,h4,[itemprop="headline"],[role="heading"]';
const LIST_PATH = /(?:^|\/)(?:(?:duyuru(?:lar)?|announcements?|notices?|ilanlar)(?:[-_]arsiv)?|(?:announcement|notice)[-_]archive)(?:\.[a-z0-9]+)?\/?$/i;
const DETAIL_PATH = /(?:^|\/)(?:duyuru(?:lar)?|announcements?|notices?|ilanlar|duyuru[-_]detay)\/[^/]/i;
const ANNOUNCEMENT_LABEL = /duyuru|announcements?|\bnotices?\b|\bilanlar\b/i;
const IGNORE = 'nav, header, footer, [role="navigation"], .sidebar, .pagination, .kategoriler, .quickMenu';
const ROW = 'li, tr, article, [role="listitem"], .duyuru, .announcement-item, .notice-item, .list-item';
const EXCLUDED_LINK = /(?:^|\/)(?:logout|log-out|signout|delete|remove|cikis|sil)(?:[/.\-_]|$)/i;
const FILE_PATH = /\.(?:pdf|docx?|xlsx?|zip|jpg|png)$/i;

const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

export function validPublicTarget(url) {
  return url.href.length <= 2048 && publicResourceHost(url) && Boolean(safeResourceTarget(url.href)) &&
    ![...url.searchParams.keys()].some(key => SECRET_QUERY.test(key) || /^(?:api[_-]?key|signature|x-amz-signature|secret|session(?:id)?|auth|jwt)$/i.test(key));
}

function sameSiteURL(value, base) {
  if (!value) return null;
  try {
    const root = new URL(base);
    const url = new URL(value, root);
    if (url.origin !== root.origin || !validPublicTarget(url) || EXCLUDED_LINK.test(url.pathname)) return null;
    url.hash = '';
    return url;
  } catch { return null; }
}

function htmlDate($, link) {
  const row = link.closest(ROW);
  const time = row.find('time').first();
  const date = row.find('.tarih, .calendar, .date, [itemprop="datePublished"]').first();
  return text(time.attr('datetime') || time.text() || date.attr('content') || date.text() ||
    row.text().match(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}[./]\d{4})\b/)?.[0]);
}

// Links to an article (possibly on another publisher domain) only open in the browser.
// No Worker requests to these links, no credentials, tracking parameters or URL fragments.
function newsItem(href, base, title, body, date) {
  if (!href || /^\s*#/.test(href)) return null;
  let target;
  try { target = new URL(href, base); } catch { return null; }
  if (!validPublicTarget(target) || FILE_PATH.test(target.pathname)) return null;
  target.hash = '';
  for (const key of [...target.searchParams.keys()]) if (/^(?:utm_\w+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key)) target.searchParams.delete(key);
  title = text(title).slice(0, 260);
  if (target.href === base || !title || /^(?:devamı|daha fazla|read more|tümü|tüm haberler|son dakika|[\d\s]+)$/i.test(title)) return null;
  const publishedAt = Date.parse(/^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(date) ? announcementDateKey(date) : date);
  return { url: target.href, title, body: text(body).slice(0, 400), publishedAt: Number.isFinite(publishedAt) ? publishedAt : null };
}

function newsLinks($, base, explicit) {
  const found = new Map();
  const origin = new URL(base).origin;
  $('a[href]').each((_, element) => {
    const link = $(element);
    if (link.closest('nav,footer,aside,form,body > header,[role="navigation"],[hidden],[aria-hidden="true"],.pagination,.sidebar,.advertisement').length) return;
    const card = link.closest(NEWS_CARD);
    const heading = link.find(NEWS_HEADING).first();
    const href = link.attr('href');
    if (link.is('[rel~="author"],[rel~="tag"],[rel~="category"]') ||
        /(?:^|\/)(?:tags?|etiket|category|kategori|authors?|yazar(?:lar)?|topics?)\//i.test(href)) return;
    const headline = heading.length || link.closest(NEWS_HEADING).length || link.is('[rel~="bookmark"]');
    if (!headline && card.length && card.find(NEWS_HEADING + ',[rel~="bookmark"]').length) return;
    const article = card.length || link.is('[rel~="bookmark"]') || NEWS_PATH.test(href);
    if (!article && !(explicit && (headline || link.closest('main li').length))) return;
    const title = text(heading.text() || link.text() || link.attr('title') || link.attr('aria-label'));
    if (title.length < 5) return;
    const entry = newsItem(href, base, title, card.find('p').first().text(), htmlDate($, link));
    if (!entry || new URL(entry.url).origin !== origin) return;
    if (!found.has(entry.url)) found.set(entry.url, entry);
    if (found.size === NEWS_LIMIT) return false;
  });
  return found.size >= (explicit ? 1 : 2) ? [...found.values()] : null;
}

function feedText(value) {
  const snippet = String(value || '').slice(0, 4000);
  if (!/[<&]/.test(snippet)) return text(snippet);
  const $ = load(snippet, {}, false);
  $('script,style,iframe,noscript').remove();
  return text($.root().text());
}

function feedEntries(html, base, news) {
  // Read feed text with the HTML/XML parser. Entity declarations are never expanded or fetched.
  if (!/^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<(?:rss|feed)(?:\s|>)/i.test(html)) return null;
  if (news && !/<\/(?:rss|feed)\s*>/i.test(html)) return null;
  const $ = load(html, { xml: true }, false);
  const feed = $('rss > channel, feed').first();
  if (!feed.length) return null;
  const rows = feed.children('item, entry').slice(0, 100);
  const unique = new Map();
  rows.each((_, entry) => {
    const item = $(entry);
    const link = item.children('link').filter((_, element) => !$(element).attr('rel') || $(element).attr('rel') === 'alternate').first();
    const href = link.attr('href') || text(link.text());
    const title = text(item.children('title').first().text());
    const rawDate = text(item.children('pubDate, published, updated, dc\\:date').first().text());
    if (news) {
      const body = item.children('description, summary, content').first().text();
      const article = newsItem(href, base, feedText(title), feedText(body), rawDate);
      if (article && !unique.has(article.url)) unique.set(article.url, article);
      if (unique.size === NEWS_LIMIT) return false;
      return;
    }
    const url = sameSiteURL(href, base);
    const millis = Date.parse(rawDate);
    const date = Number.isFinite(millis) ? new Date(millis).toISOString().slice(0, 10) : '';
    if (title && url) unique.set(url.href, { title, url: url.href, date });
  });
  if (news && rows.length && !unique.size) return null;
  return [...unique.values()];
}

// Known routes identify detail links. On a listing page a dated row can point directly to a document or another path.
export function readPublicAnnouncements(html, base, mode = null) {
  const root = new URL(base);
  const news = mode === 'news' || mode === 'auto' &&
    !/(?:^|\.)(?:edu|ac)(?:\.[a-z]{2})?$/i.test(root.hostname) && !ANNOUNCEMENT_LABEL.test(root.pathname);
  const feed = feedEntries(html, base, news);
  if (feed !== null) return { entries: feed, next: null, news, feed: true };
  if (news && /^\s*(?:<\?xml\b|<(?:rss|feed)\b)/i.test(html)) return { entries: null, next: null, invalid: true };

  const $ = load(html);
  root.hash = '';
  const onList = LIST_PATH.test(root.pathname);
  const entries = new Map();
  let archive = null;
  if (mode !== 'news') $('a[href]').each((_, element) => {
    const link = $(element);
    const url = sameSiteURL(link.attr('href'), root);
    const title = text(link.text());
    if (!url || url.href === root.href || !title) return;
    const isListing = LIST_PATH.test(url.pathname);
    if (isListing) {
      if (!onList && !archive && !url.search) archive = url.href;
      return;
    }
    if (link.closest(IGNORE).length || title.length < 5 || /^\d{1,2}\s+\p{L}+$/u.test(title) || /^\d+$/u.test(title)) return;
    const date = htmlDate($, link);
    const region = link.closest('section, [role="region"], [role="list"][aria-label], [data-announcements]');
    const label = region.attr('aria-label') || region.children('h1,h2,h3,[role="heading"]').first().text();
    const namedRegion = region.is('[data-announcements]') || ANNOUNCEMENT_LABEL.test(text(label));
    const inAnnouncementList = link.closest('.duyurular, .duyurular_liste, .announcements, .notices').length > 0 ||
      (namedRegion && announcementDateKey(date) && !FILE_PATH.test(url.pathname) && !link.closest('aside,[hidden],[aria-hidden="true"]').length);
    if (!DETAIL_PATH.test(url.pathname) && !((onList || inAnnouncementList) && date && link.closest(ROW).length)) return;
    entries.set(url.href, { title, url: url.href, date });
  });

  const feeds = new Map();
  $('link[rel~="alternate"]').each((_, element) => {
    const link = $(element);
    const type = String(link.attr('type') || '').split(';')[0].trim().toLowerCase();
    const url = sameSiteURL(link.attr('href'), root);
    if (!url || !['application/rss+xml', 'application/atom+xml'].includes(type) ||
        (url.search && !/^\?feed=(?:rss2?|atom)$/i.test(url.search))) return;
    const label = `${link.attr('title') || ''} ${url.pathname}`;
    if (/comments?|yorum/i.test(label)) return;
    feeds.set(url.href, ANNOUNCEMENT_LABEL.test(label));
  });
  const primaryFeed = (news && !entries.size ? [...feeds].find(([, isAnnouncement]) => !isAnnouncement)?.[0] :
    [...feeds].find(([, isAnnouncement]) => isAnnouncement)?.[0]) ||
    (feeds.size === 1 ? feeds.keys().next().value : null);
  const next = archive || primaryFeed;
  const announcements = entries.size >= 2 || (onList && entries.size) ? [...entries.values()].slice(0, 100) : null;
  const articles = news && !announcements && !archive ? newsLinks($, base, mode === 'news') : null;
  return {
    entries: announcements || articles, news: Boolean(articles),
    nextNews: news && !archive && (mode === 'news' || !feeds.get(primaryFeed) && !announcements),
    next: next && next !== root.href && !FILE_PATH.test(new URL(next).pathname) ? next : null,
  };
}

export function announcementDateKey(date) {
  const short = String(date || '').match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (short) return `${short[3]}-${short[2].padStart(2, '0')}-${short[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}/.test(date || '') ? date.slice(0, 10) : '';
}
