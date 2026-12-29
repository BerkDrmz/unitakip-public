#!/bin/bash
# Kadran kurulumu: macOS ve Linux. İki yolla çalışır:
#   1) İndirilen klasörden: "Kadran Kur.command" dosyasına çift tıkla ya da  bash kur.sh
#   2) Tek komutla:  curl -fsSL https://raw.githubusercontent.com/BerkDrmz/unitakip-public/main/kur.sh | bash
# Yönetici şifresi istemez. Node.js yoksa resmî sürümü yalnızca bu klasöre indirir ve özetini doğrular.
set -euo pipefail

REPO="${KADRAN_REPO:-BerkDrmz/unitakip-public}"
HOME_DIR="${KADRAN_KLASOR:-$HOME/Kadran}"
say() { printf '  %s\n' "$*"; }
die() { printf '\n  %s\n\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "$1 bulunamadı. Kurup yeniden dene."; }
need curl; need tar

sum() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1"; else sha256sum "$1"; fi | cut -d' ' -f1; }

main() {
  local dir tmp
  dir=""
  if [ -n "${BASH_SOURCE[0]:-}" ] && [ -f "${BASH_SOURCE[0]}" ]; then dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; fi
  tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
  if [ -z "$dir" ] || [ ! -f "$dir/kurulum/kur.mjs" ]; then
    dir="$HOME_DIR"
    if [ -e "$dir" ] && [ ! -f "$dir/kurulum/kur.mjs" ] && [ -n "$(ls -A "$dir" 2>/dev/null)" ]; then
      die "$dir klasörü dolu ve Kadran'a ait değil. Taşı ya da başına KADRAN_KLASOR=/başka/yol yazarak dene."
    fi
    if [ -d "$dir/.git" ]; then die "$dir bir Git kopyası. İçinde 'git pull' çalıştır, sonra 'bash kur.sh' ile devam et."; fi
    say "Kadran indiriliyor (yaklaşık 70 MB, bağlantına göre 1-3 dakika)…"
    curl -fL --progress-bar "https://codeload.github.com/$REPO/tar.gz/refs/heads/main" -o "$tmp/kadran.tar.gz" || die "İndirilemedi. İnternetini kontrol edip yeniden dene."
    mkdir -p "$tmp/yeni" "$dir"
    tar -xzf "$tmp/kadran.tar.gz" -C "$tmp/yeni" --strip-components 1
    [ -f "$tmp/yeni/kurulum/kur.mjs" ] || die "İndirilen dosya eksik. Yeniden dene."
    # Kendi ayarların (data, .env, config) arşivde yoktur; üstüne yazılmaz.
    cp -R "$tmp/yeni/." "$dir/"
    say "Klasör: $dir"
  fi

  local node major
  node="$(command -v node || true)"; major=0
  if [ -n "$node" ]; then major="$("$node" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"; fi
  if [ "$major" -lt 24 ] || [ ! -e "$(dirname "$("$node" -p 'process.execPath' 2>/dev/null || echo /)")/../lib/node_modules/npm/bin/npm-cli.js" ]; then
    node="$dir/.kadran/node/bin/node"
    if ! "$node" --version >/dev/null 2>&1; then
      local os arch name want base
      case "$(uname -s)" in Darwin) os=darwin ;; Linux) os=linux ;; *) die "Bu sistem desteklenmiyor. Windows'ta 'Kadran Kur.bat' dosyasını kullan." ;; esac
      case "$(uname -m)" in arm64|aarch64) arch=arm64 ;; x86_64|amd64) arch=x64 ;; *) die "Bu işlemci için hazır Node.js yok. nodejs.org adresinden Node.js 24 kurup yeniden dene." ;; esac
      base="https://nodejs.org/dist/latest-v24.x"
      say "Node.js indiriliyor (yalnızca bu klasöre)…"
      curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/ozet" || die "nodejs.org adresine ulaşılamadı."
      name="$(grep -oE "node-v24\.[0-9.]+-$os-$arch\.tar\.gz" "$tmp/ozet" | head -1)"
      [ -n "$name" ] || die "Uygun Node.js sürümü bulunamadı."
      want="$(grep " $name\$" "$tmp/ozet" | cut -d' ' -f1)"
      curl -fL --progress-bar "$base/$name" -o "$tmp/node.tar.gz" || die "Node.js indirilemedi."
      [ "$(sum "$tmp/node.tar.gz")" = "$want" ] || die "Node.js dosyası doğrulanamadı. Yeniden dene."
      rm -rf "$dir/.kadran/node"; mkdir -p "$dir/.kadran/node"
      tar -xzf "$tmp/node.tar.gz" -C "$dir/.kadran/node" --strip-components 1
    fi
  fi
  rm -rf "$tmp"; trap - EXIT
  exec "$node" "$dir/kurulum/kur.mjs" </dev/null
}
main
