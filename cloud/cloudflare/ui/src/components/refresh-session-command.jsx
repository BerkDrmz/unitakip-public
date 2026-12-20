import { useRef } from "react";
import { Check, ClipboardCopy } from "lucide-react";
import { Button } from "./ui/primitives.jsx";
import { UbysComputer } from "./ubys-computer.jsx";
import { useCopy } from "./use-copy.js";

export { useCopy };

export function RefreshSessionCommand(props) {
  const command = <TerminalCommand {...props} />;
  if (props.site.preset !== "bartin-ubys" || props.site.id !== "ubys") return command;
  return <UbysComputer>{command}</UbysComputer>;
}

const shellArg = (value) => `'${value.replaceAll("'", "'\\''")}'`;

function TerminalCommand({ site, projectDirectory }) {
  const [copied, copy] = useCopy();
  const ref = useRef(null);
  const base = `${projectDirectory ? ".venv/bin/python" : "python3"} cloud/cloudflare/refresh-session.py ${site.id}`;
  const script = site.origin === "panel" ? `${base} --type ${site.type} --url ${shellArg(site.url)}` : base;
  const command = projectDirectory ? `cd ${shellArg(projectDirectory)} &&\n${script}` : script;

  return (
    <div className="mt-3 flex flex-wrap items-start gap-2">
      <p className="basis-full text-sm text-ink-2">{projectDirectory ? "Terminal’i aç ve komutu çalıştır." : "Kurulumu yaptığın UniTakip klasörünü terminalde aç ve komutu çalıştır."}</p>
      <textarea
        ref={ref}
        readOnly
        value={command}
        rows={projectDirectory ? 3 : 1}
        spellCheck={false}
        aria-label="Oturum yenileme komutu"
        onFocus={(event) => event.target.select()}
        className="min-w-0 flex-1 resize-none break-all rounded-2xl border border-rule bg-paper px-3 py-2 font-mono text-xs text-ink-2"
      />
      <Button type="button" variant="outline" size="sm" icon={copied === "ok" ? Check : ClipboardCopy} onClick={() => copy(command, ref.current)}>
        {copied === "ok" ? "Kopyalandı" : "Kopyala"}
      </Button>
    </div>
  );
}
