# Kadran paneli

## Sayfalar ve gezinme

| Adres | İçerik |
| --- | --- |
| `#/bugun` | Özetlerin altında sırasıyla Ajanda, Bildirimler, Duyurular, Son gelişmeler ve Siteler. Her bölüm bağımsız daraltılır. |
| `#/takvim` | Eski bağlantı. Bugün sayfasını açıp Ajanda bölümünde ay görünümüne gider. |
| `#/duyurular` | Tümü görünümünde duyurular, gerçek ödevler ve sınavlar. ÜBYS duyurularında paylaşılan kaynaklar ilgili duyurudan açılır. |
| `#/duyurular/duyuru`, `#/duyurular/odev`, `#/duyurular/sinav` | Duyuru, Ödev ve Sınav filtreleri |
| `#/duyurular/ara/<aranan>` | Bir arama ile açılan Duyurular ekranı |
| `#/teslimler` | Eski bağlantılar Duyurular’a gider. Varsa arama metni korunur. |
| `#/notlar` | Derslere göre sınav sonuçları |
| `#/dosyalar` | Ders materyalleri ve ödev ekleri |
| `#/siteler/haberler` | Haberler ve sayfa değişiklikleri. Kaynak seçimi için `#/siteler/haberler/<site>`. Eski `#/akis` bağlantıları da buraya gider. |
| `#/siteler` | Bağlantı durumu ve testler. `#/siteler/ekle` ekleme formunu açar |
| `#/bildirimler` | Bildirim geçmişi ve e-posta durumu |
| `#/ayarlar` | Tema, takip, bildirimler, dış takvim abonelikleri, sürüm ve hesap |
| `#/baglan/<site>` | Oturumu yenileme |

Masaüstünde sol menü, mobilde Bugün, Duyurular, Notlar, Siteler ve Menü bulunur. Arama düğmesi, ⌘K, Ctrl K veya / komut paletini açar. Bir site seçildiğinde adres güncellenir. Tarayıcının geri ve ileri düğmeleri çalışır.

## Görsel dil ve hareket

- `src/styles.css` açık ve koyu temada nötr, noktalı bir zemin kullanır. Seçimler siyah veya beyaz, vurgu mavidir. Acil durumlar kırmızı, uyarılar kehribar, tamamlanan işler yeşille gösterilir. Durumlar metin veya simgeyle de belirtilir. Sistem teması ilk boyamadan önce `public/theme-init.js` tarafından uygulanır. Sonraki değişiklikleri `src/lib/theme.js` yönetir.
- Inter Variable ve JetBrains Mono yerel dosyalardan yüklenir. Sol menü ile sayfa başlıkları sıralarını `ROUTES` listesinden alır. Sayaç rakamları eşit genişliktedir. Ortak düğmeler, diyaloglar ve filtreler `src/components/ui/primitives.jsx` içindedir.
- Motion, başlıklar, sayaç, menü ve takvim seçimleri için kısa geçişler sağlar. Sayfalar arasında eski beş dilimli perde ve harf animasyonu kullanılır. Yeni bölüm perde yükselirken yüklenmeye başlar ve tam örtüldüğünde değişir. Aynı sayfadaki filtrelerde ve hareket azaltma açıkken perde gösterilmez. Dokunmatik cihazlarda ve masaüstünde tarayıcının kendi kaydırması kullanılır.
- Giriş ekranındaki örnek kartlarda ve Bugün sayacında CSS perspektifi kullanılır. Yalnızca imleç kartın üstündeyken derinlik değişir. Cihazda hareket azaltma etkinse kartlar sabit kalır.
- `AgendaCalendar` İstanbul saatini esas alır. Bugün ekranındaki Ajanda ilk açılışta 14 günlük yoğunluk şeridini gösterir. Başlığa veya Ay düğmesine dokunulduğunda aynı yerde ay görünümü açılır. Yaklaşan sayacı ve aramadaki takvim eylemi de buraya gider. Ok tuşlarıyla günler, Page Up ve Page Down ile aylar arasında gezinilebilir. Ayrıntılar aynı ekranda güncellenir. Açılan kayıt penceresi Escape ile kapanır.

## Yerel önizleme

```bash
cd ui
UNITAKIP_UI_DEMO=1 UNITAKIP_UI_DEMO_RICH=1 npm run dev   # deneme kodu 123456
```
`UNITAKIP_UI_DEMO_RICH=1` gerçekçi yoğunlukta örnek veri yükler (yalnızca yerel geliştirme).
