import type { LucideIcon } from "lucide-react";
import { MoreHorizontal, Settings } from "lucide-react";
import { useState } from "react";
import { hapticImpact, hapticSelection } from "../lib/ios";

export interface IosTabItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
}

interface Props<T extends string> {
  /** Alt çubukta görünen sekmeler (en fazla 4). */
  primary: IosTabItem<T>[];
  /** "Daha" panelinde listelenenler. */
  more: IosTabItem<T>[];
  active: T | null;
  moreLabel: string;
  settingsLabel: string;
  onSelect: (id: T) => void;
  onOpenSettings: () => void;
}

/** iPhone'daki gibi alt sekme çubuğu; geri kalan bölümler alttan açılan panelde. */
export function IosTabBar<T extends string>({
  primary,
  more,
  active,
  moreLabel,
  settingsLabel,
  onSelect,
  onOpenSettings,
}: Props<T>) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = active !== null && more.some((m) => m.id === active);

  const pick = (id: T) => {
    if (id !== active) hapticSelection();
    setMoreOpen(false);
    onSelect(id);
  };

  return (
    <>
      <nav
        aria-label="Sekmeler"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-bg/80 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150"
      >
        <ul className="mx-auto flex h-[3.25rem] max-w-xl items-stretch">
          {primary.map(({ id, label, icon: Icon }) => {
            const on = active === id;
            return (
              <li key={id} className="flex-1">
                <button
                  type="button"
                  onClick={() => pick(id)}
                  aria-current={on ? "page" : undefined}
                  className={`flex h-full w-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                    on ? "text-accent" : "text-fg/55"
                  }`}
                >
                  <Icon className="h-6 w-6" strokeWidth={on ? 2.4 : 1.8} />
                  <span className="max-w-full truncate px-1">{label}</span>
                </button>
              </li>
            );
          })}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                setMoreOpen(true);
              }}
              aria-expanded={moreOpen}
              className={`flex h-full w-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                moreActive ? "text-accent" : "text-fg/55"
              }`}
            >
              <MoreHorizontal className="h-6 w-6" strokeWidth={moreActive ? 2.4 : 1.8} />
              <span>{moreLabel}</span>
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen && (
        <div
          data-sheet
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-end bg-black/60"
        >
          <div data-sheet-panel className="w-full rounded-t-2xl border-t border-white/10 bg-surface p-4">
            <ul className="grid grid-cols-1 divide-y divide-white/5 overflow-hidden rounded-xl bg-white/5">
              {more.map(({ id, label, icon: Icon }) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => pick(id)}
                    aria-current={active === id ? "page" : undefined}
                    className={`flex w-full items-center gap-3 px-4 py-3.5 text-left text-[15px] ${
                      active === id ? "font-semibold text-accent" : "text-fg"
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onOpenSettings();
              }}
              className="mt-3 flex w-full items-center gap-3 rounded-xl bg-white/5 px-4 py-3.5 text-left text-[15px] text-fg"
            >
              <Settings className="h-5 w-5" />
              {settingsLabel}
            </button>
            <button
              type="button"
              data-sheet-close
              onClick={() => setMoreOpen(false)}
              className="sr-only"
            >
              Kapat
            </button>
          </div>
        </div>
      )}
    </>
  );
}
