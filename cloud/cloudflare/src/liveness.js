// Dışarıdan canlılık kontrolü (ör. GitHub Actions): sistem kendi durduğunu e-postayla bildiremez.
// Herkese açık /health/live yalnızca süre ve durum kodu döner; site, ders, e-posta veya içerik bilgisi içermez.

/** Her zamanlanmış kontrolün sonunda Durable Object'e yazılan küçük kayıt. */
export const LIVENESS_KEY = 'liveness';
/** Kontroller 10 dakikada birdir; üç kontrol kaçarsa durmuş sayılır. */
export const STALE_MINUTES = 30;
/** Gönderilebilir bir bildirim bu kadar saattir bekliyorsa e-posta gönderimi takılmış sayılır. */
export const MAIL_BACKLOG_HOURS = 3;

export function livenessRecord(result, now) {
  return { at: now, armed: Boolean(result.armed), lastTick: result.lastTick || null, oldestPendingAt: result.oldestPendingAt || null };
}

export function liveness(record, now) {
  if (!record || !Number.isFinite(record.at)) return { ok: false, reason: 'no_check' };
  const minutes = (at) => (Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / 60000)) : null);
  const lastCheckMinutes = minutes(record.at);
  const mailBacklogHours = record.armed && Number.isFinite(record.oldestPendingAt) ? Math.max(0, Math.floor((now - record.oldestPendingAt) / 3600000)) : 0;
  // Takip panelden duraklatıldıysa zamanlayıcının çalışması yeterlidir; içerik kontrolü beklenmez.
  const lastTickMinutes = minutes(record.lastTick);
  const reason = lastCheckMinutes > STALE_MINUTES || (record.armed && (lastTickMinutes === null || lastTickMinutes > STALE_MINUTES)) ? 'stale'
    : mailBacklogHours >= MAIL_BACKLOG_HOURS ? 'mail' : null;
  return { ok: !reason, ...(reason ? { reason } : {}), armed: Boolean(record.armed), lastCheckMinutes, mailBacklogHours };
}
