import { beforeEach, describe, expect, it } from "vitest";
import {
  getTitleLang,
  getTranslations,
  getUiLang,
  setTitleLang,
  setUiLang,
} from "../i18n";

function makeMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k) => store.get(k) ?? null,
    key: (i) => Array.from(store.keys())[i] ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      store.set(k, v);
    },
  };
}

describe("i18n & title language", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: makeMemoryStorage(),
      configurable: true,
    });
  });

  it("defaults to Turkish UI and Turkish titles", () => {
    expect(getUiLang()).toBe("tr");
    expect(getTitleLang()).toBe("tr");
    expect(getTranslations().navHome).toBe("Ana Sayfa");
  });

  it("switches UI and title languages cleanly", () => {
    setUiLang("en");
    setTitleLang("original");
    expect(getUiLang()).toBe("en");
    expect(getTitleLang()).toBe("original");
    expect(getTranslations().navHome).toBe("Home");
  });
});
