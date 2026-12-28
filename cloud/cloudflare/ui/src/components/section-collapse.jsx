import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../lib/utils.js";

export function useSectionOpen(id) {
  const key = "kadran:today:" + id;
  const [open, setOpen] = useState(() => {
    try {
      return sessionStorage.getItem(key) !== "closed";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      if (open) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, "closed");
    } catch {
      // Depolama engelliyse seçim yalnızca bu sayfada geçerli.
    }
  }, [key, open]);
  return [open, setOpen];
}

export function SectionToggle({ title, controls, open, setOpen }) {
  const label = title + " bölümünü " + (open ? "daralt" : "genişlet");
  return (
    <button type="button" aria-expanded={open} aria-controls={controls} aria-label={label} title={label}
      onClick={() => setOpen(value => !value)}
      className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 transition-colors hover:bg-wash hover:text-ink">
      <ChevronDown aria-hidden className={cn("size-4 motion-safe:transition-transform duration-200", open && "rotate-180")} />
    </button>
  );
}

export function SectionBody({ id, open, children }) {
  return (
    <div id={id} inert={!open} aria-hidden={!open} className={cn(
      "grid grid-cols-[minmax(0,1fr)] motion-safe:transition-[grid-template-rows,opacity] duration-300 ease-out",
      open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
    )}>
      <div className="min-h-0 overflow-clip [overflow-clip-margin:4px]">{children}</div>
    </div>
  );
}
