import { describe, expect, it } from "vitest";
import { airedSeasons, nextAired } from "../../shared/episodes";

describe("broadcast schedule", () => {
  const seasons = [
    { season_number: 0, episode_count: 5, air_date: "2021-01-01" },
    { season_number: 1, episode_count: 8, air_date: "2022-01-01" },
    { season_number: 2, episode_count: 0, air_date: null },
    { season_number: 3, episode_count: 6, air_date: "2024-02-14" },
  ];
  it("excludes specials, empty seasons and future premieres", () => {
    expect(airedSeasons({ seasons }, "2024-02-13")).toEqual([{ season: 1, count: 8 }]);
  });

  it("stops at the broadcast boundary when there is no announced next episode", () => {
    const schedule = { seasons, last_episode_to_air: { season_number: 3, episode_number: 2 } };
    expect(nextAired(schedule, { season: 1, episode: 8 })).toEqual({ season: 3, episode: 1 });
    expect(nextAired(schedule, { season: 3, episode: 2 })).toBeNull();
  });

  it("uses next episode metadata when last episode is unavailable", () => {
    const schedule = { seasons, next_episode_to_air: { season_number: 3, episode_number: 1 } };
    expect(nextAired(schedule, { season: 1, episode: 8 })).toBeNull();
  });
});
