/*
  Sayfa geçişi: kamera dağ sırası boyunca yana süzülür.
  Eski sayfa manzarayla birlikte kenara kayar, iki dağ sisin içinde birleşir (sky-gl.js),
  yeni sayfa aynı yönden gelip yerine oturur. Menüde geriye gidilince yön tersine döner.
*/
export const LEAVE_MS = 280;
// Keep the costly card filters out of the flight, including its last frames.
const ENTER_MS = 1600 - LEAVE_MS, root = document.documentElement;
let timer = 0;

/** Uçuşun kaçış noktası ekranın ortasıdır; sayfa ne kadar kaydırılmış olursa olsun. */
function aim() {
  // offsetTop hareketten etkilenmez: geçişi durdurup yeniden başlatmadan, tek yerleşim hesabıyla ölçülür.
  const place = (el) => { let y = -window.scrollY; for (let e = el; e; e = e.offsetParent) y += e.offsetTop; return y; };
  const tops = [...document.querySelectorAll(".page, .sayfa")].map((el) => [el, place(el)]);
  for (const [el, top] of tops) el.style.setProperty("--eye", `${(window.innerHeight * 0.46 - top).toFixed(0)}px`);
}
const sample = () => [...document.querySelectorAll(".page, .sayfa")].map(el => {
  const { transform, opacity } = getComputedStyle(el);
  return { el, transform, opacity };
});
let recovery = [];
export function settle() {
  clearTimeout(timer);
  for (const animation of recovery) animation.cancel();
  recovery = [];
  delete root.dataset.gecis;
}
export function returnToPage() {
  const samples = sample();
  settle();
  recovery = samples.map(({ el, transform, opacity }) => el.animate(
    [{ transform, opacity }, { transform: "none", opacity: 1 }],
    { duration: LEAVE_MS, easing: "cubic-bezier(.2,.8,.2,1)" }
  ));
  timer = setTimeout(settle, LEAVE_MS);
}
export function leave(dir) {
  clearTimeout(timer);
  const next = dir < 0 ? "geri-cik" : "ileri-cik";
  if (root.dataset.gecis === next) return;
  if (root.dataset.gecis || recovery.length) {
    // Another tab was tapped mid-flight. Start at the visible position, not
    // at full opacity in the centre of the screen for a single frame.
    const samples = sample();
    if (recovery.length) settle();
    for (const { el, transform, opacity } of samples) {
      el.style.setProperty("--exit-from", transform);
      el.style.setProperty("--exit-alpha", opacity);
    }
  } else {
    aim();
    for (const el of document.querySelectorAll(".page, .sayfa")) {
      el.style.removeProperty("--exit-from");
      el.style.removeProperty("--exit-alpha");
    }
  }
  root.dataset.gecis = next;
}
/** `top` sayfayı en üste alır; yeni sayfa ile giriş hareketi aynı hesapta kurulsun diye işaretten sonra çağrılır. */
export function enter(top) {
  if (!root.dataset.gecis) { top(); return; }
  clearTimeout(timer);
  root.dataset.gecis = root.dataset.gecis.startsWith("geri") ? "geri-gir" : "ileri-gir";
  top(); aim();
  timer = setTimeout(settle, ENTER_MS);
}
