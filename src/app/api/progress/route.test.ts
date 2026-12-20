import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { getTvSchedule } from "@/lib/tmdb";
import { GET } from "./route";

vi.mock("@/lib/tmdb", () => ({
  getTvSchedule: vi.fn(),
  hasTmdbCredentials: () => true,
}));

function request(keys: string[]) {
  return new NextRequest("http://localhost/api/progress?keys=" + keys.join(","));
}

it("rejects oversized batches instead of truncating them", async () => {
  const res = await GET(request(Array.from({ length: 61 }, (_, i) => `tv:${i + 1}`)));
  expect(res.status).toBe(400);
  expect(getTvSchedule).not.toHaveBeenCalled();
});

it("keeps successful results without caching a partial failure", async () => {
  vi.mocked(getTvSchedule)
    .mockResolvedValueOnce({ seasons: [], status: "Ended", next_episode_to_air: null, last_episode_to_air: null })
    .mockRejectedValueOnce(new Error("timeout"));
  const res = await GET(request(["tv:1", "tv:1", "tv:2"]));
  expect(getTvSchedule).toHaveBeenCalledTimes(2);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  expect(await res.json()).toEqual([{ key: "tv:1", aired: [], next: null, recent: null, status: "ended" }]);
});
