import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarLinks } from '../ui/src/lib/calendar-links.js';
import { CALENDAR_PATH, issueCalendarToken, verifyCalendarToken } from '../src/calendar.js';

test('Apple and Android open both signed feeds on this panel without changing the personal token', async () => {
  const secret = 'example'.repeat(8);
  const token = await issueCalendarToken(secret);
  const base = '/calendar/' + token;
  for (const [platform, scheme] of [['apple', 'webcal'], ['android', 'webcals']]) {
    for (const view of ['study', 'dates', 'all']) {
      const links = calendarLinks(base + '.ics', view, platform, 'https://panel.example.org:8443');
      const path = base + (view === 'all' ? '' : '.' + view) + '.ics';
      assert.equal(links.url, 'https://panel.example.org:8443' + path);
      assert.equal(links.app, scheme + '://panel.example.org:8443' + path);
      const match = CALENDAR_PATH.exec(new URL(links.app).pathname);
      assert.equal(match[2] || 'all', view);
      assert.equal(await verifyCalendarToken(match[1], secret), true);
    }
  }
});

test('invalid feeds, foreign destinations and unknown clients are never opened', () => {
  const origin = 'https://panel.example.org';
  const path = '/calendar/' + 'a'.repeat(43) + '.' + 'b'.repeat(43) + '.ics';
  for (const bad of [null, '', '/calendar/broken.ics', '//other.example.org' + path, path + '?x=1', path + '#x']) {
    assert.equal(calendarLinks(bad, 'dates', 'apple', origin), null);
  }
  assert.equal(calendarLinks(path, 'other', 'android', origin), null);
  assert.equal(calendarLinks(path, 'study', 'other', origin), null);
});
