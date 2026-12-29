/*
  Manzaralar. Her sayfanın kendi yeri var; aynı yer günün beş vaktinde ayrı ayrı çizildi
  (public/manzara/<yer>-<vakit>.webp). Dağ hep aynıdır; ışık, sis,
  bulut, güneş ve ay değişir. Sis değiştiği için derinlik haritası da vakit başınadır (d_<yer>-<vakit>):
  kırmızı = yakınlık, yeşil = sis miktarı, mavi = dağ.
*/
import { VAKITLER, isBright } from "../../lib/daylight.js";

// edge = [üstte başla, üstte dol, altta azal, altta bit]: fotoğrafın zemine karıştığı yerler (ekran yüksekliğinin oranı).
// Manzara her sayfada en tepeden başlar, altta noktalara dağılıp zemine karışır.
const full = (from, to) => [-1, -0.9, from, to];
const PLACES = {
  // `pin`: fotoğrafın bu yüksekliği ekranın şu yüksekliğine gelir; 14 günlük yol her ekranda sırtın üstünde ve görünür kalır.
  // Telefonda altta menü ve kaydırıcı vardır: sırt yukarı alınır (`lift`), fotoğraf menünün arkasında biter. Yol fotoğraftan ayrı oynatılmaz.
  bugun: { src: "bugun", focus: [0.12, 0.5], pin: [0.8, 0.81], crop: 0.15, edge: full(0.9, 1), phone: { pin: [0.8, 0.75], lift: true, edge: full(0.88, 0.943) } },
  teslimler: { src: "vadi" },
  duyurular: { src: "duyuru", focus: [0.6, 0.5] },
  // Telefonda üç dağın üçü de sığsın diye fotoğraf küçülür; üstünde gökyüzü sürer.
  notlar: { src: "notlar", focus: [0.58, 0.5], edge: full(0.74, 0.86), until: 1.1, phone: { top: 0.27, bottom: 0.625, edge: full(0.56, 0.66) } },
  dosyalar: { src: "dosya", flow: 0.55, focus: [0.5, 0.35], until: 0.6, phone: { edge: full(0.7, 0.8) } },
  // Akış'ın gökyüzünde kutup ışığı var: gece belirgin, alacakaranlıkta soluk, gündüz yok.
  akis: { src: "akis", focus: [0.5, 0.7], flow: 0.8, aurora: { gece: 1, safak: 0.3, aksam: 0.3 } },
  siteler: { src: "siteler", focus: [0.5, 0.6] },
  bildirimler: { src: "bildirim", focus: [0.5, 1], crop: 0.125, flow: 0.5 },
  ayarlar: { src: "ayar", focus: [0.66, 0.3], edge: full(0.54, 0.66), until: 0.6, phone: { edge: full(0.5, 0.6) } },
  giris: { src: "vadi" },
};

// Güneşin ve ayın fotoğraftaki yeri (en, boy): ışık huzmesi oradan çıkar, bulutlar oradan geçerken diski oynatmaz.
const ALCAK = { bugun: [0.42, 0.45], vadi: [0.72, 0.55], duyuru: [0.24, 0.55], notlar: [1.3, 0.34], dosya: [0.42, 0.55], akis: [0.69, 0.65], siteler: [0.21, 0.41], bildirim: [0.2, 0.78], ayar: [0.69, 0.34] };
const SABAH = { ...ALCAK, bugun: [0.42, 0.33], vadi: [0.75, 0.42], duyuru: [0.25, 0.42], notlar: [1.3, 0], dosya: [0.42, 0.42], akis: [0.69, 0.52], siteler: [0.21, 0.28], bildirim: [0.69, 0.66], ayar: [0.7, 0.21] };
const AY = { bugun: [0.475, 0.2], vadi: [0.56, 0.14], duyuru: [0.66, 0.14], notlar: [0.39, 0.17], dosya: [0.57, 0.15], siteler: [0.56, 0.148], bildirim: [0.57, 0.205], ayar: [0.72, 0.135] };
/** [en, boy, huzmenin gücü] */
const lightOf = (src, vakit) => (vakit === "gece" ? [...(AY[src] || [-9, 0]), 0] : vakit === "oglen" ? [-9, 0, 0] : vakit === "sabah" ? [...SABAH[src], 0.7] : [...(src === "vadi" && vakit === "aksam" ? [0.42, 0.55] : ALCAK[src]), vakit === "aksam" ? 1 : 0.75]);
const STARS = { gece: 1, safak: 0.4 };

/** Anahtar "yer@vakit". `tone`: fotoğrafın üstündeki yazılar için. */
export const SCENES = Object.fromEntries(Object.entries(PLACES).flatMap(([place, { src, aurora, ...rest }]) => VAKITLER.map(([vakit]) => [`${place}@${vakit}`, {
  place, src: `${src}-${vakit}`, depth: `d_${src}-${vakit}`, card: isBright(vakit) ? "gun" : `${src}-${vakit}`, // Cam kartın rengi: ufuk.css.
  // Gün, alacakaranlık ve gece için ayrı hava yoğunluğu. Diğer sahnelerde kapalı.
  air: place !== "dosyalar" ? 0 : isBright(vakit) ? 1 : vakit === "gece" ? 3 : 2,
  tone: isBright(vakit) ? "acik" : "koyu", aurora: aurora?.[vakit] || 0, light: lightOf(src, vakit), stars: STARS[vakit] || 0,
  focus: [0.5, 0.45], flow: 1, top: 0, edge: full(0.88, 1), ...rest,
}])));
export const sceneFor = (route, vakit) => `${route === "baglan" ? "siteler" : PLACES[route] ? route : "teslimler"}@${vakit}`;

export const RATIO = 1.6;
export const OVERSCAN = 1.05;
/** Dar ve uzun ekranda manzaranın telefon yerleşimi. `until`: en / boy bu oranın altına inince geçilir. */
export const fit = (s, w, h) => (s.phone && w / h < (s.until ?? 0.84) ? { ...s, ...s.phone } : s);
/** Fotoğrafın ekranı kaplayan dikdörtgeni. Hem gölgelendirici hem de dağın üstüne konan öğeler bunu kullanır. */
export function cover(w, h, scene) {
  const { focus, top, bottom = 1, pin, lift, crop = 0.07 } = fit(scene, w, h);
  const room = h * (bottom - top), W = Math.max(w, room * RATIO) * OVERSCAN, H = W / RATIO;
  const y = pin ? Math.min(0, Math.max(lift ? -H : h - H, pin[1] * h - pin[0] * H)) : h * top + (room - H) * focus[1];
  // Geniş ekranda fotoğrafın üstü çok kırpılır, ay ve güneş dışarıda kalırdı: kırpma alta kayar. 15 inçlik ekranda (en / boy 1,71) hiçbir şey değişmez.
  // `crop`: üstten en çok ne kadarı kırpılabilir (fotoğraf boyunun oranı).
  const wide = Math.min(1, Math.max(0, (w / h - 1.72) / 0.15));
  return { x: (w - W) * focus[0], y: y + wide * Math.max(0, -H * crop - y), W, H };
}
