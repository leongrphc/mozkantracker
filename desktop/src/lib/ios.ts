// iPhone'a özgü dokunuşlar: Taptic Engine geri bildirimi, soldan kaydırarak
// geri gitme ve alttan açılan panellerin aşağı çekilerek kapanması.
// Masaüstünde ve web'de hiçbiri çalışmaz (isIOS() false döner).
import { useEffect, useRef, type RefObject } from "react";
import { isIOS, isTauriRuntime } from "./platform";
import type { TmdbMediaType } from "./tmdb";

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

/** Uzun basma menüsünün kart hakkında bildiği her şey (data-card özniteliğinde). */
export interface CardRef {
  id: number;
  type: TmdbMediaType;
  title: string;
  poster: string | null;
  year?: string;
}

/** Kartın kök öğesine yayılır; yalnızca iPhone'da öznitelik üretir. */
export function cardDataAttrs(item: CardRef): Record<string, string> {
  if (!isIOS()) return {};
  const { id, type, title, poster, year } = item;
  return { "data-card": JSON.stringify({ id, type, title, poster, year }) };
}

export function readCard(el: Element): CardRef | null {
  try {
    const raw = JSON.parse(el.getAttribute("data-card") ?? "") as Partial<CardRef>;
    if (typeof raw.id !== "number" || (raw.type !== "movie" && raw.type !== "tv")) return null;
    if (typeof raw.title !== "string") return null;
    return {
      id: raw.id,
      type: raw.type,
      title: raw.title,
      poster: typeof raw.poster === "string" ? raw.poster : null,
      year: typeof raw.year === "string" ? raw.year : undefined,
    };
  } catch {
    return null;
  }
}

const LONG_PRESS_MS = 450;
const LONG_PRESS_SLOP = 10;

/**
 * Karta uzun basınca (iOS'taki bağlam menüsü gibi) `onPress` çağrılır. Parmak
 * kayarsa iptal olur; uzun basıştan sonra gelen tıklama kartı açmaz.
 */
export function useCardLongPress(onPress: (card: CardRef) => void) {
  const pressRef = useRef(onPress);
  pressRef.current = onPress;

  useEffect(() => {
    if (!isIOS()) return;
    let timer = 0;
    let startX = 0;
    let startY = 0;
    let fired = false;
    const clear = () => {
      window.clearTimeout(timer);
      timer = 0;
    };

    const onStart = (e: TouchEvent) => {
      fired = false;
      clear();
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t) return;
      const el = (e.target as Element | null)?.closest("[data-card]");
      const card = el ? readCard(el) : null;
      if (!card) return;
      startX = t.clientX;
      startY = t.clientY;
      timer = window.setTimeout(() => {
        timer = 0;
        fired = true;
        hapticImpact("medium");
        pressRef.current(card);
      }, LONG_PRESS_MS);
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!timer || !t) return;
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > LONG_PRESS_SLOP) clear();
    };
    const onClick = (e: MouseEvent) => {
      if (!fired) return;
      fired = false;
      e.preventDefault();
      e.stopPropagation();
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", clear);
    window.addEventListener("touchcancel", clear);
    window.addEventListener("click", onClick, true);
    return () => {
      clear();
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", clear);
      window.removeEventListener("touchcancel", clear);
      window.removeEventListener("click", onClick, true);
    };
  }, []);
}

const PULL_THRESHOLD = 72;

/**
 * Sayfanın en üstündeyken aşağı çekince yeniler (iOS'taki gibi). `indicator`,
 * çekildikçe görünen döner simgenin öğesidir.
 */
export function usePullToRefresh(
  enabled: boolean,
  onRefresh: () => Promise<unknown>,
  indicator: RefObject<HTMLElement | null>,
) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  useEffect(() => {
    if (!isIOS() || !enabled) return;
    let startY = 0;
    let pulling = false;
    let busy = false;
    let dy = 0;

    const show = (distance: number, spinning = false) => {
      const el = indicator.current;
      if (!el) return;
      const progress = Math.min(1, distance / PULL_THRESHOLD);
      el.style.opacity = String(progress);
      // Yatay ortalama Tailwind'in translate özelliğinde; burada yalnızca aşağı kayma ve dönüş.
      el.style.transform = `translate3d(0, ${Math.min(distance, PULL_THRESHOLD) * 0.6}px, 0) rotate(${progress * 270}deg)`;
      el.dataset.spinning = spinning ? "1" : "";
    };

    const onStart = (e: TouchEvent) => {
      if (busy || e.touches.length !== 1 || window.scrollY > 0) return;
      // Açık panel, oynatıcı veya yatay raf kaydırması varken çekme yok.
      if (document.querySelector("[data-sheet], [data-player-root]")) return;
      startY = e.touches[0]!.clientY;
      dy = 0;
      pulling = true;
    };
    const onMove = (e: TouchEvent) => {
      if (!pulling) return;
      dy = e.touches[0]!.clientY - startY;
      if (dy <= 0 || window.scrollY > 0) {
        pulling = dy > -4;
        show(0);
        return;
      }
      show(dy * 0.5);
    };
    const onEnd = () => {
      if (!pulling) return;
      pulling = false;
      if (dy * 0.5 < PULL_THRESHOLD) {
        show(0);
        return;
      }
      busy = true;
      hapticImpact("medium");
      show(PULL_THRESHOLD, true);
      void refreshRef.current().finally(() => {
        busy = false;
        show(0);
      });
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
      show(0);
    };
  }, [enabled, indicator]);
}
