# Panelden Kadran güncelleme

[Kendi Cloudflare panelini kurduktan](../README.md#cloudflare-kurulumu) sonra aşağıdaki bağlantıyı bir kez yap.
Bu özellik Cloudflare Worker ve web panelini günceller. Bilgisayarındaki dosyaları, Python yardımcılarını ve VPS kurulumunu güncellemez.

## Yeni sürüm çıktığında

- Panel açıldığında ve açıkken saatte bir [resmî deponun main dalına](https://github.com/BerkDrmz/unitakip-public/commits/main/) bakar. Başarılı otomatik kontroller bir saat önbelleğe alınır. **Ayarlar → Sürüm → Güncellemeleri kontrol et** her zaman yeniden sorgular.
- **Güncelle** düğmesine dokun, kurulu ve yeni sürümü karşılaştır. **Vazgeç** hiçbir yükleme başlatmaz. **Onayla ve güncelle** yalnızca gördüğün sürümü seçer. GitHub veya Cloudflare yetkilerini panelde tekrar girmen gerekmez.
- Kendi GitHub Actions işin seçtiğin resmî kodu indirir, test eder ve paketler. Başarılı olursa aynı Worker’a yükler. **Paneli yenile** göründüğünde dokun. Kurulu sürüm değişmeden başarı gösterilmez.
- Sürümü kendi fork’una alman gerekmez. Kodda yaptığın özel değişiklikler resmî pakete eklenmez. Kendi kodunu yayımlıyorsan resmî kanala geçmeden önce farkları incele.

## Bir kez yapılacak ayarlar

**Fork kullananlar** kendi depolarında `.github/workflows/kadran-update.yml` dosyasının [güncel kurulum dosyasıyla](https://github.com/BerkDrmz/unitakip-public/blob/main/.github/workflows/kadran-update.yml) aynı olduğuna baksın. Eski sürümdeysen yalnızca bu dosyayı kendi `main` dalında bir kez yenile. Ardından aşağıdaki ilk dağıtımı yap.

**ZIP indirenler** kendi GitHub hesaplarında bir depo oluşturabilir. Varsayılan dal `main` olsun. **Add file → Create new file** ile yukarıdaki dosyanın içeriğini aynı yola kaydet. Yalnızca bu dosya yeterli. Bilgisayarındaki projeyi, okul bilgilerini, `.env` veya `data/` klasörünü yükleme. İş akışını kendi hesabında çalıştır. Bakımcının deposuna anahtar veya yazma yetkisi verme.

> **Özel depoda GitHub Free kullanıyorsan** [GitHub ortam koruması](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
> kullanılamaz. Depoya yazabilen herkese ve tüm iş akışlarına güveniyorsan
> kendi kopyandaki `environment: kadran` satırını kaldırıp aşağıdaki iki sırrı ve üç
> değişkeni **Settings → Secrets and variables → Actions** altında tanımlayabilirsin.
> Bu durumda diğer dallardaki iş akışları da depo sırlarına erişebilir.

1. GitHub’da kendi deponda **Actions** sekmesini açıp iş akışlarını etkinleştir. `main` dalına yazma yetkisini güvendiğin kişilerle sınırla. İş akışını değiştirirsen değişiklikleri dağıtımdan önce incele.
2. GitHub'da **Settings → Environments → kadran** ortamı oluştur. Dağıtıma yalnızca
   `main` dalından izin ver. Ortamın **Secrets** bölümüne `CLOUDFLARE_ACCOUNT_ID`
   ve `CLOUDFLARE_API_TOKEN` ekle. Hesap kimliğini Worker'ın bulunduğu hesaptan al.
   [Cloudflare API belirtecini](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)
   yalnızca bu hesapta **Account → Workers Scripts → Edit** izniyle oluştur. Bu izin
   hesaptaki diğer Worker'ları da etkileyebilir. Global API anahtarını kullanma.
3. Ortamın **Variables** bölümüne şu üç değeri ekle. Bunlar Cloudflare'daki mevcut
   kurulumla birebir eşleşmeli.

   | Değişken | Değer |
   | --- | --- |
   | `KADRAN_WORKER_NAME` | Cloudflare'daki mevcut Worker'ın adı |
   | `KADRAN_PANEL_URL` | Worker'ın `PANEL_URL` değeri, örneğin `https://kadran.ornek.workers.dev`. Sonunda `/`, yol veya sorgu bulunmamalı. |
   | `KADRAN_LIVE_ENABLED` | Worker'ın `LIVE_ENABLED` değeri, küçük harflerle `true` ya da `false` |

4. GitHub'da süreli bir [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new)
   oluştur. **Only select repositories** altında sadece kendi Kadran deponu seç.
   **Contents → Read-only** sürümü kontrol etmek, **Actions → Read and write**
   [iş akışını başlatmak](https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event)
   ve izlemek için gerekir. Bu yetki depodaki diğer iş akışlarına da uzanır.
5. Yerel Wrangler oturumunun doğru Cloudflare hesabına bağlı olduğunu doğrula. Proje
   kökünden aşağıdaki komutları çalıştır. `worker-adin` yerine mevcut adı yaz.
   GitHub belirtecini **yalnızca Wrangler'ın gizli giriş istemine** yapıştır. Komut
   geçmişine, dosyaya veya panel alanına yazma. Bu komut mevcut Worker'ın sırrını
   günceller ve yeni bir sürüm yayımlar. Wrangler yeni Worker oluşturmayı önerirse
   işlemi iptal edip hesap ve Worker adını tekrar kontrol et.

   ```sh
   cd cloud/cloudflare
   ./node_modules/.bin/wrangler secret put KADRAN_GITHUB_TOKEN --name worker-adin
   ```

## İlk dağıtım ve eski kurulumdan geçiş

1. [Resmî sürüm listesindeki](https://github.com/BerkDrmz/unitakip-public/commits/main/) en üst commit’in **40 karakterlik tam SHA** değerini kopyala. Kendi kurulum deponun SHA değerini kullanma.
2. Kendi deponda **Actions → Kadran güncellemesi → Run workflow** ekranını aç. Dal olarak `main` seç. Kopyaladığın değeri `revision` alanına yapıştır. Cloudflare Worker ayarlarında `KADRAN_REVISION` varsa bu eski değeri `previous` alanına yaz. Yoksa boş bırak. `installer` boş kalsın.
3. İstersen önce **Yalnızca test ve dağıtım provası yap** seçeneğiyle çalıştır. Bu adım Cloudflare'a yükleme yapmaz ve yetkileri doğrulamaz. Kurulumu tamamlamak için bu seçeneği kapalı tutarak **Run workflow** düğmesine bas.
4. İşlem başarıyla bitince kendi panelini yenile. **Ayarlar → Sürüm** altında sürüm kaynağı `BerkDrmz/unitakip-public`, kurulum ise kendi depon olmalı. Sonraki yüklemelerde bu alanları panel doldurur.

### Neler korunur?

Derleme işinde Cloudflare anahtarları kullanılmaz. Ayrı dağıtım işi hazır paketi mevcut Worker’a gönderir. Depodaki varsayılan değişkenleri uygulamaz. [Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy) ile `--keep-vars` kullanılır. Sadece `KADRAN_REVISION`, `KADRAN_GITHUB_REPO` ve `KADRAN_UPDATE_SOURCE` güncellenir.

Aynı `MONITOR` veri bağlantısı, şifreleme anahtarı, site ayarları, Gmail ve takvim yapılandırması kullanılmaya devam eder. İş akışı yeni bir hesap veya veri deposu oluşturmaz. Worker adı, panel adresi, canlı takip, zamanlama, veri bağlantısı, gerekli sırlar ve onaylanan sürüm kontrol edilir. Özel bağlantı veya desteklenmeyen bir veri geçişi bulunursa yükleme durur. Bu işlem yedek oluşturmaz. Yerel yapılandırmanı ve anahtarlarını güvenli bir yerde sakla.

Resmî kod kendi Worker’ında çalışacağı için yalnızca güvendiğin sürümleri onayla. Bağlantı kurulduktan sonra doğrudan `wrangler deploy` çalıştırmak kurulu sürüm bilgisini ve özel ayarları değiştirebilir. Gelecekte dağıtım aracının kendisi veya veri şeması değişirse yeni iş akışı dosyasını inceleyip bir kez güncellemen gerekebilir.

## Sorun çıkarsa

- **Sürüm değişti** uyarısında güncellemeleri yeniden kontrol et. Eski çalıştırmayı
  tekrarlamak yeni bir commit'i onaylamaz.
- **Kurulum uyuşmazlığı** varsa GitHub değerlerini, Worker ayarlarını ve
  [Cron tanımını](../cloud/cloudflare/wrangler.jsonc) karşılaştır. Canlı takibi açarak
  kontrolü geçmeye çalışma.
- **Erişim hatasında** iki belirtecin izinlerini ve sürelerini ayrı ayrı kontrol et.
  GitHub belirtecini yenilerken aynı gizli giriş komutunu kullan.
- Dağıtım yarıda kesilirse Actions kaydını ve Cloudflare'daki etkin sürümü kontrol et.
  Gerekirse önceki çalışan sürüme Cloudflare üzerinden dön. Panelden güncellemeyi
  kapatmak için GitHub belirtecini iptal et ve Worker'dan `KADRAN_GITHUB_TOKEN` sırrını kaldır.
