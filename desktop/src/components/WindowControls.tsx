import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { isIOS, isTauriRuntime } from "@/lib/tauri-api";

/**
 * Yerel başlık çubuğu kapalıyken (tauri.conf.json → decorations: false)
 * başlığın son öğesi olarak duran şeffaf küçült / büyüt / kapat düğmeleri.
 * Başlık akışının içinde durduğu için dar pencerede diğer öğelerin üstüne binmez.
 * Yalnızca Tauri içinde görünür; tarayıcıda hiçbir şey çizmez.
 */
export function WindowControls({ className = "" }: { className?: string }) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime() || isIOS()) return;
    const win = getCurrentWindow();
    let unlisten: (() => void) | undefined;
    const sync = () => {
      void win.isMaximized().then(setMaximized).catch(() => {});
    };
    sync();
    void win.onResized(sync).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  // iOS'ta pencere yok: küçült / büyüt / kapat anlamsız.
  if (!isTauriRuntime() || isIOS()) return null;

  const win = getCurrentWindow();
  const btn =
    "flex h-9 w-[46px] items-center justify-center text-fg/80 transition-colors hover:text-fg focus:outline-none focus-visible:bg-white/15";

  return (
    <div className={`flex shrink-0 self-start ${className}`} role="group" aria-label="Pencere">
      <button
        type="button"
        onClick={() => void win.minimize()}
        className={`${btn} hover:bg-white/10`}
        aria-label="Küçült"
        title="Küçült"
      >
        <Minus className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => void win.toggleMaximize()}
        className={`${btn} hover:bg-white/10`}
        aria-label={maximized ? "Önceki boyut" : "Büyüt"}
        title={maximized ? "Önceki boyut" : "Büyüt"}
      >
        {maximized ? <Copy className="h-3.5 w-3.5 -scale-x-100" /> : <Square className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        onClick={() => void win.close()}
        className={`${btn} hover:bg-[#e81123] hover:text-white`}
        aria-label="Kapat"
        title="Kapat"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
