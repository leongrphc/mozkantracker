import { NextResponse, type NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

function clean(value: unknown) {
  return typeof value === "string" ? value.slice(0, 120) : "";
}

export async function POST(req: NextRequest) {
  const limit = await rateLimit(req, "player-event", 120, 60_000);
  if (!limit.ok) {
    return new NextResponse(null, {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfter) },
    });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new NextResponse(null, { status: 400 });
  }

  const { source, event, detail } = (body ?? {}) as Record<string, unknown>;
  if (!clean(source) || !clean(event)) {
    return new NextResponse(null, { status: 400 });
  }

  console.warn(
    JSON.stringify({
      kind: "player-event",
      source: clean(source),
      event: clean(event),
      detail: clean(detail),
      at: new Date().toISOString(),
    }),
  );

  return new NextResponse(null, { status: 204 });
}
