import React, { useMemo, useState } from 'react';
import {
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  Tv,
  Star,
  Award,
  Share2,
  Check,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const Wrapped2026Modal: React.FC = () => {
  const {
    isWrappedModalOpen,
    setWrappedModalOpen,
    watchHistory,
    mediaList,
    currentUser,
    resolvePosterUrl,
  } = useApp();

  const [slideIndex, setSlideIndex] = useState(0);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const wrappedData = useMemo(() => {
    const logs2026 = watchHistory.filter((h) => (h.watchedAt || '').startsWith('2026'));
    const activeLogs = logs2026.length > 0 ? logs2026 : watchHistory;
    const isUsingArchiveFallback = logs2026.length === 0;

    const mediaMap = new Map<string, (typeof mediaList)[number]>();
    mediaList.forEach((m) => {
      mediaMap.set(m.id, m);
      if (m.imdbId) mediaMap.set(m.imdbId, m);
      if (m.tmdbId) mediaMap.set(String(m.tmdbId), m);
    });

    let movieCount = 0;
    let episodeCount = 0;
    let totalMinutes = 0;
    let ratingSum = 0;
    let ratingCount = 0;

    const genreCounts = new Map<string, number>();
    const directorCounts = new Map<string, number>();
    const actorCounts = new Map<string, { name: string; count: number; photoUrl?: string }>();
    const bestRatedMap = new Map<
      string,
      { id: string; title: string; posterUrl: string; rating: number; year: number }
    >();

    activeLogs.forEach((entry) => {
      const media = mediaMap.get(entry.mediaId);
      if (entry.mediaType === 'movie') {
        movieCount += 1;
        totalMinutes += media?.runtimeMinutes || 120;
      } else {
        episodeCount += 1;
        totalMinutes += media?.runtimeMinutes && media.runtimeMinutes < 90 ? media.runtimeMinutes : 45;
      }

      const normRating =
        entry.userRating > 0
          ? entry.userRating > 5
            ? entry.userRating / 2
            : entry.userRating
          : 0;
      if (normRating > 0) {
        ratingSum += normRating;
        ratingCount += 1;
      }

      if (media) {
        media.genres.forEach((g) => genreCounts.set(g, (genreCounts.get(g) || 0) + 1));
        if (media.director && media.director.toLowerCase() !== 'director') {
          const primaryDir = media.director.split(',')[0].trim();
          if (primaryDir) {
            directorCounts.set(primaryDir, (directorCounts.get(primaryDir) || 0) + 1);
          }
        }
        (media.cast || []).slice(0, 4).forEach((c) => {
          const prev = actorCounts.get(c.name);
          actorCounts.set(c.name, {
            name: c.name,
            count: (prev?.count || 0) + 1,
            photoUrl: prev?.photoUrl || c.photoUrl,
          });
        });
      }

      if (normRating >= 3.5 || !bestRatedMap.has(entry.mediaId)) {
        const prev = bestRatedMap.get(entry.mediaId);
        if (!prev || normRating > prev.rating) {
          bestRatedMap.set(entry.mediaId, {
            id: entry.mediaId,
            title: entry.mediaTitle.replace(/\s*\(S\d+:E\d+.*?\)$/, ''),
            posterUrl: media?.posterUrl || entry.posterUrl,
            rating: normRating,
            year: entry.releaseYear,
          });
        }
      }
    });

    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([genre, count]) => ({ genre, count }));

    const topDirectors = Array.from(directorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, count]) => ({ name, count }));

    const topActors = Array.from(actorCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    const topFavorites = Array.from(bestRatedMap.values())
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 4);

    const totalHours = Math.round(totalMinutes / 60);
    const avgRating = ratingCount > 0 ? ratingSum / ratingCount : 0;

    let personaTitle = 'Midnight Auteur';
    let personaDesc = 'Drawn to bold storytelling, atmospheric worlds, and unforgettable performances.';
    if (episodeCount > movieCount * 2) {
      personaTitle = 'Binge Architect';
      personaDesc = 'Lives for serialized tension, deep lore, and finishing entire seasons in a weekend.';
    } else if (topGenres[0]?.genre === 'Science Fiction' || topGenres[0]?.genre === 'Sci-Fi') {
      personaTitle = 'Futurist Explorer';
      personaDesc = 'Drawn to cosmic scale, high-concept sci-fi, and boundary-pushing soundscapes.';
    } else if (avgRating >= 4.2 && movieCount >= 3) {
      personaTitle = 'Critique Purist';
      personaDesc = 'Curates high-craft cinema and rewards precision filmmaking with discerning scores.';
    }

    return {
      isUsingArchiveFallback,
      totalLogs: activeLogs.length,
      movieCount,
      episodeCount,
      totalHours,
      avgRating,
      topGenres,
      topDirectors,
      topActors,
      topFavorites,
      personaTitle,
      personaDesc,
    };
  }, [watchHistory, mediaList]);

  if (!isWrappedModalOpen) return null;

  const totalSlides = 5;
  const goNext = () => setSlideIndex((i) => Math.min(totalSlides - 1, i + 1));
  const goPrev = () => setSlideIndex((i) => Math.max(0, i - 1));

  const handleShareCopy = async () => {
    const text = `My 2026 CinePulse Wrapped (${currentUser.handle}): ${wrappedData.totalHours}h watched across ${wrappedData.movieCount} films & ${wrappedData.episodeCount} episodes · #1 Genre: ${
      wrappedData.topGenres[0]?.genre || 'Cinema'
    } · Persona: ${wrappedData.personaTitle}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/95 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="relative w-full max-w-md h-[640px] max-h-[90vh] flex flex-col bg-[#09090B] border border-[#F5C518]/40 rounded-3xl shadow-2xl overflow-hidden">
        {/* Story Progress Bars */}
        <div className="shrink-0 px-4 pt-4 pb-2 space-y-3 bg-gradient-to-b from-black/90 to-transparent z-20">
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from({ length: totalSlides }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setSlideIndex(idx)}
                aria-label={`Slide ${idx + 1}`}
                className="h-1 rounded-full bg-white/20 overflow-hidden"
              >
                <div
                  className={`h-full transition-all duration-300 ${
                    idx <= slideIndex ? 'w-full bg-[#F5C518]' : 'w-0 bg-[#F5C518]'
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#F5C518]" />
              <span className="text-xs font-black uppercase tracking-widest text-[#F5C518]">
                2026 Wrapped
              </span>
              {wrappedData.isUsingArchiveFallback && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                  Archive Preview
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setWrappedModalOpen(false)}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-[#F5C518] hover:text-black text-white flex items-center justify-center transition-colors"
              aria-label="Close 2026 Wrapped"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Slide Body */}
        <div className="relative flex-1 overflow-y-auto px-6 py-4 flex flex-col justify-center no-scrollbar">
          {slideIndex === 0 && (
            <div className="space-y-6 text-center view-enter">
              <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#9BA1A6]">
                Total Time In Frame
              </span>
              <div>
                <div className="text-6xl font-black font-mono tabular-nums text-[#F5C518]">
                  {wrappedData.totalHours}h
                </div>
                <p className="text-sm text-white/85 font-semibold mt-1">
                  Across {wrappedData.totalLogs} logged watches
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2.5 pt-2">
                <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.1]">
                  <Film className="w-4 h-4 text-[#F5C518] mx-auto mb-1" />
                  <span className="text-lg font-black font-mono text-white block">
                    {wrappedData.movieCount}
                  </span>
                  <span className="text-[10px] text-[#9BA1A6] uppercase">Films</span>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.1]">
                  <Tv className="w-4 h-4 text-amber-200 mx-auto mb-1" />
                  <span className="text-lg font-black font-mono text-white block">
                    {wrappedData.episodeCount}
                  </span>
                  <span className="text-[10px] text-[#9BA1A6] uppercase">Episodes</span>
                </div>
                <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.1]">
                  <Star className="w-4 h-4 text-[#F5C518] fill-current mx-auto mb-1" />
                  <span className="text-lg font-black font-mono text-white block">
                    {wrappedData.avgRating > 0 ? wrappedData.avgRating.toFixed(1) : '—'}
                  </span>
                  <span className="text-[10px] text-[#9BA1A6] uppercase">Avg ★</span>
                </div>
              </div>
            </div>
          )}

          {slideIndex === 1 && (
            <div className="space-y-5 view-enter">
              <div className="text-center space-y-1">
                <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#9BA1A6]">
                  Your Top Genre
                </span>
                <h3 className="text-3xl font-black text-[#F5C518]">
                  {wrappedData.topGenres[0]?.genre || 'Cinema'}
                </h3>
              </div>

              <div className="space-y-3 pt-2">
                {wrappedData.topGenres.length === 0 ? (
                  <p className="text-xs text-center text-[#9BA1A6]">
                    Log more movies and episodes to reveal your genre breakdown.
                  </p>
                ) : (
                  wrappedData.topGenres.map((g, idx) => {
                    const max = wrappedData.topGenres[0].count || 1;
                    const pct = Math.max(20, Math.round((g.count / max) * 100));
                    return (
                      <div key={g.genre} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-white">
                            #{idx + 1} {g.genre}
                          </span>
                          <span className="font-mono text-[#F5C518]">{g.count} logs</span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full bg-[#F5C518] rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {slideIndex === 2 && (
            <div className="space-y-4 view-enter">
              <div className="text-center">
                <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#9BA1A6]">
                  Standout Favorites
                </span>
                <h3 className="text-xl font-black text-white mt-1">
                  Your Highest-Rated Picks
                </h3>
              </div>

              {wrappedData.topFavorites.length === 0 ? (
                <p className="text-xs text-center text-[#9BA1A6]">
                  Rate titles in your Diary to spotlight your 2026 favorites.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {wrappedData.topFavorites.map((fav) => (
                    <div
                      key={fav.id}
                      className="bg-black border border-white/[0.12] rounded-xl overflow-hidden"
                    >
                      <div className="relative aspect-[2/3] bg-neutral-900">
                        <img
                          src={resolvePosterUrl(fav.id, fav.posterUrl)}
                          alt={fav.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {fav.rating > 0 && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/85 border border-[#F5C518]/40 text-[#F5C518] text-[10px] font-mono font-black">
                            ★ {fav.rating.toFixed(1)}
                          </span>
                        )}
                      </div>
                      <div className="p-2">
                        <span className="text-xs font-bold text-white truncate block">
                          {fav.title}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {slideIndex === 3 && (
            <div className="space-y-5 view-enter">
              <div className="text-center">
                <span className="text-xs font-mono uppercase tracking-[0.2em] text-[#9BA1A6]">
                  Most Watched Talent
                </span>
                <h3 className="text-xl font-black text-white mt-1">
                  Auteurs &amp; Stars
                </h3>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-black/75 border border-white/[0.1]">
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#F5C518] block mb-2">
                    Top Directors / Creators
                  </span>
                  {wrappedData.topDirectors.length === 0 ? (
                    <p className="text-xs text-[#9BA1A6]">Watch more titles to unlock director stats.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {wrappedData.topDirectors.map((d, i) => (
                        <div key={d.name} className="flex items-center justify-between text-xs">
                          <span className="font-bold text-white">
                            #{i + 1} {d.name}
                          </span>
                          <span className="font-mono text-[#9BA1A6]">{d.count} titles</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-black/75 border border-white/[0.1]">
                  <span className="text-[10px] font-black uppercase tracking-widest text-[#F5C518] block mb-2">
                    Most Featured Cast
                  </span>
                  {wrappedData.topActors.length === 0 ? (
                    <p className="text-xs text-[#9BA1A6]">Watch more titles to unlock cast stats.</p>
                  ) : (
                    <div className="space-y-2">
                      {wrappedData.topActors.map((a) => (
                        <div key={a.name} className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            {a.photoUrl && (
                              <img
                                src={a.photoUrl}
                                alt={a.name}
                                referrerPolicy="no-referrer"
                                className="w-7 h-7 rounded-full object-cover object-[50%_18%] border border-white/15 shrink-0"
                              />
                            )}
                            <span className="font-bold text-white truncate">{a.name}</span>
                          </div>
                          <span className="font-mono text-[#9BA1A6] shrink-0">{a.count} titles</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {slideIndex === 4 && (
            <div className="space-y-5 text-center view-enter">
              <div className="w-16 h-16 rounded-2xl bg-[#F5C518] text-black flex items-center justify-center mx-auto shadow-[0_0_32px_rgba(245,197,24,0.35)]">
                <Award className="w-8 h-8 stroke-[2.25]" />
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#F5C518]">
                  Your 2026 Persona
                </span>
                <h3 className="text-3xl font-black text-white">{wrappedData.personaTitle}</h3>
                <p className="text-xs sm:text-sm text-[#cbd5e1] leading-relaxed max-w-xs mx-auto">
                  {wrappedData.personaDesc}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-black/80 border border-[#F5C518]/30 text-left space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#9BA1A6]">Member</span>
                  <span className="font-mono font-bold text-white">{currentUser.handle}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#9BA1A6]">Total Watched</span>
                  <span className="font-mono font-bold text-[#F5C518]">{wrappedData.totalHours}h</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#9BA1A6]">Top Genre</span>
                  <span className="font-bold text-white">{wrappedData.topGenres[0]?.genre || 'Cinema'}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleShareCopy}
                className="w-full h-11 rounded-xl bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-transform active:scale-95"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Copied 2026 Summary!</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    <span>Copy 2026 Wrapped Summary</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Footer Story Navigation */}
        <div className="shrink-0 px-5 py-4 border-t border-white/[0.08] bg-black/80 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={slideIndex === 0}
            onClick={goPrev}
            className="h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 disabled:pointer-events-none border border-white/[0.12] text-xs font-bold text-white inline-flex items-center gap-1"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back</span>
          </button>

          <span className="text-xs font-mono text-[#9BA1A6] tabular-nums">
            {slideIndex + 1} / {totalSlides}
          </span>

          {slideIndex < totalSlides - 1 ? (
            <button
              type="button"
              onClick={goNext}
              className="h-10 px-4 rounded-xl bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider inline-flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4 stroke-[3]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setWrappedModalOpen(false)}
              className="h-10 px-4 rounded-xl bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
