import { useState } from "react";
import { Button } from "../components/ui/primitives.jsx";
import { longDay, time } from "../lib/format.js";

function RetakeChoice({ choice, save, busy }) {
  const [selected, setSelected] = useState(choice.selected);
  const toggle = (code, checked) => setSelected(previous => checked
    ? [...new Set([...previous, code])] : previous.filter(item => item !== code));
  return (
    <details open={!choice.answered} className="mb-6 rounded-2xl border border-rule bg-card p-4 sm:p-5">
      <summary className="cursor-pointer font-display text-xl font-semibold">
        {choice.answered ? "Bütünleme seçimini düzenle" : "Bütünlemeye kaldın mı?"}
      </summary>
      <p className="mt-1 text-sm text-ink-2">{choice.term} dönemi için gireceğin sınavları seç.</p>
      <fieldset className="mt-4 space-y-2">
        <legend className="sr-only">Bütünleme sınavları</legend>
        {choice.items.map(item => (
          <label key={item.code} className="flex items-start gap-3 rounded-xl bg-wash p-3">
            <input className="mt-1 size-4 shrink-0" type="checkbox" checked={selected.includes(item.code)}
              onChange={event => toggle(item.code, event.target.checked)} disabled={busy} />
            <span className="min-w-0">
              <span className="block break-words font-medium">{item.course}</span>
              <span className="block text-sm text-ink-3">{longDay(item.dueAt)} · {time(item.dueAt)} · Derslik {item.location}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" disabled={!selected.length || busy} onClick={() => save(choice.key, selected)}>Seçtiklerimi ekle</Button>
        <Button size="sm" variant="outline" busy={busy} onClick={() => { setSelected([]); save(choice.key, []); }}>Bütünlemeye girmeyeceğim</Button>
      </div>
    </details>
  );
}

export function ExamNotices({ retakeChoices = [], unreadExamPrograms = [], onRetake, retakeBusy }) {
  return (
    <>
      {retakeChoices.map(choice => <RetakeChoice key={choice.key + choice.selected.join(',')} choice={choice} save={onRetake} busy={retakeBusy} />)}
      {unreadExamPrograms.map(program => (
        <p key={program.key} className="mb-4 rounded-xl bg-wash p-3 text-sm text-ink-2">
          {program.term} {program.kind} programının gün, saat ve derslik bilgisi okunamadı.{" "}
          <a href={program.url} target="_blank" rel="noreferrer" className="font-medium underline">Bölüm duyurusunu aç</a>
        </p>
      ))}
    </>
  );
}
