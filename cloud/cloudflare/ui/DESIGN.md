# Kadran paneli

## Sayfalar ve gezinme

| Adres | İçerik |
| --- | --- |
| `#/bugun` | Geri sayım, 14 günlük yol, haftanın sayıları ve daraltılabilen Bildirimler, Duyurular, Siteler bölümleri |
| `#/bugun/ay` | Aynı ekranda aylık takvim. Eski `#/takvim` bağlantıları buraya gelir. |
| `#/teslimler`, `#/teslimler/odev`, `#/teslimler/sinav`, `#/teslimler/gecmis` | Ödevler ve sınavlar, en yakından uzağa. Arama metni taşıyan eski bağlantılar Duyurular’a gider. |
| `#/duyurular`, `#/duyurular/duyuru`, `#/duyurular/odev`, `#/duyurular/sinav` | Duyurular, ekleri ve filtreleri. Altta varsa bütünleme seçimi. |
| `#/duyurular/ara/<aranan>` | Bir arama ile açılan Duyurular ekranı |
| `#/notlar` | Derslere göre sınav sonuçları |
| `#/dosyalar` | Ders materyalleri ve ödev ekleri |
| `#/akis` | Haberler ve sayfa değişiklikleri |
| `#/siteler` | Bağlantı durumu ve testler. `#/siteler/ekle` ekleme formuna iner |
| `#/bildirimler` | Bildirim geçmişi ve e-posta durumu |
| `#/ayarlar` | Takip, görünüm, bildirimler, dış takvim abonelikleri, sürüm ve hesap |
| `#/baglan/<site>` | Oturumu yenileme |

Masaüstünde bütün sayfalar üstteki çubuktadır. Mobilde altta Bugün, Teslimler, Notlar, Akış ve Menü bulunur. Arama düğmesi, ⌘K, Ctrl K veya / komut paletini açar. Tarayıcının geri ve ileri düğmeleri çalışır.

## Manzaralar

- Her sayfanın kendi sabit dağı vardır. Beş vakitte (gece, şafak, sabah, öğle, akşam) yalnızca renk ve atmosfer değişir. Fotoğraflar `ui/public/manzara`, sahne tanımları `src/ufuk/lib/scenes.js` içindedir.
- `cover()` fotoğrafın ekrandaki yerini hesaplar. Gölgelendirici, açılış posteri ve 14 günlük yol aynı sonucu kullanır. Birini değiştirirken ötekilerin de aynı yere düştüğünü kontrol et. Dar ekranın ayarları `phone` altındadır.
- Gökyüzü WebGL2 ile bir işçide çizilir (`sky-gl.js`). Sayfa çizim temposunu `sky-pace.js` ile verir, fotoğraflar ayrı bir işçide çözülür (`sky-decode.js`). `sky-quality.js` zorlanan cihazda yalnızca geçiş sırasında çözünürlüğü düşürür. Durağan görüntü tam çözünürlükte kalır.
- Görselleri yeniden üretmek için `ui/scripts/sky-*.mjs` betikleri kullanılır.

## Görsel dil ve hareket

- Yazı tipleri Geist ve Geist Mono’dur, yerel dosyalardan yüklenir. Stiller `src/ufuk/ufuk.css` içindedir.
- Kartların ve yazıların rengi o anki manzaraya göre değişir: `.in[data-tone="koyu"]` ve `.in[data-tone="acik"]`. Yeni bir yazıyı beş vakitte de okunurluk için dene. Durumlar renkle birlikte metin veya simgeyle belirtilir.
- Sayfa geçişinde kamera dağ sırası boyunca yana süzülür (`src/ufuk/lib/passage.js`). Aynı sayfadaki filtrelerde ve hareket azaltma açıkken geçiş gösterilmez.
- Geri sayım noktalı rakamlarla `gün:saat:dakika:saniye` olarak yazılır (`Countdown.jsx`). Son 24 saatte gün bölümü kalkar.
- 14 günlük takvimde rakamlar kayanın üstünde ayakta durur (`road.jsx`). Yol `src/ufuk/lib/trail.js` içindeki noktalardan geçer. Kart komşu günün rakamının üstüne inmez.
- Bölünemeyen uzun metinler sayfayı ekrandan geniş yapmamalı. Yeni bir bölüm eklerken uzun bir bağlantıyla dene.
- Tema seçimi `src/lib/theme.js` tarafından yönetilir ve ilk boyamadan önce `public/theme-init.js` ile uygulanır.

## Yerel önizleme

```bash
cd ui
UNITAKIP_UI_DEMO=1 UNITAKIP_UI_DEMO_RICH=1 npm run dev   # deneme kodu 123456
```

`UNITAKIP_UI_DEMO_RICH=1` gerçekçi yoğunlukta örnek veri yükler (yalnızca yerel geliştirme).
