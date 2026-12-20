import type { TmdbCard } from "./tmdb";

/**
 * Fragman önizlemesindeki "Oynat" düğmesi her kartta var, ama oynatıcıyı App
 * açar. Kartlara tek tek geri çağırma taşımamak için App kendi oynatma işini
 * buraya kaydeder.
 */
let handler: ((card: TmdbCard) => void) | null = null;

export function setPreviewPlayHandler(fn: ((card: TmdbCard) => void) | null) {
  handler = fn;
}

export function playFromPreview(card: TmdbCard) {
  handler?.(card);
}
