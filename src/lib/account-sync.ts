"use client";

import { useSyncExternalStore } from "react";
import { runSync, SyncError, type SyncErrorCode } from "./sync-engine";
import { firstBackup, idbStore } from "../../shared/sync-store";
import { exportData, hasStoredTracker, replaceTracker, subscribeTracker, trackerSnapshot } from "./tracker";

export interface AccountUser {
  id: string;
  name: string;
  email: string;
}

interface AccountHint {
  user: AccountUser;
  /** Sunucudan son çekme zamanı. */
  pulledAt: number;
  syncedAt?: number;
  /** Profil resmi (data URL); çıkışta kayıtla birlikte silinir. */
  avatar?: string;
}

/** Giriş yapılmış tarayıcıda durur; yoksa hiçbir hesap isteği atılmaz. */
const HINT_KEY = "mozkantracker:account";
/** Bu tarayıcıdaki listenin ait olduğu hesap; çıkıştan sonra da kalır. */
const OWNER_KEY = "mozkantracker:account-owner";

const LIST_DELAY = 15_000;
const PROGRESS_DELAY = 120_000;
const PULL_EVERY = 5 * 60_000;

export interface AccountState {
  user: AccountUser | null;
  syncedAt?: number;
  avatar?: string;
  busy: boolean;
  error: SyncErrorCode | null;
}

const SIGNED_OUT: AccountState = { user: null, busy: false, error: null };
let state = SIGNED_OUT;
let loaded = false;
const listeners = new Set<() => void>();

function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Depo doluysa tracker'ın kendi uyarısı zaten görünür.
  }
}

const hint = () => readJson<AccountHint>(HINT_KEY);

function update(next: Partial<AccountState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

function load() {
  const saved = hint();
  state = { ...state, user: saved?.user ?? null, syncedAt: saved?.syncedAt, avatar: saved?.avatar };
  loaded = true;
}

function getState() {
  if (!loaded) load();
  return state;
}

export function useAccount() {
  return useSyncExternalStore(
    (cb) => {
      const onStorage = (event: StorageEvent) => {
        if (event.key !== HINT_KEY && event.key !== null) return;
        load();
        cb();
      };
      listeners.add(cb);
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    getState,
    () => SIGNED_OUT,
  );
}

/** Aynı anda tek eşitleme: sekmeler birbirinin base kaydını bozmasın. */
async function exclusive(action: () => Promise<void>): Promise<void> {
  await (navigator.locks ? navigator.locks.request("mozkantracker:sync", action) : action());
}

export async function syncNow(pull: boolean): Promise<boolean> {
  const user = hint()?.user;
  if (!user) return false;
  update({ busy: true });
  try {
    await exclusive(async () => {
      // Kilidi beklerken çıkış yapılmış ya da hesap değişmiş olabilir.
      if (hint()?.user.id !== user.id) return;
      const deps = {
        userId: user.id,
        store: idbStore,
        readLocal: () => (hasStoredTracker() ? exportData() : null),
        writeLocal: replaceTracker,
      };
      await runSync(deps, { pull });
      const now = Date.now();
      const saved = hint();
      if (saved?.user.id === user.id) {
        writeJson(HINT_KEY, { ...saved, pulledAt: pull ? now : saved.pulledAt, syncedAt: now });
      }
    });
    update({ busy: false, error: null, syncedAt: hint()?.syncedAt });
    return true;
  } catch (e) {
    const code = e instanceof SyncError ? e.code : "network";
    if (code === "signed_out") writeJson(HINT_KEY, null);
    update({ busy: false, error: code, ...(code === "signed_out" && { user: null, avatar: undefined }) });
    return false;
  }
}

export async function renameAccount(userId: string, name: string) {
  const res = await fetch("/api/auth/update-user", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(String(res.status));
  const saved = hint();
  if (saved?.user.id === userId) saveUser(saved, { ...saved.user, name });
}

function saveUser(saved: AccountHint, user: AccountUser) {
  writeJson(HINT_KEY, { ...saved, user });
  update({ user });
}

export function setAvatar(userId: string, image: string | null) {
  const saved = hint();
  if (saved?.user.id !== userId) return;
  const avatar = image ?? undefined;
  writeJson(HINT_KEY, { ...saved, avatar });
  update({ avatar });
}

/** Yerel liste başka bir hesaba mı ait? Öyleyse kullanıcıya sorulmadan karıştırılmaz. */
export function belongsToAnother(user: AccountUser) {
  const owner = readJson<string>(OWNER_KEY);
  return Boolean(owner && owner !== user.id && hasStoredTracker());
}

export async function connect(user: AccountUser, mode: "merge" | "discard-local" = "merge") {
  const saved = hint();
  // Ad başka cihazda değişmiş olabilir.
  if (saved?.user.id === user.id && saved.user.name !== user.name) saveUser(saved, user);
  if (saved?.user.id !== user.id) {
    if (hasStoredTracker()) await firstBackup.set(exportData()).catch(() => {});
    // Saklı kopya yalnızca buradaki liste bu hesabınsa geçerlidir. Arada başka
    // hesap kullanıldıysa eksik kayıtlar "silinmiş" sanılıp buluttan da silinirdi.
    if (mode === "discard-local" || readJson<string>(OWNER_KEY) !== user.id) await idbStore.remove(user.id);
    if (mode === "discard-local") clearTracker();
    writeJson(HINT_KEY, { user, pulledAt: 0 } satisfies AccountHint);
    writeJson(OWNER_KEY, user.id);
    update({ user, syncedAt: undefined, avatar: undefined, error: null });
  }
  return syncNow(true);
}

function clearTracker() {
  replaceTracker({ list: {}, watched: {}, watchEvents: [], progress: {}, customLists: [] });
}

/** Bu tarayıcının hesapla bağını koparır; `clear` ise listeyi de siler. Bağlıysa true döner. */
export async function disconnect(clear: boolean) {
  const user = hint()?.user;
  await exclusive(async () => {
    writeJson(HINT_KEY, null);
    if (!clear) return;
    if (user) await idbStore.remove(user.id);
    await firstBackup.remove();
    clearTracker();
    writeJson(OWNER_KEY, null);
  });
  update({ user: null, syncedAt: undefined, avatar: undefined, error: null });
  return Boolean(user);
}

/** Hesap silindi: yerel liste kalır, hesapla ilgili her iz gider. */
export async function forgetAccount() {
  const user = hint()?.user;
  await disconnect(false);
  if (user) await idbStore.remove(user.id);
  writeJson(OWNER_KEY, null);
}

/**
 * Arka plan eşitlemesi. Liste değişikliği son dokunuştan 15 sn sonra, yalnızca
 * izleme konumu değiştiyse 2 dakikada bir, sekme gizlenince hemen gönderilir.
 */
export function startAutoSync() {
  let previous = trackerSnapshot();
  let timer: number | undefined;
  let urgent = false;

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
    const saved = hint();
    if (saved && Date.now() - saved.pulledAt > PULL_EVERY) {
      clear();
      void syncNow(true);
    }
  };

  const unsubscribe = subscribeTracker(() => {
    const next = trackerSnapshot();
    const onlyProgress =
      next.list === previous.list && next.watched === previous.watched &&
      next.watchEvents === previous.watchEvents && next.customLists === previous.customLists;
    previous = next;
    if (!hint()) return;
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
  window.addEventListener("online", pullIfStale);

  const saved = hint();
  if (saved) void syncNow(Date.now() - saved.pulledAt > PULL_EVERY);

  return () => {
    clear();
    unsubscribe();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("online", pullIfStale);
  };
}
