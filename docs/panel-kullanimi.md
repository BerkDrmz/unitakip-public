# Panel kullanımı

## Sayfalar

Bilgisayarda bütün sayfalar üstteki çubuktadır. Telefonda **Bugün**, **Teslimler**, **Notlar** ve **Akış** altta durur, ötekiler **Menü** altındadır. Üstteki büyüteç, ⌘K, Ctrl K veya / ile sayfa, ders, dosya ve duyuru arayabilirsin.

Her sayfanın kendi dağ manzarası vardır ve ışığı İstanbul saatine göre değişir. **Ayarlar → Görünüm** bölümünde **Gün akışı** seçiliyken sayfanın zemini de vakte uyar. **Aydınlık** ve **Karanlık** zemini sabitler. Cihazında hareket azaltma açıksa sayfalar geçiş animasyonu olmadan açılır.

## Bugün ekranı

Üstte sıradaki teslime veya sınava kalan süre `gün:saat:dakika:saniye` olarak akar. Bir günden az kaldığında gün bölümü kalkar. Altında 14 günlük takvim, onun altında haftanın sayıları ve **Bildirimler**, **Duyurular**, **Siteler** bölümleri vardır. Bu bölümleri başlığın sağındaki okla daraltabilirsin. Tarayıcı depolaması açıksa aynı sekmede seçimin korunur. **Tümünü gör** ilgili sayfayı açar.

## Hesaplarını bağlama

**Siteler → Hazır hesapları göster** ile ÜBYS, Sanal Öğrenme, Öğreniyorum.net, Google Classroom ve BTBS kartlarını aç. Henüz bağlı hesabın yoksa bu bölüm kendiliğinden görünür. **Bağla**’ya basıp o sitenin kullanıcı adı ve şifresiyle giriş yap. Site SMS kodu gönderirse kodu da yaz. Şifren ve kodun saklanmaz.

ÜBYS’ye bağlandığında Kadran dönem notlarını ve derslerini kendisi bulur. Yeni dönemin dersleri için dönem başında bir kez daha bağlan. Kendi seçtiğin sayfalara dokunulmaz.

## Site ekleme

**Siteler → Site ekle** bölümünde site adresini yapıştır ve **Ekle ve test et**’e bas. Kadran bilinen adreslerde uygun şablonu seçer. Herkese açık sitelerde aynı alan adındaki duyuru arşivini veya RSS/Atom akışını arar. Yapı tanınamazsa eklediğin adres genel sayfa olarak izlenir. Bağlantı testi otomatik çalışır ve kartta nelerin okunabildiğini gösterir.

**Ayrıntılı ekle** penceresindeki **İsteğe bağlı ayarlar** bölümünde adı, bağlantı türünü ve izlenecek sayfaları düzenleyebilirsin. Sayfa adresleri aynı alan adında olmalı. İlk tam tarama mevcut içeriği kaydeder ve bildirimler sonraki değişikliklerle başlar. Site giriş istiyorsa kartta gösterilen oturum yenileme yolunu kullan.

Yerel yapılandırmadan da site ekleyebilirsin. `config/config.yaml` dosyasındaki `platforms` bölümüne siteyi tanımla, gerekiyorsa `.venv/bin/unitakip login <site-id>` ile giriş yap ve bulut paketini yeniden yükle. Pakette yer alan yeni siteler panele eklenir.

## Haberleri ve web sayfalarını takip etme

**Siteler → Site ekle** yolunu aç. Herkese açık HTTPS adresini yapıştır, takip biçimini seçip **Ekle ve test et**’e bas. Adresin sonuna hesap anahtarı veya kişisel erişim kodu ekleme.

| Seçim | Ne zaman kullanılır? |
| --- | --- |
| Otomatik | Çoğu adres için buradan başla. Kadran okul şablonlarını, duyuruları, RSS ve Atom akışlarını ve haber başlıklarını arar. |
| Haberler | Bir gazetenin, bölümün veya blogun haberlerini ayrı ayrı okumak istiyorsan seç. Doğrudan RSS ya da Atom adresini de verebilirsin. |
| Sayfa | Örneğin bir kütüphanenin açılış saatlerini veya bir tablonun içeriğini izle. Metin değiştiğinde **Akış** sayfasında kısa bir fark özeti görürsün. |

- Siteyi ekledikten sonra otomatik bağlantı testi çalışır. İlk başarılı tarama içerikleri sessizce kaydeder. Beklemek istemiyorsan **Bugün** veya **Siteler** sayfasındaki **Şimdi kontrol et** düğmesini kullan.
- **Akış** sayfasında **Haberler** ve **Değişiklikler** sekmeleriyle içeriği ayırabilirsin. Bir haberi açtığında yayıncının sayfasına gidersin. Okul duyurularını **Duyurular** sayfasında bulursun.
- E-posta varsayılan olarak açıktır. Çok sık güncellenen bir kaynak için **Siteler → Düzenle** altında **Haber ve sayfa değişikliklerini e-postayla bildir** seçimini kaldırabilirsin. Sonraki haberleri yine **Akış** sayfasında görürsün. Önceden sıraya giren postalar ve akademik bildirimler etkilenmez.
- Akış başına bir taramada en fazla 30 haber alınır. Kontroller arasında çok hızlı yenilenen bir sitede eski haberler kaçabilir. Takip biçimini değiştirirsen ilk tarama yeni bir başlangıç kaydı oluşturur.
- Site erişimi engelliyorsa veya içerik yalnızca JavaScript ile yükleniyorsa doğrudan yayıncının RSS veya Atom adresini dene. Oturum gerektiren bir sayfa için herkese açık haber takibi kullanılamaz.

## Kadran’ı güncelleme

[GitHub Actions bağlantısını](kadran-update.md) bir kez kurduktan sonra panel resmî depoyu otomatik kontrol eder. Fork eşitlemen gerekmez. Yeni sürüm varsa sayfanın üstünde **Güncelle** görünür. İstediğin anda **Ayarlar → Sürüm → Güncellemeleri kontrol et** yoluyla da kontrol edebilirsin. **Vazgeç** işlemi kapatır. **Onayla ve güncelle** testi başlatır. Onayladığın sürüm değişirse yeniden kontrol etmen istenir.

Yükleme sırasında **GitHub’da işlemi gör** bağlantısını kullanabilirsin. Panel görünürken durum 30 saniyede bir kontrol edilir. Geçici bir kesintide yalnızca durum sorgusu 1, 2 ve 4 dakika sonra yeniden denenir. **Paneli yenile** düğmesi yeni sürümün çalıştığı doğrulanınca çıkar. Yerel önizlemede **Onayı dene** ile bu adımları örnek verilerle deneyebilirsin. GitHub’a bağlanmaz ve yükleme yapmaz.

## Uygulama içindeki takvim

**Bugün** ekranındaki takvimin iki görünümü vardır:

- **14 gün** görünümünde günler dağın sırtındaki yolda durur ve uzaklaştıkça küçülür. Işığı yanan günde kayıt vardır. Kaydırıcıyı sürükle, bir güne dokun veya klavyede sol ve sağ ok tuşlarını kullan. Yandaki ok düğmeleri kaydı olan bir önceki veya sonraki güne götürür.
- **Ay** görünümünde bir gün seçince ödevleri, sınavları ve varsa derslikleri yanında listelenir. Yön düğmeleri ayı değiştirir. Klavyede ok tuşlarıyla günler arasında gezebilirsin.

Seçtiğin görünüm bu tarayıcıda hatırlanır. Ayrıntı için kayda dokun. Bu ekran için Apple veya Android aboneliği gerekmez.

## Teslimler, sınavlar ve duyurular

**Teslimler** sayfası ödevleri ve sınavları en yakından uzağa sıralar. **Tümü**, **Ödev**, **Sınav** ve **Geçmiş** sekmeleri vardır. **Yapıldı işaretle** yalnızca paneldeki takibini günceller ve o ödevin hatırlatma e-postasını durdurur. Ödevini öğretmenin belirttiği yere teslim et.

Bartın BTBS’nin yayımladığı sınav programı ÜBYS’deki derslerinle eşleşirse her sınav kendi dersinin adıyla görünür. Türü **Final sınavı**, **Vize sınavı** veya **Bütünleme sınavı** olarak yazar, altında derslik ve saat bulunur. Bölüm programı taslak olarak yayımladıysa dersin yanında **(Taslak)** görürsün. Kişisel sınavların okunana kadar üniversitenin ilan ettiği genel sınav dönemi gösterilir.

**Duyurular** sayfasında **Tümü** son duyuruları, ödevleri ve sınavları birlikte gösterir. **Duyuru**, **Ödev** ve **Sınav** sekmeleriyle ayırabilirsin.

- Listeden bir duyuru seçince yanında açılır. Bağlantıya veya eke dokunarak dosyayı açabilirsin. Duyuruda bir son tarih yazması teslim kaydı veya hatırlatma oluşturmaz. Duyuru ekleri Dosyalar listesine eklenmez.
- Bölümün bütünleme programı yayımlandığında sayfanın altında **Bütünlemeye kaldın mı?** bölümü çıkar. Yalnızca seçtiğin dersler takvimine ve hatırlatmalarına eklenir.

## Notlar ve dosyalar

**Notlar** sayfasında her ders bir zirvedir. Zirveye dokununca o dersin kartı öne çıkar ve vize, mazeret, final, bütünleme sonuçları görünür. Üçten fazla dersin varsa ok düğmeleriyle ötekilere geç.

**Dosyalar** sayfasında her ders bir yığındır. Yığına dokununca dosyaları altta listelenir. **Ödev**, **PDF** ve **Sunum** sekmeleriyle türe göre ayırabilirsin.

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
