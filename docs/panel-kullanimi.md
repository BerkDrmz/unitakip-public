# Panel kullanımı

## Bugün ekranı

Ajanda, Bildirimler, Duyurular, Son gelişmeler ve Siteler alt alta görünür. Başlığın sağındaki okla her bölümü ayrı ayrı daraltıp genişletebilirsin. Tarayıcı depolaması açıksa aynı sekmede sayfayı yenilediğinde de seçimin korunur.

Bildirimler son beş bildirimi, Duyurular son beş duyuruyu bağlantıları ve ekleriyle gösterir. **Tümünü gör** ilgili listeyi açar. Ödev ve sınav tarihleri için **Ajanda**’yı, haber ve sayfa değişiklikleri için **Siteler → Haberler**’i aç.

## Site ekleme

**Siteler → Site ekle** bölümünde site adresini yapıştır ve **Ekle**’ye bas. Kadran bilinen adreslerde uygun şablonu seçer. Herkese açık sitelerde aynı alan adındaki duyuru arşivini veya RSS/Atom akışını arar. Yapı tanınamazsa eklediğin adres genel sayfa olarak izlenir. Bağlantı testi otomatik çalışır ve kartta nelerin okunabildiğini gösterir.

**İsteğe bağlı ayarlar** bölümünde adı, bağlantı türünü ve izlenecek sayfaları düzenleyebilirsin. Sayfa adresleri aynı alan adında olmalı. İlk tam tarama mevcut içeriği kaydeder ve bildirimler sonraki değişikliklerle başlar. Site giriş istiyorsa kartta gösterilen oturum yenileme yolunu kullan.

Yerel yapılandırmadan da site ekleyebilirsin. `config/config.yaml` dosyasındaki `platforms` bölümüne siteyi tanımla, gerekiyorsa `.venv/bin/unitakip login <site-id>` ile giriş yap ve bulut paketini yeniden yükle. Pakette yer alan yeni siteler panele eklenir.

## Haberleri ve web sayfalarını takip etme

**Siteler → Site ekle** yolunu aç. Herkese açık HTTPS adresini yapıştır, takip biçimini seçip **Ekle**’ye bas. Adresin sonuna hesap anahtarı veya kişisel erişim kodu ekleme.

| Seçim | Ne zaman kullanılır? |
| --- | --- |
| Otomatik | Çoğu adres için buradan başla. Kadran okul şablonlarını, duyuruları, RSS ve Atom akışlarını ve haber başlıklarını arar. |
| Haberler | Bir gazetenin, bölümün veya blogun haberlerini ayrı ayrı okumak istiyorsan seç. Doğrudan RSS ya da Atom adresini de verebilirsin. |
| Sayfa | Örneğin bir kütüphanenin açılış saatlerini veya bir tablonun içeriğini izle. Metin değiştiğinde **Siteler → Haberler** bölümünde kısa bir fark özeti görürsün. |

- Siteyi ekledikten sonra otomatik bağlantı testi çalışır. İlk başarılı tarama içerikleri sessizce kaydeder. Beklemek istemiyorsan **Siteler → Şimdi kontrol et** düğmesini kullan. Telefonda üstteki yenileme simgesine dokun.
- **Siteler → Haberler** ekranında kaynak, içerik türü ve metne göre filtreleyebilirsin. Bir haberi açtığında yayıncının sayfasına gidersin. Okul duyurularını **Duyurular** sekmesinde bulursun.
- E-posta varsayılan olarak açıktır. Çok sık güncellenen bir kaynak için **Siteler → Düzenle** altında **Haber ve sayfa değişikliklerini e-postayla bildir** seçimini kaldırabilirsin. Sonraki haberleri yine **Siteler → Haberler** bölümünde görürsün. Önceden sıraya giren postalar ve akademik bildirimler etkilenmez.
- Akış başına bir taramada en fazla 30 haber alınır. Kontroller arasında çok hızlı yenilenen bir sitede eski haberler kaçabilir. Takip biçimini değiştirirsen ilk tarama yeni bir başlangıç kaydı oluşturur.
- Site erişimi engelliyorsa veya içerik yalnızca JavaScript ile yükleniyorsa doğrudan yayıncının RSS veya Atom adresini dene. Oturum gerektiren bir sayfa için herkese açık haber takibi kullanılamaz.

## Kadran’ı güncelleme

[GitHub Actions bağlantısını](kadran-update.md) bir kez kurduktan sonra panel resmî depoyu otomatik kontrol eder. Fork eşitlemen gerekmez. Yeni sürüm varsa sayfanın üstünde **Güncelle** görünür. İstediğin anda **Ayarlar → Sürüm → Güncellemeleri kontrol et** yoluyla da kontrol edebilirsin. **Vazgeç** işlemi kapatır. **Onayla ve güncelle** testi başlatır. Onayladığın sürüm değişirse yeniden kontrol etmen istenir.

Yükleme sırasında **GitHub’da işlemi gör** bağlantısını kullanabilirsin. Panel görünürken durum 30 saniyede bir kontrol edilir. Geçici bir kesintide yalnızca durum sorgusu 1, 2 ve 4 dakika sonra yeniden denenir. **Paneli yenile** düğmesi yeni sürümün çalıştığı doğrulanınca çıkar. Yerel önizlemede **Onayı dene** ile bu adımları örnek verilerle deneyebilirsin. GitHub’a bağlanmaz ve yükleme yapmaz.

## Uygulama içindeki takvim

**Bugün → Ajanda** bölümünde önümüzdeki 14 günü ve yoğunluk grafiğini görürsün. **Ajanda** başlığına veya **Ay** düğmesine dokununca aynı yerde aylık takvim açılır. **14 gün** ile şeride dönebilirsin. **Yaklaşan** sayacı seni doğrudan aylık takvime götürür. Seçilen günün ödevleri, sınavları ve varsa derslik bilgileri görünür. Ayrıntı için kayda dokun. Ayı değiştirmek için yön düğmelerini kullan. Klavyeyle günler arasında ok tuşlarıyla, aylar arasında Page Up ve Page Down tuşlarıyla geçebilirsin. Bu ekran için Apple veya Android aboneliği gerekmez.

## Duyurular, ödevler ve sınavlar

**Duyurular** sayfasında **Tümü** son duyuruları ve ödevlerle sınavları gösterir. **Duyuru** ile tüm duyurulara geçebilir, ders veya başlık arayabilir ve **Filtrele** ile siteyi seçebilirsin.

- **Duyuru** içinde ÜBYS'den gelen bağlantıya veya eke dokunarak açabilirsin. Duyuruda bir son tarih yazması teslim kaydı veya hatırlatma oluşturmaz. Duyuru ekleri Dosyalar listesine eklenmez.
- **Ödev** içinde ayrı ödev olarak açılan kayıtları görürsün. **Yapıldı** işareti yalnızca paneldeki takibini günceller. Ödevini öğretmenin belirttiği yere teslim et.
- **Sınav** içinde sınavları, kısa sınavları ve varsa bütünleme seçimlerini bulursun. Eski Teslimler bağlantıları Duyurular sayfasına yönlendirilir.

## Bağlantı testi

**Bağlantıyı test et** siteyi Cloudflare'dan bir kez okur. Kayıtlara hiçbir şey eklemez ve e-posta göndermez.
Sonuçta okunan öğe sayısı, türlere göre dağılım ve bulunan içerikten en fazla 8 örnek başlık görünür. Hata varsa
nedeni yazılır:

| Mesaj | Anlamı |
|---|---|
| Siteye ulaşılamadı | Adres yanlış, site kapalı ya da yalnızca okul ağından açılıyor |
| Giriş gerekiyor | Oturum/token yok veya süresi dolmuş → oturumu yenile |
| Sayfa yapısı tanınmadı | Sayfa okundu ama bu bağlantı türü içeriği anlamadı → uyarlama gerekebilir |
| Başka bir alan adına yönlendiriyor | Giriş ayrı bir alan adında (ör. merkezi giriş); güvenlik için okunmaz |
| Kısmen okundu / Süre doldu / Bakımda | Bazı bölümler alınamadı; biraz sonra yeniden dene |

## Oturum yenileme

Giriş isteyen bir sitenin oturumu dolduğunda e-posta gelir ve panelde **Giriş gerekli** görünür. **Siteler → ilgili site → Panelden yeniden bağlan** yolunu aç. Desteklenen sitelerde site şifren ve gerekiyorsa SMS kodunla telefondan veya bilgisayardan bağlanabilirsin. Tarayıcıda doğrulama isteyen siteler için karttaki komutu kurulum yaptığın bilgisayarda proje klasöründen çalıştır. [ÜBYS için kopyalanabilir e-Devlet komutu](../README.md#e-devlet-terminal)

```bash
python3 cloud/cloudflare/refresh-session.py <site-id>
# Panelde eklenen ve yerelde tanımı olmayan bir site için kart şu biçimi gösterir:
python3 cloud/cloudflare/refresh-session.py bolum-duyurulari --type webpages --url https://obs.ornek-universite.edu.tr/duyurular
```

Komut sırasıyla:

1. Site yerelde tanımlı değilse tanımı Git dışındaki `config/sites.local.yaml` dosyasına yazar (kendi
   `config.yaml` dosyan değişmez).
2. Girişi başlatır. Web sitelerinde tarayıcı açılır ve girişi **sen** yaparsın (SMS, e-Devlet dahil).
   Moodle'da resmi mobil uygulama token yöntemi kullanılır: kullanıcı adı ve şifre yalnızca kendi
   terminalinde istenir, şifre saklanmaz. Okulun Moodle'ı ayrı bir merkezi giriş (SSO) kullanıyorsa bu
   yöntem çalışmayabilir.
3. Yerel paketi yeniler ve Cloudflare'a yüklemeden önce **onay ister**.

Sonra panelde **Bağlantıyı test et** ile doğrula. Oturumların ömrü siteye bağlıdır; “Beni hatırla” bile kesintisiz
oturum garantisi değildir.

## Çalışmayan siteler için: Claude / Codex ile uyarlama

Bir site mevcut bağlantılarla okunamıyorsa veya istediğin özellik desteklenmiyorsa, kartta
**Claude / Codex ile uyarlama** bölümü bir yardım promptu hazırlar. **Promptu kopyala** ile al, projeyi
bilgisayarında Claude Code veya Codex ile aç ve yapıştır. Prompt yalnızca site adını, herkese açık adresi
(sorgu parametreleri olmadan), bağlantı türünü, istenen özellikleri ve hata türünün genel açıklamasını içerir.
Şifre, token, çerez, e-posta, kişisel not veya sorgu parametresi **eklenmez**.

Örnek (genel bir site için):

```text
Kadran projesinde "Öğrenci Bilgi Sistemi" sitesi için takip desteği geliştirmeni istiyorum. Proje bu klasörde açık.

## Site
- Ad: Öğrenci Bilgi Sistemi
- Herkese açık adres: https://obs.ornek-universite.edu.tr/
- Bağlantı türü: Genel web sayfası (HTTP ile sayfa okuma)
- İstenen takip: Sınav, Not
- Şu anki durum: Sayfa yapısı tanınmadı; mevcut adaptör bu siteyi okuyamıyor (desteklenmeyen yapı).
- Şu an desteklenmeyen istekler: Sınav, Not

## Projede bakılacak yerler
- Site kaydı ve desteklenen özellikler: cloud/cloudflare/src/sites.js
- Genel web sayfası adaptörü: cloud/cloudflare/src/core.js · Moodle: cloud/cloudflare/src/moodle.js
- Bağlantı testi: cloud/cloudflare/src/runtime.js (testSite)

## Yapmanı istediklerim
1. Önce mevcut Moodle ve genel web sayfası adaptörlerini yeniden kullan...
2. Girişi ben kendi tarayıcımda yapacağım; benden şifre, token veya çerez isteme...
3. CAPTCHA, SMS veya e-Devlet doğrulamasını aşmaya çalışma; yalnızca okuma yap...
(… kişisel veri içermeyen örnek HTML ile test yaz, npm test çalıştır, dağıtımdan önce bana sor …)
```

Uyarlamayı test ettikten sonra kendi hesabına `npm run deploy` ile yüklersin. Projeyi GitHub'a gönderirken gizli
dosyaların eklenmediğinden emin ol (aşağıda).

## Güvenlik ve gizli dosyalar

| Ne | Nerede | Git |
|---|---|---|
| Şifreleme anahtarı | `.env` | dışında |
| Yapılandırma, yerel site tanımları, keşif sayfaları | `config/config.yaml`, `config/*.local.yaml`, `config/*.pages.yaml` | dışında |
| Oturumlar, tokenlar, Gmail uygulama şifresi (şifreli) | `data/secrets/` | dışında |
| Bulut paketi ve yönetim anahtarı | `data/cloudflare/` | dışında |
| Bulutta | Cloudflare Secrets + AES-GCM ile şifreli Durable Object durumu | — |

GitHub'a göndermeden önce kontrol et:

```bash
git check-ignore -v .env config/config.yaml config/sites.local.yaml data/secrets data/cloudflare/secrets.json
git status --short
```

Panel giriş kodu yalnızca yapılandırılmış adrese gider; panel API'si token, çerez veya SMTP şifresi döndürmez.
Okul şifren panele girilmez ve buluta gönderilmez.

## Sınırlar

- Bulutta tarayıcı yoktur: JavaScript ile yüklenen sayfalar, yalnızca okul ağından açılan siteler ve girişi başka bir
  alan adında yapan siteler (ör. merkezi giriş) bulutta okunamaz.
- En fazla 12 site, site başına 10 sayfa. Dosya indirme sınırı 20 MB, arşiv sınırı 400 MB, e-posta ekleri 15 MB.
- Cloudflare Workers Free kotası aşılırsa kontroller hata verir; hesap ücretsiz planda tutulmalıdır.
- Hazır Bartın şablonları dışındaki üniversitelerin siteleri bu projede gerçek hesapla denenmedi. Bir sitenin
  çalıştığını görmek için mutlaka bağlantı testini kullan.
