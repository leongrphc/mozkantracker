import { exportTrackerJson, importTrackerJson } from "./tracker";
import { isTauriRuntime } from "./platform";
import { activeProfileId, scopedKey } from "./profiles";
import { deleteSecret, getSecret, secretStoreAvailable, setSecret } from "./secret-store";

const GIST_CONFIG_KEY = "mozkantracker.desktop.gist_sync";
const GIST_FILENAME = "mozkantracker-backup.json";

export interface GistConfig {
  token: string;
  gistId: string;
  lastSyncAt?: number;
}

/** Token'ın anahtar zincirindeki adı; profil başına ayrı. */
function tokenAccount(configKey: string): string {
  return `${configKey}.token`;
}

/**
 * Local storage'daki ayar. Anahtar zinciri olan sistemlerde token burada
 * boştur; tamamı için loadGistConfig kullanılır.
 */
export function getGistConfig(): GistConfig {
  return readConfig(scopedKey(GIST_CONFIG_KEY));
}

function readConfig(key: string): GistConfig {
  try {
    const raw = localStorage.getItem(key);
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

function writeConfig(key: string, next: GistConfig) {
  localStorage.setItem(key, JSON.stringify(next));
}

/**
 * Token dahil ayar. Eski sürümlerin local storage'a yazdığı token ilk
 * okumada anahtar zincirine taşınır ve oradan silinir.
 */
export async function loadGistConfig(): Promise<GistConfig> {
  const key = scopedKey(GIST_CONFIG_KEY);
  const config = readConfig(key);
  if (!(await secretStoreAvailable())) return config;
  if (config.token) {
    if (await setSecret(tokenAccount(key), config.token)) writeConfig(key, { ...config, token: "" });
    return config;
  }
  return { ...config, token: (await getSecret(tokenAccount(key))) ?? "" };
}

/**
 * Ayarı kaydeder. Token anahtar zincirine gider; yoksa (tarayıcı, Linux,
 * Android) ya da yazılamazsa eskisi gibi local storage'da kalır.
 */
export function setGistConfig(next: GistConfig, key = scopedKey(GIST_CONFIG_KEY)): Promise<void> {
  if (!isTauriRuntime()) {
    writeConfig(key, next);
    return Promise.resolve();
  }
  return (async () => {
    const account = tokenAccount(key);
    let token = next.token;
    if (await secretStoreAvailable()) {
      const stored = token ? await setSecret(account, token) : await deleteSecret(account);
      if (stored) token = "";
    }
    writeConfig(key, { ...next, token });
  })();
}

/** Silinen profilin token'ını anahtar zincirinden de kaldırır. */
export function forgetGistToken(profileId: string): Promise<boolean> {
  const key = profileId === "default" ? GIST_CONFIG_KEY : `${GIST_CONFIG_KEY}::${profileId}`;
  return deleteSecret(tokenAccount(key));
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
  await setGistConfig({ token: cleanToken, gistId: data.id, lastSyncAt: updatedAt }, configKey);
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
    files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>;
  };
  const file =
    data.files?.[GIST_FILENAME] ?? Object.values(data.files ?? {})[0];
  let content = file?.content;
  // GitHub 1 MB'tan büyük dosyaları API yanıtında kırpar; tamamı ham adresinde.
  if (file?.truncated && file.raw_url) {
    const raw = await fetch(file.raw_url);
    if (!raw.ok) throw new Error(`GitHub Gist okuma hatası (${raw.status}).`);
    content = await raw.text();
  }
  if (!content) {
    throw new Error("Gist içinde yedek dosyası bulunamadı.");
  }

  if (profile !== activeProfileId()) throw new Error("Profil değiştiği için aktarım iptal edildi.");
  const configKey = scopedKey(GIST_CONFIG_KEY);
  const count = importTrackerJson(content, mode);
  await setGistConfig({ token: cleanToken, gistId: cleanId, lastSyncAt: Date.now() }, configKey);
  return count;
}
