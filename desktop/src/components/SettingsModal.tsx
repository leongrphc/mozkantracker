import { getVersion } from "@tauri-apps/api/app";
import {
  Activity,
  Bug,
  Check,
  Cloud,
  Download,
  ExternalLink,
  KeyRound,
  Languages,
  Loader2,
  Palette,
  Plus,
  Scale,
  ShieldAlert,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AccountSection } from "./AccountSection";
import { forgetProfile, useAccount } from "@/lib/account";
import { buildDiagnostics } from "@/lib/diagnostics";
import {
  forgetGistToken,
  getGistConfig,
  loadGistConfig,
  pullBackupFromGist,
  pushBackupToGist,
} from "@/lib/cloud-sync";
import {
  setTitleLang,
  setUiLang,
  useT,
  useTitleLang,
  useUiLang,
  type TitleLang,
  type UiLang,
} from "@/lib/i18n";
import {
  AUDIO_PREF_OPTIONS,
  PLAYBACK_PROFILE_OPTIONS,
  SUBTITLE_LANG_OPTIONS,
  applyPlaybackProfile,
  getAudioPref,
  getDisabledProviders,
  getDiscordClientId,
  getDiscordRpcEnabled,
  getMinimizeToTray,
  getPlaybackProfile,
  getSecondarySubLangPref,
  getSpoilerGuard,
  getSubtitleLangPref,
  setAudioPref,
  setDisabledProvidersPref,
  setDiscordClientId,
  setDiscordRpcEnabled,
  setMinimizeToTrayPref,
  setSecondarySubLangPref,
  setSpoilerGuard,
  setSubtitleLangPref,
  type AudioPref,
  type PlaybackProfile,
  type SubtitleLangPref,
} from "@/lib/player-prefs";
import {
  addProfile,
  removeProfile,
  switchProfile,
  useProfiles,
} from "@/lib/profiles";
import { openExternal } from "@/lib/open-external";
import {
  desktopApi,
  isIOS,
  isTauriRuntime,
  type ProviderHealth,
  type ProviderInfo,
} from "@/lib/tauri-api";
import {
  DESIGN_OPTIONS,
  THEME_OPTIONS,
  setAppDesign,
  setAppTheme,
  setCardDensity,
  useAppDesign,
  useAppTheme,
  useCardDensity,
} from "@/lib/theme";
import {
  getTmdbCredential,
  hasPersonalTmdbKey,
  setTmdbCredential,
} from "@/lib/tmdb";
import { resetTrackerCache } from "@/lib/tracker";
import {
  ALTSTORE_SOURCE_URL,
  checkForAppUpdate,
  currentIosBuild,
  getAutoCheckUpdates,
  setAutoCheckUpdates,
  getUpdateChannel,
  setUpdateChannel,
  sideloadSourceLinks,
  type UpdateCheckResult,
  type UpdateProgress,
} from "@/lib/updater";

type AvailableUpdate = Exclude<UpdateCheckResult, { kind: "up-to-date" }>;

interface SettingsModalProps {
  onClose: () => void;
  onTmdbUpdated: () => void;
  onOpenOnboarding?: () => void;
  initialUpdate?: AvailableUpdate | null;
  onUpdateFound?: (update: AvailableUpdate | null) => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsModal({
  onClose,
  onTmdbUpdated,
  onOpenOnboarding,
  initialUpdate = null,
  onUpdateFound,
}: SettingsModalProps) {
  const { profiles, active } = useProfiles();
  const account = useAccount();
  /** Hesap bu profili eşitlerken Gist'ten geri yükleme hesaptaki listeyi de değiştirirdi. */
  const gistPaused = account.user !== null && account.profileId === active.id;
  const [tmdbKey, setTmdbKey] = useState(getTmdbCredential());
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [newProfileName, setNewProfileName] = useState("");
  const onPhone = isIOS();
  const [panicKey, setPanicKey] = useState("");
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [disabledProviders, setDisabledProviders] = useState<string[]>(getDisabledProviders);
  const [healthMap, setHealthMap] = useState<Record<string, ProviderHealth>>({});
  const [testingHealth, setTestingHealth] = useState(false);
  const [minimizeTray, setMinimizeTray] = useState(getMinimizeToTray);
  const [defaultAudio, setDefaultAudio] = useState<AudioPref>(getAudioPref);
  const [defaultSubLang, setDefaultSubLang] = useState<SubtitleLangPref>(getSubtitleLangPref);
  const [secondarySubLang, setSecondarySubLang] = useState<SubtitleLangPref>(
    getSecondarySubLangPref,
  );
  const [profilePreset, setProfilePreset] = useState<PlaybackProfile>(getPlaybackProfile);
  const uiLang = useUiLang();
  const titleLang = useTitleLang();
  const appTheme = useAppTheme();
  const appDesign = useAppDesign();
  const cardDensity = useCardDensity();
  const t = useT();
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [autoCheckUpdates, setAutoCheckUpdatesState] = useState(getAutoCheckUpdates);
  const [betaUpdates, setBetaUpdates] = useState(() => getUpdateChannel() === "beta");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<AvailableUpdate | null>(initialUpdate);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  const [spoilerGuard, setSpoilerGuardState] = useState(getSpoilerGuard);
  const [discordRpc, setDiscordRpcState] = useState(getDiscordRpcEnabled);
  const [discordClientId, setDiscordClientIdState] = useState(getDiscordClientId);
  const [gistToken, setGistToken] = useState(() => getGistConfig().token);
  const [gistId, setGistId] = useState(() => getGistConfig().gistId);
  const [lastSyncAt, setLastSyncAt] = useState<number | undefined>(() => getGistConfig().lastSyncAt);
  const [tokenInKeychain, setTokenInKeychain] = useState(false);
  const [diagnostics, setDiagnostics] = useState<string | null>(null);
  const [diagMsg, setDiagMsg] = useState<string | null>(null);

  const copyDiagnostics = () => {
    setDiagMsg(null);
    const text = buildDiagnostics();
    void text.then(setDiagnostics);
    // WebKit panoya yazmayı yalnızca dokunuşun içinde izin verir: metin
    // hazırlanırken söz ClipboardItem'a verilir, sonra yazılır.
    const write =
      typeof ClipboardItem !== "undefined" && navigator.clipboard?.write
        ? navigator.clipboard.write([
            new ClipboardItem({ "text/plain": text.then((t) => new Blob([t], { type: "text/plain" })) }),
          ])
        : text.then((t) => navigator.clipboard.writeText(t));
    void write
      .then(() => setDiagMsg("Tanılama bilgisi kopyalandı. Hata bildirirken yapıştırın."))
      .catch(() => setDiagMsg("Panoya yazılamadı; aşağıdaki metni seçip kopyalayın."));
  };
  useEffect(() => {
    let alive = true;
    void loadGistConfig().then((config) => {
      if (!alive) return;
      // Kullanıcı bu arada yazmaya başladıysa onun yazdığı kalır.
      setGistToken((current) => current || config.token);
      setTokenInKeychain(Boolean(config.token) && !getGistConfig().token);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [syncingGist, setSyncingGist] = useState(false);
  const [gistMsg, setGistMsg] = useState<string | null>(null);

  useEffect(() => {
    void desktopApi.panicShortcut().then((s) => setPanicKey(s ?? ""));
    void desktopApi.providers().then(setProviders);
    if (isTauriRuntime()) {
      void getVersion().then(setAppVersion).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (initialUpdate) setUpdateResult(initialUpdate);
  }, [initialUpdate]);

  const checkUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateMsg(null);
    try {
      const res = await checkForAppUpdate();
      if (res.kind === "up-to-date") {
        setUpdateResult(null);
        onUpdateFound?.(null);
        setUpdateMsg(`Uygulama güncel (v${res.currentVersion}).`);
      } else {
        setUpdateResult(res);
        onUpdateFound?.(res);
      }
    } catch (e) {
      setUpdateMsg(e instanceof Error ? e.message : "Güncellemeler denetlenemedi.");
    } finally {
      setCheckingUpdate(false);
    }
  };

  const installTauriUpdate = async () => {
    if (updateResult?.kind !== "tauri-update" || installingUpdate) return;
    setInstallingUpdate(true);
    setUpdateMsg(null);
    setUpdateProgress({ phase: "downloading", downloaded: 0 });
    try {
      await updateResult.install((p) => setUpdateProgress(p));
    } catch (e) {
      setUpdateMsg(e instanceof Error ? e.message : "Güncelleme kurulamadı.");
      setUpdateProgress(null);
      setInstallingUpdate(false);
    }
  };

  const toggleProvider = (id: string) => {
    const next = disabledProviders.includes(id)
      ? disabledProviders.filter((x) => x !== id)
      : [...disabledProviders, id];
    setDisabledProviders(next);
    setDisabledProvidersPref(next);
    void desktopApi.setDisabledProviders(next);
    setSavedMsg("Kaynak tercihleri güncellendi.");
  };

  const runHealthCheck = async () => {
    setTestingHealth(true);
    try {
      const results = await desktopApi.checkProvidersHealth();
      const map: Record<string, ProviderHealth> = {};
      for (const r of results) map[r.id] = r;
      setHealthMap(map);
    } finally {
      setTestingHealth(false);
    }
  };

  const toggleMinimizeTray = (checked: boolean) => {
    setMinimizeTray(checked);
    setMinimizeToTrayPref(checked);
    void desktopApi.setMinimizeToTray(checked);
    setSavedMsg(
      checked
        ? "Kapatma tuşu pencereyi sistem tepsisine küçültecek."
        : "Kapatma tuşu uygulamayı tamamen kapatacak.",
    );
  };

  const saveTmdb = () => {
    setTmdbCredential(tmdbKey);
    setSavedMsg(
      tmdbKey.trim()
        ? "Kişisel TMDB anahtarı kaydedildi."
        : "Kişisel anahtar temizlendi; hazır sunucu kullanılıyor.",
    );
    onTmdbUpdated();
  };

  const savePanic = async () => {
    try {
      const activeKey = await desktopApi.setPanicShortcut(panicKey.trim());
      setPanicKey(activeKey ?? "");
      setSavedMsg(activeKey ? `Panik tuşu “${activeKey}” olarak ayarlandı.` : "Panik tuşu kapatıldı.");
    } catch (e) {
      setSavedMsg(e instanceof Error ? e.message : "Panik tuşu ayarlanamadı.");
    }
  };

  const handleGistPush = async () => {
    setSyncingGist(true);
    setGistMsg(null);
    try {
      const res = await pushBackupToGist(gistToken, gistId);
      setGistId(res.gistId);
      setLastSyncAt(res.updatedAt);
      setTokenInKeychain(Boolean(gistToken.trim()) && !getGistConfig().token);
      setGistMsg(`Yedek buluta yüklendi (Gist ID: ${res.gistId}).`);
    } catch (e) {
      setGistMsg(e instanceof Error ? e.message : "Buluta yüklenemedi.");
    } finally {
      setSyncingGist(false);
    }
  };

  const handleGistPull = async (mode: "merge" | "replace") => {
    setSyncingGist(true);
    setGistMsg(null);
    try {
      const count = await pullBackupFromGist(gistToken, gistId, mode);
      setLastSyncAt(Date.now());
      setTokenInKeychain(Boolean(gistToken.trim()) && !getGistConfig().token);
      setGistMsg(`${count} içerik buluttan geri yüklendi.`);
    } catch (e) {
      setGistMsg(e instanceof Error ? e.message : "Buluttan okunamadı.");
    } finally {
      setSyncingGist(false);
    }
  };

  return (
    <div data-sheet className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div data-sheet-panel className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-md border border-line bg-bg p-6 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-3xl text-fg">{t.settingsTitle}</h2>
          <div className="flex items-center gap-2">
            {onOpenOnboarding && (
              <button
                type="button"
                onClick={onOpenOnboarding}
                className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs text-muted hover:border-accent/50 hover:text-fg"
              >
                Kurulum Sihirbazını Aç
              </button>
            )}
            <button
              data-sheet-close
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-fg"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {savedMsg && (
          <p className="mt-3 rounded-lg border border-good/40 bg-good/10 px-3 py-2 text-xs text-good">
            {savedMsg}
          </p>
        )}

        {isTauriRuntime() && <AccountSection />}

        <section className={isTauriRuntime() ? "mt-6 border-t border-line pt-5" : "mt-6"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <KeyRound className="h-3.5 w-3.5 text-accent" /> TMDB API Anahtarı (İsteğe Bağlı)
            </label>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                hasPersonalTmdbKey()
                  ? "bg-accent/15 text-accent"
                  : "bg-good/15 text-good"
              }`}
            >
              {hasPersonalTmdbKey()
                ? "Kişisel anahtar aktif"
                : "Hazır sunucu aktif (anahtar gerekmez)"}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            Uygulama hazır sunucu üzerinden anahtarsız çalışır. İstersen kendi ücretsiz TMDB
            anahtarını girip doğrudan kendi kotanla bağlanabilirsin.
          </p>
          <div className="mt-2 flex gap-2">
            <input
              type="password"
              value={tmdbKey}
              onChange={(e) => setTmdbKey(e.target.value)}
              placeholder="eyJhbGciOi... veya v3 API Key"
              className="flex-1 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              onClick={saveTmdb}
              className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
            >
              Kaydet
            </button>
          </div>
        </section>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Palette className="h-3.5 w-3.5 text-accent" /> Görünüm & Tema Stüdyosu
          </h3>
          <p className="mt-3 text-xs font-medium text-fg">Arayüz tasarımı</p>
          <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Arayüz tasarımı">
            {DESIGN_OPTIONS.map((opt) => {
              const active = appDesign === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setAppDesign(opt.id);
                    setSavedMsg(`Tasarım: ${opt.label}`);
                  }}
                  className={`rounded-md border p-3 text-left transition ${
                    active
                      ? "border-accent bg-accent/15"
                      : "border-line bg-surface hover:border-accent/40"
                  }`}
                >
                  <span className="block text-sm font-semibold text-fg">{opt.label}</span>
                  <span className="mt-0.5 block text-[11px] text-muted">{opt.hint}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-xs font-medium text-fg">Renk teması</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {THEME_OPTIONS.map((opt) => {
              const activeTheme = appTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAppTheme(opt.id);
                    setSavedMsg(`Tema: ${opt.label}`);
                  }}
                  className={`rounded-md border p-2.5 text-left transition ${
                    activeTheme
                      ? "border-accent bg-accent/15"
                      : "border-line bg-surface hover:border-accent/40"
                  }`}
                >
                  <div className="flex items-center gap-1">
                    {opt.swatch.map((hex, i) => (
                      <span
                        key={i}
                        className="h-3.5 w-3.5 rounded-full border border-white/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                  <p className={`mt-2 text-[11px] font-medium ${activeTheme ? "text-accent" : "text-fg"}`}>
                    {opt.label}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-xs text-muted">Poster Kartı Yoğunluğu</span>
            <div className="grid grid-cols-2 gap-1 rounded-md border border-line bg-surface p-1">
              {(
                [
                  ["relaxed", "Rahat (Geniş)"],
                  ["compact", "Kompakt (Yoğun)"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setCardDensity(id);
                    setSavedMsg(`Kart yoğunluğu: ${label}`);
                  }}
                  className={`rounded-lg px-3 py-1 text-xs font-medium ${
                    cardDensity === id ? "bg-accent text-accent-ink" : "text-muted hover:text-fg"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Languages className="h-3.5 w-3.5 text-accent" /> Dil ve Altyazı Tercihleri (3 Katmanlı)
          </h3>

          {/* 1. Arayüz & Başlık Dili */}
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-muted">Arayüz Dili</label>
              <div className="mt-1 grid grid-cols-2 gap-1 rounded-md border border-line bg-surface p-1">
                {(
                  [
                    ["tr", "Türkçe"],
                    ["en", "English"],
                  ] as [UiLang, string][]
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setUiLang(code);
                      onTmdbUpdated();
                    }}
                    className={`rounded-lg py-1.5 text-xs font-medium ${
                      uiLang === code
                        ? "bg-accent text-accent-ink"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-muted">Film / Dizi Başlıkları</label>
              <div className="mt-1 grid grid-cols-2 gap-1 rounded-md border border-line bg-surface p-1">
                {(
                  [
                    ["tr", "Türkçe"],
                    ["original", "Orijinal"],
                  ] as [TitleLang, string][]
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setTitleLang(code);
                      onTmdbUpdated();
                    }}
                    className={`rounded-lg py-1.5 text-xs font-medium ${
                      titleLang === code
                        ? "bg-accent text-accent-ink"
                        : "text-muted hover:text-fg"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 2. Hazır İzleme Profili */}
          <div className="mt-4">
            <label className="block text-[11px] text-muted">Hazır İzleme Profili</label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PLAYBACK_PROFILE_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    applyPlaybackProfile(p.id);
                    setDefaultAudio(getAudioPref());
                    setDefaultSubLang(getSubtitleLangPref());
                    setSecondarySubLang(getSecondarySubLangPref());
                    setProfilePreset(p.id);
                    setSavedMsg(`İzleme profili: ${p.label}`);
                  }}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    profilePreset === p.id
                      ? "border-accent bg-accent/15 text-accent"
                      : "border-line bg-surface text-muted hover:text-fg"
                  }`}
                >
                  {p.label}
                </button>
              ))}
              {profilePreset === "custom" && (
                <span className="rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-xs text-accent">
                  Özel
                </span>
              )}
            </div>
          </div>

          {/* 3. Oynatma Dili Detayı */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] text-muted">Varsayılan Ses</label>
              <select
                value={defaultAudio}
                onChange={(e) => {
                  const val = e.target.value as AudioPref;
                  setDefaultAudio(val);
                  setAudioPref(val);
                  setProfilePreset(getPlaybackProfile());
                  setSavedMsg("Varsayılan dil tercihi kaydedildi.");
                }}
                className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {AUDIO_PREF_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-muted">Birincil Altyazı</label>
              <select
                value={defaultSubLang}
                onChange={(e) => {
                  const val = e.target.value as SubtitleLangPref;
                  setDefaultSubLang(val);
                  setSubtitleLangPref(val);
                  setProfilePreset(getPlaybackProfile());
                  setSavedMsg("Birincil altyazı tercihi kaydedildi.");
                }}
                className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {SUBTITLE_LANG_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-muted">İkincil Altyazı (Çift)</label>
              <select
                value={secondarySubLang}
                onChange={(e) => {
                  const val = e.target.value as SubtitleLangPref;
                  setSecondarySubLang(val);
                  setSecondarySubLangPref(val);
                  setProfilePreset(getPlaybackProfile());
                  setSavedMsg("İkincil altyazı tercihi kaydedildi.");
                }}
                className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {SUBTITLE_LANG_OPTIONS.filter((o) => o.value !== "auto").map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <User className="h-3.5 w-3.5 text-accent" /> Profiller
          </h3>
          <div className="mt-3 space-y-2">
            {profiles.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-md border border-line bg-surface px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => {
                    switchProfile(p.id);
                    resetTrackerCache();
                  }}
                  className="flex items-center gap-2.5 text-sm text-fg"
                >
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-black"
                    style={{ backgroundColor: p.color }}
                  >
                    {p.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span>{p.name}</span>
                  {active.id === p.id && <Check className="h-4 w-4 text-accent" />}
                </button>
                {p.id !== "default" && (
                  <button
                    type="button"
                    onClick={() => {
                      removeProfile(p.id);
                      void forgetGistToken(p.id);
                      void forgetProfile(p.id);
                      resetTrackerCache();
                    }}
                    className="text-muted hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newProfileName.trim()) return;
              addProfile(newProfileName);
              resetTrackerCache();
              setNewProfileName("");
            }}
            className="mt-3 flex gap-2"
          >
            <input
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              placeholder="Yeni profil adı…"
              className="flex-1 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-2 px-3 py-2 text-xs text-fg hover:border-accent"
            >
              <Plus className="h-3.5 w-3.5" /> Ekle
            </button>
          </form>
        </section>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <ShieldAlert className="h-3.5 w-3.5 text-accent" />{" "}
            {onPhone ? "Gizlilik" : "Panik Tuşu & Sistem Tepsisi"}
          </h3>
          {/* iPhone'da klavye kısayolu, sistem tepsisi ve Discord yok. */}
          {!onPhone && (
            <>
              <p className="mt-1 text-xs text-muted">
                Uygulamayı tek tuşla anında gizler ve sesi durdurur (örn. F9 veya Ctrl+Shift+H).
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  value={panicKey}
                  onChange={(e) => setPanicKey(e.target.value)}
                  placeholder="F9"
                  className="w-40 rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void savePanic()}
                  className="rounded-md border border-line bg-surface-2 px-3.5 py-2 text-xs text-fg hover:border-accent"
                >
                  Uygula
                </button>
              </div>
            </>
          )}
          {isTauriRuntime() && !onPhone && (
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-fg">
              <input
                type="checkbox"
                checked={minimizeTray}
                onChange={(e) => toggleMinimizeTray(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              Kapatınca sistem tepsisine küçült
            </label>
          )}
          <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-fg">
            <input
              type="checkbox"
              checked={spoilerGuard}
              onChange={(e) => {
                setSpoilerGuardState(e.target.checked);
                setSpoilerGuard(e.target.checked);
                setSavedMsg(
                  e.target.checked ? "Spoiler koruması açıldı." : "Spoiler koruması kapatıldı.",
                );
              }}
              className="accent-[var(--accent)]"
            />
            İzlenmemiş bölüm özetlerini gizle (Spoiler Koruması)
          </label>
          {isTauriRuntime() && !onPhone && (
            <div className="mt-3 space-y-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-fg">
                <input
                  type="checkbox"
                  checked={discordRpc}
                  onChange={(e) => {
                    setDiscordRpcState(e.target.checked);
                    setDiscordRpcEnabled(e.target.checked);
                    setSavedMsg(
                      e.target.checked
                        ? "Discord Rich Presence etkinleştirildi."
                        : "Discord Rich Presence kapatıldı.",
                    );
                  }}
                  className="accent-[var(--accent)]"
                />
                Discord Rich Presence’ta izlediğimi göster
              </label>
              {discordRpc && (
                <div className="flex items-center gap-2 pl-5">
                  <input
                    value={discordClientId}
                    onChange={(e) => setDiscordClientIdState(e.target.value)}
                    onBlur={() => setDiscordClientId(discordClientId)}
                    placeholder="Discord Client ID"
                    className="w-56 rounded-lg border border-line bg-surface px-2.5 py-1 font-mono text-[11px] text-fg focus:border-accent focus:outline-none"
                  />
                  <span className="text-[11px] text-muted">Uygulama ID</span>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Cloud className="h-3.5 w-3.5 text-accent" /> Bulut Yedekleme (GitHub Gist)
          </h3>
          <p className="mt-1 text-xs text-muted">
            {active.name} için ayrı bir yedek oluşturmak üzere Gist ID alanını boş bırak.
            Kişisel GitHub Token için yalnızca <code className="text-fg">gist</code> yetkisi gerekir.
            {tokenInKeychain && " Token, sistemin anahtar zincirinde saklanıyor."}
          </p>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
            <input
              type="password"
              value={gistToken}
              onChange={(e) => setGistToken(e.target.value)}
              placeholder="ghp_... GitHub Token"
              className="rounded-md border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <input
              value={gistId}
              onChange={(e) => setGistId(e.target.value)}
              placeholder="Gist ID (ilk yedekte boş bırak)"
              className="rounded-md border border-line bg-surface px-3 py-2 font-mono text-xs text-fg focus:border-accent focus:outline-none"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingGist || gistPaused}
              onClick={() => void handleGistPush()}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink hover:brightness-110 disabled:opacity-60"
            >
              {syncingGist && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Buluta Yedekle
            </button>
            <button
              type="button"
              disabled={syncingGist || gistPaused || !gistId.trim()}
              onClick={() => void handleGistPull("merge")}
              className="rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs text-fg hover:border-accent disabled:opacity-50"
            >
              Buluttan Birleştir
            </button>
            <button
              type="button"
              disabled={syncingGist || gistPaused || !gistId.trim()}
              onClick={() => void handleGistPull("replace")}
              className="rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs text-muted hover:border-danger/50 hover:text-danger disabled:opacity-50"
            >
              Üzerine Yaz
            </button>
            {lastSyncAt && (
              <span className="ml-auto text-[11px] text-muted">
                Son senkron: {new Date(lastSyncAt).toLocaleString("tr-TR")}
              </span>
            )}
          </div>
          {gistPaused && (
            <p className="mt-2 text-xs text-muted">Bu profil hesabınla eşitleniyor. Gist'i kullanmak için hesaptan çıkış yap.</p>
          )}
          {gistMsg && <p className="mt-2 text-xs text-accent">{gistMsg}</p>}
        </section>

        {providers.length > 0 && (
          <section className="mt-6 border-t border-line pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Yerel Akış Kaynakları ({providers.length - disabledProviders.length}/{providers.length} aktif)
              </h3>
              <button
                type="button"
                disabled={testingHealth}
                onClick={() => void runHealthCheck()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-[11px] text-fg hover:border-accent disabled:opacity-60"
              >
                {testingHealth ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Activity className="h-3 w-3 text-accent" />
                )}
                Kaynakları Test Et
              </button>
            </div>
            <p className="mt-1 text-[11px] text-muted">
              Arama ve oynatmada kullanmak istemediğiniz kaynakları tıklayarak devre dışı bırakabilirsiniz.
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {providers.map((pr) => {
                const disabled = disabledProviders.includes(pr.id);
                const h = healthMap[pr.id];
                return (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => toggleProvider(pr.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                      disabled
                        ? "border-line/60 bg-surface/40 text-muted/60 line-through"
                        : "border-line bg-surface text-fg hover:border-accent"
                    }`}
                  >
                    <span>{pr.name}</span>
                    {!disabled && h && (
                      <span
                        className={`rounded px-1 text-[10px] font-medium ${
                          h.ok ? "bg-good/20 text-good" : "bg-danger/20 text-danger"
                        }`}
                      >
                        {h.ok ? `${h.latencyMs}ms` : "Hata"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {isTauriRuntime() && (
          <section className="mt-6 border-t border-line pt-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                  <Download className="h-3.5 w-3.5 text-accent" /> Güncellemeler
                </h3>
                <p className="mt-0.5 text-[11px] text-muted">
                  Mevcut sürüm: v{appVersion}
                  {isIOS() && currentIosBuild() > 0 && ` (${currentIosBuild()})`}
                </p>
              </div>
              <button
                type="button"
                disabled={checkingUpdate || installingUpdate}
                onClick={() => void checkUpdates()}
                className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs text-fg hover:border-accent disabled:opacity-60"
              >
                {checkingUpdate && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Güncellemeleri Denetle
              </button>
            </div>

            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-fg">
              <input
                type="checkbox"
                checked={autoCheckUpdates}
                onChange={(e) => {
                  const next = e.target.checked;
                  setAutoCheckUpdatesState(next);
                  setAutoCheckUpdates(next);
                }}
                className="accent-[var(--accent)]"
              />
              Açılışta güncellemeleri otomatik denetle
            </label>

            {!onPhone && (
              <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs text-fg">
                <input
                  type="checkbox"
                  checked={betaUpdates}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setBetaUpdates(next);
                    setUpdateChannel(next ? "beta" : "stable");
                  }}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <span>
                  Beta sürümleri al
                  <span className="block text-[11px] text-muted">
                    Yeni özellikler önce buraya gelir; arada hata çıkabilir. Kapatınca bir sonraki
                    kararlı sürümü beklersin.
                  </span>
                </span>
              </label>
            )}

            {onPhone && (
              <div className="mt-3 rounded-md border border-line bg-surface p-3 text-[11px] leading-relaxed text-muted">
                <p>
                  Bu kaynağı SideStore veya AltStore'a eklersen yeni sürümler oradan gelir; SideStore
                  7 günlük imzayı da kendisi yeniler.
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded bg-surface-2 px-2 py-1 font-mono text-fg">
                    {ALTSTORE_SOURCE_URL}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void navigator.clipboard
                        ?.writeText(ALTSTORE_SOURCE_URL)
                        .then(() => setUpdateMsg("Kaynak adresi kopyalandı."))
                        .catch(() => setUpdateMsg("Kopyalanamadı; adresi elle seçin."))
                    }
                    className="shrink-0 rounded-md border border-line bg-surface-2 px-2.5 py-1 text-fg hover:border-accent"
                  >
                    Kopyala
                  </button>
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void openExternal(sideloadSourceLinks().sidestore)}
                    className="flex-1 rounded-md bg-accent px-2.5 py-1.5 font-semibold text-accent-ink"
                  >
                    SideStore'a Ekle
                  </button>
                  <button
                    type="button"
                    onClick={() => void openExternal(sideloadSourceLinks().altstore)}
                    className="flex-1 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-fg hover:border-accent"
                  >
                    AltStore'a Ekle
                  </button>
                </div>
              </div>
            )}

            {updateMsg && <p className="mt-2 text-xs text-muted">{updateMsg}</p>}

            {updateResult && updateResult.kind === "tauri-update" && (
              <div className="mt-3 rounded-md border border-accent/40 bg-accent/10 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-accent">
                    Yeni sürüm hazır: v{updateResult.version}
                  </span>
                  <button
                    type="button"
                    disabled={installingUpdate}
                    onClick={() => void installTauriUpdate()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-ink hover:brightness-110 disabled:opacity-60"
                  >
                    {installingUpdate && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {installingUpdate ? "Güncelleniyor…" : "İndir ve Güncelle"}
                  </button>
                </div>

                {updateProgress && (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-fg/85">
                      <span>
                        {updateProgress.phase === "installing"
                          ? "Kuruluyor ve yeniden başlatılıyor…"
                          : "İndiriliyor…"}
                      </span>
                      <span className="tabular-nums">
                        {updateProgress.total
                          ? `${formatMb(updateProgress.downloaded)} / ${formatMb(updateProgress.total)} (%${updateProgress.percent ?? 0})`
                          : formatMb(updateProgress.downloaded)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full bg-accent transition-all duration-150"
                        style={{ width: `${updateProgress.percent ?? 100}%` }}
                      />
                    </div>
                  </div>
                )}

                {updateResult.notes && (
                  <p className="mt-2 line-clamp-4 whitespace-pre-line text-fg/80">
                    {updateResult.notes}
                  </p>
                )}
              </div>
            )}

            {updateResult && updateResult.kind === "manual-release" && (
              <div className="mt-3 rounded-md border border-accent/40 bg-accent/10 p-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-accent">
                    Yeni sürüm: v{updateResult.version}
                  </span>
                  <div className="flex items-center gap-3">
                    {updateResult.downloadUrl && (
                      <a
                        href={updateResult.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          e.preventDefault();
                          void openExternal(updateResult.downloadUrl!);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 font-semibold text-accent-ink"
                      >
                        <Download className="h-3 w-3" /> {isIOS() ? "IPA'yı İndir" : "Kurulumu İndir"}
                      </a>
                    )}
                    <a
                      href={updateResult.pageUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => {
                        e.preventDefault();
                        void openExternal(updateResult.pageUrl);
                      }}
                      className="inline-flex items-center gap-1 text-accent underline"
                    >
                      Sürüm Sayfası <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
                {updateResult.notes && (
                  <p className="mt-2 line-clamp-3 whitespace-pre-line text-fg/80">
                    {updateResult.notes}
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        <section className="mt-6 border-t border-line pt-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
                <Bug className="h-3.5 w-3.5 text-accent" /> Tanılama
              </h3>
              <p className="mt-0.5 text-[11px] text-muted">
                Sürüm, sistem ve günlüğün son satırları. Listeniz, profil adlarınız ve token
                eklenmez; günlükteki anahtarlar maskelenir.
              </p>
            </div>
            <button
              type="button"
              onClick={copyDiagnostics}
              className="shrink-0 rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs text-fg hover:border-accent"
            >
              Tanılama bilgisini kopyala
            </button>
          </div>
          {diagMsg && <p className="mt-2 text-[11px] text-muted">{diagMsg}</p>}
          {diagnostics && (
            <textarea
              readOnly
              value={diagnostics}
              rows={6}
              onFocus={(e) => e.currentTarget.select()}
              className="mt-2 w-full resize-y rounded-md border border-line bg-surface px-2 py-1.5 font-mono text-[10px] leading-snug text-fg/80"
            />
          )}
        </section>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Scale className="h-3.5 w-3.5 text-accent" /> Yasal Uyarı
          </h3>
          <div className="mt-3 space-y-2 text-[11px] leading-relaxed text-muted">
            <p>
              mozkantracker bir film ve dizi takip aracıdır;{" "}
              <strong className="text-fg">hiçbir video, ses veya altyazı dosyası barındırmaz ya da dağıtmaz.</strong>{" "}
              Meta veriler TMDB API&apos;sinden (TMDB tarafından onaylanmamıştır) alınır; oynatıcıdaki içerikler
              internette zaten herkese açık olan üçüncü taraf kaynaklardan gösterilir ve sorumluluğu o kaynaklara aittir.
            </p>
            <p>
              Telif hakkı size ait olan bir içeriğin kaldırılmasını istiyorsanız, hak sahipliğinizi gösteren
              belgelerle{" "}
              <a href="mailto:mozkandev@gmail.com" className="font-semibold text-fg underline">
                mozkandev@gmail.com
              </a>{" "}
              adresine yazın. Geçerli bildirimler en geç 30 gün içinde işleme alınır.
            </p>
            <a
              href="https://watch.mozkan.com.tr/yasal"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-accent underline"
            >
              Yasal uyarı ve telif hakkı politikasının tamamı <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </section>
      </div>
    </div>
  );
}
