
/*
  Günün vakti: şafak, sabah, öğle, akşam, gece.
  Güneşin o günkü doğuş ve batışına göre hesaplanır; kışın akşam erken, yazın geç başlar.
  Konum istenmez, Batı Karadeniz'in enlemi ve boylamı kullanılır. public/theme-init.js aynı hesabı yapar.
*/
const LAT = 41.6, LON = 32.3, MIN = 60000, DAY = 86400000, RAD = Math.PI / 180, TR = 3 * 3600000;

/** Verilen anın gününde güneşin doğuşu ve batışı (ms). */
export function sun(now = Date.now()) {
  const start = Math.floor((now + TR) / DAY) * DAY - TR, date = new Date(start + TR), n = Math.round((start + TR - Date.UTC(date.getUTCFullYear(), 0, 1)) / DAY) + 1;
  const b = 2 * Math.PI * (n - 81) / 364, late = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b), tilt = 23.45 * RAD * Math.sin(b);
  const half = Math.acos((Math.sin(-0.833 * RAD) - Math.sin(LAT * RAD) * Math.sin(tilt)) / (Math.cos(LAT * RAD) * Math.cos(tilt))) / RAD * 4;
  const noon = start + TR + (720 - 4 * LON - late) * MIN;
  return { start, rise: noon - half * MIN, set: noon + half * MIN };
}
export const VAKITLER = [["safak", "Şafak"], ["sabah", "Sabah"], ["oglen", "Öğle"], ["aksam", "Akşam"], ["gece", "Gece"]];
export function vakitAt(now = Date.now()) {
  const { start, rise, set } = sun(now), eleven = start + 11 * 3600000;
  if (now < rise - 55 * MIN || now >= set + 50 * MIN) return "gece";
  if (now < rise + 35 * MIN) return "safak";
  if (now < eleven) return "sabah";
  return now < set - 75 * MIN ? "oglen" : "aksam";
}
/** Bu vakitlerde manzara aydınlıktır; üstündeki yazılar koyu olur. */
export const isBright = (vakit) => vakit === "sabah" || vakit === "oglen";
