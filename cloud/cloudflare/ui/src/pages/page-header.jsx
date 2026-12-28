import { createContext, useContext } from "react";
import { cn } from "../lib/utils.js";
import { DrawRule, Reveal, RevealText, Scramble } from "../components/motion.jsx";
import { ROUTES } from "../lib/meta.js";

export const RouteContext = createContext("bugun");

/** Sayfanın menüdeki sırası ("02"); bağlantıyla açılan gizli sayfalarda "—". */
function pageIndex(id) {
  const at = ROUTES.findIndex((r) => r.id === id);
  return at >= 0 ? String(at + 1).padStart(2, "0") : "—";
}

export function PageHeader({ eyebrow, title, children, actions, className }) {
  const index = pageIndex(useContext(RouteContext));
  return (
    <header className={cn("relative isolate mb-7 lg:mb-10", className)}>
      {!actions && index !== "—" && (
        <span
          aria-hidden
          className="outline-numeral pointer-events-none absolute top-9 right-0 -z-10 hidden font-display text-[11rem] leading-[0.8] font-semibold tracking-[-0.06em] select-none lg:block"
        >
          <RevealText delay={0.06} duration={0.44}>{index}</RevealText>
        </span>
      )}
      <div className="flex items-center gap-2">
        <span className="chip-ink">{index}</span>
        {eyebrow && <Scramble className="tag max-[400px]:px-2 max-[400px]:text-[0.625rem] max-[400px]:tracking-normal" text={eyebrow} delay={0.04} />}
        <DrawRule dotted className="ml-1 min-w-0 flex-1 sm:min-w-6" />
        <span className="shrink-0 font-mono text-[0.6875rem] whitespace-nowrap text-ink-3 tabular">
          {index} / {String(ROUTES.length).padStart(2, "0")}
        </span>
      </div>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <h1 className="font-display text-[2.4rem] leading-[0.98] font-semibold tracking-[-0.045em] wrap-anywhere text-balance sm:text-[3.25rem] lg:text-[3.75rem]">
            <RevealText>{title}</RevealText>
          </h1>
          {children && (
            <Reveal as="p" delay={0.1} y={7} className="mt-4 max-w-xl text-[0.9375rem] leading-relaxed wrap-anywhere text-ink-2">
              {children}
            </Reveal>
          )}
        </div>
        {actions && <div className="flex max-w-full flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Toolbar({ children, className }) {
  return (
    <div
      className={cn(
        "sticky top-16 z-20 [@media(max-height:36rem)]:static -mx-4 mb-6 flex flex-col gap-3 border-b border-rule/70 bg-paper/88 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:top-0 lg:mx-0 lg:rounded-b-[1.25rem] lg:border-x lg:px-4",
        className,
      )}
    >
      {children}
    </div>
  );
}
