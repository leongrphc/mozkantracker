import { describe, expect, it } from "vitest";
import { airedWithinDays, freshEpisode, recentEpisode } from "../../shared/episodes";

const today = "2026-12-20";

describe("new this week", () => {
  it("counts today and the six days before it", () => {
    expect(airedWithinDays("2026-12-20", 7, today)).toBe(true);
    expect(airedWithinDays("2026-12-14", 7, today)).toBe(true);
    expect(airedWithinDays("2026-12-13", 7, today)).toBe(false);
    expect(airedWithinDays("2026-12-21", 7, today)).toBe(false);
    expect(airedWithinDays(null, 7, today)).toBe(false);
    expect(airedWithinDays("yakında", 7, today)).toBe(false);
  });

  it("takes the last aired episode only when it is recent", () => {
    const last = { season_number: 2, episode_number: 5, air_date: "2026-12-18" };
    expect(recentEpisode({ seasons: [], last_episode_to_air: last }, 7, today)).toEqual({
      season: 2,
      episode: 5,
      date: "2026-12-18",
    });
    expect(recentEpisode({ seasons: [], last_episode_to_air: { ...last, air_date: "2026-11-01" } }, 7, today)).toBeNull();
    expect(recentEpisode({ seasons: [], last_episode_to_air: { ...last, season_number: 0 } }, 7, today)).toBeNull();
    expect(recentEpisode({ seasons: [] }, 7, today)).toBeNull();
  });

  it("puts caught-up and finished shows in the row, not those with a backlog", () => {
    const recent = { season: 2, episode: 5, date: "2026-12-18" };
    const next = { season: 2, episode: 5 };
    expect(freshEpisode("watching", recent, ["s2e4"], next)).toEqual(recent);
    expect(freshEpisode("watching", recent, [], { season: 1, episode: 3 })).toBeNull();
    expect(freshEpisode("done", recent, [], { season: 1, episode: 3 })).toEqual(recent);
    expect(freshEpisode("done", recent, ["s2e5"], null)).toBeNull();
    expect(freshEpisode("watching", null, [], next)).toBeNull();
  });
});
