import { mergeSync, sameData } from "../../shared/sync-merge";
import { MAX_SYNC_BYTES, REV_HEADER, USER_HEADER } from "./sync-protocol";
import type { SyncStore } from "./sync-store";
import { parseSynced, type SyncedState } from "./tracker";

export type SyncErrorCode = "signed_out" | "too_large" | "rate_limited" | "unreadable" | "storage" | "network";

export class SyncError extends Error {
  constructor(readonly code: SyncErrorCode) {
    super(code);
  }
}

export interface SyncDeps {
  userId: string;
  store: SyncStore;
  /** Yerel listenin yedek biçimindeki metni; depo boş ya da bozuksa null. */
  readLocal(): string | null;
  writeLocal(state: SyncedState): boolean;
  fetchImpl?: typeof fetch;
}

const EMPTY: SyncedState = { list: {}, watched: {}, watchEvents: [], progress: {}, customLists: [] };
/** Tarayıcılar sayfa kapanırken süren isteklerde en çok 64 KB gövdeye izin verir. */
const KEEPALIVE_BYTES = 60_000;
const MAX_ATTEMPTS = 4;

const serialize = (state: SyncedState) => JSON.stringify({ ...state, version: 3 });

function read(json: string): SyncedState {
  try {
    return parseSynced(json);
  } catch {
    // Okunamayan veriyle birleştirme yapma: ne buluttakini ne yereldekini ez.
    throw new SyncError("unreadable");
  }
}

/**
 * Yerel listeyi hesapla eşitler. `pull: false` iken önce sunucuya sormaz;
 * yerelde değişiklik yoksa hiç istek atmaz.
 */
export async function runSync(deps: SyncDeps, { pull }: { pull: boolean }): Promise<void> {
  const { userId, store } = deps;

  async function request(rev: number, body?: string) {
    let res: Response;
    try {
      res = await (deps.fetchImpl ?? fetch)("/api/sync", {
        method: body === undefined ? "GET" : "PUT",
        cache: "no-store",
        headers: {
          [USER_HEADER]: userId,
          [REV_HEADER]: String(rev),
          ...(body !== undefined && { "Content-Type": "application/json" }),
        },
        ...(body !== undefined && { body, keepalive: new Blob([body]).size < KEEPALIVE_BYTES }),
      });
    } catch {
      throw new SyncError("network");
    }
    if (res.status === 401 || res.status === 403) throw new SyncError("signed_out");
    if (res.status === 413) throw new SyncError("too_large");
    if (res.status === 429) throw new SyncError("rate_limited");
    return res;
  }

  const record = await store.get(userId);
  let base = record ? read(record.base) : null;
  let remote = base;
  let rev = record?.rev ?? 0;
  let ask = pull || !record;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (ask) {
      const res = await request(rev);
      if (res.status === 404) {
        // Sunucuda kayıt yok: "hepsi silindi" değil, hiç yüklenmemiş demek.
        base = null;
        remote = null;
        rev = 0;
      } else if (res.status === 200) {
        remote = read(await res.text());
        rev = Number(res.headers.get(REV_HEADER));
      } else if (res.status !== 204) {
        throw new SyncError("network");
      }
    }

    // Buradan writeLocal'a kadar await yok: arada yapılan değişiklik ezilmez.
    const stored = deps.readLocal();
    const local = stored === null ? EMPTY : read(stored);
    // Yerel depo kaybolduysa bunu silme sayma, buluttakini geri getir.
    const merged = mergeSync(stored === null ? null : base, local, remote ?? EMPTY);
    if (!sameData(merged, local) && !deps.writeLocal(merged)) throw new SyncError("storage");

    const body = serialize(merged);
    if (remote && sameData(merged, remote)) {
      if (!record || record.rev !== rev || attempt > 0) await store.set(userId, { rev, base: body });
      return;
    }
    if (new Blob([body]).size > MAX_SYNC_BYTES) throw new SyncError("too_large");

    const res = await request(rev, body);
    if (res.ok) {
      const next = (await res.json()) as { rev: number };
      await store.set(userId, { rev: next.rev, base: body });
      return;
    }
    if (res.status !== 409) throw new SyncError("network");
    // Başka cihaz araya girdi. Yerel artık `merged`; ortak kopya hâlâ eski base,
    // ama buluttan alınanlar yerelde olduğundan sonraki turda çakışma çıkmaz.
    ask = true;
  }
  throw new SyncError("network");
}
