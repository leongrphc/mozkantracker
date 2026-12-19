import { error as logError } from "@tauri-apps/plugin-log";
import { desktopApi, isIOS, isTauriRuntime } from "./tauri-api";
import { currentIosBuild } from "./updater";
import { getUiLang } from "./i18n";
import { getAppDesign } from "./theme";
import { getDisabledProviders } from "./player-prefs";

/**
 * Ön yüz hatalarını da günlük dosyasına yazar; yoksa "beyaz ekran" gibi
 * sorunların izi kalmaz.
 */
export function forwardErrorsToLog() {
  if (!isTauriRuntime()) return;
  const write = (message: string) => void logError(message).catch(() => {});
  window.addEventListener("error", (e) => {
    const where = e.filename ? ` (${e.filename.split("/").pop()}:${e.lineno}:${e.colno})` : "";
    write(`arayüz hatası: ${e.message}${where}`);
  });
  window.addEventListener("unhandledrejection", (e) => {
    const reason = e.reason instanceof Error ? e.reason.stack || e.reason.message : String(e.reason);
    write(`yakalanmamış söz: ${reason}`);
  });
}

/**
 * Hata bildirirken yapıştırılacak metin: sürüm, sistem, ayarlar ve günlüğün
 * son satırları. Liste, profil adları ya da token içermez; Rust tarafı
 * günlükteki token/anahtarları ve ev klasörünü maskeler.
 */
export async function buildDiagnostics(): Promise<string> {
  const lines: string[] = [];
  const screenInfo = `${window.screen.width}x${window.screen.height}@${window.devicePixelRatio}`;
  let tail = "";
  if (isTauriRuntime()) {
    try {
      const d = await desktopApi.diagnosticsReport();
      const build = isIOS() && currentIosBuild() > 0 ? ` (${currentIosBuild()})` : "";
      lines.push(`mozkantracker ${d.appVersion}${build} · ${d.os} ${d.arch} · Tauri ${d.tauriVersion}`);
      lines.push(`Günlük: ${d.logPath}`);
      tail = d.logTail;
    } catch (e) {
      lines.push(`Tanılama alınamadı: ${e instanceof Error ? e.message : String(e)}`);
    }
  } else {
    lines.push("mozkantracker (tarayıcı)");
  }
  lines.push(`Arayüz: ${getUiLang()} · tasarım: ${getAppDesign()} · ekran ${screenInfo}`);
  lines.push(`Tarayıcı motoru: ${navigator.userAgent}`);
  const disabled = getDisabledProviders();
  lines.push(`Kapalı kaynaklar: ${disabled.length ? disabled.join(", ") : "yok"}`);
  lines.push(`Zaman: ${new Date().toISOString()}`);
  if (tail) lines.push("", "--- günlüğün son satırları ---", tail);
  return lines.join("\n");
}
