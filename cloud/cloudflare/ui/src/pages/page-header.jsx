import { createContext } from "react";
import { cn } from "../lib/utils.js";



export const RouteContext = createContext("bugun");

export function PageHeader({ eyebrow, children, actions, className }) {
  return (
    <header className={cn("mb-6 flex flex-wrap items-center justify-between gap-4",className)}>
      <div className="min-w-0">
        <h2 className="text-2xl font-medium tracking-tight">{eyebrow}</h2>
        {children && <p className="mt-1 text-sm text-ink-2">{children}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Toolbar({ children, className }) {
  return (
    <div
      className={cn(
        "sticky top-2 z-20 [@media(max-height:36rem)]:static mb-6 flex flex-col gap-3 rounded-[1.75rem] border border-rule bg-card/90 p-3 backdrop-blur-xl lg:top-3",
        className,
      )}
    >
      {children}
    </div>
  );
}
