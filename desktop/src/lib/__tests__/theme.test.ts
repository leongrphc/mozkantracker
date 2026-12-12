import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAppDesign,
  getAppTheme,
  getCardDensity,
  mediaGridClass,
  setAppDesign,
  setAppTheme,
  setCardDensity,
} from "../theme";

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

describe("theme", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", makeMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("defaults to cinema theme and relaxed density", () => {
    expect(getAppTheme()).toBe("cinema");
    expect(getCardDensity()).toBe("relaxed");
  });

  it("persists theme and card density and computes responsive grids", () => {
    setAppTheme("nord");
    setCardDensity("compact");
    expect(getAppTheme()).toBe("nord");
    expect(getCardDensity()).toBe("compact");
    expect(mediaGridClass("compact")).toContain("md:grid-cols-8");
    expect(mediaGridClass("relaxed")).toContain("md:grid-cols-6");
  });

  it("defaults to cinema design and pairs the default palette with each design", () => {
    expect(getAppDesign()).toBe("cinema");
    setAppDesign("classic");
    expect(getAppDesign()).toBe("classic");
    expect(getAppTheme()).toBe("gold");
    setAppDesign("cinema");
    expect(getAppTheme()).toBe("cinema");
  });

  it("keeps a custom palette when switching design", () => {
    setAppTheme("nord");
    setAppDesign("classic");
    expect(getAppTheme()).toBe("nord");
  });
});
