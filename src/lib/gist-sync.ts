// GitHub Gist ile bulut yedeği. Masaüstü uygulamasıyla aynı dosya adı ve
// biçim (shared/backup.ts): aynı Gist'i iki taraf da okuyup yazabilir.
//
// İstekler tarayıcıdan doğrudan api.github.com'a gider; token bu sitenin
// sunucusuna hiç uğramaz. Token varsayılan olarak yalnızca bu sekmede
// (sessionStorage) tutulur; "hatırla" seçilirse localStorage'a yazılır.

export const GIST_FILENAME = "mozkantracker-backup.json";
const API = "https://api.github.com/gists";
const CONFIG_KEY = "mozkantracker.gist";
const TOKEN_KEY = "mozkantracker.gist_token";

export interface GistSettings {
  gistId: string;
  lastSyncAt?: number;
  /** Token localStorage'da mı (true) yoksa yalnızca bu sekmede mi. */
  remember: boolean;
}

function storage(kind: "local" | "session"): Storage | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function loadGistSettings(): GistSettings {
  try {
    const raw = storage("local")?.getItem(CONFIG_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<GistSettings>) : {};
    return {
      gistId: typeof parsed.gistId === "string" ? parsed.gistId : "",
      lastSyncAt: typeof parsed.lastSyncAt === "number" ? parsed.lastSyncAt : undefined,
      remember: parsed.remember === true,
    };
  } catch {
    return { gistId: "", remember: false };
  }
}

export function saveGistSettings(next: GistSettings) {
  storage("local")?.setItem(CONFIG_KEY, JSON.stringify(next));
}

export function loadGistToken(): string {
  return storage("session")?.getItem(TOKEN_KEY) || storage("local")?.getItem(TOKEN_KEY) || "";
}

/** Token'ı seçilen yere yazar, öbüründen siler. Boş token ikisinden de siler. */
export function saveGistToken(token: string, remember: boolean) {
  const local = storage("local");
  const session = storage("session");
  local?.removeItem(TOKEN_KEY);
  session?.removeItem(TOKEN_KEY);
  if (token) (remember ? local : session)?.setItem(TOKEN_KEY, token);
}

/**
 * Gist kimliği ya da adresi: "abc123", "https://gist.github.com/kisi/abc123"
 * veya ".../abc123/revisions" hepsi "abc123" olur. Geçersizse boş döner.
 */
export function parseGistId(input: string): string {
  const text = input.trim();
  if (!text) return "";
  const candidate = /^https?:\/\//i.test(text)
    ? (new URL(text).pathname.split("/").filter(Boolean).find((part) => /^[0-9a-f]{20,40}$/i.test(part)) ?? "")
    : text;
  return /^[0-9a-f]{20,40}$/i.test(candidate) ? candidate.toLowerCase() : "";
}

function headers(token: string): HeadersInit {
  return {
    Accept: "application/vnd.github+json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function explain(status: number, action: "okuma" | "yükleme"): string {
  if (status === 401) return "GitHub token geçersiz ya da süresi dolmuş.";
  if (status === 403) return "GitHub isteği reddetti: token'ın gist yetkisi var mı? (Ya da istek sınırı doldu.)";
  if (status === 404) return "Gist bulunamadı. Kimliği ve token'ın sahibini kontrol et.";
  return `GitHub Gist ${action} hatası (${status}).`;
}

/** Yedeği Gist'e yazar; kimlik yoksa yeni gizli (secret) bir Gist açar. */
export async function pushToGist(token: string, gistId: string, content: string, fetchImpl: typeof fetch = fetch) {
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error("Buluta yüklemek için GitHub token gerekli (yalnızca gist yetkisi).");
  const id = gistId ? parseGistId(gistId) : "";
  if (gistId && !id) throw new Error("Gist kimliği geçersiz.");
  const res = await fetchImpl(id ? `${API}/${id}` : API, {
    method: id ? "PATCH" : "POST",
    headers: { ...headers(cleanToken), "Content-Type": "application/json" },
    body: JSON.stringify({
      description: "mozkantracker backup",
      public: false,
      files: { [GIST_FILENAME]: { content } },
    }),
  });
  if (!res.ok) throw new Error(explain(res.status, "yükleme"));
  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new Error("GitHub beklenmeyen bir yanıt döndürdü.");
  return { gistId: data.id, updatedAt: Date.now() };
}

/**
 * Gist'teki yedeğin metnini getirir. Gizli (secret) Gist'ler kimlikle de
 * okunabildiği için token isteğe bağlıdır. 1 MB'tan büyük dosyaları GitHub
 * kırpar; o zaman dosyanın ham adresinden tamamı alınır.
 */
export async function pullFromGist(token: string, gistId: string, fetchImpl: typeof fetch = fetch) {
  const id = parseGistId(gistId);
  if (!id) throw new Error("Gist kimliği ya da adresi gerekli.");
  const res = await fetchImpl(`${API}/${id}`, { headers: headers(token.trim()) });
  if (!res.ok) throw new Error(explain(res.status, "okuma"));
  const data = (await res.json()) as {
    files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>;
  };
  const file = data.files?.[GIST_FILENAME] ?? Object.values(data.files ?? {})[0];
  if (!file) throw new Error("Gist içinde yedek dosyası yok.");
  if (file.truncated && file.raw_url) {
    const raw = await fetchImpl(file.raw_url);
    if (!raw.ok) throw new Error(explain(raw.status, "okuma"));
    return raw.text();
  }
  if (!file.content) throw new Error("Gist içindeki yedek boş.");
  return file.content;
}
