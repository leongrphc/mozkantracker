import type { Metadata } from "next";
import { getTrending, hasTmdbCredentials, img } from "@/lib/tmdb";
import { AccountPanel } from "./account-panel";

export const metadata: Metadata = { title: "Hesap" };
export const revalidate = 3600;

/** Giriş ekranındaki afiş duvarı; alınamazsa sayfa duvarsız açılır. */
async function trendingPosters() {
  if (!hasTmdbCredentials()) return [];
  try {
    const items = await getTrending("week");
    return items.flatMap((item) => img(item.poster_path, "w342") ?? []).slice(0, 18);
  } catch {
    return [];
  }
}

export default async function AccountPage() {
  return <AccountPanel posters={await trendingPosters()} />;
}
