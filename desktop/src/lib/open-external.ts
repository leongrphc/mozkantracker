import { isTauriRuntime } from "./platform";

/**
 * Bağlantıyı sistem tarayıcısında açar. Uygulama penceresinde `target="_blank"`
 * güvenilir değil (iPhone'da hiçbir şey olmaz), bu yüzden Tauri'de opener
 * eklentisi kullanılır.
 */
export async function openExternal(url: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(url);
      return;
    } catch {
      // izin yoksa veya eklenti yüklenemediyse tarayıcı yoluna düş
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
