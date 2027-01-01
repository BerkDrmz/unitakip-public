const clamp = x => Math.min(1, Math.max(0, x));
const smooth = x => x * x * (3 - 2 * x);

// Keep the original lift and landing. Bridge them with the two matching
// tangents instead of changing camera speed abruptly at 36% of the trip.
const lift = p => .5 * (p / .36) ** 2.2;
const land = p => 1 - .5 * ((1 - p) / .64) ** 3;
const a = .18, b = .54, left = lift(a), right = land(b);
const startSlope = 2.2 * left / a, endSlope = 3 * (1 - right) / (1 - b);
export function glide(p) {
  if (p <= a) return lift(p);
  if (p >= b) return land(p);
  const t = (p - a) / (b - a);
  return left + (right - left) * smooth(t)
    + (b - a) * t * (1 - t) * ((1 - t) * startSlope - t * endSlope);
}

// A second tap need not wait out a whole sunset or another page's long
// landing. Keep the current position and velocity, then shorten the tail.
export function journey(start, direction) {
  const duration = direction ? 1600 : 4500;
  let cut = null;
  return {
    get returning() { return Boolean(cut?.back); },
    redirect(now, back = false) {
      if (cut) return;
      const left = start + duration - now;
      // Back before the outgoing page has even left. Decelerate and retrace
      // the short distance already travelled instead of visiting both scenes.
      if (back && direction && now - start <= 320) {
        cut = { now, back: true, here: clamp((now - start) / duration) };
        return;
      }
      const tail = Math.min(left, 540);
      if (left > tail) cut = { now, tail, skip: left - tail };
    },
    progress(now) {
      let elapsed = now - start;
      if (cut) {
        if (cut.back) {
          const t = clamp((now - cut.now) / 280);
          return cut.here * (1 - smooth(t)) + 280 / duration * t * (1 - t) ** 2;
        }
        const t = clamp((now - cut.now) / cut.tail);
        elapsed += cut.skip * t * t;
      }
      return clamp(elapsed / duration);
    }
  };
}

// Reframe an unchanged viewport inside the existing drawing surface.
export function frameHeight(from, to, start, now) {
  const t = clamp((now - start) / 560);
  return from + (to - from) * smooth(t);
}
