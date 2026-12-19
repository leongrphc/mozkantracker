import { useCallback, useReducer } from "react";
import type { TmdbMediaType } from "./tmdb";

/** Açılan yapım ayrıntıları yığını: geri tuşu bir öncekine döner. */
export type HistoryEntry = { type: TmdbMediaType; id: number };

export type HistoryAction =
  | { kind: "open"; entry: HistoryEntry }
  | { kind: "back" }
  | { kind: "clear" };

/** En fazla bu kadar sayfa geriye gidilebilir; daha eskisi düşer. */
export const MAX_HISTORY = 50;

export function historyReducer(stack: HistoryEntry[], action: HistoryAction): HistoryEntry[] {
  switch (action.kind) {
    case "open": {
      const top = stack[stack.length - 1];
      // Aynı yapıma ikinci kez tıklamak yığını büyütmez.
      if (top && top.type === action.entry.type && top.id === action.entry.id) return stack;
      return [...stack, action.entry].slice(-MAX_HISTORY);
    }
    case "back":
      return stack.length ? stack.slice(0, -1) : stack;
    case "clear":
      return stack.length ? [] : stack;
  }
}

export function useDetailHistory() {
  const [stack, dispatch] = useReducer(historyReducer, []);
  const open = useCallback(
    (entry: HistoryEntry) => dispatch({ kind: "open", entry: { type: entry.type, id: entry.id } }),
    [],
  );
  const back = useCallback(() => dispatch({ kind: "back" }), []);
  const clear = useCallback(() => dispatch({ kind: "clear" }), []);
  return {
    /** Ekranda açık olan yapım (yoksa liste/sekme görünür). */
    selected: stack[stack.length - 1] ?? null,
    depth: stack.length,
    open,
    back,
    clear,
  };
}
