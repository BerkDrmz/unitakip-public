// Count content reads, not login probes, quota deferrals or calendar refreshes.
// One row per Istanbul calendar day, irrespective of check frequency.
const DAY = 86400000;
const day = ms => Math.floor((ms + 3 * 3600000) / DAY);
const windowRows = (record, now) => (record?.readHistory || []).filter(([at]) => at > day(now) - 30 && at <= day(now));

export function beginGap(record, now) {
  if (record.lastSuccess && !record.gap && now > record.lastSuccess) {
    record.gap = { from: record.lastSuccess, count: 0, items: [] };
  }
}

export function noteChange(record, item, type) {
  const gap = record.gap;
  if (!gap) return;
  gap.count++;
  if (gap.items.length >= 6) return;
  gap.items.push({ type, title: String(item.title || '').slice(0, 150), course: String(item.course || '').slice(0, 80) });
}

export function recordRead(record, ok, now) {
  if (record.readAt >= now) return;
  const rows = record.readHistory = windowRows(record, now);
  if (rows.at(-1)?.[0] !== day(now)) rows.push([day(now), 0, 0, 0]);
  const row = rows.at(-1);
  row[ok ? 1 : 2]++;
  record.readAt = now;
  if (!ok) {
    if (!record.unreadableSince) row[3]++;
    record.unreadableSince ||= now;
    beginGap(record, now);
    return;
  }
  if (record.gap?.count) record.catchup = { ...record.gap, at: now };
  delete record.gap;
  delete record.unreadableSince;
  if (record.catchup?.at < now - 30 * DAY) delete record.catchup;
}

export function siteReliability(record, now = Date.now()) {
  const rows = windowRows(record, now);
  if (!rows.length) return null;
  let success = 0, failed = 0, incidents = 0;
  for (const [, good, bad, starts] of rows) {
    success += good; failed += bad; incidents += starts;
  }
  return { days: rows.length, success, failed, incidents, since: record.unreadableSince || null };
}

export function catchUps(state, now = Date.now()) {
  return (state.sites || []).flatMap(({ id }) => {
    const summary = state.platforms[id]?.catchup;
    return summary && summary.at >= now - 30 * DAY ? [{ site: id, ...summary }] : [];
  }).sort((a, b) => b.at - a.at).slice(0, 8);
}
