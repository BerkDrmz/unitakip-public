// A cached catalogue and the revalidated script may arrive in either order.
if (!window.__kadranStarted) {
window.__kadranStarted = true;
// Şifresiz adresle açılırsa hiçbir şey istemeden güvenli adrese geç.
if (location.protocol === "http:" && /\.workers\.dev$/.test(location.hostname)) location.replace("https:" + location.href.slice(5));
// Sayfa çizilmeden önce temayı uygular (yanlış temada parlama olmasın).
// CSP satır içi betiğe izin vermediği için ayrı dosya: script-src 'self'.
// "Gün akışı"nda zemin güneşe uyar; hesap src/lib/vakit.js ile aynıdır.
(function () {
  try {
    var mode = localStorage.getItem("unitakip-theme"), dark = mode === "dark";
    if (mode !== "dark" && mode !== "light") {
      var R = Math.PI / 180, D = 864e5, T = 108e5, now = Date.now(), start = Math.floor((now + T) / D) * D - T;
      var n = Math.round((start + T - Date.UTC(new Date(start + T).getUTCFullYear(), 0, 1)) / D) + 1, b = 2 * Math.PI * (n - 81) / 364;
      var late = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b), tilt = 23.45 * R * Math.sin(b);
      var half = Math.acos((Math.sin(-0.833 * R) - Math.sin(41.6 * R) * Math.sin(tilt)) / (Math.cos(41.6 * R) * Math.cos(tilt))) / R * 4;
      var noon = start + T + (720 - 4 * 32.3 - late) * 6e4;
      dark = now < noon - (half - 35) * 6e4 || now >= noon + (half - 75) * 6e4;
    }
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  } catch (e) {}
})();

// Reuse a single session check for scene selection and the panel, including its abort signal.
(() => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const first = fetch("/api/dashboard", {
    credentials: "same-origin", cache: "no-store", signal: controller.signal, priority: "high"
  });
  first.catch(() => {});
  window.__initialDashboard = {first,controller,timer};
})();
}
