"use client";

import { useState } from "react";
import { exportData } from "@/lib/tracker";
import {
  loadGistSettings,
  loadGistToken,
  pullFromGist,
  pushToGist,
  saveGistSettings,
  saveGistToken,
} from "@/lib/gist-sync";

/**
 * Bulut yedeği (GitHub Gist). Getirilen yedek, dosyadan yüklenen gibi önce
 * önizlemeye düşer; birleştir/değiştir kararı orada verilir.
 */
export function GistBackup({ onIncoming }: { onIncoming: (json: string) => void }) {
  const [settings, setSettings] = useState(loadGistSettings);
  const [token, setToken] = useState(loadGistToken);
  const [busy, setBusy] = useState(false);
  // Yalnızca ilk açılışta: kullanıcı kimliği silerken panel kapanmasın.
  const [startOpen] = useState(() => Boolean(settings.gistId));
  const [msg, setMsg] = useState<string | null>(null);

  function update(next: Partial<typeof settings>) {
    const merged = { ...settings, ...next };
    setSettings(merged);
    saveGistSettings(merged);
    return merged;
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "GitHub'a ulaşılamadı.");
    } finally {
      setBusy(false);
    }
  }

  const push = () =>
    run(async () => {
      saveGistToken(token.trim(), settings.remember);
      const res = await pushToGist(token, settings.gistId, exportData());
      update({ gistId: res.gistId, lastSyncAt: res.updatedAt });
      setMsg("Yedek buluta yüklendi.");
    });

  const pull = () =>
    run(async () => {
      if (token.trim()) saveGistToken(token.trim(), settings.remember);
      onIncoming(await pullFromGist(token, settings.gistId));
      update({ lastSyncAt: Date.now() });
      setMsg("Yedek getirildi; aşağıdan birleştir ya da değiştir.");
    });

  return (
    <details className="basis-full rounded-lg border border-line p-4" open={startOpen || undefined}>
      <summary className="cursor-pointer font-medium">Bulut yedeği (GitHub Gist)</summary>
      <p className="mt-2 text-muted">
        Masaüstü uygulamasıyla aynı Gist&apos;i kullanabilirsin. Getirmek için Gist kimliği yeter;
        yüklemek için yalnızca <code>gist</code> yetkili bir GitHub token gerekir. Token bu
        siteye gönderilmez, doğrudan GitHub&apos;a gider.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="GitHub token (ghp_…)"
          aria-label="GitHub token"
          className="rounded-lg border border-line bg-surface px-3 py-2"
        />
        <input
          value={settings.gistId}
          onChange={(e) => update({ gistId: e.target.value.trim() })}
          placeholder="Gist kimliği ya da adresi (ilk yüklemede boş)"
          aria-label="Gist kimliği"
          className="rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs"
        />
      </div>
      <label className="mt-2 flex items-center gap-2 text-muted">
        <input
          type="checkbox"
          checked={settings.remember}
          onChange={(e) => {
            const merged = update({ remember: e.target.checked });
            if (token.trim()) saveGistToken(token.trim(), merged.remember);
          }}
        />
        Token&apos;ı bu tarayıcıda hatırla (kapalıyken sekme kapanınca unutulur)
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => void push()}
          className="rounded-lg bg-fg px-4 py-2 font-medium text-bg disabled:opacity-60"
        >
          Buluta yükle
        </button>
        <button
          type="button"
          disabled={busy || !settings.gistId}
          onClick={() => void pull()}
          className="rounded-lg border border-line px-4 py-2 hover:border-fg/60 disabled:opacity-60"
        >
          Buluttan getir
        </button>
        <span role="status" className="text-muted">
          {busy
            ? "GitHub ile konuşuluyor…"
            : msg ??
              (settings.lastSyncAt
                ? `Son eşitleme: ${new Date(settings.lastSyncAt).toLocaleString("tr-TR")}`
                : null)}
        </span>
      </div>
    </details>
  );
}
