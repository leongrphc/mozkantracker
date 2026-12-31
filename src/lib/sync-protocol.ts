/** Tarayıcı ile /api/sync arasında ortak sabitler. */
export const REV_HEADER = "x-sync-rev";
export const USER_HEADER = "x-sync-user";
/** D1'de bir satır en çok 2 MB; yarısında dur. */
export const MAX_SYNC_BYTES = 1_000_000;
