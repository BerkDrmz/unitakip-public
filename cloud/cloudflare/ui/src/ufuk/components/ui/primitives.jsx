import { useId } from "react";
import { cva } from "class-variance-authority";


import { cn } from "../../lib/utils.js";
import { Pill } from "../pill.jsx";

const button = cva("btn", { variants: { variant: { solid: "btn-solid", line: "btn-line" }, size: { md: "", sm: "btn-sm" } }, defaultVariants: { variant: "solid", size: "md" } });

export function Button({ as: Tag = "button", variant, size, icon: Icon, busy, className, children, ...rest }) {
  return (
    <Tag type={Tag === "button" ? "button" : undefined} className={cn(button({ variant, size }), className)} {...rest}>
      {Icon && <Icon size={18} strokeWidth={1.75} className={busy ? "spin" : ""} aria-hidden="true" />}
      {children}
    </Tag>
  );
}
export function Tabs({ label, items, value, onChange, plain, className }) {
  const id = useId();
  return (
    <div className={cn("tabs", plain ? "plain" : "glass", className)} role="group" aria-label={label}>
      {items.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>
          {value === key && <Pill id={id} />}
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}
