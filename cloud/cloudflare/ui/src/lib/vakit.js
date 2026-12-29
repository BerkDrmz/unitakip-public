import { useSyncExternalStore } from "react";
import { vakitAt } from "./daylight.js";
export { VAKITLER, sun, vakitAt, isBright } from "./daylight.js";
const KEY = "kadran-vakit", listeners = new Set();
const forced = () => { if (!__LOCAL_PREVIEW__) return null; try { return sessionStorage.getItem(KEY); } catch { return null; } };
let current = forced() || vakitAt();
function refresh() {
  const next = forced() || vakitAt();
  if (next === current) return;
  current = next; listeners.forEach((l) => l());
}
export const vakit = () => current;
export const onVakit = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useVakit = () => useSyncExternalStore(onVakit, vakit);
/** Yalnız yerel önizlemede: manzaraların öteki vakitlerini görmek için. Boş değer gerçek saate döner. */
export function forceVakit(id) { try { id ? sessionStorage.setItem(KEY, id) : sessionStorage.removeItem(KEY); } catch { /* yalnız önizleme */ } refresh(); }
export const forcedVakit = forced;

if (typeof window !== "undefined") {
  setInterval(refresh, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}
