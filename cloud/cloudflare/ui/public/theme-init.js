// Sayfa çizilmeden önce kayıtlı temayı uygular (yanlış temada parlama olmasın).
// CSP satır içi betiğe izin vermediği için ayrı dosya: script-src 'self'.
(function () {
  try {
    var mode = localStorage.getItem("unitakip-theme");
    const dark = mode === "dark" || (mode !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  } catch (e) {}
})();
