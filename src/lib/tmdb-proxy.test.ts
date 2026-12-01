import { describe, expect, it } from "vitest";
import { isAllowedTmdbPath, sanitizeTmdbParams } from "./tmdb-proxy";

describe("tmdb-proxy allowlist", () => {
  it("accepts valid read-only TMDB endpoints", () => {
    expect(isAllowedTmdbPath("/trending/all/week")).toBe(true);
    expect(isAllowedTmdbPath("/search/multi")).toBe(true);
    expect(isAllowedTmdbPath("/discover/tv")).toBe(true);
    expect(isAllowedTmdbPath("/movie/550")).toBe(true);
    expect(isAllowedTmdbPath("/tv/1399/season/1")).toBe(true);
    expect(isAllowedTmdbPath("/person/287")).toBe(true);
  });

  it("rejects traversal, query injection, unknown paths and non-numeric IDs", () => {
    expect(isAllowedTmdbPath("trending/all/week")).toBe(false);
    expect(isAllowedTmdbPath("/movie/../account")).toBe(false);
    expect(isAllowedTmdbPath("/account")).toBe(false);
    expect(isAllowedTmdbPath("/authentication/token/new")).toBe(false);
    expect(isAllowedTmdbPath("/movie/550?api_key=leak")).toBe(false);
    expect(isAllowedTmdbPath("/movie/abc")).toBe(false);
    expect(isAllowedTmdbPath("/tv/1399/season/one")).toBe(false);
  });

  it("sanitizes query params and defaults language to tr-TR", () => {
    const raw = new URLSearchParams({
      path: "/search/multi",
      query: "  Inception  ",
      api_key: "should-be-dropped",
      evil: "ignored",
    });
    const clean = sanitizeTmdbParams(raw);
    expect(clean.get("query")).toBe("Inception");
    expect(clean.get("language")).toBe("tr-TR");
    expect(clean.has("api_key")).toBe(false);
    expect(clean.has("path")).toBe(false);
    expect(clean.has("evil")).toBe(false);
  });
});
