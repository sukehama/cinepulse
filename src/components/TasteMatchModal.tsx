import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Sparkles,
  Film,
  Star,
  Heart,
  ArrowRight,
  Bookmark,
  PartyPopper,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaItem, MediaType, MemberFullProfile, TopFourItem } from '../types';

interface TasteMatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  member: MemberFullProfile;
  onOpenTitle: (id: string, mediaType: MediaType, seed?: Partial<TopFourItem>) => void;
}

interface TitleCardItem {
  id: string;
  title: string;
  mediaType: MediaType;
  posterUrl: string;
  releaseYear: number;
  rating?: number;
}

export const TasteMatchModal: React.FC<TasteMatchModalProps> = ({
  isOpen,
  onClose,
  member,
  onOpenTitle,
}) => {
  const {
    currentUser,
    watchHistory,
    watchlist,
    mediaList,
    resolvePosterUrl,
    openWatchPartyWithFriend,
  } = useApp();
  const [animatedPct, setAnimatedPct] = useState(0);

  const matchAnalysis = useMemo(() => {
    const mediaMap = new Map<string, MediaItem>();
    mediaList.forEach((m) => {
      mediaMap.set(m.id, m);
      if (m.imdbId) mediaMap.set(m.imdbId, m);
      if (m.tmdbId) {
        mediaMap.set(String(m.tmdbId), m);
        mediaMap.set(`tmdb_${m.mediaType}_${m.tmdbId}`, m);
      }
      const titleKey = `${m.mediaType}::${m.title.trim().toLowerCase()}`;
      if (!mediaMap.has(titleKey)) mediaMap.set(titleKey, m);
    });

    const resolveMedia = (id: string, title?: string, type?: MediaType): MediaItem | undefined => {
      return (
        mediaMap.get(id) ||
        (title && type ? mediaMap.get(`${type}::${title.trim().toLowerCase()}`) : undefined) ||
        (title ? mediaMap.get(`movie::${title.trim().toLowerCase()}`) || mediaMap.get(`tv::${title.trim().toLowerCase()}`) : undefined)
      );
    };

    const getNormalizedKeys = (id: string, title?: string, media?: MediaItem): string[] => {
      const keys = new Set<string>();
      if (id) keys.add(id.toLowerCase());
      if (media?.id) keys.add(media.id.toLowerCase());
      if (media?.imdbId) keys.add(media.imdbId.toLowerCase());
      if (media?.tmdbId) keys.add(`tmdb_${media.mediaType}_${media.tmdbId}`);
      const cleanTitle = (media?.title || title || '').replace(/\s*\(S\d+:E\d+.*?\)$/i, '').trim().toLowerCase();
      if (cleanTitle) keys.add(`title:${cleanTitle}`);
      return Array.from(keys);
    };

    // --- 1. Current User Signals (Top 4 + History/Ratings + Watchlist + Genres + Directors) ---
    const myGenreVec = new Map<string, number>();
    const myDirectors = new Set<string>();
    const myWatchedKeySet = new Set<string>();
    const myRatingByKey = new Map<string, number>();
    const myWatchlistKeySet = new Set<string>();

    const addGenreAndDirector = (
      vec: Map<string, number>,
      dirSet: Set<string>,
      m: MediaItem | undefined,
      weight: number
    ) => {
      if (!m) return;
      (m.genres || []).forEach((g) => {
        if (!g || g === 'Cinema' || g === 'Series') return;
        vec.set(g, (vec.get(g) || 0) + weight);
      });
      if (m.director && m.director.toLowerCase() !== 'director') {
        m.director
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean)
          .slice(0, 2)
          .forEach((d) => dirSet.add(d));
      }
    };

    (currentUser.favoriteFourIds || []).forEach((fid) => {
      const m = resolveMedia(fid);
      getNormalizedKeys(fid, m?.title, m).forEach((k) => {
        myWatchedKeySet.add(k);
        myRatingByKey.set(k, Math.max(myRatingByKey.get(k) || 0, 5));
      });
      addGenreAndDirector(myGenreVec, myDirectors, m, 3.0);
    });

    (currentUser.topFour || []).forEach((tf) => {
      const m = resolveMedia(tf.id, tf.title, tf.mediaType);
      getNormalizedKeys(tf.id, tf.title, m).forEach((k) => {
        myWatchedKeySet.add(k);
        myRatingByKey.set(k, Math.max(myRatingByKey.get(k) || 0, 5));
      });
      addGenreAndDirector(myGenreVec, myDirectors, m, 3.0);
    });

    // Deduplicate history per title for fair genre weighting (avoids 73 episodes distorting cosine)
    const mySeenTitleKeys = new Set<string>();
    watchHistory.forEach((h) => {
      const m = resolveMedia(h.mediaId, h.mediaTitle, h.mediaType);
      const keys = getNormalizedKeys(h.mediaId, h.mediaTitle, m);
      const normRating = h.userRating > 0 ? (h.userRating > 5 ? h.userRating / 2 : h.userRating) : 0;
      keys.forEach((k) => {
        myWatchedKeySet.add(k);
        if (normRating > (myRatingByKey.get(k) || 0)) myRatingByKey.set(k, normRating);
      });
      const primaryKey = keys[keys.length - 1] || h.mediaId;
      if (!mySeenTitleKeys.has(primaryKey)) {
        mySeenTitleKeys.add(primaryKey);
        const weight = normRating >= 4 ? 2.4 : normRating > 0 ? 1.5 : 1.2;
        addGenreAndDirector(myGenreVec, myDirectors, m, weight);
      }
    });

    watchlist.forEach((wid) => {
      const m = resolveMedia(wid);
      getNormalizedKeys(wid, m?.title, m).forEach((k) => myWatchlistKeySet.add(k));
      addGenreAndDirector(myGenreVec, myDirectors, m, 1.0);
    });

    // --- 2. Friend Signals (Top 4 + History/Ratings + Watchlist + Genres + Directors) ---
    const theirGenreVec = new Map<string, number>();
    const theirDirectors = new Set<string>();
    const theirWatchedMap = new Map<string, TitleCardItem & { keys: string[] }>();
    const theirSeenTitleKeys = new Set<string>();

    (member.topFour || []).forEach((tf) => {
      const m = resolveMedia(tf.id, tf.title, tf.mediaType);
      const keys = getNormalizedKeys(tf.id, tf.title, m);
      addGenreAndDirector(theirGenreVec, theirDirectors, m, 3.0);
      const primaryKey = keys[keys.length - 1] || tf.id;
      theirWatchedMap.set(primaryKey, {
        id: m?.id || tf.id,
        title: m?.title || tf.title,
        mediaType: tf.mediaType,
        posterUrl: m?.posterUrl || tf.posterUrl,
        releaseYear: tf.releaseYear || m?.releaseYear || 2024,
        rating: 5,
        keys,
      });
    });

    (member.favoriteIds || []).forEach((fid) => {
      const m = resolveMedia(fid);
      if (!m) return;
      const keys = getNormalizedKeys(fid, m.title, m);
      const primaryKey = keys[keys.length - 1] || fid;
      if (!theirWatchedMap.has(primaryKey)) {
        addGenreAndDirector(theirGenreVec, theirDirectors, m, 3.0);
        theirWatchedMap.set(primaryKey, {
          id: m.id,
          title: m.title,
          mediaType: m.mediaType,
          posterUrl: m.posterUrl,
          releaseYear: m.releaseYear,
          rating: 5,
          keys,
        });
      }
    });

    member.allHistory.forEach((h) => {
      const cleanTitle = h.mediaTitle.replace(/\s*\(S\d+:E\d+.*?\)$/i, '').trim();
      const m = resolveMedia(h.mediaId, cleanTitle, h.mediaType);
      const keys = getNormalizedKeys(h.mediaId, cleanTitle, m);
      const primaryKey = keys[keys.length - 1] || h.mediaId;
      const normRating = h.userRating > 0 ? (h.userRating > 5 ? h.userRating / 2 : h.userRating) : 0;

      if (!theirSeenTitleKeys.has(primaryKey)) {
        theirSeenTitleKeys.add(primaryKey);
        const weight = normRating >= 4 ? 2.4 : normRating > 0 ? 1.5 : 1.2;
        addGenreAndDirector(theirGenreVec, theirDirectors, m, weight);
      }

      const prev = theirWatchedMap.get(primaryKey);
      if (!prev || normRating > (prev.rating || 0)) {
        theirWatchedMap.set(primaryKey, {
          id: m?.id || h.mediaId,
          title: m?.title || cleanTitle,
          mediaType: h.mediaType,
          posterUrl: m?.posterUrl || h.posterUrl,
          releaseYear: h.releaseYear || m?.releaseYear || 2024,
          rating: Math.max(normRating, prev?.rating || 0),
          keys,
        });
      }
    });

    // Friend's Watchlist Items + Mutual Watchlist Overlap
    const mutualWatchlist: TitleCardItem[] = [];
    const seenMutualKeys = new Set<string>();
    const theirWatchlistList: TopFourItem[] =
      member.watchlistItems && member.watchlistItems.length > 0
        ? member.watchlistItems
        : (member.watchlistIds || []).map((wid) => {
            const m = resolveMedia(wid);
            return {
              id: wid,
              ...(m?.imdbId ? { imdbId: m.imdbId } : {}),
              ...(m?.tmdbId ? { tmdbId: m.tmdbId } : {}),
              title: m?.title || wid,
              mediaType: m?.mediaType || 'movie',
              posterUrl: m?.posterUrl || '',
              releaseYear: m?.releaseYear || 2024,
            };
          });

    theirWatchlistList.forEach((wItem) => {
      const m = resolveMedia(wItem.id, wItem.title, wItem.mediaType);
      const keys = getNormalizedKeys(wItem.id, wItem.title, m);
      addGenreAndDirector(theirGenreVec, theirDirectors, m, 1.0);
      const primaryKey = keys[keys.length - 1] || wItem.id;
      const isMutual = keys.some((k) => myWatchlistKeySet.has(k));
      if (isMutual && !seenMutualKeys.has(primaryKey)) {
        seenMutualKeys.add(primaryKey);
        mutualWatchlist.push({
          id: m?.id || wItem.id,
          title: m?.title || wItem.title,
          mediaType: wItem.mediaType,
          posterUrl: m?.posterUrl || wItem.posterUrl,
          releaseYear: wItem.releaseYear || m?.releaseYear || 2024,
        });
      }
    });

    // --- 3. Compute Genre Cosine + Shared Directors + Overlap Signals ---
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

    const sharedDirectors = Array.from(myDirectors).filter((d) => theirDirectors.has(d));

    const sharedTitles: TitleCardItem[] = [];
    const unwatchedRecs: TitleCardItem[] = [];
    let ratingAlignmentBonus = 0;

    theirWatchedMap.forEach((item) => {
      const matchedKey = item.keys.find((k) => myWatchedKeySet.has(k));
      if (matchedKey) {
        sharedTitles.push(item);
        const myScore = myRatingByKey.get(matchedKey) || 0;
        const theirScore = item.rating || 0;
        if (myScore > 0 && theirScore > 0 && Math.abs(myScore - theirScore) <= 1.0) {
          ratingAlignmentBonus += 2.5;
        }
      } else if (
        (item.rating || 0) >= 3.5 ||
        member.topFour.some((t) => t.id === item.id) ||
        theirWatchedMap.size <= 6
      ) {
        unwatchedRecs.push(item);
      }
    });

    // If friend has few history logs, also surface top unwatched watchlist picks as recommendations
    if (unwatchedRecs.length < 4) {
      const existingRecIds = new Set(unwatchedRecs.map((u) => u.id));
      theirWatchlistList.forEach((wItem) => {
        if (unwatchedRecs.length >= 6) return;
        const m = resolveMedia(wItem.id, wItem.title, wItem.mediaType);
        const keys = getNormalizedKeys(wItem.id, wItem.title, m);
        const alreadyWatched = keys.some((k) => myWatchedKeySet.has(k));
        const resolvedId = m?.id || wItem.id;
        if (!alreadyWatched && !existingRecIds.has(resolvedId)) {
          existingRecIds.add(resolvedId);
          unwatchedRecs.push({
            id: resolvedId,
            title: m?.title || wItem.title,
            mediaType: wItem.mediaType,
            posterUrl: m?.posterUrl || wItem.posterUrl,
            releaseYear: wItem.releaseYear || m?.releaseYear || 2024,
            rating: m?.imdbRating ? Math.round((m.imdbRating / 2) * 10) / 10 : undefined,
          });
        }
      });
    }

    unwatchedRecs.sort((a, b) => (b.rating || 0) - (a.rating || 0));

    const hasSignals = magA > 0 && magB > 0;
    const cosine = hasSignals ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0.42;
    const titleOverlapBonus = Math.min(18, sharedTitles.length * 4);
    const watchlistBonus = Math.min(10, mutualWatchlist.length * 3.5);
    const directorBonus = Math.min(8, sharedDirectors.length * 4);
    const vibeBase = sharedGenres.length > 0 ? 8 : 0;

    const rawPct = Math.round(
      Math.min(
        98,
        Math.max(
          42,
          cosine * 66 +
            titleOverlapBonus +
            watchlistBonus +
            directorBonus +
            Math.min(8, ratingAlignmentBonus) +
            vibeBase
        )
      )
    );

    const vibes = [
      ...sharedGenres.slice(0, 5).map((s) => s.genre),
      ...sharedDirectors.slice(0, 2).map((d) => `Dir · ${d}`),
    ];

    return {
      matchPercent: rawPct,
      sharedTitles: sharedTitles.slice(0, 8),
      mutualWatchlist: mutualWatchlist.slice(0, 8),
      sharedVibes: vibes,
      unwatchedRecs: unwatchedRecs.slice(0, 6),
    };
  }, [currentUser, watchHistory, watchlist, mediaList, member]);

  useEffect(() => {
    if (!isOpen) {
      setAnimatedPct(0);
      return;
    }
    const target = matchAnalysis.matchPercent;
    const duration = 850;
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

  const ringRadius = 52;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const targetOffset = ringCircumference * (1 - matchAnalysis.matchPercent / 100);

  const handlePlanWatchParty = () => {
    onClose();
    openWatchPartyWithFriend(member.uid);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-150"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col bg-[#09090B] border border-[#F5C518]/35 rounded-2xl shadow-2xl overflow-hidden">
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
          {/* Animated SVG Progress Ring + Dual Avatars Hero */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-[#F5C518]/14 via-black to-black border border-[#F5C518]/30 text-center space-y-4">
            <div className="flex items-center justify-center gap-4 sm:gap-6">
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover object-[50%_18%] border-2 border-[#F5C518] shadow-lg shrink-0"
              />

              {/* Animated SVG Circular Progress Ring */}
              <div className="relative w-32 h-32 flex items-center justify-center shrink-0">
                <svg
                  viewBox="0 0 124 124"
                  className="w-full h-full -rotate-90 drop-shadow-[0_0_14px_rgba(245,197,24,0.38)]"
                >
                  <circle
                    cx="62"
                    cy="62"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(255,255,255,0.1)"
                    strokeWidth="9"
                  />
                  <motion.circle
                    cx="62"
                    cy="62"
                    r={ringRadius}
                    fill="none"
                    stroke="#F5C518"
                    strokeWidth="9"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    initial={{ strokeDashoffset: ringCircumference }}
                    animate={{ strokeDashoffset: targetOffset }}
                    transition={{ duration: 0.9, ease: 'easeOut' }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-black font-mono tabular-nums text-[#F5C518] tracking-tight leading-none">
                    {animatedPct}%
                  </span>
                  <span className="text-[9px] font-mono uppercase tracking-widest text-[#9BA1A6] mt-1 flex items-center gap-0.5">
                    <Heart className="w-2.5 h-2.5 text-[#F5C518] fill-current" />
                    <span>Match</span>
                  </span>
                </div>
              </div>

              <img
                src={member.photoURL}
                alt={member.displayName}
                referrerPolicy="no-referrer"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover object-[50%_18%] border-2 border-[#F5C518] shadow-lg shrink-0"
              />
            </div>

            <p className="text-xs sm:text-sm text-white/90 font-semibold">
              Taste Compatibility with <span className="text-[#F5C518] font-bold">{member.displayName}</span>
            </p>

            {/* Shared Genres & Vibes */}
            {matchAnalysis.sharedVibes.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#9BA1A6] block">
                  Shared Genres &amp; Vibes
                </span>
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {matchAnalysis.sharedVibes.map((v) => (
                    <span
                      key={v}
                      className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.15] text-[11px] font-semibold text-white"
                    >
                      {v}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Mutual Watchlist Overlap */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-[#F5C518]" />
              <h4 className="text-xs font-black uppercase tracking-widest text-white">
                Mutual Watchlist Overlap ({matchAnalysis.mutualWatchlist.length})
              </h4>
            </div>
            {matchAnalysis.mutualWatchlist.length === 0 ? (
              <p className="text-xs text-[#9BA1A6] p-4 rounded-xl bg-black/50 border border-white/[0.08]">
                No shared watchlist titles yet — tap Plan Watch Party below to discover unwatched group picks!
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {matchAnalysis.mutualWatchlist.map((item) => (
                  <button
                    key={`mutual_wl_${item.id}`}
                    type="button"
                    onClick={() => onOpenTitle(item.id, item.mediaType, item)}
                    className="group text-left bg-black border border-[#F5C518]/30 hover:border-[#F5C518] rounded-xl overflow-hidden transition-all"
                  >
                    <div className="relative aspect-[2/3] bg-neutral-900 overflow-hidden">
                      <img
                        src={resolvePosterUrl(item.id, item.posterUrl)}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#F5C518] text-black flex items-center justify-center shadow">
                        <Bookmark className="w-2.5 h-2.5 fill-current" />
                      </span>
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
                You&apos;ve already seen all of {member.displayName}&apos;s highlighted titles!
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
                      {typeof item.rating === 'number' && item.rating > 0 && (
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

        {/* Sticky Footer: Plan Watch Party Together CTA */}
        <div className="shrink-0 p-4 sm:px-6 border-t border-white/[0.08] bg-black/85">
          <button
            type="button"
            onClick={handlePlanWatchParty}
            className="w-full h-12 rounded-xl bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs sm:text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-transform active:scale-[0.98]"
          >
            <PartyPopper className="w-4 h-4 stroke-[2.5]" />
            <span>Plan Watch Party Together</span>
          </button>
        </div>
      </div>
    </div>
  );
};
