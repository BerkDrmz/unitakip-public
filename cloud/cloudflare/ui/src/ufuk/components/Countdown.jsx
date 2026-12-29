import { countdown } from "../../lib/countdown.js";
import { Dots } from "./dots.jsx";

/** Tek parça sayaç: gün:saat:dakika:saniye. Son 24 saatte gün bölümü kalkar, rakamlar büyür. */
export function Countdown({ event, now }) {
  const left = countdown(event.record.dueAt, now);
  const text = left.days > 0 ? `${String(left.days).padStart(2, "0")}:${left.clock}` : left.clock;
  return (
    <div className="countdown" role="timer" aria-label={event.t + " için kalan süre " + left.label}>
      <span className="count-digits" aria-hidden="true"><Dots text={text} rows={19} mono /></span>
    </div>
  );
}
