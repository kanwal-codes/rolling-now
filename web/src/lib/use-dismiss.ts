import { useEffect, useEffectEvent, type RefObject } from "react";

/** While a menu is open: a press outside its box or Escape closes it. Escape stops there, so it never also closes the film behind. */
export function useDismiss(open: boolean, box: RefObject<HTMLElement | null>, close: () => void) {
  const shut = useEffectEvent(close);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && shut();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      shut();
    };
    document.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [open, box]);
}
