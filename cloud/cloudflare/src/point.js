// Nokta, kullanıcının belirttiği sabit metindir. Seçici veya düzenli ifade çalıştırılmaz.
const clean = value => value.normalize('NFC').replace(/\s+/gu, ' ').trim();
const fold = value => value.toLowerCase().replace(/i\u0307|ı/g, 'i');
export function pointLabel(value) {
  if (typeof value !== 'string' || value.length > 160 || /[\p{Cc}\p{Cf}<>]|:\/\//u.test(value)) return '';
  const label = clean(value);
  return label.length >= 2 && label.length <= 80 && /\p{L}/u.test(label) ? label : '';
}

// Sadece daha önce anonim olarak okunan satırlardan örnek ver. Öneri için sayfayı tekrar indirme.
export function pointSuggestions(items) {
  const options = new Map();
  for (const item of items.slice(0, 60)) {
    if (!item.publicPage) continue;
    const values = item.kind === 'table_row' ? [Object.values(item.fields || {})[0]]
      : (item.body || '').slice(0, 2400).split('\n', 24).map(line => line.match(/^([^:]{2,80})\s*:\s*\S/u)?.[1]);
    for (const value of values) {
      const label = pointLabel(value);
      if (!label) continue;
      const key = fold(label);
      options.set(key, options.has(key) ? null : label);
    }
  }
  return [...options.values()].filter(Boolean).slice(0, 5);
}

const block = new Set('div p main section article h1 h2 h3 h4 h5 h6 li ol ul table tr dt dd pre br hr address figure'.split(' '));
const ignored = new Set('head title script style template noscript iframe svg form input textarea select button nav footer'.split(' '));
const word = /[\p{L}\p{N}]/u;
const skip = node => {
  const a = node.attribs || {};
  return ignored.has(node.name) || a.hidden != null || a['aria-hidden'] === 'true' ||
    /^(?:timer|navigation|banner)$/i.test(a.role) || /(?:^|\s)(?:advertisement|cookie-banner|cookie-consent)(?:\s|$)/.test(a.class) ||
    /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(a.style);
};

// Tek geçiş. Tablo hücrelerini ve dt/dd çiftini birlikte, ayrı paragrafları ayrı oku.
// Sonuç yoksa veya seçim belirsizse null dön. Sayfanın tamamına sessizce geçme.
export function readPoint($, label) {
  const key = fold(pointLabel(label));
  if (!key || $('rss,feed').length) return null;
  let buffer = '', found = null, invalid = false;
  function flush() {
    const line = clean(buffer);
    buffer = '';
    if (!line) return;
    const lower = fold(line);
    let i = lower.indexOf(key);
    while (i >= 0) {
      const end = i + key.length;
      if (!(word.test(key[0]) && i && word.test(lower[i - 1])) &&
          !(word.test(key.at(-1)) && end < lower.length && word.test(lower[end]))) {
        const rest = lower.slice(0, i) + lower.slice(end);
        if (found || line.length > 400 || !word.test(rest)) invalid = true;
        found = line;
        return;
      }
      i = lower.indexOf(key, end);
    }
  }
  function visit(node, row = false) {
    if (invalid) return;
    if (node.type === 'text') { buffer += ' ' + node.data; return; }
    if (!node.children || skip(node)) return;
    const group = node.name === 'tr' || node.attribs?.role === 'row' ||
      (/(?:^|[\s_-])row(?:\s|$)/i.test(node.attribs?.class) &&
       node.children.filter(child => child.type === 'tag' && !skip(child)).length === 2);
    const split = !row && (group || block.has(node.name));
    if (split && node.name !== 'dd') flush();
    for (const child of node.children) visit(child, row || group);
    if (split && node.name !== 'dt') flush();
  }
  if (!$.root().children().length) {
    for (const match of $.root().text().matchAll(/[^\r\n]+/g)) {
      buffer = match[0];
      flush();
      if (invalid) break;
    }
  } else {
    visit($.root()[0]);
    flush();
  }
  return invalid ? null : found;
}
