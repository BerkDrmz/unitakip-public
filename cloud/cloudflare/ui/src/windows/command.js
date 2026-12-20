// PowerShell 5.1 ve 7 için tek satır. Adres ve dosya yolu kabuk ifadesi içeremez.
export function windowsCommand(template, origin, asset, sha256) {
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(origin) ||
      !/^\/(?:assets|src\/windows)\/unitakip-ubys(?:-[\w-]+)?\.py$/.test(asset) ||
      !/^[a-f0-9]{64}$/i.test(sha256)) return "";
  return template.trim().split(/\r?\n/).map(line => line.trim()).join(" ")
    .replace("__PANEL__", origin).replace("__ASSET__", asset).replace("__SHA__", sha256);
}
