/*
  Dokunulan sekmeye giden damlanın yolu, baştan kare kare hesaplanır ve hareketi tarayıcı yürütür:
  yeni sayfa o sırada kurulurken bile durmaz. Yay tam sönümlüdür; yerini aşıp geri gelmez.
  Dönen her kare: [konum, uzama (0–1), yolun ne kadarı bitti (0–1)].
*/
const STEP = 1 / 60, SPEED = Math.sqrt(380 / 0.9);
export function glide(from, to) {
  const way = to - from, frames = [[from, 0, 0]];
  if (!way) return frames;
  let pull = 0;
  for (let i = 1; i < 60; i++) {
    const t = SPEED * i * STEP, left = (1 + t) * Math.exp(-t), speed = Math.abs(way) * SPEED * t * Math.exp(-t);
    pull += (Math.min(1, speed / 14) - pull) * 0.45; // Damla hızlandıkça uzar, yavaşladıkça toparlanır.
    if (left * Math.abs(way) < 0.003 && pull < 0.01) break;
    frames.push([to - way * left, pull, 1 - left]);
  }
  frames.push([to, 0, 1]);
  return frames;
}
export const lasting = (frames) => (frames.length - 1) * STEP * 1000;
