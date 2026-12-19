// SemVer karşılaştırma (release.yml beta kanalı için): 0.4.0 > 0.4.0-beta.2 > 0.4.0-beta.1.

function parse(v) {
  const [core, pre] = String(v).trim().replace(/^v/i, "").split("-", 2);
  const nums = core.split(".").map((n) => Number.parseInt(n, 10) || 0);
  while (nums.length < 3) nums.push(0);
  return { nums, pre: pre ? pre.split(".") : [] };
}

/** a > b ise pozitif, eşitse 0, küçükse negatif. */
export function compareSemver(a, b) {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    if (x.nums[i] !== y.nums[i]) return x.nums[i] - y.nums[i];
  }
  // Ön sürüm etiketi olmayan, olanından büyüktür.
  if (!x.pre.length || !y.pre.length) return (x.pre.length ? -1 : 0) - (y.pre.length ? -1 : 0);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    const pn = /^\d+$/.test(p);
    const qn = /^\d+$/.test(q);
    if (pn && qn && Number(p) !== Number(q)) return Number(p) - Number(q);
    if (pn !== qn) return pn ? -1 : 1;
    if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

// node scripts/semver.mjs gt A B → A > B ise 0 ile çıkar.
if (process.argv[1]?.endsWith("semver.mjs") && process.argv[2] === "gt") {
  process.exit(compareSemver(process.argv[3], process.argv[4]) > 0 ? 0 : 1);
}
