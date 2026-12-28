import { useEffect } from "react";

/*
  Canlı sekme simgesi: sıradaki teslime kalan süre sekmenin simgesinde bir halka ve kısa bir sayı olarak görünür
  ("3g" gün, "14s" saat, "45'" dakika). Halka yedi günlük pencerede kalan payı gösterir; renk aciliyete göre
  değişir (sakin yeşil, 3 günden az amber, 24 saatten az kırmızı). Teslim yoksa özgün simge geri gelir.
  CSP img-src data: izin verir; dakikada bir yeniden çizilir.
*/
const WEEK_MS = 7 * 86400000;
const TONES = { calm: "#147d64", warm: "#a86a00", hot: "#c2341b" };

function label(ms) {
  const d = Math.floor(ms / 86400000);
  if (d >= 1) return `${Math.min(d, 99)}g`;
  const h = Math.floor(ms / 3600000);
  if (h >= 1) return `${h}s`;
  return `${Math.max(1, Math.ceil(ms / 60000))}'`;
}

function draw(left) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const tone = left < 86400000 ? TONES.hot : left < 3 * 86400000 ? TONES.warm : TONES.calm;
  ctx.fillStyle = tone;
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, 16);
  ctx.fill();

  const frac = Math.min(1, Math.max(0, left / WEEK_MS));
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath();
  ctx.arc(32, 32, 23, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "#fff";
  ctx.beginPath();
  ctx.arc(32, 32, 23, -Math.PI / 2, -Math.PI / 2 + Math.max(0.08, frac) * Math.PI * 2);
  ctx.stroke();

  const text = label(left);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${text.length > 2 ? 17 : 21}px "Inter Variable", system-ui, sans-serif`;
  ctx.fillText(text, 32, 33.5);
  return canvas.toDataURL("image/png");
}

export function useLiveFavicon(task, now) {
  const minute = Math.floor(now / 60000);
  const dueAt = task?.dueAt;
  useEffect(() => {
    const link = document.querySelector('link[rel="icon"]');
    if (!link || !dueAt || dueAt <= Date.now()) return;
    const href = link.getAttribute("href");
    const type = link.getAttribute("type");
    const url = draw(dueAt - Date.now());
    if (!url) return;
    link.setAttribute("type", "image/png");
    link.setAttribute("href", url);
    return () => {
      link.setAttribute("href", href);
      if (type) link.setAttribute("type", type);
    };
  }, [dueAt, minute]);
}
