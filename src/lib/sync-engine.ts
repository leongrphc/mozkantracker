import { runSync as runSharedSync } from "../../shared/sync-engine";
import { REV_HEADER, USER_HEADER } from "../../shared/sync-protocol";
import type { SyncStore } from "../../shared/sync-store";
import { parseSynced, type SyncedState } from "./tracker";

export { SyncError, type SyncErrorCode } from "../../shared/sync-engine";

interface WebSyncDeps {
  userId: string;
  store: SyncStore;
  readLocal(): string | null;
  writeLocal(state: SyncedState): boolean;
  fetchImpl?: typeof fetch;
}

/** Tarayıcılar sayfa kapanırken süren isteklerde en çok 64 KB gövdeye izin verir. */
const KEEPALIVE_BYTES = 60_000;

export function runSync({ userId, fetchImpl = fetch, ...local }: WebSyncDeps, options: { pull: boolean }) {
  return runSharedSync({
    ...local,
    storeKey: userId,
    parse: parseSynced,
    async send(rev, body) {
      const res = await fetchImpl("/api/sync", {
        method: body === undefined ? "GET" : "PUT",
        cache: "no-store",
        headers: {
          [USER_HEADER]: userId,
          [REV_HEADER]: String(rev),
          ...(body !== undefined && { "Content-Type": "application/json" }),
        },
        ...(body !== undefined && { body, keepalive: new Blob([body]).size < KEEPALIVE_BYTES }),
      });
      return { status: res.status, rev: res.headers.get(REV_HEADER), text: () => res.text() };
    },
  }, options);
}
