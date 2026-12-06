export interface GitHubReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface ClassifiedAssets {
  windows?: GitHubReleaseAsset;
  macArm?: GitHubReleaseAsset;
  macIntel?: GitHubReleaseAsset;
  mac?: GitHubReleaseAsset;
  linuxAppImage?: GitHubReleaseAsset;
  linuxDeb?: GitHubReleaseAsset;
}

export interface DesktopRelease {
  version: string;
  notes: string;
  pageUrl: string;
  publishedAt?: string;
  assets: ClassifiedAssets;
}

const REPO_RELEASES_PAGE = "https://github.com/leongrphc/mozkantracker/releases";
const REPO_LATEST_API = "https://api.github.com/repos/leongrphc/mozkantracker/releases/latest";

export function classifyReleaseAssets(assets: GitHubReleaseAsset[]): ClassifiedAssets {
  const out: ClassifiedAssets = {};
  const valid = assets.filter(
    (a) => !a.name.endsWith(".sig") && a.name.toLowerCase() !== "latest.json",
  );

  for (const a of valid) {
    const n = a.name.toLowerCase();
    if (n.endsWith(".exe")) {
      out.windows = out.windows ?? a;
    } else if (n.endsWith(".msi") && !out.windows) {
      out.windows = a;
    } else if (n.endsWith(".dmg")) {
      if (n.includes("aarch64") || n.includes("arm64")) {
        out.macArm = a;
      } else if (n.includes("x64") || n.includes("x86_64") || n.includes("intel")) {
        out.macIntel = a;
      }
      out.mac = out.mac ?? a;
    } else if (n.endsWith(".appimage")) {
      out.linuxAppImage = out.linuxAppImage ?? a;
    } else if (n.endsWith(".deb")) {
      out.linuxDeb = out.linuxDeb ?? a;
    }
  }

  out.mac = out.macArm ?? out.macIntel ?? out.mac;
  return out;
}

export async function fetchLatestRelease(): Promise<DesktopRelease> {
  try {
    const res = await fetch(REPO_LATEST_API, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "mozkantracker-web",
      },
      next: { revalidate: 600 },
    });
    if (!res.ok) {
      return {
        version: "0.4.0",
        notes: "",
        pageUrl: REPO_RELEASES_PAGE,
        assets: {},
      };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      body?: string;
      html_url?: string;
      published_at?: string;
      assets?: { name?: string; browser_download_url?: string; size?: number }[];
    };

    const rawAssets: GitHubReleaseAsset[] = (data.assets ?? [])
      .filter((a) => Boolean(a.name && a.browser_download_url))
      .map((a) => ({
        name: a.name!,
        url: a.browser_download_url!,
        size: a.size ?? 0,
      }));

    return {
      version: (data.tag_name ?? "v0.4.0").replace(/^v/, ""),
      notes: data.body ?? "",
      pageUrl: data.html_url ?? REPO_RELEASES_PAGE,
      publishedAt: data.published_at,
      assets: classifyReleaseAssets(rawAssets),
    };
  } catch {
    return {
      version: "0.4.0",
      notes: "",
      pageUrl: REPO_RELEASES_PAGE,
      assets: {},
    };
  }
}
