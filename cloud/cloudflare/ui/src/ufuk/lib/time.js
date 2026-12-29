import { useEffect, useState } from "react";

import { calendarDay } from "../../dates.js";
export const fraction = (stamp, today = calendarDay(Date.now())) =>
  (stamp - (today * 86400000 - 10800000)) / 86400000;
export const now = () => fraction(Date.now());
export const hour = () => (now() * 24) % 24;

/** Her saniye (ya da verilen aralıkta) yeniden çizer; yalnızca geri sayım gösteren parçalar kullanır. */
export function useTimestamp(every = 1000) {
  const [t, setT] = useState(Date.now);
  useEffect(() => {
    let i;
    function refresh(){
      clearInterval(i);
      if(document.hidden)return;
      setT(Date.now());
      i=setInterval(()=>setT(Date.now()),every);
    }
    refresh();
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearInterval(i);document.removeEventListener("visibilitychange",refresh)};
  }, [every]);
  return t;
}

export function dayOf(d) {
  const i = Math.floor(d);
  const date = new Date((calendarDay(Date.now()) + i) * 86400000);
  const tr = options => date.toLocaleDateString("tr-TR", {timeZone:"UTC", ...options});
  return { i, n: date.getUTCDate(), m:tr({month:"short"}), month:tr({month:"long"}), w:tr({weekday:"short"}), week:tr({weekday:"long"}) };
}
export function when(d) {
  const x = dayOf(d);
  return x.i === 0 ? "Bugün" : x.i === 1 ? "Yarın" : `${x.n} ${x.month} ${x.week}`;
}
/** Yaklaştıkça ısınan renk: iki güne kadar turuncu, dört güne kadar sarı, sonrası mavi. */
export const tone = (d) => (Math.floor(d) < 2 ? "var(--t1)" : Math.floor(d) < 4 ? "var(--t2)" : "var(--t3)");
export const greeting = (t = hour()) => (t < 5 ? "İyi geceler" : t < 11 ? "Günaydın" : t < 17 ? "İyi günler" : t < 22 ? "İyi akşamlar" : "İyi geceler");
