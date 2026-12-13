import type { Filters } from "../../shared/discovery";
export { languages, parse, discoverOptions, type Filters, type SearchParams } from "../../shared/discovery";

export function href(f: Filters, patch: Partial<Filters>) {
  const next = { ...f, sayfa: 1, ...patch };
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(next)) {
    if (value !== undefined && value !== "popular" && !(name === "sayfa" && value === 1)) {
      q.set(name, String(value));
    }
  }
  return `/kesfet?${q}`;
}
