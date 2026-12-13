import { useEffect, useState } from "react";
import type { Schedule } from "../../../shared/episodes";
import { tmdbSchedule } from "./tmdb";

export function useSchedules(ids: number[]) {
  const key = [...new Set(ids)].sort((a, b) => a - b).join(",");
  const [schedules, setSchedules] = useState<Record<number, Schedule>>({});
  useEffect(() => {
    if (!key) return;
    let active = true;
    const ids = key.split(",").map(Number);
    void Promise.allSettled(ids.map(tmdbSchedule)).then((results) => {
      if (!active) return;
      const loaded: Record<number, Schedule> = {};
      results.forEach((result, i) => {
        if (result.status === "fulfilled" && Array.isArray(result.value.seasons)) {
          loaded[ids[i]] = result.value;
        }
      });
      setSchedules(loaded);
    });
    return () => { active = false; };
  }, [key]);
  return schedules;
}
