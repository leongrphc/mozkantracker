import { Check, Languages, Loader2, Sparkles, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { importExternalEntries, importSummary, parseExternalFiles, readExternalFiles } from "@/lib/external-import";
import {
  getTitleLang,
  getUiLang,
  setTitleLang,
  setUiLang,
  type TitleLang,
  type UiLang,
} from "@/lib/i18n";
import {
  PLAYBACK_PROFILE_OPTIONS,
  applyPlaybackProfile,
  getPlaybackProfile,
  type PlaybackProfile,
} from "@/lib/player-prefs";
import { importTrackerJson } from "@/lib/tracker";
import { readProfileFile } from "@/lib/profiles";

export const ONBOARDED_KEY = "mozkantracker.desktop.onboarded";

export function markOnboarded() {
  localStorage.setItem(ONBOARDED_KEY, "1");
}

export function isOnboarded(): boolean {
  try {
    return localStorage.getItem(ONBOARDED_KEY) === "1";
  } catch {
    return true;
  }
}

interface OnboardingModalProps {
  onClose: () => void;
  onConfigUpdated: () => void;
}

const PROFILE_DESC: Record<Exclude<PlaybackProfile, "custom">, string> = {
  orig_tr: "Orijinal ses + Türkçe altyazı (Önerilen)",
  tr_dub: "Varsa Türkçe dublaj, yoksa Türkçe altyazı",
  orig_en: "Orijinal ses + İngilizce altyazı",
  dual_tr_en: "Türkçe ana altyazı + üstte İngilizce ikincil altyazı",
};

export function OnboardingModal({ onClose, onConfigUpdated }: OnboardingModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [uiLang, setUiLangState] = useState<UiLang>(getUiLang);
  const [titleLang, setTitleLangState] = useState<TitleLang>(getTitleLang);
  const [profile, setProfile] = useState<PlaybackProfile>(getPlaybackProfile);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const extRef = useRef<HTMLInputElement>(null);

  const finish = () => {
    markOnboarded();
    onConfigUpdated();
    onClose();
  };

  const handleJsonImport = async (file: File) => {
    setImportErr(null);
    setImportMsg(null);
    try {
      const count = importTrackerJson(await readProfileFile(file), "merge");
      setImportMsg(`${count} içerik başarıyla aktarıldı.`);
    } catch (e) {
      setImportErr(e instanceof Error ? e.message : "JSON yedeği okunamadı.");
    }
  };

  const handleExternalImport = async (files: File[]) => {
    setImportErr(null);
    setImportMsg(null);
    setImporting(true);
    try {
      const entries = parseExternalFiles(await readExternalFiles(files));
      if (!entries.length) {
        setImportErr("Dosyada içe aktarılabilir içerik bulunamadı.");
        return;
      }
      const result = await importExternalEntries(entries, setImportMsg);
      setImportMsg(importSummary(result));
    } catch (e) {
      setImportMsg(null);
      setImportErr(e instanceof Error ? e.message : "Dış liste aktarılamadı.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div data-sheet className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div data-sheet-panel className="w-full max-w-lg rounded-md border border-line bg-bg p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-accent">
              Adım {step} / 3
            </p>
            <h2 className="mt-1 font-display text-3xl text-fg">
              mozkantracker’a Hoş Geldin
            </h2>
          </div>
          <button
            data-sheet-close
            type="button"
            onClick={finish}
            className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-fg"
            title="Atla"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* İlerleme çubuğu */}
        <div className="mt-4 grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-1 rounded-full ${n <= step ? "bg-accent" : "bg-surface-2"}`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="mt-6 space-y-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <Languages className="h-4 w-4 text-accent" /> Dil Tercihlerin
            </div>

            <div>
              <p className="text-xs text-muted">Arayüz Dili</p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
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
                      setUiLangState(code);
                      setUiLang(code);
                    }}
                    className={`rounded-md border px-3 py-2.5 text-xs font-medium transition ${
                      uiLang === code
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-line bg-surface text-fg hover:border-accent/40"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs text-muted">Film ve Dizi Başlıkları</p>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(
                  [
                    ["tr", "Türkçe Başlıklar"],
                    ["original", "Orijinal Başlıklar"],
                  ] as [TitleLang, string][]
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      setTitleLangState(code);
                      setTitleLang(code);
                    }}
                    className={`rounded-md border px-3 py-2.5 text-xs font-medium transition ${
                      titleLang === code
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-line bg-surface text-fg hover:border-accent/40"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <Sparkles className="h-4 w-4 text-accent" /> Nasıl İzlemeyi Seversin?
            </div>
            <div className="grid gap-2">
              {PLAYBACK_PROFILE_OPTIONS.map((opt) => {
                const active = profile === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setProfile(opt.id);
                      applyPlaybackProfile(opt.id);
                    }}
                    className={`flex items-center justify-between rounded-md border p-3.5 text-left transition ${
                      active
                        ? "border-accent bg-accent/15"
                        : "border-line bg-surface hover:border-accent/40"
                    }`}
                  >
                    <div>
                      <p className={`text-sm font-medium ${active ? "text-accent" : "text-fg"}`}>
                        {opt.label}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">{PROFILE_DESC[opt.id]}</p>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-accent" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
              <Upload className="h-4 w-4 text-accent" /> Mevcut Listeni Aktar (İsteğe Bağlı)
            </div>
            <p className="text-xs text-muted">
              Daha önce kullandığın Letterboxd / Trakt listen veya mozkantracker JSON yedeğin varsa buradan tek tıkla aktarabilirsin. Letterboxd’dan indirdiğin ZIP dosyasını açmadan seç.
            </p>

            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => extRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-3 text-xs font-medium text-fg hover:border-accent disabled:opacity-60"
              >
                {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4 text-accent" />}
                Letterboxd / Trakt
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => jsonRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-md border border-line bg-surface px-4 py-3 text-xs font-medium text-fg hover:border-accent disabled:opacity-60"
              >
                <Upload className="h-4 w-4 text-accent" />
                JSON Yedeği Yükle
              </button>
              <input
                ref={extRef}
                type="file"
                accept=".zip,.csv,.json,application/zip,text/csv,application/json"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  if (files.length) void handleExternalImport(files);
                  e.target.value = "";
                }}
              />
              <input
                ref={jsonRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleJsonImport(f);
                  e.target.value = "";
                }}
              />
            </div>

            {importMsg && (
              <p className="rounded-lg border border-good/40 bg-good/10 px-3 py-2 text-xs text-good">
                {importMsg}
              </p>
            )}
            {importErr && (
              <p className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger">
                {importErr}
              </p>
            )}
          </div>
        )}

        <div className="mt-7 flex items-center justify-between gap-3 border-t border-line pt-4">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              className="rounded-md border border-line bg-surface px-4 py-2 text-xs text-fg hover:border-accent"
            >
              Geri
            </button>
          ) : (
            <button
              type="button"
              onClick={finish}
              className="text-xs text-muted hover:text-fg"
            >
              Şimdi değil
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              className="rounded-md bg-accent px-5 py-2 text-xs font-semibold text-accent-ink hover:brightness-110"
            >
              Devam Et
            </button>
          ) : (
            <button
              type="button"
              onClick={finish}
              className="rounded-md bg-accent px-5 py-2 text-xs font-semibold text-accent-ink hover:brightness-110"
            >
              Uygulamaya Başla
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
