"use client";

import { useState } from "react";
import { Dialog } from "./dialog";
import { primary, secondary } from "./ui";

/** Koddaki harf ve rakamlar; kullanıcı küçük harf, boşluk ya da tire yazabilir. */
const clean = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
const pretty = (code: string) => (code.length > 4 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

async function answer(code: string, action: "approve" | "deny") {
  // İlk istek kodu bu hesaba bağlar, ikincisi yanıtı yazar.
  const claimed = await fetch(`/api/auth/device?user_code=${code}`, { cache: "no-store" });
  if (!claimed.ok) return claimed.status;
  const res = await fetch(`/api/auth/device/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userCode: code }),
  });
  return res.status;
}

export function ConnectAppDialog({ initialCode, email, onClose }: {
  initialCode: string;
  email: string;
  onClose: () => void;
}) {
  const [code, setCode] = useState(clean(initialCode));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(action: "approve" | "deny") {
    setBusy(true);
    setError(null);
    const status = await answer(code, action).catch(() => 0);
    setBusy(false);
    if (status === 200) {
      if (action === "deny") onClose();
      else setDone(true);
    } else if (status === 400 || status === 403) {
      setError("Bu kod geçersiz ya da süresi dolmuş. Uygulamada yeni kod al.");
    } else {
      setError("Sunucuya ulaşılamadı. Biraz sonra yeniden dene.");
    }
  }

  if (done) {
    return (
      <Dialog title="Uygulama bağlandı" onClose={onClose}>
        <p role="status" className="mt-3 leading-relaxed text-muted">Uygulamaya dönebilirsin. Listen birkaç saniye içinde orada görünür.</p>
        <button type="button" autoFocus className={`${primary} mt-6 w-full`} onClick={onClose}>Tamam</button>
      </Dialog>
    );
  }

  return (
    <Dialog title="Uygulamayı hesabına bağla" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void submit("approve"); }}>
        <label className="mt-4 block text-sm text-muted">
          Uygulamada görünen kod
          <input
            value={pretty(code)}
            onChange={(e) => setCode(clean(e.target.value))}
            autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus={!initialCode}
            className="mt-2 block min-h-14 w-full rounded bg-surface-2 text-center font-mono text-2xl font-bold tracking-[0.15em] text-fg"
          />
        </label>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          Uygulama <strong className="break-words text-fg">{email}</strong> hesabındaki listeyi okuyup değiştirebilecek.
        </p>
        <p className="mt-3 border-l-4 border-amber-400 bg-surface-2 px-4 py-3 text-sm leading-relaxed">
          Kodu şu an kendi uygulamanda görmüyorsan onaylama. Biri sana bu bağlantıyı gönderdiyse hesabına girmeye çalışıyor olabilir.
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-amber-400">{error}</p>}
        <div className="mt-6 grid gap-2">
          <button type="submit" disabled={busy || code.length !== 8} className={primary}>Kod aynı, bağla</button>
          <button type="button" disabled={busy} className={secondary}
            onClick={() => (initialCode && code.length === 8 ? void submit("deny") : onClose())}>
            {initialCode ? "Bu ben değilim" : "Vazgeç"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
