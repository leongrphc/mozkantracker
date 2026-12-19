// iPhone'a özgü dokunuşlar: Taptic Engine geri bildirimi, soldan kaydırarak
// geri gitme ve alttan açılan panellerin aşağı çekilerek kapanması.
// Masaüstünde ve web'de hiçbiri çalışmaz (isIOS() false döner).
import { useEffect, useRef } from "react";
import { isIOS, isTauriRuntime } from "./platform";

type HapticsModule = typeof import("@tauri-apps/plugin-haptics");
let haptics: Promise<HapticsModule | null> | null = null;

function loadHaptics(): Promise<HapticsModule | null> {
  if (!isIOS() || !isTauriRuntime()) return Promise.resolve(null);
  haptics ??= import("@tauri-apps/plugin-haptics").catch(() => null);
  return haptics;
}

export type ImpactStyle = "light" | "medium" | "heavy" | "soft" | "rigid";

/** Fiziksel "tık": düğmeler, panel açılışı, geri gitme. */
export function hapticImpact(style: ImpactStyle = "light"): void {
  void loadHaptics().then((h) => h?.impactFeedback(style).catch(() => undefined));
}

/** Seçim değişimi: sekmeler, segmentler, liste seçimi. */
export function hapticSelection(): void {
  void loadHaptics().then((h) => h?.selectionFeedback().catch(() => undefined));
}

/** Sonuç bildirimi: kaydedildi, hata, uyarı. */
export function hapticNotify(type: "success" | "warning" | "error"): void {
  void loadHaptics().then((h) => h?.notificationFeedback(type).catch(() => undefined));
}

/**
 * iOS paylaşım sayfasını bir dosyayla açar (Dosyalar'a kaydet, AirDrop, Mesajlar…).
 * Kullanıcı dokunuşunun içinde, ilk `await`'ten önce çağrılmalı; yoksa WebKit
 * paylaşımı reddeder. Paylaşım desteklenmiyorsa veya iptal edilirse false döner.
 */
export async function shareFile(name: string, content: string, type: string): Promise<boolean> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  const data: ShareData = { files: [new File([content], name, { type })], title: name };
  if (typeof navigator.canShare === "function" && !navigator.canShare(data)) return false;
  try {
    await navigator.share(data);
    return true;
  } catch {
    // AbortError: kullanıcı sayfayı kapattı
    return false;
  }
}

const EDGE = 28;
const BACK_DISTANCE = 0.32;
const SPRING = "transform 0.32s cubic-bezier(0.32, 0.72, 0, 1)";

/**
 * Ekranın sol kenarından sağa kaydırınca bir önceki sayfaya dön (iOS'taki gibi).
 * Sayfa parmağı izler; yeterince çekilince kayarak çıkar, değilse geri yaylanır.
 */
export function useEdgeSwipeBack(enabled: boolean, onBack: () => void, selector = "[data-swipe-page]") {
  const backRef = useRef(onBack);
  backRef.current = onBack;

  useEffect(() => {
    if (!isIOS() || !enabled) return;
    let startX = 0;
    let startY = 0;
    let startT = 0;
    let dx = 0;
    let state: "idle" | "pending" | "dragging" = "idle";
    let page: HTMLElement | null = null;

    const reset = (el: HTMLElement) => {
      el.style.transition = "";
      el.style.transform = "";
      el.style.boxShadow = "";
      el.style.willChange = "";
    };

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t || t.clientX > EDGE) return;
      // Açık bir panel veya oynatıcı varken sayfayı kaydırma.
      if (document.querySelector("[data-sheet], [data-player-root]")) return;
      page = document.querySelector<HTMLElement>(selector);
      if (!page) return;
      startX = t.clientX;
      startY = t.clientY;
      startT = performance.now();
      dx = 0;
      state = "pending";
    };

    const onMove = (e: TouchEvent) => {
      if (state === "idle" || !page) return;
      const t = e.touches[0];
      if (!t) return;
      const mx = t.clientX - startX;
      const my = t.clientY - startY;
      if (state === "pending") {
        if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
          state = "idle";
          return;
        }
        if (mx < 8) return;
        state = "dragging";
        page.style.willChange = "transform";
        page.style.transition = "none";
        page.style.boxShadow = "-12px 0 32px rgba(0,0,0,0.45)";
      }
      e.preventDefault();
      dx = Math.max(0, mx);
      page.style.transform = `translate3d(${dx}px,0,0)`;
    };

    const onEnd = () => {
      if (state !== "dragging" || !page) {
        state = "idle";
        return;
      }
      state = "idle";
      const el = page;
      const width = window.innerWidth;
      const velocity = dx / Math.max(1, performance.now() - startT);
      el.style.transition = SPRING;
      if (dx > width * BACK_DISTANCE || velocity > 0.6) {
        el.style.transform = `translate3d(${width}px,0,0)`;
        hapticImpact("light");
        window.setTimeout(() => {
          backRef.current();
          // Yeni sayfa soldan değil, yerinde belirsin.
          el.style.transition = "none";
          el.style.transform = "";
          el.style.boxShadow = "";
          el.style.willChange = "";
          window.scrollTo({ top: 0 });
        }, 220);
      } else {
        el.style.transform = "translate3d(0,0,0)";
        window.setTimeout(() => reset(el), 330);
      }
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      if (page) reset(page);
    };
  }, [enabled, selector]);
}

/**
 * Alttan açılan paneller ([data-sheet] içindeki [data-sheet-panel]): tutamaçtan
 * veya en üstteyken aşağı çekince kapanır. Kapatmak için panelin
 * [data-sheet-close] düğmesine basılır, yoksa arka plana tıklanır.
 */
export function useSheetDragToDismiss() {
  useEffect(() => {
    if (!isIOS()) return;
    let panel: HTMLElement | null = null;
    let startY = 0;
    let startT = 0;
    let dy = 0;
    let dragging = false;

    const onStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      const p = target?.closest<HTMLElement>("[data-sheet-panel]");
      if (!p || e.touches.length !== 1) return;
      if (target?.closest("input, textarea, select, [contenteditable], [data-no-sheet-drag]")) return;
      // İçerik kaydırılmışsa önce kaydırma yukarı dönsün.
      if (p.scrollTop > 0) return;
      panel = p;
      startY = e.touches[0]!.clientY;
      startT = performance.now();
      dy = 0;
      dragging = false;
    };

    const onMove = (e: TouchEvent) => {
      if (!panel) return;
      const y = e.touches[0]!.clientY - startY;
      if (!dragging) {
        if (y < 6) {
          if (y < -4) panel = null;
          return;
        }
        dragging = true;
        panel.style.transition = "none";
      }
      e.preventDefault();
      dy = Math.max(0, y);
      panel.style.transform = `translate3d(0,${dy}px,0)`;
    };

    const onEnd = () => {
      const p = panel;
      panel = null;
      if (!p || !dragging) return;
      dragging = false;
      const velocity = dy / Math.max(1, performance.now() - startT);
      p.style.transition = SPRING;
      if (dy > Math.min(160, p.offsetHeight * 0.3) || velocity > 0.7) {
        p.style.transform = "translate3d(0,100%,0)";
        hapticImpact("light");
        window.setTimeout(() => {
          const close = p.querySelector<HTMLElement>("[data-sheet-close]");
          if (close) close.click();
          else p.closest<HTMLElement>("[data-sheet]")?.click();
        }, 200);
      } else {
        p.style.transform = "";
        window.setTimeout(() => {
          p.style.transition = "";
        }, 330);
      }
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: false });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);
}
