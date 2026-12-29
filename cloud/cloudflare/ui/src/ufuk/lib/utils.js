import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs) => twMerge(clsx(inputs));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Aynı sayı için hep aynı "rastgele" değeri verir: sırt ve yıldızlar her açılışta aynı çizilir. */
export const rnd = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const noise = (x) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return rnd(i) * (1 - u) + rnd(i + 1) * u;
};
export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Türkçe harfe takılmadan arama: "odev" yazınca "Ödev" bulunur. */
export const plain = (s) =>
  s.toLocaleLowerCase("tr").replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[c]);
