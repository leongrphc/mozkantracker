import { describe, expect, it } from "vitest";
import { compareSemver } from "./semver.mjs";

describe("compareSemver", () => {
  it("orders releases and prereleases like SemVer", () => {
    const sorted = ["0.4.0", "0.3.1", "0.4.0-beta.10", "0.4.0-beta.2", "0.4.0-alpha", "v0.3.0"].sort(compareSemver);
    expect(sorted).toEqual(["v0.3.0", "0.3.1", "0.4.0-alpha", "0.4.0-beta.2", "0.4.0-beta.10", "0.4.0"]);
    expect(compareSemver("1.0.0", "1.0")).toBe(0);
    // release.yml'in kullandığı biçim: sayısal ek.
    expect(["0.7.0", "0.7.0-10", "0.6.3", "0.7.0-2"].sort(compareSemver)).toEqual(["0.6.3", "0.7.0-2", "0.7.0-10", "0.7.0"]);
  });
});
