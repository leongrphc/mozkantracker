import { describe, expect, it } from "vitest";
import { epKey, itemKey, migrate, normalize, parseEpKey } from "./tracker";

describe("tracker helpers", () => {
  it("builds item and episode keys", () => {
    expect(itemKey("tv", 5)).toBe("tv:5");
    expect(itemKey("movie", 5)).toBe("movie:5");
    expect(epKey(2, 3)).toBe("s2e3");
  });

  it("parses episode keys", () => {
    expect(parseEpKey("s10e4")).toEqual({ season: 10, episode: 4 });
    expect(parseEpKey("s1e1")).toEqual({ season: 1, episode: 1 });
    expect(parseEpKey("bad")).toBeNull();
  });

  it("migrates legacy watched keys", () => {
    expect(migrate({ "12": ["s1e1"] })).toEqual({ "tv:12": ["s1e1"] });
    expect(migrate({ "tv:12": ["s1e1"] })).toEqual({ "tv:12": ["s1e1"] });
  });

  it("normalizes a partial state", () => {
    expect(normalize({})).toEqual({ list: {}, watched: {} });
    expect(normalize({ watched: { "1": ["s1e1"] } })).toEqual({
      list: {},
      watched: { "tv:1": ["s1e1"] },
    });
  });
});
