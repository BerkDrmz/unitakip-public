/*
  Bugün manzarasındaki kar sırtı. Beş vaktin ortak fotoğraf koordinatları
  (x, y) ve o noktadaki gün ışığı şiddeti (0–255). Ekrandan piksel okunmaz.
*/
const TRAIL = [
  [-.1,.807,211],[.06,.8,220],[.105,.797,233],[.135,.793,236],
  [.16,.78,149],[.196,.777,129],[.225,.768,163],[.25,.754,150],
  [.27,.739,83],[.302,.727,71],[.322,.728,100],[.343,.723,77],
  [.363,.708,90],[.386,.708,102],[.408,.698,122],[.45,.691,86],
  [.484,.7,135],[.506,.696,197],[.54,.669,108],[.559,.657,104],
  [.58,.657,141],[.609,.65,106],[.63,.653,182],[.657,.665,160],
  [.674,.676,141],[.694,.67,154],[.715,.663,139],[.744,.65,153],
  [.77,.654,125],[.798,.644,128],[.82,.661,154],[.845,.684,159],
  [.866,.676,139],[.9,.651,158],[.919,.648,156],[.95,.632,146],
  [.977,.617,61],[1,.609,36],[1.2,.56,36]
];

const smooth = v => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

// Dönüşlerde tepeyi aşmadan eğimi koru. Kamera yürürken tarihler bir
// örnekten ötekine geçerken yavaşlayıp yeniden hızlanmasın.
const slope = (a,b) => (b[1] - a[1]) / (b[0] - a[0]);
const slopes = TRAIL.map((point,i) => {
  if (!i || i === TRAIL.length - 1) return 0;
  const a = slope(TRAIL[i-1], point), b = slope(point, TRAIL[i+1]);
  return a * b > 0 ? 2 * a * b / (a + b) : 0;
});
function profile(u, light = false) {
  if (u <= TRAIL[0][0]) return TRAIL[0][light ? 2 : 1];
  let lo = 0, hi = TRAIL.length - 1;
  if (u >= TRAIL[hi][0]) return TRAIL[hi][light ? 2 : 1];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (TRAIL[mid][0] < u) lo = mid; else hi = mid;
  }
  const a = TRAIL[lo], b = TRAIL[hi], span = b[0] - a[0], t = (u - a[0]) / span;
  if (light) return a[2] + (b[2] - a[2]) * smooth(t);
  return a[1] + (b[1] - a[1]) * smooth(t)
    + span * t * (1-t) * ((1-t) * slopes[lo] - t * slopes[hi]);
}
export const heightAt = u => profile(u);
/** Zeminin o noktadaki eğimi (derece): rakamın yere değdiği iz bu eğime yatar. */
export const slopeAt = (u, land) => Math.atan2((heightAt(u + 0.012) - heightAt(u - 0.012)) * land.H, 0.024 * land.W) * 180 / Math.PI;
/** Sisin bittiği yerden sonra zemin koyu kaya ve gölgeli kardır: gündüz rakamlar beyaz yazılır. */
export const overRock = (u) => u > 0.155;

/*
  Renkler her vaktin kendi fotoğrafından ölçüldü (bugun-<vakit>.webp).
  iz: yoldaki noktalar, isik: kaydı olan gün, kart: camın boyası, kenar: noktanın kardaki ışığı ya da gölgesi.
*/
export const COLORS = {
  safak: { iz: "#F6E3DA", isik: "#FFC29F", kart: "#47364B", kenar: "#DCB4A1" },
  sabah: { iz: "#3F3D48", isik: "#AE4519", kart: "#F0EAE7", kenar: "#FFFFFF" },
  oglen: { iz: "#2B3D59", isik: "#AE4519", kart: "#EAF1F7", kenar: "#FFFFFF" },
  aksam: { iz: "#F8DDD6", isik: "#FFB59E", kart: "#4C2640", kenar: "#D59388" },
  gece: { iz: "#DCEBFA", isik: "#FFC9A6", kart: "#1A294C", kenar: "#638EBB" },
};

export function project(z, w, h, land) {
  const phone = w <= 1140, s = 1 / Math.max(0.3, 1 + (phone ? 0.34 : 0.3) * z);
  const x0 = phone ? 0.11 : 0.062, xf = phone ? 1.2 : 1.16;
  const x = (xf - (xf - x0) * s) * w, u = (x - land.x) / land.W, y = land.y + heightAt(u) * land.H;
  return { s, x, u, y: phone ? y - Math.max(0, land.y + heightAt((x0 * w - land.x) / land.W) * land.H - Math.min(0.77 * h, h - 186)) : y };
}

// Yalnızca izin geçtiği şeride piksel ayır. Düşey konum gezinirken
// değişmez, hareket boyunca tuvali yeniden boyutlandırmak gerekmez.
export function trailBand(w, h, land) {
  const start = project(0, w, h, land);
  const origin = start.y - heightAt(start.u) * land.H;
  const top = Math.max(0, Math.floor(origin + TRAIL.at(-1)[1] * land.H) - 8);
  const bottom = Math.min(h, Math.ceil(origin + TRAIL[0][1] * land.H) + 8);
  return { top, height: Math.max(1, bottom - top) };
}

// Günler, kartlar ve izler tek perspektifi paylaşır. Kaydırıcı durduğunda
// noktaların konumları saklanır, yalnızca ışık değişir.
export function trailMarks(cam, w, h, land) {
  const phone = w <= 1140, count = phone ? 12 : 16, points = [];
  const first = Math.floor(cam) - 1;
  const pad = (day, point) => {
    if (day < 0 || day >= 14 || point.x >= w - 8) return 0;
    const z = day - cam;
    const room = point.x - project(z-1, w, h, land).x;
    return Math.max(10, (phone ? 23 : 30) * point.s) * smooth((room - 21) / 5);
  };
  let left = project(first - cam, w, h, land);
  for (let day = first; day < cam + 26; day++) {
    const right = project(day + 1 - cam, w, h, land);
    if (left.x > w + 8) break;
    const span = right.x - left.x;
    if (span > 0 && right.x >= -8) {
      // Takvim rakamlarının altını boş bırak. Uzakta izler tek bir
      // çizgiye dönüşmeden önce her ikinci noktayı yavaşça söndür.
      const l = left.x + pad(day,left), r = right.x - pad(day+1,right);
      const spacing = span / count;
      for (let i = 1; i <= count; i++) {
        const z = day + i / count - cam;
        const a = project(z, w, h, land);
        if (a.x < -6 || a.x > w + 6) continue;
        const density = i === count ? smooth((span - 2) / 3) : i % 2 ? smooth((spacing - 5) / 3)
          : i % 4 ? smooth((spacing - 2) / 2) : smooth((spacing - .83) / .82);
        const free = Math.min(l === left.x ? 6 : a.x - l, r === right.x ? 6 : r - a.x);
        const alpha = density * smooth(free / 5) * smooth((w + 4 - a.x) / 38);
        if (alpha < .02) continue;
        points.push({
          ...a, z, phase: (z + cam) * 1.15,
          angle: slopeAt(a.u,land) * Math.PI / 180,
          shadow: smooth((180 - profile(a.u,true)) / 87),
          alpha: alpha * (.48 + .52 * smooth((a.u - .09) / .09)),
        });
      }
    }
    left = right;
  }
  return points;
}

function dab(ctx, point, radius, offset, fill, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(point.x, point.y + offset, radius, radius * (.44 + .12 * point.s), point.angle, 0, Math.PI * 2);
  ctx.fill();
}
export function lightTrail(ctx, marks, now, reach, color, bright) {
  for (const p of marks) {
    if (p.z >= reach) break;
    const glow = (.5 + .5 * Math.sin(p.phase - now / 900)) ** 10;
    const strength = p.alpha * Math.min(1, reach - p.z);
    const radius = Math.max(1.28, (3.22 + .55 * glow) * p.s);
    if (bright) {
      // Karda çukurun alt kenarı ışığı yakalar. Koyu kayada gölge
      // altta, ışık üsttedir. Siste ikisi de yavaşça kaybolur.
      dab(ctx,p,radius * 1.26,.65,color.iz,strength * (.32 + .48 * p.shadow));
      dab(ctx,p,radius,.62 - 1.12 * p.shadow,color.kenar,strength * (.82 + .16 * glow));
      dab(ctx,p,radius * .91,-.32,color.iz,strength * (1 - p.shadow) * .86);
    } else {
      dab(ctx,p,radius * 2.25,.48,color.kenar,strength * (.11 + .17 * glow));
      dab(ctx,p,radius,0,color.iz,strength * (.69 + .28 * glow));
    }
  }
  ctx.globalAlpha = 1;
}
