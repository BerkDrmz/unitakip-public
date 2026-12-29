import { createContext, useContext, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ThemeToggle } from "../../components/theme-switch.jsx";
import { LogOut, Plus, RefreshCw, ChevronDown, Bell, Check, Menu, Search, Settings2 } from "lucide-react";
import { VAKITLER, forceVakit, forcedVakit } from "../../lib/vakit.js";
import { ROUTES } from "../../lib/meta.js";
import { SCENES, sceneFor } from "../lib/scenes.js";
import { warm } from "../lib/sky-gl.js";
import { useStore } from "../lib/store.jsx";
import { cn } from "../lib/utils.js";
import { Dock } from "./Dock.jsx";
import { Dots } from "./dots.jsx";
import { SPRING, holdScroll } from "./motion.jsx";
import { Pill } from "./pill.jsx";

export const SceneCtx = createContext("bugun@aksam");
/** Manzaranın üstünde duran parça: yazı ve cam rengi fotoğrafın saatine göre seçilir. */
export function In({ className, children, as: Tag = "div", ...rest }) {
  const s = SCENES[useContext(SceneCtx)];
  return <Tag className={cn("in", className)} data-tone={s.tone} data-card={s.card} {...rest}>{children}</Tag>;
}

const TOP = ROUTES.slice(0, 7), DOCK = ["bugun","teslimler","notlar","akis"].map((id) => ROUTES.find((r) => r.id === id));

export function Logo({ as: Tag = "a", ...rest }) {
  return <Tag className="logo" {...(Tag === "a" ? { href: "#/bugun", "aria-label": "Kadran, ana sayfa" } : {})} {...rest}><i><Check size={17} strokeWidth={3} /></i>Kadran</Tag>;
}

export function Shell({ view, next = view, route, routeParam, onSearch, active, onLogout, checkBusy, working, onCheck, preview }) {
  const scene = SCENES[useContext(SceneCtx)], over = { "data-tone": scene.tone, "data-card": scene.card };
  const { issues, pending, vakit } = useStore();
  const [more, setMore] = useState(false);
  // Seçim tıklandığı anda değişir; sayfanın gelmesini beklemez.
  const at = next === "baglan" ? "siteler" : next, dock = DOCK.findIndex((r) => r.id === at);
  const count = { siteler: issues, bildirimler: pending };
  const hint = (id) => ({ onPointerEnter: () => warm(sceneFor(id, vakit)), onFocus: () => warm(sceneFor(id, vakit)) });
  const rest = ROUTES.filter((r) => !DOCK.includes(r));

  useEffect(() => {
    setMore(false);
    const close=e=>{if(e.type==="keydown"?e.key==="Escape":!e.target.closest(".quick")) document.querySelector(".quick[open]")?.removeAttribute("open")};
    document.addEventListener("keydown",close);
    document.addEventListener("pointerdown", close);
    return ()=>{document.removeEventListener("keydown",close);document.removeEventListener("pointerdown",close)};
  }, [route,routeParam]);
  useEffect(() => {
    if (more) holdScroll(true);
    if (!more) return;
    const esc = (e) => e.key === "Escape" && setMore(false);
    window.addEventListener("keydown", esc);
    return () => { holdScroll(false); window.removeEventListener("keydown", esc); };
  }, [more]);

  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>İçeriğe geç</a>
      <header className="top in" {...over}>
        <div className="brand-tools">
          <Logo/>
          <details className="quick">
            <summary aria-label="Hızlı işlemler" title="Hızlı işlemler"><ChevronDown size={16}/></summary>
            <div className="quick-pane" onClick={e=>{if(e.target.closest("a,button"))e.currentTarget.closest("details").open=false}}>
              <div className="flex items-center justify-between px-3">{preview?"Yerel önizleme":"Görünüm"}<ThemeToggle/></div>
              {preview&&<label className="vakit">Manzara saati<select defaultValue={forcedVakit()||""} onChange={e=>forceVakit(e.target.value)}><option value="">Şu an</option>{VAKITLER.map(([id,ad])=><option key={id} value={id}>{ad}</option>)}</select></label>}
              <button type="button" disabled={!active||working||checkBusy} onClick={onCheck}><RefreshCw size={17}/>Şimdi kontrol et</button>
              <a href="#/siteler"><Menu size={17}/>Site durumları</a>
              <a href="#/siteler/ekle"><Plus size={17}/>Site ekle</a>
              <button type="button" onClick={onLogout}><LogOut size={17}/>Çıkış yap</button>
            </div>
          </details>
        </div>
        <nav className="nav glass" aria-label="Sayfalar">
          {TOP.map((r) => (
            <a key={r.id} href={`#/${r.id}`} aria-current={at === r.id ? "page" : undefined} {...hint(r.id)}>
              {at === r.id && <Pill id="nav" />}
              <span>{r.label}{count[r.id] > 0 && <span className="badge">{count[r.id]}</span>}</span>
            </a>
          ))}
        </nav>
        <div className="tools">
          <button type="button" className="round glass" aria-label="Ara" onClick={onSearch}><Search size={18} strokeWidth={1.75} /></button>
          <a className="round glass" href="#/bildirimler" aria-label="Bildirimler" aria-current={at === "bildirimler" ? "page" : undefined} {...hint("bildirimler")}><Bell size={18} strokeWidth={1.75} />{pending>0&&<span className="badge">{pending}</span>}</a>
          <a className="round glass max-[760px]:hidden!" href="#/ayarlar" aria-label="Ayarlar" aria-current={at === "ayarlar" ? "page" : undefined} {...hint("ayarlar")}><Settings2 size={18} strokeWidth={1.75} /></a>
        </div>
      </header>

      <Dock label="Sayfalar" at={more || dock < 0 ? DOCK.length : dock} items={[
        ...DOCK.map((r) => ({ label: r.label, icon: r.icon, href: `#/${r.id}` })),
        { label: "Menü", icon: Menu, onSelect: () => setMore(true), "aria-haspopup": "dialog", "aria-expanded": more },
      ]} />

      <AnimatePresence>
        {more && <motion.div key="veil" className="veil" onClick={() => setMore(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />}
        {more && (
          <motion.div key="sheet" className="sheet" role="dialog" aria-modal="true" aria-label="Menü" initial={{ y: "110%" }} animate={{ y: 0 }} exit={{ y: "110%" }} transition={SPRING}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => i.offset.y > 90 && setMore(false)}>
            {rest.map((r, i) => (
              <motion.a key={r.id} autoFocus={i === 0} href={`#/${r.id}`} aria-current={at === r.id ? "page" : undefined} onClick={() => setMore(false)} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 + i * 0.035 }}>
                <r.icon size={20} strokeWidth={1.75} />{r.label}{count[r.id] > 0 && <span className="badge">{count[r.id]}</span>}
              </motion.a>
            ))}
            <a href="#/siteler/ekle" onClick={()=>setMore(false)}><Plus size={20}/>Site ekle</a>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** Ana sayfanın sonunda: gün batımıyla boyanmış noktalı Kadran. */
export const Mark = () => <footer className="mark"><Dots text="Kadran" rows={34} photo="bugun-aksam" /></footer>;
