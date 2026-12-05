import React, { useEffect, useMemo, useState } from 'react';
import { X, Sparkles, Film, Star, Heart, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaType, MemberFullProfile, TopFourItem } from '../types';

interface TasteMatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: MemberFullProfile;
  onOpenTitle: (id: string, mediaType: MediaType, seed?: Partial<TopFourItem>) => void;
}

export const TasteMatchModal: React.FC<TasteMatchModalProps> = ({
  isOpen,
  onClose,
  member,
  onOpenTitle,
}) => {
  const { currentUser, watchHistory, mediaList, resolvePosterUrl } = useApp();
  const [animatedPct, setAnimatedPct] = useState(0);

  const matchAnalysis = useMemo(() => {
    const mediaMap = new Map<string, (typeof mediaList)[number]>();
    mediaList.forEach((m) => {
      mediaMap.set(m.id, m);
      if (m.imdbId) mediaMap.set(m.imdbId, m);
      if (m.tmdbId) mediaMap.set(String(m.tmdbId), m);
    });

    const myGenreVec = new Map<string, number>();
    const myWatchedSet = new Set<string>();
    const myTitleMap = new Map<string, { id: string; title: string; mediaType: MediaType; posterUrl: string; rating: number }>();

    currentUser.favoriteFourIds.forEach((fid) => {
      myWatchedSet.add(fid);
      const m = mediaMap.get(fid);
      if (m) {
        myTitleMap.set(m.id, {
          id: m.id,
          title: m.title,
          mediaType: m.mediaType,
          posterUrl: m.posterUrl,
          rating: 5,
        });
        m.genres.forEach((g) => myGenreVec.set(g, (myGenreVec.get(g) || 0) + 2.5));
      }
    });

    watchHistory.forEach((h) => {
      myWatchedSet.add(h.mediaId);
      const m = mediaMap.get(h.mediaId);
      const weight = h.userRating >= 4 ? 2 : h.userRating > 0 ? 1.2 : 1;
      if (m) {
        m.genres.forEach((g) => myGenreVec.set(g, (myGenreVec.get(g) || 0) + weight));
        myTitleMap.set(m.id, {
          id: m.id,
          title: m.title,
          mediaType: m.mediaType,
          posterUrl: m.posterUrl,
          rating: h.userRating,
        });
      } else {
        myTitleMap.set(h.mediaId, {
          id: h.mediaId,
          title: h.mediaTitle,
          mediaType: h.mediaType,
          posterUrl: h.posterUrl,
          rating: h.userRating,
        });
      }
    });

    const theirGenreVec = new Map<string, number>();
    const theirWatchedSet = new Set<string>();
    const theirItemMap = new Map<
      string,
      { id: string; title: string; mediaType: MediaType; posterUrl: string; rating: number; releaseYear: number }
    >();

    member.topFour.forEach((tf) => {
      theirWatchedSet.add(tf.id);
      const m = mediaMap.get(tf.id);
      if (m) {
        m.genres.forEach((g) => theirGenreVec.set(g, (theirGenreVec.get(g) || 0) + 2.5));
      }
      theirItemMap.set(tf.id, {
        id: tf.id,
        title: tf.title,
        mediaType: tf.mediaType,
        posterUrl: tf.posterUrl,
        rating: 5,
        releaseYear: tf.releaseYear || 2024,
      });
    });

    member.allHistory.forEach((h) => {
      theirWatchedSet.add(h.mediaId);
      const m = mediaMap.get(h.mediaId);
      const normRating = h.userRating > 5 ? h.userRating / 2 : h.userRating;
      const weight = normRating >= 4 ? 2 : normRating > 0 ? 1.2 : 1;
      if (m) {
        m.genres.forEach((g) => theirGenreVec.set(g, (theirGenreVec.get(g) || 0) + weight));
      }
      const existing = theirItemMap.get(h.mediaId);
      if (!existing || normRating > existing.rating) {
        theirItemMap.set(h.mediaId, {
          id: h.mediaId,
          title: h.mediaTitle,
          mediaType: h.mediaType,
          posterUrl: h.posterUrl,
          rating: normRating,
          releaseYear: h.releaseYear || 2024,
        });
      }
    });

    // Cosine similarity between genre vectors
    const allGenres = new Set([...myGenreVec.keys(), ...theirGenreVec.keys()]);
    let dot = 0;
    let magA = 0;
    let magB = 0;
    const sharedGenres: { genre: string; score: number }[] = [];

    allGenres.forEach((g) => {
      const a = myGenreVec.get(g) || 0;
      const b = theirGenreVec.get(g) || 0;
      dot += a * b;
      magA += a * a;
      magB += b * b;
      if (a > 0 && b > 0) {
        sharedGenres.push({ genre: g, score: Math.min(a, b) });
      }
    });

    sharedGenres.sort((x, y) => y.score - x.score);

    const sharedTitles: {
      id: string;
      title: string;
      mediaType: MediaType;
      posterUrl: string;
      releaseYear: number;
    }[] = [];

    const unwatchedRecs: {
      id: string;
      title: string;
      mediaType: MediaType;
      posterUrl: string;
      rating: number;
      releaseYear: number;
    }[] = [];

    theirItemMap.forEach((item) => {
      const myNormTitleMatch = Array.from(myTitleMap.values()).some(
        (mine) => mine.id === item.id || mine.title.toLowerCase() === item.title.toLowerCase()
      );
      if (myWatchedSet.has(item.id) || myNormTitleMatch) {
        sharedTitles.push({
          id: item.id,
          title: item.title,
          mediaType: item.mediaType,
          posterUrl: item.posterUrl,
          releaseYear: item.releaseYear,
        });
      } else if (item.rating >= 3.5 || member.topFour.some((t) => t.id === item.id)) {
        unwatchedRecs.push(item);
      }
    });

    unwatchedRecs.sort((a, b) => b.rating - a.rating);

    const cosine = magA > 0 && magB > 0 ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0.45;
    const titleBonus = Math.min(18, sharedTitles.length * 4);
    const rawPct = Math.round(Math.min(98, Math.max(38, cosine * 78 + titleBonus + (sharedGenres.length > 0 ? 10 : 0))));

    return {
      matchPercent: rawPct,
      sharedTitles: sharedTitles.slice(0, 8),
      sharedGenres: sharedGenres.slice(0, 5).map((s) => s.genre),
      unwatchedRecs: unwatchedRecs.slice(0, 6),
    };
  }, [currentUser.favoriteFourIds, watchHistory, mediaList, member]);

  useEffect(() => {
    if (!isOpen) {
      setAnimatedPct(0);
      return;
    }
    const target = matchAnalysis.matchPercent;
    const duration = 750;
    const start = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedPct(Math.round(eased * target));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, matchAnalysis.matchPercent]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-150"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="relative w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#09090B] border border-[#F5C518]/35 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 bg-black/60">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#F5C518]" />
            <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
              Cinema Taste Match
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors"
            aria-label="Close Taste Match"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 no-scrollbar">
          {/* Dual Avatars + Animated Percentage Hero */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-[#F5C518]/15 via-black to-black border border-[#F5C518]/30 text-center space-y-4">
            <div className="flex items-center justify-center gap-4">
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover object-[50%_18%] border-2 border-[#F5C518]"
              />
              <div className="w-9 h-9 rounded-full bg-[#F5C518] text-black flex items-center justify-center font-black shadow-lg">
                <Heart className="w-4 h-4 fill-current" />
              </div>
              <img
                src={member.photoURL}
                alt={member.displayName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover object-[50%_18%] border-2 border-[#F5C518]"
              />
            </div>

            <div>
              <div className="text-5xl sm:text-6xl font-black font-mono tabular-nums text-[#F5C518] tracking-tight">
                {animatedPct}%
              </div>
              <p className="text-xs sm:text-sm text-white/85 font-semibold mt-1">
                Taste Compatibility with {member.displayName}
              </p>
            </div>

            {matchAnalysis.sharedGenres.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                {matchAnalysis.sharedGenres.map((g) => (
                  <span
                    key={g}
                    className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.15] text-[11px] font-semibold text-white"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Shared Movies & Shows */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Film className="w-4 h-4 text-[#F5C518]" />
              <h4 className="text-xs font-black uppercase tracking-widest text-white">
                Shared Movies &amp; Shows ({matchAnalysis.sharedTitles.length})
              </h4>
            </div>
            {matchAnalysis.sharedTitles.length === 0 ? (
              <p className="text-xs text-[#9BA1A6] p-4 rounded-xl bg-black/50 border border-white/[0.08]">
                No logged title overlaps yet — explore {member.displayName}&apos;s picks below to sync up!
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {matchAnalysis.sharedTitles.map((item) => (
                  <button
                    key={`shared_${item.id}`}
                    type="button"
                    onClick={() => onOpenTitle(item.id, item.mediaType, item)}
                    className="group text-left bg-black border border-white/[0.08] hover:border-[#F5C518] rounded-xl overflow-hidden transition-all"
                  >
                    <div className="aspect-[2/3] bg-neutral-900 overflow-hidden">
                      <img
                        src={resolvePosterUrl(item.id, item.posterUrl)}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="p-2">
                      <span className="text-[11px] font-bold text-white truncate block group-hover:text-[#F5C518]">
                        {item.title}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Unwatched Recommendations from Friend */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <ArrowRight className="w-4 h-4 text-[#F5C518]" />
              <h4 className="text-xs font-black uppercase tracking-widest text-white">
                Unwatched Picks From {member.displayName} ({matchAnalysis.unwatchedRecs.length})
              </h4>
            </div>
            {matchAnalysis.unwatchedRecs.length === 0 ? (
              <p className="text-xs text-[#9BA1A6] p-4 rounded-xl bg-black/50 border border-white/[0.08]">
                You&apos;ve already seen all of {member.displayName}&apos;s highest-rated titles!
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {matchAnalysis.unwatchedRecs.map((item) => (
                  <button
                    key={`rec_${item.id}`}
                    type="button"
                    onClick={() => onOpenTitle(item.id, item.mediaType, item)}
                    className="group flex items-center gap-3 p-2.5 rounded-xl bg-black/70 hover:bg-black border border-white/[0.08] hover:border-[#F5C518] text-left transition-all"
                  >
                    <img
                      src={resolvePosterUrl(item.id, item.posterUrl)}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-12 aspect-[2/3] object-cover rounded border border-white/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block truncate group-hover:text-[#F5C518]">
                        {item.title}
                      </span>
                      <span className="text-[10px] font-mono text-[#9BA1A6] block mt-0.5">
                        {item.releaseYear}
                      </span>
                      {item.rating > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-[#F5C518] mt-1">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          <span>{item.rating.toFixed(1)}</span>
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
