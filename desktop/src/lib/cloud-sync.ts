import { exportTrackerJson, importTrackerJson } from "./tracker";
import { activeProfileId, scopedKey } from "./profiles";

const GIST_CONFIG_KEY = "mozkantracker.desktop.gist_sync";
const GIST_FILENAME = "mozkantracker-backup.json";

export interface GistConfig {
  token: string;
  gistId: string;
  lastSyncAt?: number;
}

export function getGistConfig(): GistConfig {
  try {
    const raw = localStorage.getItem(scopedKey(GIST_CONFIG_KEY));
    if (!raw) return { token: "", gistId: "" };
    const parsed = JSON.parse(raw) as Partial<GistConfig>;
    return {
      token: typeof parsed.token === "string" ? parsed.token : "",
      gistId: typeof parsed.gistId === "string" ? parsed.gistId : "",
      lastSyncAt: typeof parsed.lastSyncAt === "number" ? parsed.lastSyncAt : undefined,
    };
  } catch {
    return { token: "", gistId: "" };
  }
}

export function setGistConfig(next: GistConfig, key = scopedKey(GIST_CONFIG_KEY)) {
  localStorage.setItem(key, JSON.stringify(next));
}

export async function pushBackupToGist(
  token: string,
  gistId?: string,
): Promise<{ gistId: string; updatedAt: number }> {
  const configKey = scopedKey(GIST_CONFIG_KEY);
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error("GitHub Personal Access Token gerekli.");

  const cleanId = gistId?.trim() || "";
  const endpoint = cleanId
    ? `https://api.github.com/gists/${encodeURIComponent(cleanId)}`
    : "https://api.github.com/gists";

  const res = await fetch(endpoint, {
    method: cleanId ? "PATCH" : "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${cleanToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      description: "mozkantracker backup",
      public: false,
      files: {
        [GIST_FILENAME]: {
          content: exportTrackerJson(),
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`GitHub Gist yükleme hatası (${res.status}). Token ve Gist ID'yi kontrol edin.`);
  }

  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new Error("GitHub geçersiz Gist yanıtı döndürdü.");

  const updatedAt = Date.now();
  setGistConfig({ token: cleanToken, gistId: data.id, lastSyncAt: updatedAt }, configKey);
  return { gistId: data.id, updatedAt };
}

export async function pullBackupFromGist(
  token: string,
  gistId: string,
  mode: "merge" | "replace" = "merge",
): Promise<number> {
  const profile = activeProfileId();
  const cleanToken = token.trim();
  const cleanId = gistId.trim();
  if (!cleanId) throw new Error("Gist ID gerekli.");

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
  };
  if (cleanToken) headers.Authorization = `Bearer ${cleanToken}`;

  const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(cleanId)}`, {
    headers,
  });
  if (!res.ok) {
    throw new Error(`GitHub Gist okuma hatası (${res.status}).`);
  }

  const data = (await res.json()) as {
    files?: Record<string, { content?: string }>;
  };
  const file =
    data.files?.[GIST_FILENAME] ?? Object.values(data.files ?? {})[0];
  if (!file?.content) {
    throw new Error("Gist içinde yedek dosyası bulunamadı.");
  }

  if (profile !== activeProfileId()) throw new Error("Profil değiştiği için aktarım iptal edildi.");
  const count = importTrackerJson(file.content, mode);
  setGistConfig({ token: cleanToken, gistId: cleanId, lastSyncAt: Date.now() });
  return count;
}
