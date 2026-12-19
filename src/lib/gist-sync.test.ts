import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GIST_FILENAME,
  loadGistToken,
  parseGistId,
  pullFromGist,
  pushToGist,
  saveGistToken,
} from "./gist-sync";

const ID = "0123456789abcdef0123456789abcdef";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe("gist sync", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts an id or any gist URL", () => {
    expect(parseGistId(` ${ID} `)).toBe(ID);
    expect(parseGistId(`https://gist.github.com/someone/${ID}`)).toBe(ID);
    expect(parseGistId(`https://gist.github.com/someone/${ID.toUpperCase()}/revisions`)).toBe(ID);
    expect(parseGistId("../../user")).toBe("");
    expect(parseGistId("https://example.com/")).toBe("");
  });

  it("creates a secret gist, then updates the same one", async () => {
    const fetchMock = vi.fn(async () => json({ id: ID }));
    const first = await pushToGist(" ghp_x ", "", '{"list":{}}', fetchMock);
    expect(first.gistId).toBe(ID);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/gists");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer ghp_x");
    const body = JSON.parse(String(init.body));
    expect(body.public).toBe(false);
    expect(body.files[GIST_FILENAME].content).toBe('{"list":{}}');

    await pushToGist("ghp_x", ID, "{}", fetchMock);
    const [url2, init2] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(url2).toBe(`https://api.github.com/gists/${ID}`);
    expect(init2.method).toBe("PATCH");
  });

  it("needs a token to upload and explains GitHub errors", async () => {
    await expect(pushToGist("", ID, "{}", vi.fn())).rejects.toThrow("token gerekli");
    await expect(pushToGist("t", "nope", "{}", vi.fn())).rejects.toThrow("geçersiz");
    await expect(pushToGist("t", ID, "{}", async () => json({}, 401))).rejects.toThrow("token geçersiz");
    await expect(pullFromGist("", ID, async () => json({}, 404))).rejects.toThrow("bulunamadı");
  });

  it("reads without a token and follows truncated files", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.startsWith("https://gist.githubusercontent.com")
        ? new Response("FULL")
        : json({ files: { [GIST_FILENAME]: { content: "PART", truncated: true, raw_url: "https://gist.githubusercontent.com/raw/x" } } }),
    );
    expect(await pullFromGist("", ID, fetchMock as unknown as typeof fetch)).toBe("FULL");
    const init = fetchMock.mock.calls[0][1 as never] as unknown as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();

    const other = async () => json({ files: { "other.json": { content: "X" } } });
    expect(await pullFromGist("t", ID, other)).toBe("X");
  });

  it("keeps the token for this tab only unless asked to remember", () => {
    vi.stubGlobal("window", { localStorage: memory(), sessionStorage: memory() });
    saveGistToken("ghp_tab", false);
    expect(window.localStorage.getItem("mozkantracker.gist_token")).toBeNull();
    expect(loadGistToken()).toBe("ghp_tab");
    saveGistToken("ghp_keep", true);
    expect(window.sessionStorage.getItem("mozkantracker.gist_token")).toBeNull();
    expect(loadGistToken()).toBe("ghp_keep");
    saveGistToken("", true);
    expect(loadGistToken()).toBe("");
  });
});
