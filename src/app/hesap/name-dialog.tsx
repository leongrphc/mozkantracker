"use client";

import { useState, type FormEvent } from "react";
import { cleanName, MAX_NAME } from "@/lib/account-name";
import { renameAccount, type AccountUser } from "@/lib/account-sync";
import { Dialog } from "./dialog";
import { primary } from "./ui";

export function NameDialog({ user, onClose }: { user: AccountUser; onClose: () => void }) {
  const [value, setValue] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = cleanName(value);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      if (name !== user.name) await renameAccount(user.id, name);
      onClose();
    } catch {
      setError("Adın kaydedilemedi. Bağlantını kontrol edip yeniden dene.");
      setBusy(false);
    }
  }

  return (
    <Dialog title="Adını değiştir" onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <label className="mt-5 block text-sm text-muted">
          Profilinde görünecek ad ya da takma ad
          <input value={value} onChange={(event) => setValue(event.target.value)} maxLength={MAX_NAME} autoFocus required
            autoComplete="nickname" enterKeyHint="done"
            className="mt-2 block min-h-12 w-full rounded border border-line bg-bg px-3 text-base text-fg" />
        </label>
        {error && <p role="alert" className="mt-4 text-sm text-amber-400">{error}</p>}
        <div className="mt-6 grid gap-2">
          <button type="submit" disabled={busy || !name} className={primary}>{busy ? "Kaydediliyor…" : "Kaydet"}</button>
          <button type="button" className="min-h-11 text-sm text-muted hover:text-fg" onClick={onClose}>Vazgeç</button>
        </div>
      </form>
    </Dialog>
  );
}
