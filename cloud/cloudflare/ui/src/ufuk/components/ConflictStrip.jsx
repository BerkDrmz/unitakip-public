import { CalendarClock, ChevronDown } from "lucide-react";

const timeOptions = { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" };
const date = new Intl.DateTimeFormat("tr-TR", { ...timeOptions, day: "numeric", month: "short" });
const clock = new Intl.DateTimeFormat("tr-TR", timeOptions);

function Slot({ item }) {
  return (
    <div className="flex flex-wrap gap-x-3">
      <time className="small tabular-nums" dateTime={new Date(item.dueAt).toISOString()}>
        {date.format(item.dueAt)}{item.endAt ? "–" + clock.format(item.endAt) : ""}
      </time>
      <span className="min-w-0 flex-1 basis-52 wrap-anywhere"><span className="dim">{item.label} · </span>{item.title}</span>
    </div>
  );
}

/** Keep the alert visible under the agenda without covering or moving its controls. */
export function ConflictStrip({ conflicts, now }) {
  const pairs = conflicts?.filter(({ a, b }) => a.dueAt > now && b.dueAt > now);
  if (!pairs?.length) return null;
  const exact = pairs.filter((pair) => !pair.close).length;
  const heading = exact ? "Çakışma uyarısı" : "Teslim saatleri yakın";
  return (
    <details className="group border-b border-[var(--line)]">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-4 py-3 [&::-webkit-details-marker]:hidden">
        <CalendarClock size={21} className="shrink-0" style={{ color: "var(--t1)" }} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <strong className="font-medium">{heading}</strong>
          <span className="dim small block">{date.format(pairs[0].b.dueAt)}{pairs.length > 1 ? ` · ${pairs.length} uyarı` : ""}</span>
        </span>
        <ChevronDown size={19} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="space-y-5 pb-5">
        {pairs.map(({ id, reason, a, b }) => (
          <li key={id} className="space-y-1">
            <strong className="block font-medium">{reason}</strong>
            <Slot item={a} />
            <Slot item={b} />
          </li>
        ))}
      </ul>
    </details>
  );
}
