const pad = value => String(value).padStart(2, "0");

// Süreyi takvimdeki sütunlardan bağımsız, iki zaman damgasının farkından al.
// Son saniye tamamlanmadan sıfır gösterme.
export function countdown(dueAt, now) {
  const total = Math.max(0, Math.ceil((dueAt - now) / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor(total / 3600) % 24;
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  return {
    days,
    clock: [hours, minutes, seconds].map(pad).join(":"),
    short: days ? `${days} gün ${hours} sa`
      : hours ? `${hours} sa ${minutes} dk`
      : minutes ? `${minutes} dk` : `${seconds} sn`,
    label: (days ? `${days} gün ` : "") + `${hours} saat ${minutes} dakika ${seconds} saniye`,
  };
}
