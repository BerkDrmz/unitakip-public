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
  try {
    Write-Host "UniTakip - $panel";
    Invoke-WebRequest -UseBasicParsing -Uri ($panel + $asset) -MaximumRedirection 0 -OutFile $file;
    if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $sha) { throw 'Dosya dogrulanamadi. Paneli yenileyip komutu tekrar kopyala.' };
    $python = Find-UniTakipPython;
    if (!$python) {
      if (!(Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue)) { throw 'WinGet yok. Microsoft Store uygulamasindan App Installer kur veya paneldeki elle kurulum yolunu kullan.' };
      Write-Host 'Python 3.13 kuruluyor...';
      & winget.exe install --id Python.Python.3.13 --exact --source winget --scope user --silent;
      $python = Find-UniTakipPython;
      if (!$python) { throw 'Python kurulamadi. PowerShell penceresini yeniden acip komutu tekrar dene.' };
    };
    & $python -I $file --setup $panel;
  } finally {
    Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue;
  };
}
