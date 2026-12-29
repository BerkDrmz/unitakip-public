import { ChevronLeft, ChevronRight } from "lucide-react";

/** Sahneye sığmayan dersler arasında gezinme. */
export function Pager({ text, label, onPrev, onNext, first, last }) {
  return (
    <div className="pager" role="group" aria-label={label}>
      <span className="tnum whitespace-nowrap" aria-live="polite">{text}</span>
      <button type="button" className="round glass" aria-label="Önceki dersler" disabled={first} onClick={onPrev}><ChevronLeft size={20} /></button>
      <button type="button" className="round glass" aria-label="Sonraki dersler" disabled={last} onClick={onNext}><ChevronRight size={20} /></button>
    </div>
  );
}
