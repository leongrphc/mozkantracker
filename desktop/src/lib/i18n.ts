import { useSyncExternalStore } from "react";

export type UiLang = "tr" | "en";
export type TitleLang = "tr" | "original";

const UI_LANG_KEY = "mozkantracker.desktop.ui_lang";
const TITLE_LANG_KEY = "mozkantracker.desktop.title_lang";

const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getUiLang(): UiLang {
  try {
    return localStorage.getItem(UI_LANG_KEY) === "en" ? "en" : "tr";
  } catch {
    return "tr";
  }
}

export function setUiLang(lang: UiLang) {
  localStorage.setItem(UI_LANG_KEY, lang);
  notify();
}

export function getTitleLang(): TitleLang {
  try {
    return localStorage.getItem(TITLE_LANG_KEY) === "original" ? "original" : "tr";
  } catch {
    return "tr";
  }
}

export function setTitleLang(lang: TitleLang) {
  localStorage.setItem(TITLE_LANG_KEY, lang);
  notify();
}

export function useUiLang(): UiLang {
  return useSyncExternalStore(subscribe, getUiLang, () => "tr");
}

export function useTitleLang(): TitleLang {
  return useSyncExternalStore(subscribe, getTitleLang, () => "tr");
}

const DICT = {
  tr: {
    navHome: "Ana Sayfa",
    navDiscover: "Keşfet",
    navList: "Listem",
    navProfile: "Profilim",
    navStats: "İstatistikler",
    navCalendar: "Takvim",
    navRobot: "Öneri Robotu",
    navLive: "Canlı TV",
    navDownloads: "İndirilenler",
    navMore: "Daha",
    shortcuts: "Kısayollar",
    searchPlaceholder: "Film veya dizi ara ( / )…",
    searchBtn: "Ara",
    clearBtn: "Temizle",
    recentSearches: "Son Aramalar",
    continueWatching: "Kaldığın Yerden Devam Et",
    upNext: "Sıradaki Bölümler",
    newThisWeek: "Bu Hafta Yeni Bölüm",
    newEpisode: "Yeni bölüm",
    airedToday: "Bugün çıktı",
    airedYesterday: "Dün çıktı",
    airedDaysAgo: "{n} gün önce çıktı",
    forYou: "Sana Özel Öneriler",
    similarTo: "{title} ile benzer",
    trendingWeek: "Haftanın Trendleri",
    localPopular: "Yerel Kaynaklardan Popülerler (Reklamsız)",
    discoverTitle: "Keşfet",
    movies: "Filmler",
    series: "Diziler",
    allPlatforms: "Tüm Platformlar (TR)",
    allGenres: "Tüm Türler",
    sortPopular: "En Popüler",
    sortTop: "En Yüksek Puanlı",
    sortNewest: "En Yeni",
    loadMore: "Daha Fazla Yükle",
    listTitle: "Listem ve Koleksiyonlar",
    calendarTitle: "Yayın Takvimi",
    calendarSub: "Listende “İzliyorum” veya “İzleyeceğim” olarak işaretli dizilerin yaklaşan bölümleri.",
    calendarEmpty: "Yaklaşan yeni bölümü olan takip ettiğin bir dizi bulunamadı.",
    robotTitle: "İçerik Öneri Robotu",
    robotSub: "Ne izlemek istediğini günlük Türkçe ile yaz; tür, yıl, puan ve modunu anlayıp öneri getirsin.",
    robotBtn: "Öner",
    liveTitle: "Canlı TV & IPTV",
    settingsTitle: "Ayarlar",
    shortcutsTitle: "Klavye Kısayolları",
    newVersion: "Yeni sürüm",
  },
  en: {
    navHome: "Home",
    navDiscover: "Discover",
    navList: "My List",
    navProfile: "My profile",
    navStats: "Stats",
    navCalendar: "Calendar",
    navRobot: "AI Picker",
    navLive: "Live TV",
    navDownloads: "Downloads",
    navMore: "More",
    shortcuts: "Shortcuts",
    searchPlaceholder: "Search movies or shows ( / )…",
    searchBtn: "Search",
    clearBtn: "Clear",
    recentSearches: "Recent Searches",
    continueWatching: "Continue Watching",
    upNext: "Up Next",
    newThisWeek: "New Episodes This Week",
    newEpisode: "New episode",
    airedToday: "Out today",
    airedYesterday: "Out yesterday",
    airedDaysAgo: "Out {n} days ago",
    forYou: "Recommended For You",
    similarTo: "Similar to {title}",
    trendingWeek: "Trending This Week",
    localPopular: "Popular on Local Sources (Ad-Free)",
    discoverTitle: "Discover",
    movies: "Movies",
    series: "TV Shows",
    allPlatforms: "All Platforms (TR)",
    allGenres: "All Genres",
    sortPopular: "Most Popular",
    sortTop: "Top Rated",
    sortNewest: "Newest",
    loadMore: "Load More",
    listTitle: "My List & Collections",
    calendarTitle: "Release Calendar",
    calendarSub: "Upcoming episodes of shows marked Watching or Plan to Watch.",
    calendarEmpty: "No upcoming episodes found for your tracked shows.",
    robotTitle: "Smart Recommendation Picker",
    robotSub: "Describe what you want to watch; genre, year, rating or mood.",
    robotBtn: "Suggest",
    liveTitle: "Live TV & IPTV",
    settingsTitle: "Settings",
    shortcutsTitle: "Keyboard Shortcuts",
    newVersion: "New version",
  },
} as const;

export type Translations = Record<keyof typeof DICT.tr, string>;

export function getTranslations(lang = getUiLang()): Translations {
  return DICT[lang];
}

export function useT(): Translations {
  const lang = useUiLang();
  return DICT[lang];
}
