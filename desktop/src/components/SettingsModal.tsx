import { Check, KeyRound, Languages, Plus, ShieldAlert, Trash2, User, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  AUDIO_PREF_OPTIONS,
  SUBTITLE_LANG_OPTIONS,
  getAudioPref,
  getSubtitleLangPref,
  setAudioPref,
  setSubtitleLangPref,
  type AudioPref,
  type SubtitleLangPref,
} from "@/lib/player-prefs";
import {
  addProfile,
  removeProfile,
  switchProfile,
  useProfiles,
} from "@/lib/profiles";
import { desktopApi, type ProviderInfo } from "@/lib/tauri-api";
import { getTmdbCredential, setTmdbCredential } from "@/lib/tmdb";
import { resetTrackerCache } from "@/lib/tracker";

interface SettingsModalProps {
  onClose: () => void;
  onTmdbUpdated: () => void;
}

export function SettingsModal({ onClose, onTmdbUpdated }: SettingsModalProps) {
  const { profiles, active } = useProfiles();
  const [tmdbKey, setTmdbKey] = useState(getTmdbCredential());
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [newProfileName, setNewProfileName] = useState("");
  const [panicKey, setPanicKey] = useState("");
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [defaultAudio, setDefaultAudio] = useState<AudioPref>(getAudioPref);
  const [defaultSubLang, setDefaultSubLang] = useState<SubtitleLangPref>(getSubtitleLangPref);

  useEffect(() => {
    void desktopApi.panicShortcut().then((s) => setPanicKey(s ?? ""));
    void desktopApi.providers().then(setProviders);
  }, []);

  const saveTmdb = () => {
    setTmdbCredential(tmdbKey);
    setSavedMsg("TMDB anahtarı kaydedildi.");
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-line bg-bg p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-3xl text-fg">Ayarlar</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-fg"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {savedMsg && (
          <p className="mt-3 rounded-lg border border-good/40 bg-good/10 px-3 py-2 text-xs text-good">
            {savedMsg}
          </p>
        )}

        <section className="mt-6">
          <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <KeyRound className="h-3.5 w-3.5 text-accent" /> TMDB API Anahtarı veya Read Token
          </label>
          <p className="mt-1 text-xs text-muted">
            Keşfet, Türkiye “Nerede izlenir?”, oyuncu sayfaları, takvim ve öneri robotu için gereklidir.
          </p>
          <div className="mt-2 flex gap-2">
            <input
              type="password"
              value={tmdbKey}
              onChange={(e) => setTmdbKey(e.target.value)}
              placeholder="eyJhbGciOi... veya v3 API Key"
              className="flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              onClick={saveTmdb}
              className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-ink"
            >
              Kaydet
            </button>
          </div>
        </section>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Languages className="h-3.5 w-3.5 text-accent" /> Dil ve Altyazı Tercihleri
          </h3>
          <p className="mt-1 text-xs text-muted">
            Video açıldığında kaynaklar ve altyazılar bu tercihlere göre otomatik seçilir.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-muted">Varsayılan Dil</label>
              <select
                value={defaultAudio}
                onChange={(e) => {
                  const val = e.target.value as AudioPref;
                  setDefaultAudio(val);
                  setAudioPref(val);
                  setSavedMsg("Varsayılan dil tercihi kaydedildi.");
                }}
                className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {AUDIO_PREF_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] text-muted">Varsayılan Altyazı</label>
              <select
                value={defaultSubLang}
                onChange={(e) => {
                  const val = e.target.value as SubtitleLangPref;
                  setDefaultSubLang(val);
                  setSubtitleLangPref(val);
                  setSavedMsg("Varsayılan altyazı tercihi kaydedildi.");
                }}
                className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
              >
                {SUBTITLE_LANG_OPTIONS.map((opt) => (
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
                className="flex items-center justify-between rounded-xl border border-line bg-surface px-3 py-2"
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
              className="flex-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-fg hover:border-accent"
            >
              <Plus className="h-3.5 w-3.5" /> Ekle
            </button>
          </form>
        </section>

        <section className="mt-6 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <ShieldAlert className="h-3.5 w-3.5 text-accent" /> Panik Tuşu (Global Kısayol)
          </h3>
          <p className="mt-1 text-xs text-muted">
            Uygulamayı tek tuşla anında gizler ve sesi durdurur (örn. F9 veya Ctrl+Shift+H).
          </p>
          <div className="mt-2 flex gap-2">
            <input
              value={panicKey}
              onChange={(e) => setPanicKey(e.target.value)}
              placeholder="F9"
              className="w-40 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void savePanic()}
              className="rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs text-fg hover:border-accent"
            >
              Uygula
            </button>
          </div>
        </section>

        {providers.length > 0 && (
          <section className="mt-6 border-t border-line pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Aktif Yerel Akış Kaynakları ({providers.length})
            </h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {providers.map((pr) => (
                <span
                  key={pr.id}
                  className="rounded-md border border-line bg-surface px-2 py-0.5 text-[11px] text-muted"
                >
                  {pr.name}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
