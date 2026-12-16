import { Keyboard, X } from "lucide-react";
import { useT } from "@/lib/i18n";

interface ShortcutsModalProps {
  onClose: () => void;
}

const GROUPS = [
  {
    title: "Genel Gezinme",
    items: [
      { key: "Ctrl + K", desc: "Komut paleti ve hızlı arama" },
      { key: "/", desc: "Arama kutusuna odaklan" },
      { key: "?", desc: "Kısayollar penceresini aç / kapat" },
      { key: "1 – 8", desc: "Menü sekmeleri arasında hızlı geçiş" },
      { key: "Esc", desc: "Açık pencereyi kapat veya detaydan geri dön" },
      { key: "F9", desc: "Panik tuşu (uygulamayı anında gizle / göster)" },
    ],
  },
  {
    title: "HLS Oynatıcı",
    items: [
      { key: "Space", desc: "Oynat / Duraklat" },
      { key: "← / →", desc: "10 saniye geri / ileri sar" },
      { key: "↑ / ↓", desc: "Ses seviyesini artır / azalt" },
      { key: "C", desc: "Altyazıyı aç / kapat" },
      { key: "G / H", desc: "Altyazı senkronunu 0.25s geri / ileri al" },
      { key: "Z", desc: "Görüntü oranını değiştir (Sığdır / Doldur / Yakınlaştır)" },
      { key: "F", desc: "Tam ekran aç / kapat" },
      { key: "M", desc: "Sesi kapat / aç" },
      { key: "Çift Tık", desc: "Video alanında tam ekran" },
    ],
  },
];

export function ShortcutsModal({ onClose }: ShortcutsModalProps) {
  const t = useT();
  return (
    <div data-sheet className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div data-sheet-panel className="w-full max-w-lg rounded-md border border-line bg-bg p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="h-5 w-5 text-accent" />
            <h2 className="font-display text-3xl text-fg">{t.shortcutsTitle}</h2>
          </div>
          <button
            data-sheet-close
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {g.title}
              </h3>
              <div className="mt-2 divide-y divide-line/60 rounded-md border border-line bg-surface">
                {g.items.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                  >
                    <span className="text-fg/90">{item.desc}</span>
                    <kbd className="rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-accent">
                      {item.key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
