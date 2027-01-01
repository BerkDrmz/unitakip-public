import { hash } from './hash.js';
import { announcementDateKey } from './web-announcements.js';

const normalize = value => String(value || '').normalize('NFC').toLocaleLowerCase('tr-TR')
  .replace(/[“”‘’"'«»]/g, '').replace(/\s+/g, ' ').trim();
const WINDOW = 48 * 3600000;

// Only called for public feeds or public bulletin indexes. Never use fuzzy
// title similarity for course material, grade changes or personal deadlines.
function keys(item) {
  if (!['announcement', 'news'].includes(item.kind) || item.course || item.dueAt ||
      item.announcementId || item.files?.length || item.links?.length || !item.url) return [];
  const title = normalize(item.title);
  if (!title) return [];
  let url;
  try { url = new URL(item.url); } catch { return []; }
  if (url.protocol !== 'https:' || url.username || url.password) return [];
  for (const name of [...url.searchParams.keys()]) if (/^(utm_.*|fbclid|gclid)$/i.test(name)) url.searchParams.delete(name);
  const result = [];
  if (url.pathname !== '/' || url.search) result.push(JSON.stringify([item.kind, title, 'url', url.href]));
  if (title.length >= 28 && title.split(' ').length >= 4) {
    const date = item.publishedAt > 0 && item.publishedAt < 8e15
      ? new Date(item.publishedAt + 10800000).toISOString().slice(0, 10)
      : announcementDateKey((item.fields?.Tarih || item.date || '').toString().split(' ')[0]);
    const summary = normalize(item.body);
    if (date) result.push(JSON.stringify([item.kind, title, 'date', date]));
    else if (summary.length >= 48 && summary !== title) result.push(JSON.stringify([item.kind, title, 'text', summary.slice(0, 400)]));
  }
  return result;
}

export function storyIdentity(item) {
  const storyKeys = keys(item).map(k => hash(k).slice(0, 32));
  return storyKeys.length ? { storyKeys } : {};
}

export function storySources(entry, sites) {
  if (!(entry.storyPlatforms?.length > 1)) return '';
  const names = entry.storyPlatforms.map(id => sites?.find(s => s.id === id)?.name).filter(Boolean);
  return names.length > 1 ? 'Kaynaklar · ' + names.join(' · ') : '';
}

// Keep a source's own record intact. Group only for display, after the
// dashboard has already applied its public-site and URL disclosure checks.
export function linkStories(sites) {
  const index = new Map();
  for (const site of sites) {
    if (site.login !== 'not_needed' || site.type !== 'webpages') continue;
    for (const [list, kind] of [[site.updates, 'news'], [site.announcements, 'announcement']]) {
      for (const item of list || []) {
        if (item.kind && item.kind !== kind) continue;
        const ids = keys({ ...item, kind });
        if (!ids.length) continue;
        const first = ids.map(id => index.get(id)).find(Boolean);
        if (!first) {
          const group = { site: site.id, item, seen: new Set([site.id]) };
          for (const id of ids) index.set(id, group);
        } else if (!first.seen.has(site.id)) {
          first.seen.add(site.id);
          const story = first.item.story ||= [first.site, first.item.id].join('/');
          item.story = story;
        }
      }
    }
  }
}

// Keep original jobs until SMTP accepts the whole batch. A later round can
// attach another source to a sent entry without delaying the first delivery.
export function groupDeliveries(state, due, now) {
  const members = new Map(), primary = [], index = new Map(), sent = new Map();
  if (!due.some(change => change.storyKeys)) return { primary: due, members };
  for (const entry of state.activity || []) {
    if (entry.sentAt < now - WINDOW || entry.sentAt > now) continue;
    for (const key of entry.storyKeys || []) sent.set(key, entry);
  }
  for (const change of due) {
    if (!change.storyKeys) { primary.push(change); continue; }
    const previous = change.storyKeys.map(key => sent.get(key)).find(Boolean);
    if (previous && previous.platform !== change.platform && !previous.storyPlatforms?.includes(change.platform)) {
      previous.storyPlatforms ||= [previous.platform];
      previous.storyPlatforms.push(change.platform);
      delete state.pending[change.id];
      continue;
    }
    const first = change.storyKeys.map(key => index.get(key)).find(Boolean);
    if (!first || first.storyPlatforms.includes(change.platform) || Math.abs(first.detectedAt - change.detectedAt) > WINDOW) {
      const copy = { ...change, storyPlatforms: [change.platform] };
      primary.push(copy);
      members.set(copy, [change]);
      for (const key of change.storyKeys) index.set(key, copy);
    } else {
      first.storyPlatforms.push(change.platform);
      members.get(first).push(change);
    }
  }
  for (const entry of members.keys()) entry.sourceLine = storySources(entry, state.sites);
  return { primary, members };
}
