import assert from "node:assert/strict";
import test from "node:test";
import { countdown } from "../ui/src/lib/countdown.js";

test("exam across the year boundary shows days separately from hours", () => {
  const due = Date.parse("2027-01-11T10:15:00+03:00");
  const value = countdown(due, Date.parse("2026-12-29T01:00:00+03:00"));
  assert.equal(value.days, 13);
  assert.equal(value.clock, "09:15:00");
  assert.equal(value.short, "13 gün 9 sa");
});

test("midnight, final second and expiration do not add or lose a day", () => {
  const due = Date.parse("2027-01-01T00:00:01+03:00");
  for (const [ms, days, clock] of [
    [86400000, 1, "00:00:00"], [86399000, 0, "23:59:59"], [2000, 0, "00:00:02"],
    [1000, 0, "00:00:01"], [1, 0, "00:00:01"], [0, 0, "00:00:00"], [-1, 0, "00:00:00"],
  ]) {
    const result = countdown(due, due - ms);
    assert.equal(result.days, days);
    assert.equal(result.clock, clock);
  }
});
