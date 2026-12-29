import { useEffect, useRef } from "react";

/** Seçili satır listenin görünen kısmına gelir; sayfa kaymaz. */
export function useVisible(key) {
  const box = useRef(null);
  useEffect(() => {
    const el = box.current?.querySelector('.pick[aria-pressed="true"]'), view = el?.closest(".list");
    if (!el || !view.clientHeight) return;
    const top = el.offsetTop - 8, bottom = el.offsetTop + el.offsetHeight + 8;
    if (top < view.scrollTop) view.scrollTo({ top, behavior: "smooth" });
    else if (bottom > view.scrollTop + view.clientHeight) view.scrollTo({ top: bottom - view.clientHeight, behavior: "smooth" });
  }, [key]);
  return box;
}
