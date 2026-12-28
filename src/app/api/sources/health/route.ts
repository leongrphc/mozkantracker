import { NextResponse } from "next/server";
import { PLAYER_PROVIDERS } from "@/lib/player";
import { DIZIPAL_ORIGIN } from "@/lib/dizipal";

type Health = "up" | "down";

async function check(origin: string): Promise<Health> {
  try {
    const res = await fetch(origin, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(4000),
      headers: { "User-Agent": "mozkantracker/1.0" },
      cache: "no-store",
    });
    return res.status < 500 ? "up" : "down";
  } catch {
    return "down";
  }
}

export async function GET() {
  const entries = await Promise.all([
    ...PLAYER_PROVIDERS.map(
      async (provider) => [provider.id, await check(provider.origin)] as const,
    ),
    (async () => ["dizipal", await check(DIZIPAL_ORIGIN)] as const)(),
  ]);

  return NextResponse.json(
    {
      checkedAt: new Date().toISOString(),
      sources: Object.fromEntries(entries),
    },
    {
      headers: {
        "Cache-Control":
          "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      },
    },
  );
}
