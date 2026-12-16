// Çalışma ortamı tespiti; bağımlılığı yok, testlerde mock'lanmaz.

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * iPhone / iPad üzerinde mi çalışıyoruz? iPadOS kendini "Macintosh" olarak
 * tanıttığı için dokunmatik nokta sayısına da bakılır; masaüstü macOS'ta 0'dır.
 */
export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
