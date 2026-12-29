# Kadran kurulumu: Windows. İndirilen klasörde "Kadran Kur.bat" dosyasına çift tıkla ya da PowerShell'de:
#   irm https://raw.githubusercontent.com/BerkDrmz/unitakip-public/main/kur.ps1 | iex
# Yönetici izni istemez. Node.js yoksa resmî sürümü yalnızca bu klasöre indirir ve özetini doğrular.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $repo = 'BerkDrmz/unitakip-public'
  $temp = Join-Path ([IO.Path]::GetTempPath()) ('kadran-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $temp | Out-Null
  try {
    $dir = $env:KADRAN_DIR # "Kadran Kur.bat" verir. Tek komutla çalışınca boştur.
    if ($dir) { $dir = $dir.TrimEnd('\') }
    if (-not $dir -or -not (Test-Path (Join-Path $dir 'kurulum\kur.mjs'))) {
      $dir = Join-Path $env:USERPROFILE 'Kadran'
      if ((Test-Path $dir) -and -not (Test-Path (Join-Path $dir 'kurulum\kur.mjs')) -and (Get-ChildItem $dir -Force | Select-Object -First 1)) { throw "$dir klasörü dolu ve Kadran'a ait değil. Taşıyıp yeniden dene." }
      if (Test-Path (Join-Path $dir '.git')) { throw "$dir bir Git kopyası. İçinde 'git pull' çalıştır, sonra 'Kadran Kur.bat' dosyasını aç." }
      Write-Host '  Kadran indiriliyor (yaklaşık 70 MB, bağlantına göre 1-3 dakika)...'
      Invoke-WebRequest -UseBasicParsing "https://codeload.github.com/$repo/zip/refs/heads/main" -OutFile "$temp\kadran.zip"
      Expand-Archive "$temp\kadran.zip" "$temp\yeni"
      $source = (Get-ChildItem "$temp\yeni" -Directory | Select-Object -First 1).FullName
      if (-not (Test-Path (Join-Path $source 'kurulum\kur.mjs'))) { throw 'İndirilen dosya eksik. Yeniden dene.' }
      New-Item -ItemType Directory -Force -Path $dir | Out-Null
      # Kendi ayarların (data, .env, config) arşivde yoktur; üstüne yazılmaz.
      Copy-Item (Join-Path $source '*') $dir -Recurse -Force
      Write-Host "  Klasör: $dir"
    }
    $node = (Get-Command node -ErrorAction SilentlyContinue).Source
    $major = 0
    if ($node) { try { $major = [int](& $node -p 'process.versions.node.split(String.fromCharCode(46))[0]') } catch { $major = 0 } }
    if ($major -lt 24 -or -not (Test-Path (Join-Path (Split-Path $node) 'node_modules\npm\bin\npm-cli.js'))) {
      $node = Join-Path $dir '.kadran\node\node.exe'
      if (-not (Test-Path $node)) {
        $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
        $base = 'https://nodejs.org/dist/latest-v24.x'
        Write-Host '  Node.js indiriliyor (yalnızca bu klasöre)...'
        Invoke-WebRequest -UseBasicParsing "$base/SHASUMS256.txt" -OutFile "$temp\ozet.txt"
        $line = Get-Content "$temp\ozet.txt" | Where-Object { $_ -match "^([0-9a-f]{64})\s+(node-v24\.[0-9.]+-win-$arch\.zip)$" } | Select-Object -First 1
        if (-not $line) { throw 'Uygun Node.js sürümü bulunamadı.' }
        $want, $name = $line -split '\s+'
        Invoke-WebRequest -UseBasicParsing "$base/$name" -OutFile "$temp\node.zip"
        if ((Get-FileHash "$temp\node.zip" -Algorithm SHA256).Hash -ne $want) { throw 'Node.js dosyası doğrulanamadı. Yeniden dene.' }
        Expand-Archive "$temp\node.zip" "$temp\node"
        New-Item -ItemType Directory -Force -Path (Join-Path $dir '.kadran') | Out-Null
        Move-Item (Get-ChildItem "$temp\node" -Directory | Select-Object -First 1).FullName (Join-Path $dir '.kadran\node')
      }
    }
    & $node (Join-Path $dir 'kurulum\kur.mjs')
  } catch {
    Write-Host "`n  $($_.Exception.Message)`n" -ForegroundColor Red
  } finally {
    Remove-Item $temp -Recurse -Force -ErrorAction SilentlyContinue
  }
}
