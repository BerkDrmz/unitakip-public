import { useRef, useState } from "react";
import { Check, ClipboardCopy, FolderOpen, Pencil } from "lucide-react";
import { Button } from "./ui/primitives.jsx";
import { normalizeDirectory, sessionCommand, validDirectory } from "../lib/session-command.js";
import { UbysComputer } from "./ubys-computer.jsx";
import { useCopy } from "./use-copy.js";

export { useCopy };

export function RefreshSessionCommand(props) {
  const command = <TerminalCommand {...props} />;
  if (props.site.preset !== "bartin-ubys" || props.site.id !== "ubys") return command;
  return <UbysComputer>{command}</UbysComputer>;
}

// Proje klasörü bu tarayıcıda hatırlanır (yalnızca kolaylık; gizli değildir). Depolama kapalıysa her seferinde sorulur.
const STORAGE_KEY = "unitakip.projectDirectory";
const readSaved = () => {
  try {
    return localStorage.getItem(STORAGE_KEY) || "";
  } catch {
    return "";
  }
};
const save = (value) => {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, value);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {}
};
function TerminalCommand({ site, projectDirectory }) {
  const [copied, copy] = useCopy();
  const ref = useRef(null);
  const [saved, setSaved] = useState(readSaved);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const server = validDirectory(projectDirectory || "") ? projectDirectory : "";
  const directory = validDirectory(saved) ? saved : server;
  const command = sessionCommand(site, directory);
  const draftValue = normalizeDirectory(draft);

  if (!directory || editing)
    return (
      <form
        className="mt-3 space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!validDirectory(draftValue)) return;
          save(draftValue);
          setSaved(draftValue);
          setEditing(false);
        }}
      >
        <label htmlFor={`project-dir-${site.id}`} className="block text-sm font-medium text-ink">
          Proje klasörün nerede?
        </label>
        <div className="flex flex-wrap items-start gap-2">
          <input
            id={`project-dir-${site.id}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="~/unitakip"
            spellCheck={false}
            autoCapitalize="none"
            className="min-w-0 flex-1 rounded-2xl border border-rule bg-paper px-3 py-2 font-mono text-xs text-ink"
          />
          <Button type="submit" variant="outline" size="sm" icon={FolderOpen} disabled={!validDirectory(draftValue)}>
            Kaydet
          </Button>
        </div>
        <p className="text-xs leading-relaxed text-ink-3">
          Klasörü Finder’dan Terminal penceresine sürükleyince yolu yazılır; onu buraya yapıştır. Bir kez girmen yeterli, bu tarayıcı hatırlar.
          {directory && (
            <>
              {" "}
              <button type="button" className="underline underline-offset-4" onClick={() => setEditing(false)}>
                Vazgeç
              </button>
            </>
          )}
        </p>
      </form>
    );

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-start gap-2">
        <textarea
          ref={ref}
          readOnly
          value={command}
          rows={3}
          spellCheck={false}
          aria-label="Oturum yenileme komutu"
          onFocus={(event) => event.target.select()}
          className="min-w-0 flex-1 resize-none break-all rounded-2xl border border-rule bg-paper px-3 py-2 font-mono text-xs text-ink-2"
        />
        <Button type="button" size="sm" icon={copied === "ok" ? Check : ClipboardCopy} onClick={() => copy(command, ref.current)}>
          {copied === "ok" ? "Kopyalandı" : "Kopyala"}
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-ink-3">
        Terminal’i aç (Spotlight’ta “Terminal” yaz), komutu yapıştır ve Enter’a bas.{" "}
        <button
          type="button"
          className="inline-flex items-center gap-1 underline underline-offset-4"
          onClick={() => {
            setDraft(directory);
            setEditing(true);
          }}
        >
          <Pencil className="size-3" aria-hidden /> Klasörü değiştir
        </button>
      </p>
    </div>
  );
}
