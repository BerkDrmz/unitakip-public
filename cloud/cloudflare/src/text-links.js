// Shared by the Worker and React so both recognize the same URLs.
export const SECRET_QUERY = /^(?:token|wstoken|privatetoken|sesskey|password|sifre|code|access_token|refresh_token|id_token|client_secret|logintoken|__RequestVerificationToken)$/i;
const BLOCKED_FILE = /(?:^|[^a-zçğıöşü])(?:logout|signout|cikis|çıkış|delete|sil|remove|kaldir|kaldır|action)(?:$|[^a-zçğıöşü])/i;

export function decodedPath(url) {
  try { return decodeURIComponent(url.pathname); } catch { return url.pathname; }
}

export function safeResourceTarget(value, base) {
  if (!value || /^\s*#/.test(value)) return null;
  let url;
  try { url = new URL(value, base); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  if (BLOCKED_FILE.test(decodedPath(url)) || [...url.searchParams].some(([key, value]) =>
    /^(?:action|do|op|cmd|module)$/i.test(key) ? BLOCKED_FILE.test(value) : BLOCKED_FILE.test(key))) return null;
  return url;
}

export function publicResourceHost(url) {
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  return host.includes('.') && !/^\d+(?:\.\d+){3}$/.test(host) && !host.includes(':') &&
    !/(?:^|\.)(?:localhost|local|internal|lan|home|test|example|invalid)$/.test(host);
}

export function resourceFragment(target) {
  return /^#(?:gid=\d+(?:&range=[A-Za-z0-9:$%]+)?|page=\d+|slide=id\.[\w.-]+)$/i.test(target.hash) ? target.hash : '';
}

// Match a complete HTTPS URL, www address, or domain with a path. Avoid file names and email addresses.
const ADDRESS = /(?:^|[\s(<\[{"'“‘«:;,])((?:https:\/\/|www\.|(?:[a-z0-9-]+\.)+[a-z]{2,63}\/)[^\s<>"'“”‘’«»\u200b-\u200f]+)/giu;

export function* plainTextLinks(value) {
  if (!value || !value.includes('.')) return;
  for (const match of value.matchAll(ADDRESS)) {
    const raw = match[1];
    if (raw.length > 2048 || raw.includes('\\')) continue;
    let label = raw.replace(/[.,;:!?\]}…]+$/u, '');
    // Keep balanced parentheses inside a URL, e.g. a Wikipedia article.
    const extra = (label.match(/\)/g) || []).length - (label.match(/\(/g) || []).length;
    if (extra > 0) label = label.replace(/\)+$/, tail => tail.slice(0, Math.max(0, tail.length - extra)));
    const target = safeResourceTarget(/^https:\/\//i.test(label) ? label : 'https://' + label);
    if (!target || !publicResourceHost(target)) continue;
    const start = match.index + match[0].length - raw.length;
    const end = start + label.length;
    const original = target.href;
    target.hash = resourceFragment(target);
    for (const key of [...target.searchParams.keys()]) if (SECRET_QUERY.test(key)) target.searchParams.delete(key);
    yield { start, end, href: target.href, label: original === target.href ? label : target.href };
  }
}
