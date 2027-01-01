r"""Kadran • Windows'ta yalnızca kendi panelindeki Bartın ÜBYS bağlantısını yeniler.

PowerShell: py -3 -I .\unitakip-ubys.py
İki bağımsız geçici tarayıcı açar. Kurulu tarayıcı profillerine erişmez.
"""
import os
from pathlib import Path
import re
import subprocess
import sys

PANEL = "__UNITAKIP_PANEL__"
SCHOOL = "https://ubys.bartin.edu.tr"
HOST = "ubys.bartin.edu.tr"


def consent(message):
    return input(message + " [e/H] ").strip().lower() in ("e", "evet")


def prepare(automatic=False):
    """Bağımlılıkları bu kullanıcıya özel ayrı bir Python ortamına kur."""
    folder = Path(os.environ["LOCALAPPDATA"]) / "UniTakip" / "ubys-venv"
    python = folder / "Scripts" / "python.exe"
    if Path(sys.prefix).resolve() == folder.resolve():
        return
    if not python.exists() or subprocess.run(
        [str(python), "-I", "-c", "import playwright.sync_api"], stderr=subprocess.DEVNULL
    ).returncode:
        if not automatic and not consent("İlk kullanım için ayrı bir Python ortamı ve Playwright kurulsun mu?"):
            raise SystemExit("Kurulum iptal edildi.")
        print("Kadran için Python ortamı ve Playwright hazırlanıyor...")
        subprocess.run([sys.executable, "-I", "-m", "venv", str(folder)], check=True)
        subprocess.run([str(python), "-I", "-m", "pip", "--isolated", "install", "--only-binary=:all:", "playwright==1.64.1"], check=True)
    raise SystemExit(subprocess.run([str(python), "-I", str(Path(__file__).resolve()), *sys.argv[1:]]).returncode)


SESSION_URL = SCHOOL + "/conversation/GetMyNewMessagesCount"


def signed_in(school):
    from playwright.sync_api import Error

    try:
        response = school.request.get(SESSION_URL, max_redirects=0, timeout=10000)
        try:
            if response.status != 200 or (response.headers.get("content-type") or "").split(";")[0].strip().lower() != "application/json":
                return False
            return bool(re.fullmatch(r'(?:0|[1-9][0-9]{0,14}|"[0-9]+")', response.text().strip()))
        finally:
            response.dispose()
    except Error:
        return False


def connect(browser):
    panel = browser.new_context(locale="tr-TR")
    page = panel.new_page()
    print("Kadran penceresinde Gmail kodunla giriş yap. Kodunu yalnızca panelde kullan.")
    try:
        with page.expect_response(lambda res: res.url == PANEL + "/api/dashboard" and res.ok,
                                  timeout=600000):
            page.goto(PANEL + "/#/siteler", wait_until="domcontentloaded")
        school = browser.new_context(locale="tr-TR", timezone_id="Europe/Istanbul")
        school.new_page().goto(SCHOOL + "/", wait_until="domcontentloaded", timeout=60000)
        print("ÜBYS'de e-Devlet ile Giriş'i seç. Bilgilerini yalnızca resmi giris.turkiye.gov.tr ekranına gir.")
        input("Giriş bitip ÜBYS'ye döndüğünde bu pencerede Enter'a bas. ")
        if not school.pages or not school.pages[-1].url.startswith(SCHOOL + "/") or not signed_in(school):
            raise SystemExit("ÜBYS'ye dönüş doğrulanamadı. Aktarım yapılmadı.")
        if not consent("Yalnızca ÜBYS oturumunu " + PANEL + " adresine aktarayım mı?"):
            raise SystemExit("Aktarım iptal edildi.")
        # Yalnızca bu girişin okul alanı. e-Devlet, üst alanlar ve diğer siteler hariç.
        session = [{key: c[key] for key in ("name", "value", "path", "expires")}
                   for c in school.cookies(SCHOOL + "/") if c["domain"].lstrip(".") == HOST]
        if not session:
            raise SystemExit("ÜBYS oturumu bulunamadı.")
        response = panel.request.post(PANEL + "/api/sites/login", headers={"Origin": PANEL},
                                      data={"id": "ubys", "ubysBrowser": session},
                                      max_redirects=0, timeout=105000)
        if response.status in (401, 403):
            raise SystemExit("Kadran oturumu kapandı. Komutu yeniden çalıştırıp panele giriş yap.")
        if response.status == 409:
            raise SystemExit("Panel şu an tarama yapıyor. Tarama bitince yeniden dene.")
        if response.status == 429:
            raise SystemExit("Çok fazla deneme yapıldı. 15 dakika sonra yeniden dene.")
        if response.status == 400 and response.json().get("error") == "blocked":
            raise SystemExit("ÜBYS bilgisayarda açıldı ancak bulut kontrolüne erişim vermedi. Oturum değiştirilmedi.")
        if not response.ok or response.json().get("step") != "done":
            raise SystemExit("ÜBYS bağlantısı doğrulanamadı. Girişini ve panel adresini kontrol et.")
        print("ÜBYS bağlantısı doğrulandı. Kadran > Siteler bölümünden kontrol edebilirsin.")
    finally:
        # Bu yardımcıya özel geçici panel oturumunu kapat.
        try:
            panel.request.post(PANEL + "/auth/logout", headers={"Origin": PANEL}, max_redirects=0, timeout=5000)
        except Exception:
            pass


def main():
    global PANEL
    automatic = PANEL == "__UNITAKIP_PANEL__" and len(sys.argv) == 3 and sys.argv[1] == "--setup"
    if automatic:
        PANEL = sys.argv[2]
    if not re.fullmatch(r"https://[a-zA-Z0-9.-]+", PANEL):
        raise SystemExit("Dosyayı kendi Kadran panelindeki Windows seçeneğinden indir.")
    if sys.version_info < (3, 12):
        raise SystemExit("Python 3.12 veya daha yeni bir sürüm gerekiyor.")
    prepare(automatic)
    print("Kadran paneli:", PANEL)
    if not automatic and not consent("Bu adres kendi panelin mi?"):
        raise SystemExit("İptal edildi.")
    from playwright.sync_api import sync_playwright, Error
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(channel="msedge", headless=False)
        except Error:
            if not Path(p.chromium.executable_path).exists():
                if not automatic and not consent("Microsoft Edge açılamadı. Playwright Chromium kurulsun mu?"):
                    raise SystemExit("Tarayıcı kurulmadı.")
                subprocess.run([sys.executable, "-I", "-m", "playwright", "install", "chromium"], check=True)
            browser = p.chromium.launch(headless=False)
        try:
            connect(browser)
        finally:
            browser.close()


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        raise SystemExit("İptal edildi.") from None
    except (OSError, subprocess.CalledProcessError, ImportError):
        raise SystemExit("Kurulum tamamlanamadı. Python kurulumunu ve internet bağlantını kontrol et.") from None
    except Exception:
        raise SystemExit("Bağlantı tamamlanamadı. Pencereleri açık tutarak tekrar dene.") from None
