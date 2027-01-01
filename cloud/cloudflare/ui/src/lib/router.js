import { useCallback, useEffect, useState } from "react";
import { ROUTES, siteTestFailure } from "./meta.js";
import { scrollToTop } from "../components/motion.jsx";

// Menüde görünmeyen ama bağlantıyla açılan sayfalar: #/baglan/<site> (uyarı e-postasındaki yeniden bağlanma linki).
const HIDDEN = ["baglan"];
/** Bu sekmede az önce bağlanan siteler: sonuç ekranı, eski uyarı bağlantısı sanılıp kapatılmaz. */
export const connectedHere = new Set();
const valid = new Set([...ROUTES.map((r) => r.id), ...HIDDEN]);
const rawParts = () => window.location.hash.replace(/^#\/?/, "").split("?")[0].split("/");
const parts = () => {
  const [route, ...path] = rawParts();
  if (route === "duyurular") {
    if (["bildirimler", "okunmamis"].includes(path[0])) return ["bildirimler"];
    if (path[0] === "not") return ["notlar"];
  }
  if (route === "takvim" || (route === "bugun" && path[0] === "ajanda")) return ["bugun", "ay"]; // Eski takvim yer imleri.
  if (route === "akis" && path[0]) return ["siteler", "haberler", ...path];
  return [route, ...path];
};
const legacyTask = () => parts()[0] === "teslimler" && !!parts()[1] && !["odev","sinav","gecmis"].includes(parts()[1]);
const read = () => {
  const id = parts()[0];
  if (legacyTask()) return "duyurular";
  return valid.has(id) ? id : "bugun";
};
const readParam = () => {
  const [route, ...path] = parts();
  const [param] = path;
  if (route === "siteler" && param === "haberler" && path[1]) {
    try { return "haberler/" + decodeURIComponent(path[1]); } catch { return "haberler"; }
  }
  if (legacyTask() || (route === "duyurular" && param === "ara")) {
    const query = (route === "teslimler" ? path : path.slice(1)).join("/");
    try { return query ? "ara/" + decodeURIComponent(query) : ""; } catch { return ""; }
  }
  if (!valid.has(route) || !param) return "";
  try { return decodeURIComponent(param); } catch { return ""; }
};

// Eski e-posta bağlantılarını taşırken arama metnini filtre adıyla karıştırma.
function migrateLegacyLink() {
  if (rawParts()[0] !== parts()[0]) {
    const query = window.location.hash.match(/\?.*$/)?.[0] || "";
    window.history.replaceState(window.history.state, "", "#/" + parts().join("/") + query);
    return;
  }
  if (!legacyTask()) return;
  const query = readParam().slice("ara/".length);
  const suffix = query ? "/ara/" + encodeURIComponent(query) : "";
  window.history.replaceState(window.history.state, "", "#/duyurular" + suffix);
}

/** Hash tabanlı yönlendirme: tarayıcının geri/ileri tuşu ve yer imleri çalışır. */
export function useHashRoute(sites = []) {
  const [route, setRoute] = useState(read);
  const [param, setParam] = useState(readParam);
  useEffect(() => {
    const onChange = () => {
      migrateLegacyLink();
      setRoute(read());
      setParam(readParam());
    };
    migrateLegacyLink();
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const site = route === "baglan" && sites.find(entry => entry.id === param);
  const recovered = site && !connectedHere.has(site.id) && site.login === "ok" && !["auth", "blocked"].includes(site.error) && !["auth", "blocked"].includes(siteTestFailure(site))
    && Boolean(site.lastSuccess || site.lastSessionCheck || site.lastTest?.ok);
  useEffect(() => {
    if (!recovered || read() !== "baglan" || readParam() !== param) return;
    window.history.replaceState(window.history.state, "", "#/bugun");
    setRoute("bugun");
    setParam("");
  }, [recovered, param]);
  const navigate = useCallback((id) => {
    if (id === read() && !readParam()) {
      scrollToTop(true);
      return;
    }
    window.location.hash = `/${id}`;
  }, []);
  return [recovered ? "bugun" : route, navigate, param];
}
