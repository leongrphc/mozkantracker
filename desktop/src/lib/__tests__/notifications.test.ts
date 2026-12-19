import { describe, expect, it } from "vitest";
import { episodeTag, notificationId, planEpisodeNotifications, type NextEpisode } from "../notifications";

const ep = (showId: number, airDate: string, episode = 1): NextEpisode => ({
  showId,
  title: `Dizi ${showId}`,
  season: 1,
  episode,
  name: `Bölüm ${episode}`,
  airDate,
});

describe("episode notification plan", () => {
  // 19 Aralık 2026, 10.00 İstanbul
  const now = new Date("2026-12-19T10:00:00+03:00");

  it("schedules episode days at 19:00 Istanbul within two weeks, soonest first", () => {
    const plan = planEpisodeNotifications(
      [ep(1, "2026-12-25"), ep(2, "2026-12-19"), ep(3, "2027-01-10"), ep(4, "2026-12-18"), ep(5, "tarih yok")],
      now,
    );
    expect(plan.map((n) => n.tag)).toEqual(["2:s1e1", "1:s1e1"]);
    expect(plan[0]!.at.toISOString()).toBe("2026-12-19T16:00:00.000Z");
    expect(plan[0]!.body).toBe("S1E1 · Bölüm 1 bugün yayında");
  });

  it("leaves an episode whose time already passed to the on-open check", () => {
    const evening = new Date("2026-12-19T20:00:00+03:00");
    expect(planEpisodeNotifications([ep(2, "2026-12-19")], evening)).toEqual([]);
  });

  it("caps the plan below iOS's 64 pending notifications", () => {
    const many = Array.from({ length: 80 }, (_, i) => ep(i + 1, "2026-12-20", i + 1));
    expect(planEpisodeNotifications(many, now)).toHaveLength(60);
  });

  it("gives each episode a stable positive 31-bit id", () => {
    const tag = episodeTag(ep(7, "2026-12-20", 3));
    expect(tag).toBe("7:s1e3");
    expect(notificationId(tag)).toBe(notificationId("7:s1e3"));
    expect(notificationId(tag)).not.toBe(notificationId("7:s1e4"));
    expect(notificationId(tag)).toBeGreaterThan(0);
    expect(notificationId(tag)).toBeLessThanOrEqual(0x7fffffff);
  });
});
