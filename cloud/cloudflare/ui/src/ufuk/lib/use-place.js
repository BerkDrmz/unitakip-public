import { useContext, useEffect, useRef, useState } from "react";
import { SceneCtx } from "../components/shell.jsx";
import { SCENES, cover, fit } from "./scenes.js";

/** Fotoğraftaki bir noktanın (0–1) ekrandaki yeri. Dağın üstüne konan her şey bununla yerleşir. */
export function usePlace() {
  const scene = SCENES[useContext(SceneCtx)], ref = useRef(null), [box, setBox] = useState({ w: 1440, h: 960 });
  useEffect(() => {
    const read = () => { const sky = document.querySelector(".sky"); setBox({ w: sky.clientWidth, h: sky.clientHeight }); };
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  const r = cover(box.w, box.h, scene);
  return { ref, ...box, end: fit(scene, box.w, box.h).edge[3] * box.h, at: (u, v) => [r.x + u * r.W, r.y + v * r.H], narrow: box.w <= 1140, phone: box.w <= 760 };
}
