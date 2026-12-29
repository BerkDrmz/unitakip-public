// ÜBYS'ye panelden ilk girişte izlenecek sayfaları bulur: öğrenci ekranından "Ders İşlemlerim"e,
// oradan geçerli dönemin not tablosuna ve ders sayfalarına gider. Yalnızca okur; en fazla dört istek yapar.
import { load } from './html.js';
import { SiteClient } from './http.js';
import { assertLoggedIn } from './core.js';
import { MAX_PAGES, PRESETS, pageKey, retirePages } from './sites.js';

const ORIGIN = new URL(PRESETS['bartin-ubys'].base_url).origin;
const CLASSES = '/AIS/Student/Class/Index', DETAIL = '/AIS/Student/Class/ClassDetail', STUDENT = '/AIS/Student/Home/Index';
const PREFIX = 'oto-';
const slug = value => String(value).toLocaleLowerCase('tr').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

function sameSite(href, base, path) {
  try {
    const url = new URL(href, base);
    return url.origin === ORIGIN && url.pathname === path && !url.username && !url.password ? url : null;
  } catch { return null; }
}

/** "Ders İşlemlerim" sayfasındaki dönem tablosunu izlenecek sayfalara çevirir. */
export function ubysPageList(html, address) {
  const $ = load(html);
  for (const table of $('table[id]').toArray()) {
    const id = $(table).attr('id'), term = /^(Guz|Bahar|Yaz)(\d{4})table$/i.exec(id);
    if (!term) continue;
    const season = slug(term[1] + '-' + term[2]), courses = [], seen = new Set();
    for (const link of $(table).find('a[data-class-id][href]').toArray()) {
      const url = sameSite($(link).attr('href'), address, DETAIL);
      if (!url?.searchParams.get('classId') || seen.has(url.href)) continue;
      seen.add(url.href);
      const code = $(link).text().trim().replace(/\s+/g, ' '), name = $(link).closest('tr').children('td').eq(1).text().trim().replace(/\s+/g, ' ');
      if (code && name) courses.push({ id: `${PREFIX}ders-${slug(code)}-${season}`, url: url.href, kind: 'course_materials', course_name: name.slice(0, 200),
        track_text: false, track_tables: false, track_links: true });
    }
    if (!courses.length) continue;
    // Site başına sayfa sınırı: ilk sayfa bütün derslerin notudur, kalan yer derslerin kendi sayfalarına ayrılır.
    return [{ id: `${PREFIX}notlar-${season}`, url: address, kind: 'grade', content_selector: `#${id}`,
      track_text: false, track_links: false, key_columns: [0] }, ...courses.slice(0, MAX_PAGES - 1)];
  }
  return [];
}

/** Elle veya bilgisayardan seçilmiş sayfalara dokunulmaz. */
export const automaticUbysPages = site => site.preset === 'bartin-ubys' && (site.pages || []).every(page =>
  String(page.id || '').startsWith(PREFIX) || pageKey(page.url) === pageKey(site.base_url));

export async function findUbysPages(site, cookies, fetcher, now = Date.now()) {
  const platform = { ...PRESETS['bartin-ubys'], cookies };
  const client = new SiteClient(platform, { ...(fetcher && { fetcher }), deadline: now + 65000, budget: { used: 0, limit: 6 } });
  const read = async path => {
    const page = await client.request(new URL(path, ORIGIN).href, { attempts: 1, timeoutMs: 15000 });
    assertLoggedIn(page.text, platform);
    return page;
  };
  const known = (site.pages || []).map(page => sameSite(page.url, ORIGIN, CLASSES)).find(Boolean);
  const queue = [...new Set([known?.href, STUDENT, CLASSES].filter(Boolean))], visited = new Set();
  while (queue.length && visited.size < 4) {
    const target = new URL(queue.shift(), ORIGIN).href;
    if (visited.has(target)) continue;
    visited.add(target);
    let page;
    try { page = await read(target); } catch (error) { if (error.code === 'network' || error.code === 'site') continue; throw error; }
    const pages = ubysPageList(page.text, page.url);
    if (pages.length) return { pages, cookies: client.cookies };
    const $ = load(page.text);
    const next = $('a[href]').toArray().map(a => sameSite($(a).attr('href'), page.url, CLASSES)).find(url => url?.searchParams.get('sapid'));
    if (next) queue.unshift(next.href);
  }
  return { pages: [], cookies: client.cookies };
}

/** Bulunan sayfaları siteye yazar. Yeni dönemde eski dönemin sayfaları sessizce bırakılır. */
export function setUbysPages(state, site, pages, now = Date.now()) {
  if (!pages.length) return false;
  retirePages(state, site, pages, now);
  site.pages = pages;
  if (state.siteTests) delete state.siteTests[site.id];
  return true;
}
