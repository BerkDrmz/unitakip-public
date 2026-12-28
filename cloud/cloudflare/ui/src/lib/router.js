import { useCallback, useEffect, useState } from "react";
import { ROUTES, siteTestFailure } from "./meta.js";
import { scrollToTop } from "../components/motion.jsx";

// Menüde görünmeyen ama bağlantıyla açılan sayfalar: #/baglan/<site> (uyarı e-postasındaki yeniden bağlanma linki).
const HIDDEN = ["baglan"];
const valid = new Set([...ROUTES.map((r) => r.id), ...HIDDEN]);
const rawParts = () => window.location.hash.replace(/^#\/?/, "").split("?")[0].split("/");
const parts = () => {
  const [route, ...path] = rawParts();
  if (route === "duyurular") {
    if (["bildirimler", "okunmamis"].includes(path[0])) return ["bildirimler"];
    if (path[0] === "not") return ["notlar"];
  }
  if (route === "akis") return ["siteler", "haberler", ...path];
  return [route, ...path];
};
const read = () => {
  const id = parts()[0];
  if (id === "teslimler") return "duyurular";
  return valid.has(id) ? id : "bugun";
};
const readParam = () => {
  const [route, ...path] = parts();
  const [param] = path;
  if (route === "siteler" && param === "haberler" && path[1]) {
    try { return "haberler/" + decodeURIComponent(path[1]); } catch { return "haberler"; }
  }
  if (route === "takvim") return "ajanda"; // Eski yer imleri Bugün içindeki ay görünümünü açar.
  if (route === "teslimler" || (route === "duyurular" && param === "ara")) {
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
  if (parts()[0] !== "teslimler") return;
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
  const recovered = site && site.login === "ok" && site.error !== "auth" && siteTestFailure(site) !== "auth"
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
