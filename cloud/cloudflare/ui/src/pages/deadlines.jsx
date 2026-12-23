import { useMemo, useState } from "react";
import { DeadlineGroups } from "../components/agenda.jsx";
import { Button, FilterChips, SearchField, Segmented } from "../components/ui/primitives.jsx";
import { longDay, search, time } from "../lib/format.js";
import { platformOptions } from "../lib/meta.js";
import { PageHeader, Toolbar } from "./page-header.jsx";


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

export function DeadlinesPage({ tasks, onOpen, now, initialQuery = "", retakeChoices = [], unreadExamPrograms = [], onRetake, retakeBusy }) {
  const [query, setQuery] = useState(initialQuery);
  const [kind, setKind] = useState("all");
  const [platform, setPlatform] = useState("all");
  const [showPast, setShowPast] = useState(true);

  const counts = useMemo(
    () => ({
      all: tasks.length,
      assignment: tasks.filter((t) => t.kind === "assignment").length,
      exam: tasks.filter((t) => t.kind !== "assignment").length,
    }),
    [tasks],
  );
  const { filtered, partial } = useMemo(() => {
    const terms = [...new Set(search(query).trim().split(/\s+/).filter(Boolean))];
    const matches = [], close = [];
    for (const task of tasks) {
      if (platform !== "all" && platform !== task.platform) continue;
      if (kind !== "all" && (kind === "assignment") !== (task.kind === "assignment")) continue;
      const value = search([task.title, task.course, task.body, ...(task.links || []).map(link => link.title), ...(task.files || []).map(file => file.title), ...Object.values(task.fields || {})].join(" "));
      const hitCount = terms.filter(term => value.includes(term)).length;
      if (hitCount === terms.length) matches.push(task);
      else if (terms.length >= 2 && hitCount === terms.length - 1) close.push(task);
    }
    if (!matches.length && close.length) return { filtered: close, partial: true };
    return { filtered: matches, partial: false };
  }, [tasks, kind, platform, query]);
  const past = filtered.filter(t => t.dueAt && t.dueAt < now).length;

  return (
    <>
      <PageHeader eyebrow="Ödevler ve sınavlar" title={<>Teslimler</>}>
        {filtered.length} ödev ve sınav listeleniyor. {past} kaydın teslim tarihi geçti.
      </PageHeader>
      {retakeChoices.map(choice => <RetakeChoice key={choice.key + choice.selected.join(',')} choice={choice} save={onRetake} busy={retakeBusy} />)}
      {unreadExamPrograms.map(program => (
        <p key={program.key} className="mb-4 rounded-xl bg-wash p-3 text-sm text-ink-2">
          {program.term} {program.kind} programının gün, saat ve derslik bilgisi okunamadı.{" "}
          <a href={program.url} target="_blank" rel="noreferrer" className="font-medium underline">Bölüm duyurusunu aç</a>
        </p>
      ))}
      <Toolbar>
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <SearchField value={query} onChange={setQuery} placeholder="Ödev, sınav veya ders ara" className="md:max-w-sm md:flex-1" />
          <Segmented
            label="Tür"
            layoutId="deadline-kind"
            value={kind}
            onChange={setKind}
            options={[
              ["all", "Tümü", counts.all],
              ["assignment", "Ödev", counts.assignment],
              ["exam", "Sınav", counts.exam],
            ]}
          />
        </div>
        <FilterChips label="Site" value={platform} onChange={setPlatform} options={platformOptions()} />
      </Toolbar>
      {partial && <p role="status" className="mb-4 text-sm text-ink-2">Tam eşleşme bulunamadı. Aradığın sözcüklerin bir kısmını içeren kayıtlar gösteriliyor.</p>}
      <DeadlineGroups tasks={filtered} onOpen={onOpen} showPast={showPast} onTogglePast={() => setShowPast((v) => !v)} now={now} />
    </>
  );
}
