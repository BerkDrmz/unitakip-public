/*
  14 günlük yolun manzaradaki yeri. Noktalar fotoğrafın üstündedir (0–1): yol sisin kıyısından başlar,
  kar sırtına tırmanır, koyu kayanın tepesinden aşıp uzaktaki yamaca çıkar. Derinlik haritasına bakılarak seçildi.
*/
const TRAIL = [[-0.1, 0.806], [0.06, 0.8], [0.15, 0.789], [0.2, 0.776], [0.26, 0.764], [0.31, 0.75], [0.36, 0.735], [0.42, 0.722], [0.48, 0.706], [0.54, 0.69], [0.6, 0.677], [0.66, 0.668], [0.72, 0.669], [0.78, 0.676], [0.83, 0.662], [0.88, 0.634], [0.94, 0.604], [1, 0.588], [1.2, 0.56]];
const ROCK = [[0.745, 0.72], [0.775, 0.678], [0.79, 0.65], [0.8, 0.643], [0.81, 0.652], [0.83, 0.68], [0.86, 0.72]];

const along = (list, u) => {
  if (u <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (u <= list[i][0]) { const [a, b] = list[i - 1], [c, d] = list[i], t = (u - a) / (c - a); return b + (d - b) * t * t * (3 - 2 * t) * 0.35 + (d - b) * t * 0.65; }
  return list.at(-1)[1];
};
/** Yolun yüksekliği: koyu kayaya gelince arkasında kaybolmaz, tepesinden aşar. */
export const heightAt = (u) => { const y = along(TRAIL, u); return u < ROCK[0][0] || u > ROCK.at(-1)[0] ? y : Math.min(y, along(ROCK, u)); };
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
