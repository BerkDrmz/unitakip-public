import { useContext, useLayoutEffect, useRef, useState } from "react";
import { SceneCtx } from "../components/shell.jsx";
import { SCENES, cover, fit } from "./scenes.js";

/** Sadece kırılma noktasını kullanan sayfalarda manzarayı ölçmeye gerek yok. */
export function useNarrow() {
  const [query] = useState(() => window.matchMedia("(max-width: 1140px)"));
  const [narrow, setNarrow] = useState(query.matches);
  useLayoutEffect(() => {
    const read = () => setNarrow(query.matches);
    query.addEventListener("change", read);
    read();
    return () => query.removeEventListener("change", read);
  }, [query]);
  return narrow;
}

/** Fotoğraftaki bir noktanın (0–1) ekrandaki yeri. Dağın üstüne konan her şey bununla yerleşir. */
export function usePlace() {
  const scene = SCENES[useContext(SceneCtx)], ref = useRef(null);
  const [box, setBox] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useLayoutEffect(() => {
    const sky = document.querySelector(".sky");
    if (!sky) return;
    const read = () => {
      const w = sky.clientWidth, h = sky.clientHeight;
      if (w && h) setBox(old => old.w === w && old.h === h ? old : { w, h });
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(sky);
    return () => observer.disconnect();
  }, []);
  const r = cover(box.w, box.h, scene);
  return { ref, ...box, end: fit(scene, box.w, box.h).edge[3] * box.h, at: (u, v) => [r.x + u * r.W, r.y + v * r.H], narrow: box.w <= 1140, phone: box.w <= 760 };
}
