import { ViewingDates } from "@/components/ViewingDates";
import { todayInTurkey } from "../../../../shared/episodes";
/* Klasik tasarım: master'daki orijinal bileşen (Ayarlar → Arayüz tasarımı → Klasik) */
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Heart,
  Loader2,
  Play,
  Plus,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { getSpoilerGuard, setSpoilerGuard } from "@/lib/player-prefs";
import {
  tmdbDetail,
  tmdbImg,
  tmdbPerson,
  tmdbSeason,
  type TmdbCard,
  type TmdbDetail,
  type TmdbEpisode,
  type TmdbMediaType,
  type TmdbPersonDetail,
  type TmdbProvider,
} from "@/lib/tmdb";
import {
  FAVORITES_LIST_ID,
  STATUS_LABEL,
  epKey,
  itemKey,
  removeTrackedItem,
  setItemReview,
  setItemStatus,
  setSeasonWatched,
  toggleEpisodeWatched,
  toggleInCustomList,
  useTracker,
  type WatchStatus,
} from "@/lib/tracker";
import type { PlayRequest } from "../HlsPlayerModal";
import { ClassicMediaCard as MediaCard } from "./MediaCard";

interface DetailViewProps {
  type: TmdbMediaType;
  id: number;
  onBack: () => void;
  onSelectMedia: (card: TmdbCard) => void;
  onPlay: (req: PlayRequest) => void;
}

function dedupProviders(list: TmdbProvider[]): TmdbProvider[] {
  const seen = new Set<number>();
  return list.filter((p) => {
    if (seen.has(p.provider_id)) return false;
    seen.add(p.provider_id);
    return true;
  });
}

export function ClassicDetailView({ type, id, onBack, onSelectMedia, onPlay }: DetailViewProps) {
  const tracker = useTracker();
  const [detail, setDetail] = useState<TmdbDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seasonNum, setSeasonNum] = useState(1);
  const [episodes, setEpisodes] = useState<TmdbEpisode[]>([]);
  const [loadingSeason, setLoadingSeason] = useState(false);
  const [person, setPerson] = useState<TmdbPersonDetail | null>(null);
  const [trailerOpen, setTrailerOpen] = useState(false);

  const key = itemKey(type, id);
  const tracked = tracker.list[key];
  const [noteDraft, setNoteDraft] = useState(tracked?.note ?? "");
  const [dateDraft, setDateDraft] = useState(tracked?.watchedDate ?? "");
  const [reviewSaved, setReviewSaved] = useState(false);
  const [spoilerGuard, setSpoilerGuardState] = useState<boolean>(getSpoilerGuard);
  const [revealedEps, setRevealedEps] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setNoteDraft(tracked?.note ?? "");
    setDateDraft(tracked?.watchedDate ?? "");
  }, [key, tracked?.note, tracked?.watchedDate]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setPerson(null);
    setTrailerOpen(false);
    tmdbDetail(type, id)
      .then((d) => {
        if (!alive) return;
        setDetail(d);
        if (d.seasons?.length) setSeasonNum(d.seasons[0].season_number);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Detay yüklenemedi.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [type, id]);

  useEffect(() => {
    if (type !== "tv" || !detail?.seasons?.length) return;
    let alive = true;
    setLoadingSeason(true);
    tmdbSeason(id, seasonNum)
      .then((eps) => {
        if (alive) setEpisodes(eps);
      })
      .catch(() => {
        if (alive) setEpisodes([]);
      })
      .finally(() => {
        if (alive) setLoadingSeason(false);
      });
    return () => {
      alive = false;
    };
  }, [type, id, seasonNum, detail?.seasons?.length]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-muted">
        <Loader2 className="h-7 w-7 animate-spin text-accent" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="p-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-muted hover:text-fg"
        >
          <ArrowLeft className="h-4 w-4" /> Geri
        </button>
        <p className="mt-6 text-sm text-danger">{error || "İçerik bulunamadı."}</p>
      </div>
    );
  }

  const watchedSet = new Set(tracker.watched[key] ?? []);
  const savedProgress = tracker.progress[key];
  const favList = tracker.customLists.find((l) => l.id === FAVORITES_LIST_ID);
  const isFav = favList?.items.includes(key) ?? false;

  const baseTrackItem = {
    id: detail.id,
    type: detail.type,
    title: detail.title,
    originalTitle: detail.originalTitle,
    year: detail.year,
    poster: detail.poster,
    rating: detail.rating,
    runtime: detail.runtime,
    totalEpisodes: detail.numberOfEpisodes,
    genres: detail.genres.map((g) => g.name),
  };

  const streamProviders = dedupProviders([
    ...(detail.providersTR?.flatrate ?? []),
    ...(detail.providersTR?.free ?? []),
  ]);
  const rentBuyProviders = dedupProviders([
    ...(detail.providersTR?.rent ?? []),
    ...(detail.providersTR?.buy ?? []),
  ]);

  const allSeasonWatched =
    episodes.length > 0 &&
    episodes.every((ep) => watchedSet.has(epKey(ep.season_number, ep.episode_number)));

  if (person) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-6">
        <button
          type="button"
          onClick={() => setPerson(null)}
          className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-muted hover:text-fg"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {detail.title} sayfasına dön
        </button>

        <div className="mt-6 flex flex-col gap-6 sm:flex-row">
          {person.profile_path && (
            <img
              src={person.profile_path}
              alt={person.name}
              className="h-64 w-44 shrink-0 rounded-xl border border-line object-cover"
            />
          )}
          <div>
            <h1 className="font-display text-4xl text-fg">{person.name}</h1>
            <p className="mt-1 text-xs text-muted">
              {[person.birthday, person.place_of_birth].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-4 max-w-3xl text-sm leading-relaxed text-fg/85">
              {person.biography || "Türkçe biyografi bulunmuyor."}
            </p>
          </div>
        </div>

        <h2 className="mt-10 font-display text-2xl text-fg">Öne Çıkan Yapımları</h2>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
          {person.credits.map((c) => (
            <MediaCard key={`${c.type}:${c.id}`} item={c} onSelect={onSelectMedia} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="pb-16">
      <div className="relative overflow-hidden border-b border-line">
        {detail.backdrop && (
          <img
            src={detail.backdrop}
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-25 blur-[2px]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/80 to-bg/40" />

        <div className="relative mx-auto max-w-6xl px-6 py-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface/80 px-3 py-1.5 text-xs text-muted backdrop-blur hover:text-fg"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Geri
          </button>

          <div className="mt-6 flex flex-col gap-6 md:flex-row">
            {detail.poster && (
              <img
                src={detail.poster}
                alt={detail.title}
                className="w-48 shrink-0 self-start rounded-xl border border-line shadow-2xl md:w-56"
              />
            )}

            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="rounded bg-surface-2 px-2 py-0.5 uppercase text-fg">
                  {detail.type === "tv" ? "Dizi" : "Film"}
                </span>
                {detail.year && <span>{detail.year}</span>}
                {detail.runtime && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> {detail.runtime} dk
                  </span>
                )}
                {detail.rating > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-accent">
                    <Star className="h-3.5 w-3.5 fill-accent" /> {detail.rating.toFixed(1)}
                  </span>
                )}
              </div>

              <h1 className="mt-2 font-display text-4xl tracking-tight text-fg sm:text-5xl">
                {detail.title}
              </h1>
              {detail.tagline && (
                <p className="mt-1 text-sm italic text-muted">{detail.tagline}</p>
              )}

              <div className="mt-3 flex flex-wrap gap-1.5">
                {detail.genres.map((g) => (
                  <span
                    key={g.id}
                    className="rounded-full border border-line bg-surface/80 px-2.5 py-0.5 text-xs text-muted"
                  >
                    {g.name}
                  </span>
                ))}
              </div>

              <p className="mt-4 max-w-3xl text-sm leading-relaxed text-fg/85">
                {detail.overview || "Özet bilgisi bulunmuyor."}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    onPlay({
                      title: detail.title,
                      originalTitle: detail.originalTitle,
                      originalLanguage: detail.originalLanguage,
                      tmdbId: detail.id,
                      mediaType: detail.type,
                      season: detail.type === "tv" ? (savedProgress?.season ?? 1) : undefined,
                      episode: detail.type === "tv" ? (savedProgress?.episode ?? 1) : undefined,
                      poster: detail.poster,
                      runtime: detail.runtime,
                      resumeAt: savedProgress?.position,
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:brightness-110"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {detail.type === "tv"
                    ? savedProgress?.season
                      ? `Devam Et (S${savedProgress.season}E${savedProgress.episode})`
                      : "S1E1 İzle (Reklamsız)"
                    : savedProgress?.position
                      ? "Kaldığın Yerden İzle"
                      : "Şimdi İzle (Reklamsız)"}
                </button>

                {(["plan", "watching", "done"] as WatchStatus[]).map((st) => {
                  const active = tracked?.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setItemStatus(baseTrackItem, st)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
                        active
                          ? "border-accent bg-accent/15 text-accent"
                          : "border-line bg-surface text-muted hover:text-fg"
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      {STATUS_LABEL[st]}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => toggleInCustomList(FAVORITES_LIST_ID, baseTrackItem)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs transition ${
                    isFav
                      ? "border-danger/60 bg-danger/15 text-danger"
                      : "border-line bg-surface text-muted hover:text-fg"
                  }`}
                  title="Favorilere ekle/çıkar"
                >
                  <Heart className={`h-3.5 w-3.5 ${isFav ? "fill-current" : ""}`} />
                  Favori
                </button>

                {tracker.customLists.length > 1 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (!e.target.value) return;
                      toggleInCustomList(e.target.value, baseTrackItem);
                      e.target.value = "";
                    }}
                    className="rounded-xl border border-line bg-surface px-3 py-2 text-xs text-muted"
                  >
                    <option value="">+ Listeye Ekle</option>
                    {tracker.customLists
                      .filter((l) => l.id !== FAVORITES_LIST_ID)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.items.includes(key) ? "✓ " : ""}
                          {l.name}
                        </option>
                      ))}
                  </select>
                )}

                {tracked && (
                  <button
                    type="button"
                    onClick={() => removeTrackedItem(detail.type, detail.id)}
                    className="rounded-xl border border-line bg-surface p-2 text-muted hover:border-danger/50 hover:text-danger"
                    title="Listemden çıkar"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}

                {detail.trailerKey && (
                  <button
                    type="button"
                    onClick={() => setTrailerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-muted hover:border-accent/60 hover:text-fg"
                  >
                    <Play className="h-3.5 w-3.5" /> Fragmanı İzle
                  </button>
                )}
              </div>

              {/* Kişisel puan, tarih ve not */}
              <div className="mt-5 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface/70 p-3 text-xs">
                <span className="font-medium text-muted">Puanım:</span>
                <select
                  value={tracked?.userRating ?? ""}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : undefined;
                    setItemReview(baseTrackItem, val, noteDraft, dateDraft);
                  }}
                  className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs text-fg focus:border-accent focus:outline-none"
                >
                  <option value="">Puan yok</option>
                  {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} / 10
                    </option>
                  ))}
                </select>
                <input
                  type="date" max={todayInTurkey()}
                  value={dateDraft}
                  onChange={(e) => {
                    if (!e.target.validity.valid) return;
                    setDateDraft(e.target.value);
                    setItemReview(baseTrackItem, tracked?.userRating, noteDraft, e.target.value);
                  }}
                  className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-xs text-fg focus:border-accent focus:outline-none"
                  title="İzleme tarihi (İzleme Günlüğü)"
                />
                <input
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setItemReview(baseTrackItem, tracked?.userRating, noteDraft, dateDraft);
                      setReviewSaved(true);
                      window.setTimeout(() => setReviewSaved(false), 1500);
                    }
                  }}
                  placeholder="Kısa kişisel not ekle…"
                  className="min-w-[180px] flex-1 rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs text-fg placeholder:text-muted focus:border-accent focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    setItemReview(baseTrackItem, tracked?.userRating, noteDraft, dateDraft);
                    setReviewSaved(true);
                    window.setTimeout(() => setReviewSaved(false), 1500);
                  }}
                  className="rounded-lg border border-line bg-surface-2 px-3 py-1 text-xs text-fg hover:border-accent"
                >
                  {reviewSaved ? "Kaydedildi" : "Notu Kaydet"}
                </button>
              </div>

              <ViewingDates card={baseTrackItem} />

              {detail.providersTR && (
                <div className="mt-5 space-y-3 rounded-xl border border-line bg-surface/70 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted">
                    Türkiye’de Nerede İzlenir? (JustWatch / TMDB)
                  </p>
                  {streamProviders.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] text-muted">Abonelik / Ücretsiz</p>
                      <div className="flex flex-wrap gap-2.5">
                        {streamProviders.map((p) => (
                          <div
                            key={p.provider_id}
                            className="flex items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 py-1.5 text-xs"
                          >
                            <img
                              src={tmdbImg(p.logo_path, "w185") ?? ""}
                              alt={p.provider_name}
                              className="h-5 w-5 rounded"
                            />
                            <span>{p.provider_name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {rentBuyProviders.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-[11px] text-muted">Kiralama / Satın Alma</p>
                      <div className="flex flex-wrap gap-2.5">
                        {rentBuyProviders.map((p) => (
                          <div
                            key={p.provider_id}
                            className="flex items-center gap-2 rounded-lg border border-line bg-surface-2/70 px-2.5 py-1.5 text-xs text-fg/85"
                          >
                            <img
                              src={tmdbImg(p.logo_path, "w185") ?? ""}
                              alt={p.provider_name}
                              className="h-5 w-5 rounded"
                            />
                            <span>{p.provider_name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {streamProviders.length === 0 && rentBuyProviders.length === 0 && (
                    <span className="text-xs text-muted">
                      Türkiye’de abonelik veya mağaza platformlarında kayıtlı değil; yerel kaynaklardan izleyebilirsiniz.
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-10 px-6 pt-8">
        {detail.type === "tv" && detail.seasons && detail.seasons.length > 0 && (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-2xl text-fg">Sezonlar ve Bölümler</h2>
                {episodes.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSeasonWatched(
                        baseTrackItem,
                        seasonNum,
                        episodes.map((e) => e.episode_number),
                        !allSeasonWatched,
                      )
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                      allSeasonWatched
                        ? "border-good/50 bg-good/15 text-good"
                        : "border-line bg-surface text-muted hover:border-accent hover:text-fg"
                    }`}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    {allSeasonWatched ? "Sezon İşaretini Kaldır" : "Tüm Sezonu İşaretle"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const next = !spoilerGuard;
                    setSpoilerGuardState(next);
                    setSpoilerGuard(next);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    spoilerGuard
                      ? "border-accent/50 bg-accent/15 text-accent"
                      : "border-line bg-surface text-muted hover:text-fg"
                  }`}
                  title="İzlenmemiş bölümlerin özetini gizler"
                >
                  {spoilerGuard ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  Spoiler Koruması
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {detail.seasons.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSeasonNum(s.season_number)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      seasonNum === s.season_number
                        ? "bg-accent text-accent-ink"
                        : "border border-line bg-surface text-muted hover:text-fg"
                    }`}
                  >
                    Sezon {s.season_number}
                  </button>
                ))}
              </div>
            </div>

            {loadingSeason ? (
              <div className="py-8 text-center text-muted">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-accent" />
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-2.5">
                {episodes.map((ep, idx) => {
                  const ek = epKey(ep.season_number, ep.episode_number);
                  const watched = watchedSet.has(ek);
                  const hideSpoiler = spoilerGuard && !watched && !revealedEps.has(ek);
                  const nextInSeason = episodes[idx + 1];
                  return (
                    <div
                      key={ep.id}
                      data-episode={ek}
                      className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 rounded-xl border border-line bg-surface p-3 transition hover:border-line/80"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            toggleEpisodeWatched(
                              baseTrackItem,
                              ep.season_number,
                              ep.episode_number,
                            )
                          }
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
                            watched
                              ? "border-good bg-good/20 text-good"
                              : "border-line bg-surface-2 text-muted hover:text-fg"
                          }`}
                          title={watched ? "İzlendi işaretini kaldır" : "İzlendi işaretle"}
                        >
                          {watched ? <Check className="h-4 w-4" /> : <Plus className="h-3.5 w-3.5" />}
                        </button>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-fg">
                            <span className="mr-2 text-accent">
                              S{ep.season_number}E{ep.episode_number}
                            </span>
                            {ep.name}
                          </p>
                          <p className="line-clamp-1 text-xs text-muted">
                            {ep.air_date || "Tarih yok"}
                            {ep.runtime ? ` · ${ep.runtime} dk` : ""}
                            {ep.overview && (
                              <span
                                onClick={() => {
                                  if (!hideSpoiler) return;
                                  setRevealedEps((prev) => new Set(prev).add(ek));
                                }}
                                title={hideSpoiler ? "Özeti görmek için tıkla" : undefined}
                                className={
                                  hideSpoiler
                                    ? "ml-1 inline-block cursor-pointer select-none blur-sm transition hover:blur-none"
                                    : ""
                                }
                              >
                                {" · "}
                                {ep.overview}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 pl-10 sm:gap-4 sm:pl-0">
                        <ViewingDates card={baseTrackItem} episode={ek} />
                        <button
                          type="button"
                          onClick={() =>
                            onPlay({
                              title: detail.title,
                              originalTitle: detail.originalTitle,
                              originalLanguage: detail.originalLanguage,
                              tmdbId: detail.id,
                              mediaType: "tv",
                              season: ep.season_number,
                              episode: ep.episode_number,
                              resumeAt: tracker.progress[`${key}:${ek}`]?.position,
                              poster: detail.poster,
                              runtime: ep.runtime ?? detail.runtime,
                              nextEpisode: nextInSeason
                                ? {
                                    season: nextInSeason.season_number,
                                    episode: nextInSeason.episode_number,
                                    title: nextInSeason.name,
                                  }
                                : undefined,
                            })
                          }
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-1.5 text-xs font-medium text-fg transition hover:bg-accent hover:text-accent-ink"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" /> İzle
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {detail.cast.length > 0 && (
          <section>
            <h2 className="font-display text-2xl text-fg">Oyuncular</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {detail.cast.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void tmdbPerson(c.id).then(setPerson)}
                  className="group rounded-xl border border-line bg-surface p-2 text-left transition hover:border-accent/50"
                >
                  <div className="aspect-[3/4] overflow-hidden rounded-lg bg-surface-2">
                    {c.profile_path && (
                      <img
                        src={tmdbImg(c.profile_path, "w185") ?? ""}
                        alt={c.name}
                        className="h-full w-full object-cover transition group-hover:scale-105"
                      />
                    )}
                  </div>
                  <p className="mt-2 truncate text-xs font-medium text-fg group-hover:text-accent">
                    {c.name}
                  </p>
                  <p className="truncate text-[11px] text-muted">{c.character}</p>
                </button>
              ))}
            </div>
          </section>
        )}

        {detail.similar.length > 0 && (
          <section>
            <h2 className="font-display text-2xl text-fg">Benzer Yapımlar</h2>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 md:grid-cols-6">
              {detail.similar.map((s) => (
                <MediaCard key={`${s.type}:${s.id}`} item={s} onSelect={onSelectMedia} />
              ))}
            </div>
          </section>
        )}
      </div>

      {trailerOpen && detail.trailerKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-line bg-bg shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="truncate text-sm font-medium text-fg">{detail.title} · Fragman</p>
              <div className="flex items-center gap-3">
                <a
                  href={`https://www.youtube.com/watch?v=${detail.trailerKey}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-muted hover:text-accent"
                >
                  YouTube’da Aç <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setTrailerOpen(false)}
                  className="rounded-lg p-1 text-muted hover:bg-surface hover:text-fg"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                title={`${detail.title} Fragman`}
                src={`https://www.youtube-nocookie.com/embed/${detail.trailerKey}?autoplay=1`}
                allow="autoplay; encrypted-media; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
