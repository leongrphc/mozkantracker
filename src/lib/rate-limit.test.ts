import { describe, expect, it } from "vitest";
import { clientIp, memoryRateLimit, rateLimit } from "./rate-limit";

function req(headers: Record<string, string>) {
  return new Request("https://watch.mozkan.com.tr/api/tmdb", { headers });
}

describe("clientIp", () => {
  it("trusts only cf-connecting-ip on Cloudflare", () => {
    const spoofed = req({
      "x-forwarded-for": "1.1.1.1, 203.0.113.9",
      "x-real-ip": "2.2.2.2",
      "cf-connecting-ip": "203.0.113.9",
    });
    expect(clientIp(spoofed, "cloudflare")).toBe("203.0.113.9");
    // Başlık yoksa istemcinin yazdığı değerlere düşülmez.
    expect(clientIp(req({ "x-forwarded-for": "1.1.1.1" }), "cloudflare")).toBe("unknown");
  });

  it("uses x-real-ip elsewhere and x-forwarded-for only as a last resort", () => {
    expect(clientIp(req({ "x-real-ip": "2.2.2.2", "x-forwarded-for": "1.1.1.1" }), "other")).toBe("2.2.2.2");
    expect(clientIp(req({ "x-forwarded-for": " 1.1.1.1 , 10.0.0.1" }), "other")).toBe("1.1.1.1");
    expect(clientIp(req({}), "other")).toBe("unknown");
  });
});

describe("rate limits", () => {
  it("counts per id inside a fixed window", () => {
    const now = 1_000_000;
    expect(memoryRateLimit("t:a", 2, 60_000, now).ok).toBe(true);
    expect(memoryRateLimit("t:a", 2, 60_000, now).remaining).toBe(0);
    const third = memoryRateLimit("t:a", 2, 60_000, now + 1000);
    expect(third.ok).toBe(false);
    expect(third.retryAfter).toBe(59);
    expect(memoryRateLimit("t:b", 2, 60_000, now).ok).toBe(true);
    expect(memoryRateLimit("t:a", 2, 60_000, now + 60_000).ok).toBe(true);
  });

  it("falls back to the in-memory counter outside Workers", async () => {
    const r = req({ "x-real-ip": "198.51.100.7" });
    expect((await rateLimit(r, "suggest", 1, 60_000)).ok).toBe(true);
    expect((await rateLimit(r, "suggest", 1, 60_000)).ok).toBe(false);
  });
});
