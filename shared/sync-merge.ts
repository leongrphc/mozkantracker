import { mergeItem, type CustomList, type PlaybackProgress, type Review } from "./backup";
import type { WatchEvent } from "./watch-events";

// Üç yönlü birleştirme: `base` bu cihazın son eşitlediği kopyadır. Base'de olup
// bir tarafta olmayan kayıt silinmiştir; base yoksa (ilk eşitleme) hiçbir şey
// silinmez, iki taraf birleşir. Aynı kayıt bir yanda silinip öbür yanda
// değiştiyse değişiklik kazanır.

interface SyncItem extends Review {
  addedAt: number;
  updatedAt: number;
}

export interface SyncState<T extends SyncItem = SyncItem> {
  list: Record<string, T>;
  watched: Record<string, string[]>;
  watchEvents: WatchEvent[];
  progress: Record<string, PlaybackProgress>;
  customLists: CustomList[];
}

/** Anahtar sırasını ve `undefined` alanları önemsemeyen karşılaştırma. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameData(v, b[i]));
  }
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((key) => sameData(x[key], y[key]));
}

type Rec<T> = Record<string, T>;

function mergeRecord<T>(
  base: Rec<T>, local: Rec<T>, remote: Rec<T>,
  resolve: (base: T | undefined, local: T, remote: T) => T,
): Rec<T> {
  const out: Rec<T> = {};
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const b = base[key];
    const l = local[key];
    const r = remote[key];
    let value: T | undefined;
    if (sameData(l, r) || sameData(r, b)) value = l;
    else if (sameData(l, b)) value = r;
    else value = l === undefined ? r : r === undefined ? l : resolve(b, l, r);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

function mergeSet(base: string[] = [], local: string[], remote: string[]) {
  const b = new Set(base);
  const l = new Set(local);
  const r = new Set(remote);
  return [...new Set([...local, ...remote])].filter((v) => (l.has(v) && r.has(v)) || !b.has(v));
}

const newer = <T extends { updatedAt: number }>(_: T | undefined, l: T, r: T) =>
  r.updatedAt > l.updatedAt ? r : l;

/** İki cihaz aynı yapımın farklı alanlarını değiştirdiyse ikisi de kalır. */
function mergeFields<T extends SyncItem>(base: T | undefined, local: T, remote: T): T {
  if (!base) return mergeItem(local, remote);
  const remoteWins = remote.updatedAt > local.updatedAt;
  const fields = mergeRecord<unknown>(
    base as unknown as Rec<unknown>, local as unknown as Rec<unknown>, remote as unknown as Rec<unknown>,
    (_, l, r) => (remoteWins ? r : l),
  );
  return { ...fields, updatedAt: Math.max(local.updatedAt, remote.updatedAt) } as unknown as T;
}

function mergeCustomList(base: CustomList | undefined, local: CustomList, remote: CustomList): CustomList {
  return {
    ...local,
    name: base && local.name === base.name ? remote.name : local.name,
    items: mergeSet(base?.items, local.items, remote.items),
  };
}

const byId = <T extends { id: string }>(items: T[] = []): Rec<T> =>
  Object.fromEntries(items.map((item) => [item.id, item]));

export function mergeSync<T extends SyncItem>(
  base: SyncState<T> | null, local: SyncState<T>, remote: SyncState<T>,
): SyncState<T> {
  const watched = mergeRecord(base?.watched ?? {}, local.watched, remote.watched, mergeSet);
  const watchEvents = Object.values(
    mergeRecord(byId(base?.watchEvents), byId(local.watchEvents), byId(remote.watchEvents), newer),
  );
  const customLists = Object.values(
    mergeRecord(byId(base?.customLists), byId(local.customLists), byId(remote.customLists), mergeCustomList),
  );
  const list = mergeRecord(base?.list ?? {}, local.list, remote.list, mergeFields);

  // Bir cihaz yapımı silerken öbürü onu bir listeye eklediyse yapım geri gelir;
  // yoksa liste, kartı olmayan bir kayda işaret ederdi.
  const referenced = [...customLists.flatMap((group) => group.items), ...watchEvents.map((event) => event.itemKey)];
  for (const key of referenced) {
    const item = list[key] ?? local.list[key] ?? remote.list[key];
    if (item) list[key] = item;
  }

  return {
    list, watched, watchEvents, customLists,
    progress: mergeRecord(base?.progress ?? {}, local.progress, remote.progress, newer),
  };
}
