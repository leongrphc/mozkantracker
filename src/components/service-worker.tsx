"use client";

import { useEffect } from "react";

/**
 * public/sw.js'i kaydeder: bağlantı yokken de site açılır (Listem dahil).
 * Geliştirme modunda kaydedilmez; eski sürümlerin önbelleği kafa karıştırır.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () =>
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
