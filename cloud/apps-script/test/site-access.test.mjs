import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SiteClient, webSnapshot } from '../src/core.js';

const url = 'https://school.example.org/';
const site = { base_url: url, type: 'webpages', pages: [{ id: 'one', url, content_selector: 'main' }] };
const client = response => new SiteClient(site, () => response, () => 1000, () => {}, 60000);

test('only readable content is parsed, no rejected cookies are persisted', () => {
  const read = webSnapshot(site, client({ status: 200, text: '<main><p>Yeni ders programı</p></main>' }));
  assert.deepEqual(read.complete, ['one']);
  assert.ok(read.items.length);
  for (const [status, code] of [[401, 'auth'], [403, 'blocked']]) {
    const c = client({ status, headers: { 'Set-Cookie': 'x=denied; Path=/' } });
    assert.throws(() => webSnapshot(site, c), { code });
    assert.deepEqual(c.cookies, []);
  }
});
