import { load as parse } from 'cheerio/slim';
import { MonitorError } from './core.js';

/*
  Güncel ayrıştırıcıyla da güvenilmeyen sayfalarda bellek ve işlem süresini sınırla.
*/
export const MAX_TAGS = 60_000, MAX_DEPTH = 512;
const reject = () => new MonitorError('size', 'Sayfa yapısı okunamayacak kadar büyük.');

export function load(html, ...options) {
  if (typeof html === 'string') {
    let tags = 0;
    const tag = /<[a-z]/gi;
    while (tag.test(html)) if (++tags > MAX_TAGS) throw reject();
  }
  const $ = parse(html, ...options), stack = [[$.root()[0], 0]];
  while (stack.length) {
    const [node, depth] = stack.pop();
    if (depth > MAX_DEPTH) throw reject();
    for (const child of node.children) if (child.children) stack.push([child, depth + 1]);
  }
  return $;
}
