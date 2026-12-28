// Oturum yenileme komutu: herhangi bir Terminal penceresinde yapıştırıp Enter'a basınca çalışan tek satır.
// Komut proje klasörüne geçer ve projenin kendi Python ortamıyla refresh-session.py'yi çalıştırır.

export const shellArg = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;

/** Finder'dan Terminal'e sürüklenen yol: tırnaklar, sondaki boşluk/eğik çizgi ve "\ " kaçışları temizlenir. */
export const normalizeDirectory = (value) =>
  String(value || "")
    .trim()
    .replace(/^(['"])(.*)\1$/, "$2")
    .replace(/\\(.)/g, "$1")
    .replace(/(.)\/+$/, "$1");

/** Mutlak yol veya ev klasörüne göre yol; satır sonu ve NUL içeremez. */
export const validDirectory = (value) => typeof value === "string" && /^(?:\/|~\/)[^\0\r\n]*$/.test(value) && value.length < 400;

const cdTarget = (dir) => (dir.startsWith("~/") ? `~/${shellArg(dir.slice(2))}` : shellArg(dir));

export function sessionCommand(site, directory) {
  const script = `.venv/bin/python cloud/cloudflare/refresh-session.py ${site.id}`;
  const full = site.origin === "panel" ? `${script} --type ${site.type} --url ${shellArg(site.url)}` : script;
  return validDirectory(directory) ? `cd ${cdTarget(directory)} && ${full}` : full;
}
