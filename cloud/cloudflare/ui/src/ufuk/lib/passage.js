/*
  Sayfa geçişi: kamera dağ sırası boyunca yana süzülür.
  Eski sayfa manzarayla birlikte kenara kayar, iki dağ sisin içinde birleşir (sky-gl.js),
  yeni sayfa aynı yönden gelip yerine oturur. Menüde geriye gidilince yön tersine döner.
*/
export const LEAVE_MS = 280;
const ENTER_MS = 950, root = document.documentElement;
let timer = 0;

/** Uçuşun kaçış noktası ekranın ortasıdır; sayfa ne kadar kaydırılmış olursa olsun. */
function aim() {
  // offsetTop hareketten etkilenmez: geçişi durdurup yeniden başlatmadan, tek yerleşim hesabıyla ölçülür.
  const place = (el) => { let y = -window.scrollY; for (let e = el; e; e = e.offsetParent) y += e.offsetTop; return y; };
  const tops = [...document.querySelectorAll(".page, .sayfa")].map((el) => [el, place(el)]);
  for (const [el, top] of tops) el.style.setProperty("--eye", `${(window.innerHeight * 0.46 - top).toFixed(0)}px`);
}
export function settle() { clearTimeout(timer); delete root.dataset.gecis; }
export function leave(dir) { clearTimeout(timer); aim(); root.dataset.gecis = dir < 0 ? "geri-cik" : "ileri-cik"; }
/** `top` sayfayı en üste alır; yeni sayfa ile giriş hareketi aynı hesapta kurulsun diye işaretten sonra çağrılır. */
export function enter(top) {
  if (!root.dataset.gecis) { top(); return; }
  clearTimeout(timer);
  root.dataset.gecis = root.dataset.gecis.startsWith("geri") ? "geri-gir" : "ileri-gir";
  top(); aim();
  timer = setTimeout(settle, ENTER_MS);
}
