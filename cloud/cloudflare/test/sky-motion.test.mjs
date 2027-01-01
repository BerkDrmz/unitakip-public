import test from "node:test";
import assert from "node:assert/strict";
import { frameHeight, glide, journey } from "../ui/src/ufuk/lib/sky-motion.js";

test("the camera keeps moving forward and its velocity stays continuous through the fog", () => {
  assert.equal(glide(0), 0);
  assert.equal(glide(1), 1);
  for (let i = 1; i <= 1000; i++) assert.ok(glide(i / 1000) > glide((i - 1) / 1000));
  const h = .00001;
  for (const p of [.18, .36, .54]) {
    const left = (glide(p) - glide(p - h)) / h;
    const right = (glide(p + h) - glide(p)) / h;
    assert.ok(Math.abs(left - right) < .001);
  }
});

test("normal trips keep their duration in both directions and day changes keep theirs", () => {
  for (const direction of [-1, 0, 1]) {
    const trip = journey(50, direction), duration = direction ? 1600 : 4500;
    assert.equal(trip.progress(45), 0);
    assert.equal(trip.progress(50 + duration / 2), .5);
    assert.equal(trip.progress(50 + duration), 1);
    assert.equal(trip.progress(6000), 1);
  }
});

test("repeated redirects never restart the timer or jump to the destination", () => {
  for (const direction of [-1, 0, 1]) {
    const trip = journey(100, direction);
    const here = trip.progress(450);
    trip.redirect(450);
    assert.equal(trip.progress(450), here);
    let last = here;
    for (let t = 460; t < 990; t += 10) {
      trip.redirect(t);
      const p = trip.progress(t);
      assert.ok(p > last && p < 1);
      last = p;
    }
    assert.equal(trip.progress(990), 1);
  }
  const almost = journey(0, 1);
  almost.redirect(1500);
  assert.equal(almost.progress(1550), 1550 / 1600);
});

test("a shorter Today scene reframes without a one-frame crop in either direction", () => {
  for (const [a,b] of [[800,920],[920,800]]) {
    let last = frameHeight(a,b,300,280);
    assert.equal(last, a);
    for (let t = 300; t <= 900; t += 1000 / 60) {
      const value = frameHeight(a,b,300,t);
      assert.ok(Math.abs(value - last) < 5.5);
      assert.ok((value - last) * (b - a) >= 0);
      last = value;
    }
    assert.equal(last,b);
  }
});

test("an immediate back tap returns from the current position, without a second flight", () => {
  const trip = journey(50, -1);
  const atTap = trip.progress(250);
  trip.redirect(250, true);
  assert.ok(trip.returning);
  assert.equal(trip.progress(250), atTap);
  assert.ok(trip.progress(400) < atTap);
  assert.equal(trip.progress(530), 0);
  assert.equal(trip.progress(8000), 0);
});
