import { invoke } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import { runSync, SyncError, type SyncErrorCode, type SyncReply } from "../../../shared/sync-engine";
import { APP_CLIENT_ID } from "../../../shared/sync-protocol";
import { firstBackup, idbStore } from "../../../shared/sync-store";
import { openExternal } from "./open-external";
import { activeProfileId } from "./profiles";
import { deleteSecret, getSecret, setSecret } from "./secret-store";
import {
  exportTrackerJson, getTrackerSnapshot, hasStoredTracker, parseSynced, replaceSynced, subscribeTracker,
} from "./tracker";

// Hesap tek bir profile bağlanır: hesapta tek liste var, profiller karışmamalı.

export interface AccountUser {
  id: string;
  name: string;
  email: string;
}

interface AccountLink {
  user: AccountUser;
  profileId: string;
  /** Sunucudan son çekme zamanı. */
  pulledAt: number;
  syncedAt?: number;
  /** Yalnızca anahtar zinciri olmayan sistemlerde (Linux) burada durur. */
  token?: string;
}

const LINK_KEY = "mozkantracker.desktop.account";
/** Profil -> listesinin ait olduğu hesap; çıkıştan sonra da kalır. */
const OWNERS_KEY = "mozkantracker.desktop.account_owners";
const TOKEN_SECRET = "mozkantracker.desktop.account.token";

const LIST_DELAY = 15_000;
const PROGRESS_DELAY = 120_000;
const PULL_EVERY = 5 * 60_000;

export interface AccountState {
  user: AccountUser | null;
  profileId?: string;
  syncedAt?: number;
  busy: boolean;
  error: SyncErrorCode | null;
}

let state: AccountState | null = null;
const listeners = new Set<() => void>();

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
}

const link = () => readJson<AccountLink>(LINK_KEY);
const owners = () => readJson<Record<string, string>>(OWNERS_KEY) ?? {};

function fromLink(): AccountState {
  const saved = link();
  return { user: saved?.user ?? null, profileId: saved?.profileId, syncedAt: saved?.syncedAt, busy: false, error: null };
}

const getState = () => (state ??= fromLink());

function update(next: Partial<AccountState>) {
  state = { ...getState(), ...next };
  listeners.forEach((l) => l());
}

export function useAccount(): AccountState {
  return useSyncExternalStore((cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, getState, getState);
}

interface RequestOptions {
  token?: string;
  user?: string;
  rev?: number;
  body?: string;
}

interface Reply {
  status: number;
  rev: string | null;
  body: string;
}

const request = (method: string, path: string, options: RequestOptions = {}) =>
  invoke<Reply>("account_request", { request: { method, path, ...options } });

function parse<T>(reply: Reply): Partial<T> {
  try {
    return JSON.parse(reply.body) as Partial<T>;
  } catch {
    return {};
  }
}

export class LoginError extends Error {}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });

export interface LoginCode {
  code: string;
  url: string;
}

export interface Session {
  token: string;
  user: AccountUser;
}

/** Kod ister, tarayıcıyı açar ve sitede onaylanmasını bekler. Vazgeçilirse null döner. */
export async function login(onCode: (code: LoginCode) => void, signal: AbortSignal): Promise<Session | null> {
  const offline = "Sunucuya ulaşılamadı. Bağlantını kontrol edip yeniden dene.";
  const started = await request("POST", "/api/auth/device/code", { body: JSON.stringify({ client_id: APP_CLIENT_ID }) })
    .catch(() => { throw new LoginError(offline); });
  const grant = parse<{
    device_code: string; user_code: string; verification_uri_complete: string; expires_in: number; interval: number;
  }>(started);
  if (started.status !== 200 || !grant.device_code || !grant.user_code || !grant.verification_uri_complete) {
    throw new LoginError(started.status === 429 ? "Çok sık denendi. Bir dakika sonra yeniden dene." : offline);
  }
  if (signal.aborted) return null;
  const url = grant.verification_uri_complete;
  onCode({ code: grant.user_code, url });
  void openExternal(url);

  const deadline = Date.now() + (grant.expires_in ?? 600) * 1000;
  let wait = (grant.interval ?? 5) * 1000 + 250;
  while (Date.now() < deadline) {
    await sleep(wait, signal);
    if (signal.aborted) return null;
    // Bağlantı bir an koparsa bekleme sürer.
    const reply = await request("POST", "/api/auth/device/token", {
      body: JSON.stringify({
        client_id: APP_CLIENT_ID,
        device_code: grant.device_code,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      }),
    }).catch(() => null);
    if (!reply) continue;
    const { access_token: token, error } = parse<{ access_token: string; error: string }>(reply);
    if (token) {
      const user = await fetchUser(token);
      if (signal.aborted || !user) {
        await signOut(token);
        if (signal.aborted) return null;
        throw new LoginError(offline);
      }
      return { token, user };
    }
    if (error === "slow_down" || reply.status === 429) wait += 5000;
    else if (error === "access_denied") throw new LoginError("Giriş sitede reddedildi.");
    else if (error === "expired_token" || error === "invalid_grant") break;
  }
  throw new LoginError("Kodun süresi doldu. Yeniden giriş yapmayı dene.");
}

async function fetchUser(token: string): Promise<AccountUser | null> {
  const reply = await request("GET", "/api/account", { token }).catch(() => null);
  return (reply && parse<{ user: AccountUser | null }>(reply).user) || null;
}

/** Sunucudaki oturumu kapatır; ulaşılamazsa oturum kendi süresi dolunca biter. */
export const signOut = (token: string) => request("POST", "/api/auth/sign-out", { token, body: "{}" }).catch(() => null);

/** Aktif profilin listesi başka bir hesaba mı ait? Öyleyse sorulmadan karıştırılmaz. */
export function belongsToAnother(user: AccountUser) {
  const owner = owners()[activeProfileId()];
  return Boolean(owner && owner !== user.id && hasStoredTracker());
}

const storeKey = (saved: AccountLink) => `${saved.profileId}/${saved.user.id}`;

/** Aynı anda tek eşitleme çalışır; hata zinciri koparmaz. */
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(action: () => Promise<T>): Promise<T> {
  const next = queue.then(action, action);
  queue = next.catch(() => {});
  return next;
}

const EMPTY = { list: {}, watched: {}, watchEvents: [], progress: {}, customLists: [] };

/** Aktif profili hesaba bağlar ve ilk eşitlemeyi yapar. */
export async function connect({ user, token }: Session, mode: "merge" | "discard-local" = "merge") {
  await exclusive(async () => {
    const profileId = activeProfileId();
    const saved: AccountLink = { user, profileId, pulledAt: 0 };
    if (hasStoredTracker()) await firstBackup.set(exportTrackerJson());
    // Saklı kopya yalnızca buradaki liste bu hesabınsa geçerlidir; yoksa eksik
    // kayıtlar "silinmiş" sanılıp hesaptan da silinirdi.
    if (mode === "discard-local" || owners()[profileId] !== user.id) await idbStore.remove(storeKey(saved));
    const stored = await setSecret(TOKEN_SECRET, token);
    if (activeProfileId() !== profileId) throw new LoginError("Profil değişti. Yeniden giriş yap.");
    if (mode === "discard-local") replaceSynced(EMPTY);
    writeJson(OWNERS_KEY, { ...owners(), [profileId]: user.id });
    writeJson(LINK_KEY, stored ? saved : { ...saved, token });
    update({ user, profileId, syncedAt: undefined, error: null });
  });
  return syncNow(true);
}

/** Hesapla bağı koparır; liste bu cihazda kalır. */
export async function disconnect() {
  await exclusive(async () => {
    const token = link()?.token ?? (await getSecret(TOKEN_SECRET));
    writeJson(LINK_KEY, null);
    await deleteSecret(TOKEN_SECRET);
    update({ user: null, profileId: undefined, syncedAt: undefined, error: null });
    if (token) await signOut(token);
  });
}

/** Silinen profil hesaba bağlıysa oturumu da kapat. */
export async function forgetProfile(profileId: string) {
  const { [profileId]: _, ...rest } = owners();
  writeJson(OWNERS_KEY, rest);
  const saved = link();
  if (saved?.profileId !== profileId) return;
  await disconnect();
  await idbStore.remove(storeKey(saved));
}

async function send(saved: AccountLink, token: string, rev: number, body?: string): Promise<SyncReply> {
  const reply = await request(body === undefined ? "GET" : "PUT", "/api/sync", { token, user: saved.user.id, rev, body });
  // Güvenlik duvarının engel sayfası da 403 döner; onu "oturum kapandı" sanma.
  const blocked = reply.status === 403 && !parse<{ error: string }>(reply).error;
  return { status: blocked ? 503 : reply.status, rev: reply.rev, text: async () => reply.body };
}

/** Bağlı profil açık değilse hiçbir şey yapmaz. */
export async function syncNow(pull: boolean): Promise<boolean> {
  const started = link();
  if (!started || started.profileId !== activeProfileId()) return false;
  update({ busy: true });
  try {
    await exclusive(async () => {
      const saved = link();
      if (!saved || saved.user.id !== started.user.id || saved.profileId !== started.profileId) return;
      const token = saved.token ?? (await getSecret(TOKEN_SECRET));
      if (!token) throw new SyncError("signed_out");
      // Liste okuma ve yazma aktif profile gider: istek sürerken profil değiştiyse dokunma.
      const sameProfile = () => { if (activeProfileId() !== saved.profileId) throw new ProfileChanged(); };
      await runSync({
        storeKey: storeKey(saved),
        store: idbStore,
        parse: parseSynced,
        readLocal: () => { sameProfile(); return hasStoredTracker() ? exportTrackerJson() : null; },
        writeLocal: (next) => { sameProfile(); return replaceSynced(next); },
        send: (rev, body) => send(saved, token, rev, body),
      }, { pull });
      const now = Date.now();
      writeJson(LINK_KEY, { ...saved, pulledAt: pull ? now : saved.pulledAt, syncedAt: now });
    });
    update({ busy: false, error: null, syncedAt: link()?.syncedAt });
    return true;
  } catch (e) {
    if (e instanceof ProfileChanged) {
      update({ busy: false });
      return false;
    }
    const code = e instanceof SyncError ? e.code : "network";
    if (code === "signed_out") {
      writeJson(LINK_KEY, null);
      await deleteSecret(TOKEN_SECRET);
      update({ user: null, profileId: undefined, syncedAt: undefined });
    }
    update({ busy: false, error: code });
    return false;
  }
}

class ProfileChanged extends Error {}

/**
 * Arka plan eşitlemesi. Liste değişikliği son dokunuştan 15 sn sonra, yalnızca
 * izleme konumu değiştiyse 2 dakikada bir gönderilir; öbür cihazlardaki
 * değişiklik pencere öndeyken 5 dakikada bir alınır.
 */
export function startAccountSync() {
  let previous = getTrackerSnapshot();
  let timer: number | undefined;
  let urgent = false;

  const linked = () => {
    const saved = link();
    return saved?.profileId === activeProfileId() ? saved : null;
  };
  const clear = () => {
    window.clearTimeout(timer);
    timer = undefined;
    urgent = false;
  };
  const push = () => {
    clear();
    void syncNow(false);
  };
  const pullIfStale = () => {
    const saved = linked();
    if (document.visibilityState === "visible" && saved && Date.now() - saved.pulledAt > PULL_EVERY) {
      clear();
      void syncNow(true);
    }
  };

  const unsubscribe = subscribeTracker(() => {
    const next = getTrackerSnapshot();
    const onlyProgress =
      next.list === previous.list && next.watched === previous.watched && next.webShows === previous.webShows &&
      next.watchEvents === previous.watchEvents && next.customLists === previous.customLists;
    previous = next;
    if (!linked()) {
      clear();
      return;
    }
    if (!onlyProgress) {
      window.clearTimeout(timer);
      urgent = true;
      timer = window.setTimeout(push, LIST_DELAY);
    } else if (!urgent && timer === undefined) {
      timer = window.setTimeout(push, PROGRESS_DELAY);
    }
  });

  const onVisibility = () => {
    if (document.visibilityState === "visible") pullIfStale();
    else if (timer !== undefined) push();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("focus", pullIfStale);
  window.addEventListener("online", pullIfStale);
  const poll = window.setInterval(pullIfStale, PULL_EVERY / 5);
  const saved = linked();
  if (saved) void syncNow(Date.now() - saved.pulledAt > PULL_EVERY);

  return () => {
    clear();
    window.clearInterval(poll);
    unsubscribe();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("focus", pullIfStale);
    window.removeEventListener("online", pullIfStale);
  };
}

/** Yalnızca testler için. */
export function resetAccountForTests() {
  state = null;
  queue = Promise.resolve();
}
