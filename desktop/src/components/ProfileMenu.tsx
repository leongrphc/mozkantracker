import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account";
import { useT } from "@/lib/i18n";
import { isTauriRuntime } from "@/lib/platform";
import { switchProfile, useProfiles } from "@/lib/profiles";
import { resetTrackerCache } from "@/lib/tracker";

/** Sinema tasarımı: avatara basınca profilleri listeler, birine basınca o profile geçer. */
export function ProfileMenu({ onOpenAccount, onOpenProfile }: {
  onOpenAccount: () => void;
  onOpenProfile: () => void;
}) {
  const { user, avatar, profileId } = useAccount();
  const { profiles, active } = useProfiles();
  const t = useT();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Uygulamanın genel Esc'i (geri git) menü kapanırken tetiklenmesin
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Profiller (aktif: ${active.name})`}
        title={active.name}
        className="group flex items-center gap-1"
      >
        <span
          className="flex h-8 w-8 items-center justify-center overflow-hidden rounded text-sm font-black text-black"
          style={{ backgroundColor: active.color }}
        >
          {avatar && profileId === active.id
            ? <img src={avatar} alt="" className="h-full w-full object-cover" />
            : active.name.slice(0, 1).toUpperCase()}
        </span>
        <ChevronDown
          className={`h-4 w-4 text-fg/70 transition group-hover:text-fg max-sm:hidden ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Profiller"
          className="absolute right-0 top-full z-50 mt-3 w-56 border border-white/10 bg-black/95 py-2 shadow-2xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenProfile();
            }}
            className="mb-2 w-full border-b border-white/10 px-4 pb-3 pt-1 text-left text-sm font-semibold text-fg hover:bg-white/5"
          >
            {t.navProfile}
          </button>
          {profiles.map((p) => {
            const isActive = p.id === active.id;
            return (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                onClick={() => {
                  setOpen(false);
                  if (isActive) return;
                  switchProfile(p.id);
                  resetTrackerCache();
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-fg/85 transition hover:bg-white/5 hover:text-fg"
              >
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-xs font-black text-black"
                  style={{ backgroundColor: p.color }}
                >
                  {p.name.slice(0, 1).toUpperCase()}
                </span>
                <span className={`flex-1 truncate ${isActive ? "font-semibold text-fg" : ""}`}>
                  {p.name}
                </span>
                {isActive && <Check className="h-4 w-4 text-fg" />}
              </button>
            );
          })}
          {isTauriRuntime() && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenAccount();
              }}
              className="mt-2 w-full truncate border-t border-white/10 px-4 pb-1 pt-3 text-left text-sm text-fg/85 hover:text-fg"
            >
              {user ? user.email : "Hesapla giriş yap"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
