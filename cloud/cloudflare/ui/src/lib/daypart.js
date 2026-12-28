import { useEffect, useState } from "react";

/*
  Günün ruhu: İstanbul saatine göre selam ve ortam ışığının rengi değişir.
  Sabah sıcak amber, gün içinde vurgu mavisi, akşam gün batımı, gece mavi. Renkler mevcut tema belirteçlerinden
  gelir; açık ve koyu temada otomatik uyar.
*/
const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "numeric", hourCycle: "h23" });

const PARTS = [
  { id: "sabah", from: 5, greeting: "Günaydın", glow: "var(--warm)", glow2: "var(--accent)" },
  { id: "gun", from: 11, greeting: "İyi günler", glow: "var(--accent)", glow2: "var(--cool)" },
  { id: "aksam", from: 17, greeting: "İyi akşamlar", glow: "var(--hot)", glow2: "var(--warm)" },
  { id: "gece", from: 22, greeting: "İyi geceler", glow: "var(--accent)", glow2: "var(--sanal)" },
];

export function daypart(now = Date.now()) {
  const hour = Number(hourFmt.format(now)) % 24;
  // 00:00–04:59 gecenin devamıdır
  return [...PARTS].reverse().find((p) => hour >= p.from) || PARTS[3];
}

/** Dakikada bir yoklanır; yalnızca dilim değişince yeniden çizer. */
export function useDaypart() {
  const [part, setPart] = useState(() => daypart());
  useEffect(() => {
    const t = setInterval(() => setPart((prev) => (daypart().id === prev.id ? prev : daypart())), 60000);
    return () => clearInterval(t);
  }, []);
  return part;
}
