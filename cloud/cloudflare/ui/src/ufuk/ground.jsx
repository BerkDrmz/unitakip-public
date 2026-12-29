import { useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { SectionBody, useSectionOpen } from "../components/section-collapse.jsx";
import { motion } from "motion/react";
import { useStore } from "./lib/store.jsx";
import { cn } from "./lib/utils.js";
import { EASE, Reveal } from "./components/motion.jsx";

/** Manzaranın altındaki zemin. Pencereler (Sheet) bunun dışında çizilir; asıl panelin biçimini korurlar. */
export function Ground({ view, className, children, ...rest }) {
  const { tone } = useStore();
  return <div className={cn("ufuk", view)} data-tone={tone}><div className={cn("ground", className)} {...rest}>{children}</div></div>;
}

/** Bölüm başlığı: solda ad, sağda sayı ya da bağlantı. */
export function Section({ title, note, link, href, id, small, children, className }) {
  return (
    <section id={id} className={className}>
      <div className="sec"><h2 className={small ? "text-[26px]!" : undefined}>{title}</h2>{href ? <a href={href}>{link} <ArrowRight size={17} aria-hidden="true" /></a> : note && <span className="dim">{note}</span>}</div>
      {children}
    </section>
  );
}

/** Bugün'deki bölümler: tam genişlikte, alt alta ve daraltılabilir. Daraltılan bölüm oturum boyunca öyle kalır. */
export function Fold({ id, title, link = "Tümünü gör", href, children }) {
  const [open, setOpen] = useSectionOpen(id), label = `${title} bölümünü ${open ? "daralt" : "genişlet"}`;
  return (
    <Reveal as="section" className="fold glass" aria-labelledby={`${id}-title`}>
      <div className="fold-head">
        <h2 id={`${id}-title`}>{title}</h2>
        <a href={href} aria-label={`${title}, ${link.toLocaleLowerCase("tr")}`}>{link} <ArrowRight size={17} aria-hidden="true" /></a>
        <button type="button" className="round" aria-expanded={open} aria-controls={id} aria-label={label} title={label} onClick={() => setOpen(!open)}><ChevronDown size={19} aria-hidden="true" /></button>
      </div>
      <SectionBody id={id} open={open}><div className="fold-body">{children}</div></SectionBody>
    </Reveal>
  );
}

/** Ayar satırı: solda ad ve açıklama, sağda denetim. */
export function Row({ title, text, children }) {
  return <Reveal className="row setting"><span className="grow"><strong>{title}</strong><span className="dim small wrap-anywhere">{text}</span></span>{children}</Reveal>;
}

export function Meter({ title, value, part, text }) {
  return (
    <Reveal className="row" style={{ display: "block" }}>
      <div className="flex justify-between gap-4"><strong>{title}</strong><span className="tnum">{value}</span></div>
      <div className="meter"><motion.div initial={{ scaleX: 0 }} whileInView={{ scaleX: Math.min(1, part) }} viewport={{ once: true }} transition={{ duration: 1.3, ease: EASE, delay: 0.2 }} /></div>
      <span className="dim small mt-3">{text}</span>
    </Reveal>
  );
}

export function Switch({ checked, onChange, label, disabled }) {
  return <button type="button" className="switch" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)} />;
}

/** Uzun listenin ilk satırları; gerisi istenince açılır. */
export function useMore(list, size) {
  const [open, setOpen] = useState(false), rest = list.length - size;
  return [open ? list : list.slice(0, size), rest > 0 && <button type="button" className="more-rows" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Daha az göster" : `${rest} kayıt daha`}</button>];
}
export const Nothing = ({ children }) => <p className="dim py-6">{children}</p>;
