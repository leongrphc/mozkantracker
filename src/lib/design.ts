"use client";

import { useSyncExternalStore } from "react";
import { DESIGN_KEY } from "@/lib/design-key";

/** Arayüz tasarımı: "cinema" yeni sinema görünümü, "classic" eski altın görünüm. */
export type Design = "cinema" | "classic";

const EVENT = "mozkantracker:design";

function read(): Design {
  if (typeof document === "undefined") return "cinema";
  return document.documentElement.dataset.design === "classic" ? "classic" : "cinema";
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function setDesign(design: Design) {
  document.documentElement.dataset.design = design;
  try {
    localStorage.setItem(DESIGN_KEY, design);
  } catch {
    // gizli mod vb.: yalnızca bu oturumda geçerli olur
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useDesign(): Design {
  return useSyncExternalStore(subscribe, read, () => "cinema");
}
