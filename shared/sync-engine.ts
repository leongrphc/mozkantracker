import { mergeSync, sameData, type SyncState } from "./sync-merge";
import { MAX_SYNC_BYTES } from "./sync-protocol";
import type { SyncStore } from "./sync-store";

// Web sitesi ve uygulama aynı kuralla eşitler; depoya ve ağa erişim dışarıdan verilir.

export type SyncErrorCode = "signed_out" | "too_large" | "rate_limited" | "unreadable" | "storage" | "network";

export class SyncError extends Error {
  constructor(readonly code: SyncErrorCode) {
    super(code);
  }
}

export interface SyncReply {
  status: number;
  /** x-sync-rev başlığı; yoksa null. */
  rev: string | null;
  text(): Promise<string>;
}

type AnyState = SyncState;

export interface SyncDeps<T extends AnyState> {
  /** Son eşitlenen kopyanın depodaki anahtarı: hesap (uygulamada profil + hesap). */
  storeKey: string;
  store: SyncStore;
  parse(json: string): T;
  /** Yerel listenin yedek biçimindeki metni; depo boş ya da bozuksa null. */
  readLocal(): string | null;
  writeLocal(state: T): boolean;
  /** `body` yoksa çekme, varsa gönderme isteği. Ulaşılamazsa hata fırlatır. */
  send(rev: number, body?: string): Promise<SyncReply>;
}

const EMPTY: AnyState = { list: {}, watched: {}, watchEvents: [], progress: {}, customLists: [] };
const MAX_ATTEMPTS = 4;

const serialize = (state: AnyState) => JSON.stringify({ ...state, version: 3 });

/**
 * Yerel listeyi hesapla eşitler. `pull: false` iken önce sunucuya sormaz;
 * yerelde değişiklik yoksa hiç istek atmaz.
 */
export async function runSync<T extends AnyState>(deps: SyncDeps<T>, { pull }: { pull: boolean }): Promise<void> {
  const { storeKey, store } = deps;
  const empty = EMPTY as T;

  const read = (json: string): T => {
    try {
      return deps.parse(json);
    } catch {
      // Okunamayan veriyle birleştirme yapma: ne buluttakini ne yereldekini ez.
      throw new SyncError("unreadable");
    }
  };

  async function request(rev: number, body?: string) {
    let res: SyncReply;
    try {
      res = await deps.send(rev, body);
    } catch {
      throw new SyncError("network");
    }
    if (res.status === 401 || res.status === 403) throw new SyncError("signed_out");
    if (res.status === 413) throw new SyncError("too_large");
    if (res.status === 429) throw new SyncError("rate_limited");
    return res;
  }

  const record = await store.get(storeKey);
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
        rev = Number(res.rev);
      } else if (res.status !== 204) {
        throw new SyncError("network");
      }
    }

    // Buradan writeLocal'a kadar await yok: arada yapılan değişiklik ezilmez.
    const stored = deps.readLocal();
    const local = stored === null ? empty : read(stored);
    // Yerel depo kaybolduysa bunu silme sayma, buluttakini geri getir.
    const merged = mergeSync(stored === null ? null : base, local, remote ?? empty) as T;
    if (!sameData(merged, local) && !deps.writeLocal(merged)) throw new SyncError("storage");

    const body = serialize(merged);
    if (remote && sameData(merged, remote)) {
      if (!record || record.rev !== rev || attempt > 0) await store.set(storeKey, { rev, base: body });
      return;
    }
    if (new Blob([body]).size > MAX_SYNC_BYTES) throw new SyncError("too_large");

    const res = await request(rev, body);
    if (res.status === 200) {
      const next = JSON.parse(await res.text()) as { rev: number };
      await store.set(storeKey, { rev: next.rev, base: body });
      return;
    }
    if (res.status !== 409) throw new SyncError("network");
    // Başka cihaz araya girdi. Yerel artık `merged`; ortak kopya hâlâ eski base,
    // ama buluttan alınanlar yerelde olduğundan sonraki turda çakışma çıkmaz.
    ask = true;
  }
  throw new SyncError("network");
}
