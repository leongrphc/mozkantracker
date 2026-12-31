// Son eşitlenen kopya ("base") IndexedDB'de durur: liste kadar yer tutar ve
// localStorage'ın ~5 MB sınırını paylaşmamalı.

export interface SyncRecord {
  rev: number;
  /** Sunucudaki son halin metni. */
  base: string;
}

export interface SyncStore {
  get(userId: string): Promise<SyncRecord | null>;
  set(userId: string, record: SyncRecord): Promise<void>;
  remove(userId: string): Promise<void>;
}

const STORE = "sync";
const FIRST_BACKUP = "before-first-sync";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("mozkantracker-account", 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const idbStore: SyncStore = {
  get: async (userId) => ((await run("readonly", (s) => s.get(userId))) as SyncRecord | undefined) ?? null,
  set: async (userId, record) => void (await run("readwrite", (s) => s.put(record, userId))),
  remove: async (userId) => void (await run("readwrite", (s) => s.delete(userId))),
};

/** Hesaba ilk bağlanmadan önceki liste; istenirse indirilir. */
export const firstBackup = {
  get: async () => ((await run("readonly", (s) => s.get(FIRST_BACKUP))) as string | undefined) ?? null,
  set: async (json: string) => void (await run("readwrite", (s) => s.put(json, FIRST_BACKUP))),
  remove: async () => void (await run("readwrite", (s) => s.delete(FIRST_BACKUP))),
};
