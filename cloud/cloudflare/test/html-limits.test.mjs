import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlText, MonitorError } from '../src/core.js';
import { load, MAX_DEPTH, MAX_TAGS } from '../src/html.js';

const nested = n => '<div>'.repeat(n) + 'metin' + '</div>'.repeat(n);
const size = error => error instanceof MonitorError && error.code === 'size';

test('a hostile nested page is refused instead of overflowing the stack', () => {
  for (const depth of [MAX_DEPTH + 1, 3000, 50_000]) assert.throws(() => htmlText(nested(depth)), size);
});
test('a hostile wide page is refused before parsing', () => {
  const page = '<p><a>x</a></p>'.repeat(500_000), start = performance.now();
  assert.throws(() => load(page), size);
  assert.ok(performance.now() - start < 1000);
});
test('large but plausible pages, fragments and feeds are read as before', () => {
  assert.equal(htmlText(nested(MAX_DEPTH - 1)), 'metin');
  const rows = '<tr><td>a</td><td><a href="/x">b</a></td></tr>'.repeat(5000);
  assert.equal(load(`<table>${rows}</table>`)('a[href]').length, 5000);
  assert.ok(5000 * 4 < MAX_TAGS);
  assert.equal(load('<p>a</p><p>b</p>', {}, false)('p').length, 2);
  assert.equal(load('<rss><item><link>u</link></item></rss>', { xml: true }, false)('item > link').text(), 'u');
  assert.equal(htmlText(null), '');
});
