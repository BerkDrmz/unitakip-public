// Kişisel takvim bağlantısı yalnızca bu panelin kendi adresine gidebilir.
export function calendarLinks(path, view, platform, origin) {
  if (!/^\/calendar\/[\w-]{43}\.[\w-]{43}\.ics$/.test(path || "") ||
      !["all", "study", "dates"].includes(view) || !["apple", "android"].includes(platform)) return null;
  const suffix = view === "all" ? ".ics" : "." + view + ".ics";
  const url = new URL(path.replace(/\.ics$/, suffix), origin);
  const scheme = platform === "android" ? "webcals:" : "webcal:";
  return { url: url.href, app: scheme + "//" + url.host + url.pathname };
}
