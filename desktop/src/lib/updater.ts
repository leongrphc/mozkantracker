import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { invoke } from "@tauri-apps/api/core";
import { Update, check } from "@tauri-apps/plugin-updater";
import { desktopApi, isIOS, isTauriRuntime, type ReleaseAsset } from "./tauri-api";

export const AUTO_UPDATE_KEY = "mozkantracker.desktop.auto_check_updates";

export interface UpdateProgress {
  phase: "downloading" | "installing";
  downloaded: number;
  total?: number;
  percent?: number;
}

export type UpdateCheckResult =
  | { kind: "up-to-date"; currentVersion: string }
  | {
      kind: "tauri-update";
      currentVersion: string;
      version: string;
      notes: string;
      date?: string;
      install: (onProgress: (p: UpdateProgress) => void) => Promise<void>;
    }
  | {
      kind: "manual-release";
      currentVersion: string;
      version: string;
      notes: string;
      pageUrl: string;
      downloadUrl?: string;
    };

export function getAutoCheckUpdates(): boolean {
  try {
    return localStorage.getItem(AUTO_UPDATE_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setAutoCheckUpdates(enabled: boolean) {
  localStorage.setItem(AUTO_UPDATE_KEY, enabled ? "1" : "0");
}

export const UPDATE_CHANNEL_KEY = "mozkantracker.desktop.update_channel";
export type UpdateChannel = "stable" | "beta";

export function getUpdateChannel(): UpdateChannel {
  try {
    return localStorage.getItem(UPDATE_CHANNEL_KEY) === "beta" ? "beta" : "stable";
  } catch {
    return "stable";
  }
}

export function setUpdateChannel(channel: UpdateChannel) {
  localStorage.setItem(UPDATE_CHANNEL_KEY, channel);
}

/**
 * Beta kanalı: Rust tarafı ikinci bir latest.json'a bakar (update_channel.rs)
 * ve güncellemeyi eklentinin kendi kaynak tablosuna koyar; kurulum, imza
 * denetimi dahil kararlı kanalla aynıdır. Beta adresi henüz yoksa ya da
 * okunamazsa kararlı kanala düşülür: seçim güncellemeleri hiç kesmez.
 */
async function checkChannel(): Promise<Update | null> {
  if (getUpdateChannel() === "beta") {
    try {
      const meta = await invoke<ConstructorParameters<typeof Update>[0] | null>("check_beta_update");
      return meta ? new Update(meta) : null;
    } catch {
      // kararlı kanala düş
    }
  }
  return check();
}

export function compareVersions(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((n) => Number.parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** GitHub Releases API'sinden okunan alanlar. */
export interface GithubRelease {
  tag_name: string;
  body?: string | null;
  html_url: string;
  draft?: boolean;
  assets?: { name: string; browser_download_url: string; size: number }[];
}

export interface IosRelease {
  version: string;
  build: number;
  notes: string;
  pageUrl: string;
  ipaUrl?: string;
}

/** ios.yml'nin her iOS yayınında güncellediği AltStore / SideStore kaynağı. */
export const ALTSTORE_SOURCE_URL =
  "https://github.com/leongrphc/mozkantracker/releases/download/ios-source/altstore.json";

/** Kaynağı doğrudan ilgili uygulamada açan bağlantılar. */
export function sideloadSourceLinks(url = ALTSTORE_SOURCE_URL) {
  const encoded = encodeURIComponent(url);
  return {
    sidestore: `sidestore://source?url=${encoded}`,
    altstore: `altstore://source?url=${encoded}`,
  };
}

const IOS_RELEASES_API = "https://api.github.com/repos/leongrphc/mozkantracker/releases?per_page=30";

/** iOS etiketleri `ios-v<sürüm>-<derleme>` biçimindedir: "ios-v0.6.3-12". */
export function parseIosTag(tag: string): { version: string; build: number } | null {
  const m = /^ios-v(\d+(?:\.\d+)*)-(\d+)$/.exec(tag.trim());
  return m ? { version: m[1]!, build: Number(m[2]) } : null;
}

/**
 * En yeni iOS sürümünü bulur; kurulu sürümden (sürüm, sonra derleme numarası)
 * yeni değilse null döner. Masaüstü etiketleri (v0.6.3) hiç dikkate alınmaz.
 */
export function pickIosUpdate(
  releases: GithubRelease[],
  currentVersion: string,
  currentBuild: number,
): IosRelease | null {
  let best: IosRelease | null = null;
  for (const r of releases) {
    if (r.draft) continue;
    const tag = parseIosTag(r.tag_name);
    if (!tag) continue;
    const cmp = best ? compareVersions(tag.version, best.version) : 1;
    if (!best || cmp > 0 || (cmp === 0 && tag.build > best.build)) {
      const ipa = (r.assets ?? []).find((a) => a.name.toLowerCase().endsWith(".ipa"));
      best = {
        version: tag.version,
        build: tag.build,
        notes: r.body ?? "",
        pageUrl: r.html_url,
        ipaUrl: ipa?.browser_download_url,
      };
    }
  }
  if (!best) return null;
  const cmp = compareVersions(best.version, currentVersion);
  if (cmp < 0 || (cmp === 0 && best.build <= currentBuild)) return null;
  return best;
}

/** CI'nin IPA'ya gömdüğü derleme numarası (yerel derlemede 0). */
export function currentIosBuild(): number {
  const raw = Number.parseInt(String(import.meta.env.VITE_IOS_BUILD ?? ""), 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

async function checkIosUpdate(currentVersion: string): Promise<UpdateCheckResult> {
  const res = await fetch(IOS_RELEASES_API, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const releases = (await res.json()) as GithubRelease[];
  const rel = pickIosUpdate(Array.isArray(releases) ? releases : [], currentVersion, currentIosBuild());
  if (!rel) return { kind: "up-to-date", currentVersion };
  return {
    kind: "manual-release",
    currentVersion,
    version: `${rel.version} (${rel.build})`,
    notes: rel.notes,
    pageUrl: rel.pageUrl,
    downloadUrl: rel.ipaUrl,
  };
}

export function pickWindowsInstallerUrl(assets: ReleaseAsset[]): string | undefined {
  const valid = assets.filter((a) => !a.name.toLowerCase().endsWith(".sig"));
  const exe = valid.find((a) => a.name.toLowerCase().endsWith(".exe"));
  if (exe) return exe.url;
  const msi = valid.find((a) => a.name.toLowerCase().endsWith(".msi"));
  return msi?.url;
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const currentVersion = isTauriRuntime()
    ? await getVersion().catch(() => "0.1.0")
    : "0.1.0";

  // iPhone'da Tauri güncelleyicisi yok; masaüstü sürümleri (v*) de iOS'a uymaz.
  if (isIOS()) return checkIosUpdate(currentVersion);

  if (isTauriRuntime()) {
    try {
      const update = await checkChannel();
      if (update) {
        return {
          kind: "tauri-update",
          currentVersion,
          version: update.version,
          notes: update.body ?? "",
          date: update.date,
          install: async (onProgress) => {
            let downloaded = 0;
            let total: number | undefined;
            await update.downloadAndInstall((evt) => {
              if (evt.event === "Started") {
                total = evt.data.contentLength;
                onProgress({
                  phase: "downloading",
                  downloaded: 0,
                  total,
                  percent: total ? 0 : undefined,
                });
              } else if (evt.event === "Progress") {
                downloaded += evt.data.chunkLength;
                onProgress({
                  phase: "downloading",
                  downloaded,
                  total,
                  percent: total ? Math.min(100, Math.round((downloaded / total) * 100)) : undefined,
                });
              } else if (evt.event === "Finished") {
                onProgress({
                  phase: "installing",
                  downloaded,
                  total,
                  percent: 100,
                });
              }
            });
            await relaunch();
          },
        };
      }
      return { kind: "up-to-date", currentVersion };
    } catch {
      // latest.json yoksa veya imzasız sürüm yayınlandıysa GitHub Releases API'ye düş
    }
  }

  const rel = await desktopApi.latestRelease();
  if (compareVersions(rel.version, currentVersion) > 0) {
    return {
      kind: "manual-release",
      currentVersion,
      version: rel.version,
      notes: rel.notes,
      pageUrl: rel.pageUrl,
      downloadUrl: pickWindowsInstallerUrl(rel.assets),
    };
  }
  return { kind: "up-to-date", currentVersion };
}
