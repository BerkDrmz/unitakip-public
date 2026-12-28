# Panelden Kadran güncelleme

Bu işlem [kurulmuş bir Cloudflare Worker](../cloud/cloudflare/README.md) içindir. Panel, kendi
GitHub deponun `main` dalını kontrol eder. Kurulumu onayladığında GitHub Actions o sürümü
test eder ve aynı Worker'a yükler. Her push otomatik dağıtım başlatmaz. Fork kullanıyorsan
önce istediğin değişiklikleri inceleyip kendi `main` dalına al.

## Bir kez yapılacak ayarlar

> **Özel depoda GitHub Free kullanıyorsan** [GitHub ortam koruması](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
> kullanılamaz. Depoya yazabilen herkese ve tüm iş akışlarına güveniyorsan
> kendi kopyandaki `environment: kadran` satırını kaldırıp aşağıdaki iki sırrı ve üç
> değişkeni **Settings → Secrets and variables → Actions** altında tanımlayabilirsin.
> Bu durumda diğer dallardaki iş akışları da depo sırlarına erişebilir.

1. [İş akışının](../.github/workflows/kadran-update.yml) ve panel kodunun GitHub'da
   kendi deponun varsayılan dalı olan `main` üzerinde bulunduğunu doğrula. Actions'ı aç.
   `main` dalına yazma yetkisini güvendiğin kişilerle sınırla. İş akışı ve bağımlılık
   değişikliklerini birleştirmeden önce incele.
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

## İlk dağıtım

GitHub'da kendi deponun `main` dalındaki en son commit'in **40 karakterlik tam SHA**
değerini kopyala. **Actions → Kadran güncellemesi → Run workflow** ekranında
`main` dalını seç. Tam değeri `revision` alanına yapıştır. İlk kurulumda Worker'da
`KADRAN_REVISION` yoksa `previous` alanını boş bırak. Değer varsa o an kurulu
olan 40 karakterlik değeri `previous` alanına yaz. Panelden yapılan güncellemelerde
Kadran bu alanı otomatik doldurur. İş akışını çalıştır. Yalnızca GitHub'a
ulaşmış dosyalar dağıtılır.

İş akışı Node 24 üzerinde Worker ve panel bağımlılıklarını kilit dosyalarından kurar,
`npm test` ve `npm run check` çalıştırır. Cloudflare erişim bilgileri yalnızca bu adımlar
geçtikten sonra kullanılır. Veri bağlantısı (`MONITOR`), panel adresi, canlı takip ve
Cron zamanlamaları doğrulanır. Worker'da GitHub anahtarı yoksa veya onaydan sonra
kurulu sürüm ya da `main` değişmişse işlem durur.
Başarılı dağıtım `KADRAN_REVISION` ve `KADRAN_GITHUB_REPO` değerlerini kaydeder.
[Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deploy)
diğer ortam değişkenlerini ve gizli değerleri korur.

Paneli yenile ve kurulu sürümü GitHub'daki SHA ile karşılaştır. Sonraki sürümleri
panelden kontrol edip onaylayabilirsin. Bu kurulumdan sonra dağıtımlar için aynı
iş akışını kullan. Doğrudan `wrangler deploy` çalıştırmak depodaki varsayılanları
yazabilir ve sürüm bilgisini silebilir.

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
