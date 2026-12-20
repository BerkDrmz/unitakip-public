& {
  $ErrorActionPreference = 'Stop';
  $panel = '__PANEL__';
  $asset = '__ASSET__';
  $sha = '__SHA__';
  $file = Join-Path ([IO.Path]::GetTempPath()) ('unitakip-' + [guid]::NewGuid() + '.py');
  function Find-UniTakipPython {
    $paths = @("$env:LOCALAPPDATA\Programs\Python\Python313\python.exe");
    $paths += @(Get-Command py.exe,python.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source);
    foreach ($exe in $paths) {
      if ($exe -like '*\WindowsApps\python.exe' -or !(Test-Path -LiteralPath $exe -PathType Leaf)) { continue };
      & $exe -I -c 'import sys,venv,ensurepip; sys.exit(sys.version_info < (3,12))';
      if ($LASTEXITCODE -eq 0) { return $exe };
    };
  };
  function Find-UniTakipWinGet {
    $exe = (Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source;
    if (!$exe) { $exe = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\winget.exe' };
    if (Test-Path -LiteralPath $exe -PathType Leaf) {
      try {
        & $exe --version | Out-Null;
        if ($LASTEXITCODE -eq 0) { return $exe };
      } catch {};
    };
  };
  function Wait-UniTakipWinGet {
    for ($i = 0; $i -lt 10; $i++) {
      $exe = Find-UniTakipWinGet;
      if ($exe) { return $exe };
      Start-Sleep -Milliseconds 500;
    };
  };
  function Install-UniTakipWinGet {
    Write-Host 'WinGet hazirlaniyor...';
    try {
      Add-AppxPackage -RegisterByFamilyName -MainPackage Microsoft.DesktopAppInstaller_8wekyb3d8bbwe -ErrorAction Stop | Out-Null;
      $exe = Wait-UniTakipWinGet;
      if ($exe) { return $exe };
    } catch {};
    try {
      if (!(Get-Module -ListAvailable -Name Microsoft.WinGet.Client)) {
        if (!(Get-PackageProvider -ListAvailable -Name NuGet -ErrorAction SilentlyContinue)) {
          Install-PackageProvider -Name NuGet -Scope CurrentUser -Force | Out-Null;
        };
        $gallery = Get-PSRepository -Name PSGallery;
        if ($gallery.SourceLocation.TrimEnd('/') -ne 'https://www.powershellgallery.com/api/v2') { throw 'PSGallery' };
        Install-Module -Name Microsoft.WinGet.Client -Repository PSGallery -Scope CurrentUser -Force | Out-Null;
      };
      Import-Module Microsoft.WinGet.Client -ErrorAction Stop;
      Microsoft.WinGet.Client\Repair-WinGetPackageManager -Latest -ErrorAction Stop | Out-Null;
      $exe = Wait-UniTakipWinGet;
      if ($exe) { return $exe };
    } catch { Write-Warning $_.Exception.Message };
    throw 'WinGet kurulamadi. UniTakip panelindeki elle kurulum adimlarini kullan.';
  };
  try {
    Write-Host "UniTakip - $panel";
    Invoke-WebRequest -UseBasicParsing -Uri ($panel + $asset) -MaximumRedirection 0 -OutFile $file;
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $sha) { throw 'Dosya dogrulanamadi. Paneli yenileyip komutu tekrar kopyala.' };
    $python = Find-UniTakipPython;
    if (!$python) {
      $winget = Find-UniTakipWinGet;
      if (!$winget) { $winget = Install-UniTakipWinGet };
      Write-Host 'Python 3.13 kuruluyor...';
      & $winget install --id Python.Python.3.13 --exact --source winget --scope user --silent;
      $python = Find-UniTakipPython;
      if (!$python) { throw 'Python kurulamadi. PowerShell penceresini yeniden acip komutu tekrar dene.' };
    };
    & $python -I $file --setup $panel;
  } finally {
    Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue;
  };
}
