#!/usr/bin/env node
// AltStore / SideStore kaynağı (source JSON). ios.yml her iOS yayınından sonra
// GitHub Releases'taki ios-v<sürüm>-<derleme> sürümlerinden bu dosyayı üretir ve
// sabit "ios-source" sürümüne yükler. Kaynağı ekleyen telefon yeni derlemeleri
// görür; SideStore 7 günlük imzayı da kendisi yeniler.
//
// Kullanım:
//   node scripts/altstore-source.mjs releases.json info-plist.json > altstore.json
// releases.json: `gh api repos/OWNER/REPO/releases` çıktısı
// info-plist.json: son IPA'nın Info.plist'i (plutil -convert json)
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const IOS_TAG = /^ios-v(\d+(?:\.\d+)*)-(\d+)$/;
const REPO = "leongrphc/mozkantracker";

export const SOURCE_URL = `https://github.com/${REPO}/releases/download/ios-source/altstore.json`;

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Info.plist'teki gizlilik açıklamaları; AltStore bunları kaynaktakiyle karşılaştırır. */
export function privacyPermissions(infoPlist) {
  return Object.fromEntries(
    Object.entries(infoPlist ?? {}).filter(
      ([key, value]) => /^NS\w+UsageDescription$/.test(key) && typeof value === "string",
    ),
  );
}

export function buildSource(releases, infoPlist = {}, { maxVersions = 10 } = {}) {
  const versions = releases
    .filter((r) => !r.draft)
    .flatMap((r) => {
      const tag = IOS_TAG.exec(r.tag_name ?? "");
      const ipa = (r.assets ?? []).find((a) => a.name.toLowerCase().endsWith(".ipa"));
      if (!tag || !ipa) return [];
      return [
        {
          version: tag[1],
          buildVersion: tag[2],
          date: r.published_at ?? r.created_at,
          localizedDescription: (r.body ?? "").trim() || `Derleme ${tag[2]}`,
          downloadURL: ipa.browser_download_url,
          size: ipa.size,
          minOSVersion: infoPlist.MinimumOSVersion ?? "15.0",
        },
      ];
    })
    .sort(
      (a, b) =>
        compareVersions(b.version, a.version) || Number(b.buildVersion) - Number(a.buildVersion),
    )
    .slice(0, maxVersions);

  return {
    name: "mozkantracker",
    identifier: "com.mozkantracker.source",
    sourceURL: SOURCE_URL,
    website: `https://github.com/${REPO}`,
    apps: [
      {
        name: "mozkantracker",
        bundleIdentifier: infoPlist.CFBundleIdentifier ?? "com.mozkantracker.ios",
        developerName: "mozkan",
        subtitle: "Dizi ve film takibi",
        localizedDescription:
          "Dizi ve filmlerini takip et, yeni bölümleri takvimde gör, listelerini cihazlar arasında taşı.",
        iconURL: `https://raw.githubusercontent.com/${REPO}/master/desktop/src-tauri/icons/ios/AppIcon-512@2x.png`,
        tintColor: "#E50914",
        category: "entertainment",
        versions,
        appPermissions: {
          entitlements: [],
          privacy: privacyPermissions(infoPlist),
        },
      },
    ],
    news: [],
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [releasesPath, plistPath] = process.argv.slice(2);
  if (!releasesPath) {
    console.error("kullanım: altstore-source.mjs releases.json [info-plist.json]");
    process.exit(2);
  }
  const releases = JSON.parse(readFileSync(releasesPath, "utf8"));
  const plist = plistPath ? JSON.parse(readFileSync(plistPath, "utf8")) : {};
  const source = buildSource(releases, plist);
  if (!source.apps[0].versions.length) {
    console.error("ios-v* sürümü bulunamadı");
    process.exit(1);
  }
  process.stdout.write(JSON.stringify(source, null, 2) + "\n");
}
