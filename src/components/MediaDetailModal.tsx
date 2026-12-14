import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Star,
  Play,
  Bookmark,
  Check,
  Heart,
  ListOrdered,
  Info,
  CheckCheck,
  Plus,
  Eye,
  EyeOff,
  MessageSquare,
  MessageSquarePlus,
  ThumbsUp,
  Film,
  Layers,
  Tv,
  ChevronDown,
  ChevronUp,
  Crown,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Episode, MediaItem, WatchProvider } from '../types';
import {
  fetchTmdbRecommendationsClient,
  normalizeProviderBaseName,
  resolveTmdbIdClient,
} from '../lib/tmdbClient';
import { RatingStrip, isUnreleased } from './RatingBadges';
import { PosterPickerModal } from './PosterPickerModal';
import { EpisodeDetailModal } from './EpisodeDetailModal';

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const WARM_AMBER_RGB: RgbColor = { r: 217, g: 119, b: 6 }; // #d97706

function getGenreMatchedFallbackRgb(genres: string[] = [], title: string = ''): RgbColor {
  const joined = `${title} ${genres.join(' ')}`.toLowerCase();
  if (
    joined.includes('dune') ||
    joined.includes('oppenheimer') ||
    joined.includes('science fiction') ||
    joined.includes('sci-fi') ||
    joined.includes('history') ||
    joined.includes('western') ||
    joined.includes('war') ||
    joined.includes('adventure')
  ) {
    return WARM_AMBER_RGB; // Warm golden-orange #d97706
  }
  if (joined.includes('horror') || joined.includes('thriller')) {
    return { r: 185, g: 28, b: 28 }; // Crimson cinema #b91c1c
  }
  if (joined.includes('crime') || joined.includes('mystery') || joined.includes('action')) {
    return { r: 29, g: 78, b: 216 }; // Deep cobalt #1d4ed8
  }
  if (joined.includes('animation') || joined.includes('fantasy') || joined.includes('drama')) {
    return { r: 15, g: 118, b: 110 }; // Deep teal #0f766e
  }
  return WARM_AMBER_RGB;
}

function useDominantPosterGlow(
  posterUrl?: string,
  genres: string[] = [],
  title: string = ''
): RgbColor {
  const fallback = useMemo(
    () => getGenreMatchedFallbackRgb(genres, title),
    [genres.join(','), title]
  );
  const [accentRgb, setAccentRgb] = useState<RgbColor>(fallback);

  useEffect(() => {
    setAccentRgb(fallback);
    if (!posterUrl || typeof document === 'undefined') return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 16, 16);
        const data = ctx.getImageData(0, 0, 16, 16).data;

        let bestR = fallback.r;
        let bestG = fallback.g;
        let bestB = fallback.b;
        let bestScore = -1;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const alpha = data[i + 3];
          if (alpha < 128) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (r + g + b) / 3;
          const saturation = max === 0 ? 0 : (max - min) / max;

          // Prefer rich, vibrant cinema mid-tones (skip crushed blacks & blown whites)
          if (lum > 30 && lum < 230) {
            const score = saturation * 2.4 + (lum > 65 ? 0.6 : 0.15);
            if (score > bestScore) {
              bestScore = score;
              bestR = r;
              bestG = g;
              bestB = b;
            }
          }
        }

        if (bestScore > 0.25) {
          setAccentRgb({ r: bestR, g: bestG, b: bestB });
        }
      } catch {
        // Retain warm amber / genre-matched fallback gracefully if CORS blocks pixel read
      }
    };
    img.onerror = () => {
      // Keep genre-matched fallback
    };
    img.src = posterUrl;

    return () => {
      cancelled = true;
    };
  }, [posterUrl, fallback]);

  return accentRgb;
}

export const MediaDetailModal: React.FC = () => {
  const {
    selectedMedia,
    closeMediaDetail,
    openActorProfile,
    openLogModal,
    toggleWatchlist,
    isInWatchlist,
    isWatched,
    isEpisodeWatched,
    getEpisodeWatchEntry,
    logEpisodeWatched,
    unlogEpisode,
    markSeasonWatched,
    getSeriesCalculatedRating,
    logWatchEntry,
    updateWatchEntry,
    watchHistory,
    currentUser,
    toggleFavoriteFour,
    mediaList,
    fetchAndOpenMediaById,
    fetchSeasonEpisodes,
    getReviewsForMedia,
    submitReview,
    likeReview,
    resolvePosterUrl,
    getCommunityUserScore,
    friendActivities,
    acceptedFriends,
    communityReviews,
    openUserProfile,
  } = useApp();

  const [isPlayingTrailer, setIsPlayingTrailer] = useState(false);
  const [isPosterPickerOpen, setIsPosterPickerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'episodes'>('overview');
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [loadingSeason, setLoadingSeason] = useState<boolean>(false);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [isSynopsisExpanded, setIsSynopsisExpanded] = useState<boolean>(false);
  const [isFriendsRatedExpanded, setIsFriendsRatedExpanded] = useState<boolean>(false);
  const [showAllProviders, setShowAllProviders] = useState<boolean>(false);
  const [logoStatus, setLogoStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [selectedEpisodeModal, setSelectedEpisodeModal] = useState<{
    episode: Episode;
    seasonNumber: number;
  } | null>(null);
  const [liveRecs, setLiveRecs] = useState<MediaItem[]>([]);
  const [loadingRecs, setLoadingRecs] = useState<boolean>(false);

  // Movie inline 5-star scrubber state (movies only — TV uses calculated episode average)
  const starTrackRef = useRef<HTMLDivElement>(null);
  const [inlineHoverRating, setInlineHoverRating] = useState<number | null>(null);
  const [isDraggingInlineStars, setIsDraggingInlineStars] = useState(false);
  const [poppedMovieStar, setPoppedMovieStar] = useState<number | null>(null);
  const [heartAnimating, setHeartAnimating] = useState(false);

  // Spoiler reveal & interactive Like state per review ID
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [likedReviews, setLikedReviews] = useState<Record<string, boolean>>({});

  // Community Review composer
  const composerStarTrackRef = useRef<HTMLDivElement>(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [newReviewRating, setNewReviewRating] = useState(4.0);
  const [composerHoverRating, setComposerHoverRating] = useState<number | null>(null);
  const [isDraggingComposerStars, setIsDraggingComposerStars] = useState(false);
  const [poppedComposerStar, setPoppedComposerStar] = useState<number | null>(null);
  const [newReviewContent, setNewReviewContent] = useState('');
  const [newReviewSpoilers, setNewReviewSpoilers] = useState(false);

  const effectivePosterUrl = selectedMedia
    ? resolvePosterUrl(selectedMedia.id, selectedMedia.posterUrl, selectedMedia)
    : undefined;

  const ambientRgb = useDominantPosterGlow(
    effectivePosterUrl,
    selectedMedia?.genres || [],
    selectedMedia?.title || ''
  );

  useEffect(() => {
    setIsPlayingTrailer(false);
    setIsPosterPickerOpen(false);
    setActiveTab('overview');
    setSelectedSeason(1);
    setFailedThumbs({});
    setIsSynopsisExpanded(false);
    setIsFriendsRatedExpanded(false);
    setShowAllProviders(false);
    setShowReviewForm(false);
    setInlineHoverRating(null);
    setPoppedMovieStar(null);
    setSelectedEpisodeModal(null);
    setLogoStatus(selectedMedia?.logoUrl ? 'loading' : 'error');
  }, [selectedMedia?.id]);

  // Live per-title TMDB recommendations (strictly per opened title, no static fallback)
  useEffect(() => {
    if (!selectedMedia) {
      setLiveRecs([]);
      setLoadingRecs(false);
      return;
    }
    let cancelled = false;
    setLiveRecs([]);
    setLoadingRecs(true);

    (async () => {
      try {
        const resolvedTmdbId =
          selectedMedia.tmdbId && selectedMedia.tmdbId > 0
            ? selectedMedia.tmdbId
            : await resolveTmdbIdClient(
                selectedMedia.id,
                selectedMedia.mediaType,
                selectedMedia.tmdbId,
                selectedMedia.imdbId,
                selectedMedia.title
              );
        if (!resolvedTmdbId || cancelled) return;

        const rawRecs = await fetchTmdbRecommendationsClient(
          resolvedTmdbId,
          selectedMedia.mediaType
        );
        if (cancelled) return;

        const currentTitleNorm = selectedMedia.title.trim().toLowerCase();
        const filtered = rawRecs
          .filter((rec) => {
            if (rec.id === selectedMedia.id) return false;
            if (rec.tmdbId && rec.tmdbId === resolvedTmdbId) return false;
            if (rec.title.trim().toLowerCase() === currentTitleNorm) return false;
            if (isWatched(rec.id)) return false;
            return true;
          })
          .slice(0, 4);

        setLiveRecs(filtered);
      } catch {
        if (!cancelled) setLiveRecs([]);
      } finally {
        if (!cancelled) setLoadingRecs(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    selectedMedia?.id,
    selectedMedia?.tmdbId,
    selectedMedia?.imdbId,
    selectedMedia?.mediaType,
    selectedMedia?.title,
  ]);

  // Fetch season episodes on demand when viewing Season & Episode Guide
  useEffect(() => {
    if (!selectedMedia || selectedMedia.mediaType !== 'tv' || activeTab !== 'episodes') return;
    const hasSeasonEps = (selectedMedia.episodes || []).some(
      (ep) => ep.season === selectedSeason
    );
    if (hasSeasonEps) return;

    let cancelled = false;
    setLoadingSeason(true);
    fetchSeasonEpisodes(selectedMedia, selectedSeason).finally(() => {
      if (!cancelled) setLoadingSeason(false);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedMedia?.id, selectedMedia?.mediaType, activeTab, selectedSeason]);

  // Latest movie entry for instant movie rating
  const latestMovieEntry = useMemo(() => {
    if (!selectedMedia || selectedMedia.mediaType === 'tv') return undefined;
    const aliases = new Set<string>([selectedMedia.id]);
    if (selectedMedia.imdbId) aliases.add(selectedMedia.imdbId);
    if (selectedMedia.tmdbId) aliases.add(String(selectedMedia.tmdbId));
    return watchHistory.find((entry) => aliases.has(entry.mediaId));
  }, [selectedMedia, watchHistory]);

  // Friends who rated this title (combined from friendActivities + acceptedFriends communityReviews)
  const friendsRatingSummary = useMemo(() => {
    if (!selectedMedia) return { entries: [], avgRating: 0 };
    const mediaAliases = new Set<string>([selectedMedia.id]);
    if (selectedMedia.imdbId) mediaAliases.add(selectedMedia.imdbId);
    if (selectedMedia.tmdbId) mediaAliases.add(String(selectedMedia.tmdbId));
    const normTitle = selectedMedia.title.trim().toLowerCase();
    const friendUidSet = new Set(acceptedFriends.map((f) => f.uid));
    const friendByUid = new Map(acceptedFriends.map((f) => [f.uid, f]));

    const byUid = new Map<
      string,
      {
        uid: string;
        name: string;
        handle?: string;
        avatar: string;
        rating: number;
        quote?: string;
        seedMember?: typeof acceptedFriends[number];
      }
    >();

    friendActivities.forEach((act) => {
      const matches =
        mediaAliases.has(act.mediaId) ||
        act.mediaTitle.trim().toLowerCase() === normTitle;
      if (!matches) return;
      const normRating = act.rating > 5 ? act.rating / 2 : act.rating;
      if (!normRating || normRating <= 0) return;
      const existing = byUid.get(act.friendId);
      if (!existing || normRating >= existing.rating) {
        byUid.set(act.friendId, {
          uid: act.friendId,
          name: act.friendName,
          handle: act.friendHandle,
          avatar: act.friendAvatar,
          rating: normRating,
          quote: act.review,
          seedMember: friendByUid.get(act.friendId),
        });
      }
    });

    communityReviews.forEach((rev) => {
      if (!friendUidSet.has(rev.userId)) return;
      if (!mediaAliases.has(rev.mediaId)) return;
      const normRating = rev.rating > 5 ? rev.rating / 2 : rev.rating;
      if (!normRating || normRating <= 0) return;
      if (!byUid.has(rev.userId)) {
        const member = friendByUid.get(rev.userId);
        byUid.set(rev.userId, {
          uid: rev.userId,
          name: member?.displayName || rev.authorName,
          handle: member?.handle || rev.authorHandle,
          avatar: member?.photoURL || rev.authorAvatar,
          rating: normRating,
          quote: rev.hasSpoilers ? undefined : rev.content,
          seedMember: member,
        });
      }
    });

    const entries = Array.from(byUid.values());
    const avgRating =
      entries.length > 0
        ? entries.reduce((sum, e) => sum + e.rating, 0) / entries.length
        : 0;
    return { entries, avgRating };
  }, [selectedMedia, friendActivities, acceptedFriends, communityReviews]);

  if (!selectedMedia) return null;

  const isTv = selectedMedia.mediaType === 'tv';
  const mediaUnreleased = isUnreleased(selectedMedia);
  const inWatchlist = isInWatchlist(selectedMedia.id);
  const watched = !mediaUnreleased && isWatched(selectedMedia.id);
  const isFavorite = currentUser.favoriteFourIds?.includes(selectedMedia.id);

  // Movie rating state
  const rawSavedMovieRating = latestMovieEntry?.userRating || 0;
  const savedMovieRating =
    rawSavedMovieRating > 5 ? Math.round(rawSavedMovieRating) / 2 : rawSavedMovieRating;
  const displayMovieRating = inlineHoverRating ?? savedMovieRating;

  // TV Calculated Series Rating from individual episode ratings
  const seriesRatingData = isTv
    ? getSeriesCalculatedRating(selectedMedia.id)
    : { average: null, ratedCount: 0 };

  const episodes = selectedMedia.episodes || [];

  // Season & episode progress calculations
  const currentSeasonEpisodes = episodes.filter((ep) => ep.season === selectedSeason);
  const seasonSet = new Set<number>();
  (selectedMedia.seasons || []).forEach((s) => {
    if (s.seasonNumber > 0) seasonSet.add(s.seasonNumber);
  });
  episodes.forEach((ep) => {
    if (ep.season > 0) seasonSet.add(ep.season);
  });
  if (seasonSet.size === 0 && selectedMedia.seasonsCount) {
    for (let i = 1; i <= selectedMedia.seasonsCount; i++) {
      seasonSet.add(i);
    }
  }
  if (seasonSet.size === 0 && isTv) {
    seasonSet.add(1);
  }
  const availableSeasons = Array.from(seasonSet).sort((a, b) => a - b);

  const watchedSeasonEpisodesCount = currentSeasonEpisodes.filter((ep) =>
    isEpisodeWatched(selectedMedia.id, ep.season, ep.episodeNumber)
  ).length;

  const seasonProgressPct =
    currentSeasonEpisodes.length > 0
      ? Math.round((watchedSeasonEpisodesCount / currentSeasonEpisodes.length) * 100)
      : 0;

  // Overall TV series progress counting loaded watched episodes + distinct logged episodes across seasons
  const totalSeriesEpisodes = selectedMedia.episodesCount || episodes.length || 0;
  const sortedEpisodes = [...episodes].sort((a, b) =>
    a.season !== b.season ? a.season - b.season : a.episodeNumber - b.episodeNumber
  );

  // Count distinct watched episode keys from watchHistory + loaded episodes
  const watchedEpisodeKeys = new Set<string>();
  const aliases = new Set<string>([selectedMedia.id]);
  if (selectedMedia.imdbId) aliases.add(selectedMedia.imdbId);
  if (selectedMedia.tmdbId) aliases.add(String(selectedMedia.tmdbId));

  watchHistory.forEach((entry) => {
    if (!aliases.has(entry.mediaId)) return;
    if (entry.seasonNumber && entry.episodeNumber && !entry.isSeasonReview) {
      watchedEpisodeKeys.add(`s${entry.seasonNumber}e${entry.episodeNumber}`);
    }
  });

  // Also include legacy isSeasonReview seasons cleanly
  const loadedSeasons = new Set(sortedEpisodes.map((ep) => ep.season));
  sortedEpisodes.forEach((ep) => {
    if (isEpisodeWatched(selectedMedia.id, ep.season, ep.episodeNumber)) {
      watchedEpisodeKeys.add(`s${ep.season}e${ep.episodeNumber}`);
    }
  });

  const watchedUnloadedSeasonCount = (selectedMedia.seasons || [])
    .filter((s) => s.seasonNumber > 0 && !loadedSeasons.has(s.seasonNumber))
    .reduce((acc, s) => {
      const hasSeasonWatch = watchHistory.some(
        (e) =>
          aliases.has(e.mediaId) &&
          Boolean(e.isSeasonReview) &&
          e.seasonNumber === s.seasonNumber
      );
      return acc + (hasSeasonWatch ? s.episodeCount || 0 : 0);
    }, 0);

  const watchedTotalCount = watchedEpisodeKeys.size + watchedUnloadedSeasonCount;

  const nextEpisode =
    sortedEpisodes.find((ep) => !isEpisodeWatched(selectedMedia.id, ep.season, ep.episodeNumber)) ||
    (isTv
      ? {
          id: 'next_default',
          season: 1,
          episodeNumber: watchedTotalCount + 1,
          title: `Episode ${watchedTotalCount + 1}`,
        }
      : null);

  const overallSeriesPct =
    totalSeriesEpisodes > 0
      ? Math.min(100, Math.round((watchedTotalCount / totalSeriesEpisodes) * 100))
      : 0;

  // Creator / Director formatting
  const rawCreator = (selectedMedia.director || '').trim();
  const hasValidCreator = rawCreator.length > 0 && rawCreator.toLowerCase() !== 'director';
  const creatorLabel = hasValidCreator
    ? isTv
      ? `Created by ${rawCreator}`
      : `Directed by ${rawCreator}`
    : isTv
    ? 'Television Series'
    : 'Feature Film';

  // Real IMDb + Rotten Tomatoes scores (zero fabricated fallbacks)
  const imdbScore =
    selectedMedia.imdbRating || (selectedMedia.rating > 0 ? selectedMedia.rating : undefined);
  const rtScore =
    selectedMedia.rottenTomatoes && selectedMedia.rottenTomatoes > 0
      ? selectedMedia.rottenTomatoes
      : undefined;
  const communityUserScore = getCommunityUserScore(selectedMedia);

  const recommendations = liveRecs;

  const rawReviews = getReviewsForMedia(selectedMedia.id);
  const reviews = [...rawReviews].sort(
    (a, b) => Number(Boolean(b.isPro)) - Number(Boolean(a.isPro))
  );

  // Instant Movie 5-Star Pointer Handlers with Spring Pop
  const computeMovieStar = (clientX: number): number => {
    const rect = starTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return savedMovieRating || 4.0;
    const ratio = Math.max(0.02, Math.min(1, (clientX - rect.left) / rect.width));
    const stepped = Math.ceil(ratio * 10) / 2;
    return Math.max(0.5, Math.min(5, stepped));
  };

  const triggerMovieStarPop = (val: number) => {
    const starNum = Math.ceil(val);
    setPoppedMovieStar(starNum);
    setTimeout(() => {
      setPoppedMovieStar((curr) => (curr === starNum ? null : curr));
    }, 240);
  };

  const commitMovieRating = async (val: number) => {
    triggerMovieStarPop(val);
    if (latestMovieEntry) {
      await updateWatchEntry(latestMovieEntry.id, { userRating: val });
    } else {
      await logWatchEntry({
        mediaId: selectedMedia.id,
        mediaTitle: selectedMedia.title,
        mediaType: 'movie',
        posterUrl: selectedMedia.posterUrl,
        releaseYear: selectedMedia.releaseYear,
        watchedAt: new Date().toISOString().split('T')[0],
        userRating: val,
        isRewatch: false,
        source: 'manual',
      });
    }
  };

  const handleInlinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDraggingInlineStars(true);
    const val = computeMovieStar(e.clientX);
    setInlineHoverRating(val);
    triggerMovieStarPop(val);
  };

  const handleInlinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const val = computeMovieStar(e.clientX);
    if (isDraggingInlineStars || e.pointerType === 'mouse') {
      setInlineHoverRating(val);
    }
  };

  const handleInlinePointerUp = async (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingInlineStars) return;
    setIsDraggingInlineStars(false);
    const val = computeMovieStar(e.clientX);
    setInlineHoverRating(null);
    await commitMovieRating(val);
  };

  const handleHeartClick = async () => {
    setHeartAnimating(true);
    await toggleFavoriteFour(selectedMedia.id);
    setTimeout(() => setHeartAnimating(false), 320);
  };

  const handleLogButtonClick = () => {
    if (isTv && nextEpisode) {
      openLogModal(selectedMedia, {
        seasonNumber: nextEpisode.season,
        episodeNumber: nextEpisode.episodeNumber,
        episodeTitle: nextEpisode.title,
      });
    } else {
      openLogModal(selectedMedia);
    }
  };

  const handleLogNextEpisode = async () => {
    if (!nextEpisode) return;
    await logEpisodeWatched(
      selectedMedia,
      nextEpisode.season,
      nextEpisode.episodeNumber,
      nextEpisode.title
    );
  };

  const computeComposerStar = (clientX: number): number => {
    const rect = composerStarTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return newReviewRating;
    const ratio = Math.max(0.02, Math.min(1, (clientX - rect.left) / rect.width));
    const stepped = Math.ceil(ratio * 10) / 2;
    return Math.max(0.5, Math.min(5, stepped));
  };

  const triggerComposerStarPop = (val: number) => {
    const starNum = Math.ceil(val);
    setPoppedComposerStar(starNum);
    setTimeout(() => {
      setPoppedComposerStar((curr) => (curr === starNum ? null : curr));
    }, 220);
  };

  const handlePostCommunityReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReviewContent.trim()) return;
    await submitReview(
      selectedMedia.id,
      newReviewRating,
      newReviewContent,
      newReviewSpoilers
    );
    setNewReviewContent('');
    setNewReviewSpoilers(false);
    setShowReviewForm(false);
  };

  return (
    <div
      className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto bg-black/90 backdrop-blur-xl animate-in fade-in duration-200"
      onClick={closeMediaDetail}
    >
      <motion.div
        key={selectedMedia.id}
        initial={{ opacity: 0, scale: 0.97, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        className="film-grain relative w-full sm:max-w-4xl max-h-[94vh] sm:max-h-[92vh] overflow-y-auto bg-[var(--bg-canvas)] border-t sm:border border-[var(--border-color)] rounded-t-3xl sm:rounded-2xl shadow-2xl no-scrollbar"
      >
        {/* STICKY TOP BAR: Title · Year + Close Button */}
        <div className="sticky top-0 z-40 h-14 px-4 sm:px-6 flex items-center justify-between gap-3 bg-[var(--bg-canvas)]/88 backdrop-blur-xl border-b border-[var(--border-color)]">
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <span className="font-bold text-white truncate">{selectedMedia.title}</span>
            <span aria-hidden="true" className="text-white/25">•</span>
            <span className="font-mono text-[#9BA1A6] shrink-0">{selectedMedia.releaseYear}</span>
          </div>

          <button
            type="button"
            onClick={closeMediaDetail}
            className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-[var(--accent)] hover:text-black text-white flex items-center justify-center border border-[var(--border-color)] transition-colors shrink-0"
            aria-label="Close details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* PULSE HERO HEADER: Crisp Canvas Fade + Poster-Only Diffused Ambient Halo */}
        <div className="relative z-10 overflow-hidden bg-[var(--bg-canvas)]">
          {/* Widescreen Backdrop Banner */}
          <div className="relative h-52 sm:h-72 w-full overflow-hidden bg-[var(--bg-canvas)]">
            {isPlayingTrailer && selectedMedia.trailerYoutubeId ? (
              <div className="relative z-20 w-full h-full bg-black">
                <iframe
                  className="w-full h-full"
                  src={`https://www.youtube-nocookie.com/embed/${selectedMedia.trailerYoutubeId}?autoplay=1&rel=0`}
                  title={`${selectedMedia.title} Trailer`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
                <button
                  type="button"
                  onClick={() => setIsPlayingTrailer(false)}
                  className="absolute top-3 right-3 px-3 py-1.5 rounded-full bg-black/80 hover:bg-[#F5C518] hover:text-black text-white text-xs font-bold border border-white/20 backdrop-blur-md flex items-center gap-1.5 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close Trailer</span>
                </button>
              </div>
            ) : (
              <>
                <img
                  src={selectedMedia.backdropUrl || effectivePosterUrl || selectedMedia.posterUrl}
                  alt={selectedMedia.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center opacity-85"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    if (selectedMedia.imdbId && !target.src.includes('metahub.space')) {
                      target.src = `https://images.metahub.space/background/medium/${selectedMedia.imdbId}/img`;
                    }
                  }}
                />
                {/* Multi-stop vertical gradient smoothly fading widescreen backdrop into #09090B */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(to bottom, transparent 0%, rgba(9,9,11,0.65) 65%, #09090B 100%)',
                  }}
                />

                {/* ▶ TRAILER Pill Button in Top-Left */}
                {selectedMedia.trailerYoutubeId && (
                  <button
                    type="button"
                    onClick={() => setIsPlayingTrailer(true)}
                    className="absolute top-4 left-4 z-20 h-10 px-4 rounded-full bg-black/75 hover:bg-[#F5C518] hover:text-black text-white text-xs font-black uppercase tracking-wider border border-white/20 backdrop-blur-md flex items-center gap-1.5 shadow-xl transition-all active:scale-95"
                  >
                    <Play className="w-3.5 h-3.5 fill-current text-[#F5C518]" />
                    <span>TRAILER</span>
                  </button>
                )}
              </>
            )}
          </div>

          {/* Left Poster Thumbnail (with diffused ambient halo strictly behind poster) + Right Metadata */}
          <div className="relative z-10 px-4 sm:px-7 -mt-14 sm:-mt-20 pb-6 border-b border-white/[0.08] space-y-4">
            <div className="flex flex-row items-start gap-4 sm:gap-6">
              {/* Poster Wrapper with Diffused Poster-Only Ambient Halo */}
              <div className="relative shrink-0">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-4 rounded-2xl transition-colors duration-700"
                  style={{
                    backgroundColor: `rgb(${ambientRgb.r}, ${ambientRgb.g}, ${ambientRgb.b})`,
                    filter: 'blur(48px)',
                    opacity: 0.35,
                  }}
                />
                <div className="group relative w-28 sm:w-36 aspect-[2/3] rounded-xl overflow-hidden border border-white/[0.14] bg-neutral-950 shadow-2xl">
                  <img
                    src={effectivePosterUrl || selectedMedia.posterUrl}
                    alt={selectedMedia.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement;
                      if (selectedMedia.imdbId && !target.src.includes('metahub.space')) {
                        target.src = `https://images.metahub.space/poster/medium/${selectedMedia.imdbId}/img`;
                      }
                    }}
                  />

                  {/* Top-Left Poster Swap Icon Button */}
                  <button
                    type="button"
                    onClick={() => setIsPosterPickerOpen(true)}
                    title="Change Poster"
                    aria-label="Change Poster"
                    className="absolute top-2 left-2 z-20 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-black/75 hover:bg-[#F5C518] text-white hover:text-black border border-white/25 backdrop-blur-md flex items-center justify-center shadow-lg transition-all active:scale-90"
                  >
                    <Layers className="w-3.5 h-3.5" />
                  </button>

                  {watched && (
                    <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#F5C518] text-black text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-xl whitespace-nowrap">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                      <span>WATCHED</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Title Logo / Metadata / Vector Score Badges */}
              <div className="flex-1 min-w-0 pt-2 sm:pt-8 space-y-2">
                {/* Official TMDB Title Logo (Fallback to Bold Title Text) */}
                {selectedMedia.logoUrl && logoStatus !== 'error' && (
                  <img
                    src={selectedMedia.logoUrl}
                    alt={selectedMedia.title}
                    onLoad={() => setLogoStatus('loaded')}
                    onError={() => setLogoStatus('error')}
                    className={`max-h-12 sm:max-h-16 max-w-[200px] sm:max-w-[340px] object-contain object-left drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)] ${
                      logoStatus === 'loaded' ? 'block' : 'hidden'
                    }`}
                  />
                )}

                {logoStatus !== 'loaded' && (
                  <h1 className="text-xl sm:text-3xl font-black text-white tracking-tight text-balance leading-tight">
                    {selectedMedia.title}
                  </h1>
                )}

                {hasValidCreator ? (
                  <p className="text-xs sm:text-sm font-semibold text-white/85 truncate">
                    <span>{isTv ? 'Created by ' : 'Directed by '}</span>
                    <button
                      type="button"
                      onClick={() => openActorProfile(rawCreator.split(',')[0].trim())}
                      className="text-white hover:text-[#F5C518] underline decoration-white/25 hover:decoration-[#F5C518] underline-offset-2 transition-colors"
                    >
                      {rawCreator}
                    </button>
                  </p>
                ) : (
                  <p className="text-xs sm:text-sm font-semibold text-white/75">
                    {creatorLabel}
                  </p>
                )}

                {/* Year • Runtime • Genres */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9BA1A6]">
                  <span className="font-mono text-white font-semibold">
                    {selectedMedia.releaseYear}
                  </span>
                  <span aria-hidden="true" className="text-white/25">•</span>
                  <span className="font-mono">{selectedMedia.runtimeMinutes}m</span>
                  {selectedMedia.seasonsCount && (
                    <>
                      <span aria-hidden="true" className="text-white/25">•</span>
                      <span className="font-mono text-[#F5C518] font-bold">
                        {selectedMedia.seasonsCount}{' '}
                        {selectedMedia.seasonsCount === 1 ? 'Season' : 'Seasons'}
                      </span>
                    </>
                  )}
                  {selectedMedia.genres.length > 0 && (
                    <>
                      <span aria-hidden="true" className="text-white/25">•</span>
                      <span>{selectedMedia.genres.slice(0, 3).join(' · ')}</span>
                    </>
                  )}
                </div>

                {/* Vector Score Badges Row */}
                <div className="pt-0.5">
                  {(() => {
                    const effectivePulseScore = isTv
                      ? seriesRatingData.average !== null
                        ? seriesRatingData.average
                        : communityUserScore
                      : savedMovieRating > 0
                      ? savedMovieRating
                      : communityUserScore;

                    return (
                      <>
                        <RatingStrip
                          media={{
                            releaseDate: selectedMedia.releaseDate,
                            releaseYear: selectedMedia.releaseYear,
                            voteCount: selectedMedia.voteCount,
                            status: selectedMedia.status,
                            imdbRating: imdbScore,
                            rottenTomatoes: rtScore,
                            userScore: effectivePulseScore,
                          }}
                          size="sm"
                        />
                        {!mediaUnreleased && effectivePulseScore === undefined && (
                          <p className="text-[11px] text-[#9BA1A6] font-sans mt-1">
                            {isTv
                              ? 'No Pulse ratings yet — rate episodes below to generate a Pulse ★ score.'
                              : 'No Pulse ratings yet — tap stars below to be the first.'}
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* Single-Line Action Row (+ LOG, WATCHLIST, Heart) + Dedicated Movie Half-Star Rating Row */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5 w-full">
                {!mediaUnreleased && (
                  <button
                    type="button"
                    onClick={handleLogButtonClick}
                    className="flex-1 sm:flex-initial h-11 px-4 sm:px-6 rounded-xl bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-lg shadow-amber-500/15 transition-transform active:scale-95 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 stroke-[3] shrink-0" />
                    <span>{isTv ? 'LOG EPISODE' : watched ? 'LOG AGAIN' : 'LOG'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => toggleWatchlist(selectedMedia.id)}
                  className={`flex-1 sm:flex-initial h-11 px-3.5 sm:px-5 rounded-xl border text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 whitespace-nowrap ${
                    inWatchlist
                      ? 'bg-[#F5C518]/15 border-[#F5C518] text-[#F5C518]'
                      : mediaUnreleased
                      ? 'bg-[#F5C518] hover:bg-amber-400 border-[#F5C518] text-black font-black'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.15] text-white'
                  }`}
                >
                  <Bookmark className={`w-4 h-4 shrink-0 ${inWatchlist ? 'fill-current' : ''}`} />
                  <span>
                    {mediaUnreleased
                      ? inWatchlist
                        ? 'Notify Me on Release ✓'
                        : 'Notify Me on Release'
                      : inWatchlist
                      ? 'Watchlisted'
                      : 'Watchlist'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleHeartClick}
                  title="Toggle Top 4 Favorite"
                  aria-label="Toggle Top 4 Favorite"
                  className={`w-11 h-11 shrink-0 rounded-xl border flex items-center justify-center transition-all duration-200 active:scale-90 ${
                    heartAnimating ? 'scale-125' : 'scale-100'
                  } ${
                    isFavorite
                      ? 'bg-rose-600 text-white border-rose-500 shadow-lg shadow-rose-500/25'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] text-[#9BA1A6] hover:text-white border-white/[0.15]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                </button>
              </div>

              {/* Interactive Half-Star Bar (Movies Only & Released Only — TV Series uses Calculated Episode Average) */}
              {!isTv && !mediaUnreleased && (
                <div className="inline-flex items-center gap-2.5 h-10 px-3.5 rounded-xl bg-black/70 border border-white/[0.12]">
                  <div
                    ref={starTrackRef}
                    onPointerDown={handleInlinePointerDown}
                    onPointerMove={handleInlinePointerMove}
                    onPointerUp={handleInlinePointerUp}
                    onPointerCancel={() => {
                      setIsDraggingInlineStars(false);
                      setInlineHoverRating(null);
                    }}
                    onMouseLeave={() => {
                      if (!isDraggingInlineStars) setInlineHoverRating(null);
                    }}
                    role="slider"
                    aria-label="Instant half-star movie rating"
                    aria-valuemin={0}
                    aria-valuemax={5}
                    aria-valuenow={savedMovieRating}
                    className="touch-none select-none cursor-pointer flex items-center gap-0.5"
                  >
                    {[1, 2, 3, 4, 5].map((starIndex) => {
                      const halfVal = starIndex - 0.5;
                      const isFull = displayMovieRating >= starIndex;
                      const isHalf = !isFull && displayMovieRating >= halfVal;
                      const isPopped = poppedMovieStar === starIndex;

                      return (
                        <div
                          key={starIndex}
                          className={`relative w-7 h-8 flex items-center justify-center pointer-events-none transition-transform duration-200 ease-out ${
                            isPopped
                              ? 'star-pop-active'
                              : isFull || isHalf
                              ? 'scale-110'
                              : 'scale-100'
                          }`}
                        >
                          <Star className="w-5 h-5 text-white/20" />
                          {(isFull || isHalf) && (
                            <div
                              className="absolute inset-0 flex items-center justify-center"
                              style={isHalf ? { clipPath: 'inset(0 50% 0 0)' } : undefined}
                            >
                              <Star className="w-5 h-5 text-[#F5C518] fill-[#F5C518] drop-shadow-[0_0_10px_rgba(245,197,24,0.65)]" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <span className="text-xs font-mono font-bold tabular-nums min-w-[2.8rem] text-[#F5C518]">
                    {displayMovieRating > 0 ? `${displayMovieRating.toFixed(1)} ★` : 'Rate'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* COMPACT SERIES PROGRESS STRIP (TV ONLY) */}
        {isTv && (
          <div className="px-5 sm:px-7 py-3.5 border-b border-white/[0.08] bg-black/50">
            <div className="flex items-center justify-between gap-3 text-xs mb-2">
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#F5C518] mr-2">
                  Series Progress
                </span>
                <span className="font-mono text-white font-semibold">
                  {nextEpisode
                    ? `Up Next: S${String(nextEpisode.season).padStart(2, '0')}E${String(
                        nextEpisode.episodeNumber
                      ).padStart(2, '0')}`
                    : 'Series Complete'}{' '}
                  <span className="text-[#9BA1A6]">
                    · {watchedTotalCount}/{totalSeriesEpisodes || watchedTotalCount} eps
                  </span>
                </span>
              </div>

              {!mediaUnreleased && nextEpisode && (
                <button
                  type="button"
                  onClick={handleLogNextEpisode}
                  className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-[#F5C518] hover:text-black text-white text-[11px] font-bold uppercase tracking-wider flex items-center gap-1 transition-colors shrink-0"
                >
                  <Plus className="w-3 h-3 stroke-[3]" />
                  <span>Next Ep</span>
                </button>
              )}
            </div>

            <div className="w-full h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#F5C518] transition-all duration-300"
                style={{ width: `${overallSeriesPct}%` }}
              />
            </div>
          </div>
        )}

        {/* View Switcher for TV Series */}
        {isTv && (
          <div className="px-5 sm:px-7 border-b border-white/[0.08] flex items-center gap-2 py-3">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                activeTab === 'overview'
                  ? 'bg-white text-black'
                  : 'text-[#9BA1A6] hover:text-white bg-white/[0.04]'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              <span>Overview &amp; Cast</span>
            </button>
            <button
              onClick={() => setActiveTab('episodes')}
              className={`px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                activeTab === 'episodes'
                  ? 'bg-[#F5C518] text-black'
                  : 'text-[#9BA1A6] hover:text-white bg-white/[0.04]'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>Season &amp; Episode Guide</span>
            </button>
          </div>
        )}

        {/* TAB 1: SYNOPSIS (CLAMPED 3 LINES), HORIZONTAL CAST ROW, COMMUNITY REVIEWS */}
        {(!isTv || activeTab === 'overview') && (
          <div className="view-enter">
            {/* Clamped Synopsis */}
            <div className="px-5 sm:px-7 py-5">
              <p
                className={`text-sm text-[#cbd5e1] leading-relaxed ${
                  isSynopsisExpanded ? '' : 'line-clamp-3'
                }`}
              >
                {selectedMedia.overview}
              </p>
              {selectedMedia.overview && selectedMedia.overview.length > 150 && (
                <button
                  type="button"
                  onClick={() => setIsSynopsisExpanded((prev) => !prev)}
                  className="mt-1.5 text-xs font-bold text-[#F5C518] hover:text-amber-300 uppercase tracking-wider"
                >
                  {isSynopsisExpanded ? 'Show less' : 'Read more'}
                </button>
              )}

              {/* Friends Who Rated This Expandable Pill */}
              {friendsRatingSummary.entries.length > 0 && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => setIsFriendsRatedExpanded((prev) => !prev)}
                    className="w-full sm:w-auto inline-flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.12] hover:border-[#F5C518]/40 transition-all text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex -space-x-2 shrink-0">
                        {friendsRatingSummary.entries.slice(0, 4).map((fr) => (
                          <img
                            key={fr.uid}
                            src={fr.avatar}
                            alt={fr.name}
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded-full object-cover object-[50%_18%] border border-[#09090B]"
                          />
                        ))}
                      </div>
                      <span className="text-xs font-semibold text-white truncate">
                        {friendsRatingSummary.entries.length}{' '}
                        {friendsRatingSummary.entries.length === 1 ? 'friend' : 'friends'} rated this
                      </span>
                      <span className="text-xs font-mono font-black text-[#F5C518] shrink-0">
                        · ★ {friendsRatingSummary.avgRating.toFixed(1)} avg
                      </span>
                    </div>
                    {isFriendsRatedExpanded ? (
                      <ChevronUp className="w-4 h-4 text-[#9BA1A6] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#9BA1A6] shrink-0" />
                    )}
                  </button>

                  {isFriendsRatedExpanded && (
                    <div className="mt-2.5 space-y-2 p-3 rounded-2xl bg-black/50 border border-white/[0.08] view-enter">
                      {friendsRatingSummary.entries.map((fr) => (
                        <button
                          key={`fr_rate_${fr.uid}`}
                          type="button"
                          onClick={() => openUserProfile(fr.uid, fr.seedMember)}
                          className="w-full p-2.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] flex items-start justify-between gap-3 text-left transition-colors"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <img
                              src={fr.avatar}
                              alt={fr.name}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover object-[50%_18%] border border-white/15 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-white truncate">
                                  {fr.name}
                                </span>
                                {fr.handle && (
                                  <span className="text-[10px] font-mono text-[#9BA1A6] truncate">
                                    {fr.handle}
                                  </span>
                                )}
                              </div>
                              {fr.quote && (
                                <p className="text-[11px] text-[#9BA1A6] line-clamp-2 mt-0.5">
                                  &ldquo;{fr.quote}&rdquo;
                                </p>
                              )}
                            </div>
                          </div>

                          <span className="px-2 py-0.5 rounded-full bg-[#F5C518]/15 border border-[#F5C518]/35 text-[#F5C518] text-xs font-mono font-black tabular-nums shrink-0">
                            ★ {fr.rating.toFixed(1)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Compact Single-Line Where to Watch Pill Row (Zero Bloat) */}
            {(() => {
              const wp = selectedMedia.watchProviders;
              if (!wp) return null;
              const deduped: Array<WatchProvider & { tier: 'Stream' | 'Rent' | 'Buy' }> = [];
              const seenNames = new Set<string>();
              const pushUnique = (list: WatchProvider[], tier: 'Stream' | 'Rent' | 'Buy') => {
                for (const prov of list || []) {
                  const canonical = normalizeProviderBaseName(prov.providerName);
                  const key = canonical.toLowerCase();
                  if (seenNames.has(key)) continue;
                  seenNames.add(key);
                  deduped.push({ ...prov, providerName: canonical, tier });
                }
              };
              pushUnique(wp.flatrate, 'Stream');
              pushUnique(wp.rent, 'Rent');
              pushUnique(wp.buy, 'Buy');

              if (deduped.length === 0) return null;

              const visibleProviders = showAllProviders ? deduped : deduped.slice(0, 4);
              const hiddenCount = Math.max(0, deduped.length - 4);

              return (
                <div className="px-5 sm:px-7 py-2.5 border-t border-white/[0.08] bg-white/[0.02]">
                  <div
                    className={`flex items-center gap-2 ${
                      showAllProviders
                        ? 'flex-wrap'
                        : 'max-h-12 flex-nowrap overflow-x-auto no-scrollbar'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-[#9BA1A6] shrink-0">
                      <Tv className="w-3.5 h-3.5 text-[#F5C518]" />
                      <span className="hidden sm:inline">Where to Watch</span>
                      <span className="sm:hidden">Watch</span>
                    </span>

                    {visibleProviders.map((prov) => (
                      <a
                        key={`${prov.tier}_${prov.providerId}_${prov.providerName}`}
                        href={wp.link || '#'}
                        target={wp.link ? '_blank' : undefined}
                        rel={wp.link ? 'noopener noreferrer' : undefined}
                        onClick={(e) => {
                          if (!wp.link) e.preventDefault();
                        }}
                        title={`${prov.providerName} (${prov.tier})`}
                        className="h-8 pl-1 pr-2.5 rounded-full bg-black/75 hover:bg-white/[0.08] border border-white/[0.12] hover:border-[#F5C518]/50 inline-flex items-center gap-1.5 shrink-0 transition-colors"
                      >
                        <img
                          src={prov.logoUrl}
                          alt={prov.providerName}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-full object-cover shrink-0"
                        />
                        <span className="text-[11px] font-semibold text-white/95 whitespace-nowrap">
                          {prov.providerName}
                        </span>
                      </a>
                    ))}

                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowAllProviders((prev) => !prev)}
                        className="h-8 px-2.5 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/[0.14] text-[11px] font-mono font-bold text-[#F5C518] shrink-0 transition-colors"
                      >
                        {showAllProviders ? 'Less' : `+${hiddenCount} more`}
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Compact Horizontal Scrolling Cast Row (with Skeleton Loader while hydrating) */}
            {(!selectedMedia.hydrated && (!selectedMedia.cast || selectedMedia.cast.length === 0)) ? (
              <div className="px-5 sm:px-7 py-5 border-t border-white/[0.08] bg-black/35">
                <div className="flex items-center justify-between mb-3">
                  <div className="h-4 w-28 bg-white/[0.08] rounded animate-pulse" />
                  <div className="h-3 w-40 bg-white/[0.05] rounded animate-pulse" />
                </div>
                <div className="flex gap-3 overflow-hidden">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={`cast_skel_${idx}`}
                      className="w-28 sm:w-32 shrink-0 bg-black border border-white/[0.08] rounded-xl overflow-hidden animate-pulse"
                    >
                      <div className="w-full aspect-[3/4] bg-white/[0.06]" />
                      <div className="p-2 space-y-1.5">
                        <div className="h-3 w-4/5 bg-white/[0.08] rounded" />
                        <div className="h-2.5 w-3/5 bg-white/[0.05] rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : selectedMedia.cast?.length > 0 && (
              <div className="px-5 sm:px-7 py-5 border-t border-white/[0.08] bg-black/35">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-black text-white uppercase tracking-wider">
                    Cast ({selectedMedia.cast.length})
                  </h3>
                  <span className="text-[11px] text-[#9BA1A6]">
                    Tap any actor for full filmography
                  </span>
                </div>

                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
                  {selectedMedia.cast.map((c) => (
                    <button
                      key={c.id || c.name}
                      type="button"
                      onClick={() =>
                        openActorProfile(c.name, {
                          personId: c.id,
                          photoUrl: c.photoUrl,
                        })
                      }
                      className="group w-28 sm:w-32 shrink-0 text-left bg-black border border-white/[0.08] hover:border-[#F5C518] rounded-xl overflow-hidden transition-all active:scale-[0.98]"
                    >
                      <div className="w-full aspect-[3/4] bg-neutral-900 overflow-hidden">
                        <img
                          src={c.photoUrl}
                          alt={c.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            const target = e.target as HTMLImageElement;
                            target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(c.name)}&background=18181b&color=F5C518&size=185&bold=true`;
                          }}
                          className="w-full h-full object-cover object-[50%_18%] group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                      <div className="p-2">
                        <span className="text-xs font-bold text-white block truncate group-hover:text-[#F5C518] transition-colors">
                          {c.name}
                        </span>
                        <span className="text-[10px] text-[#9BA1A6] block truncate mt-0.5">
                          {c.character}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Community Reviews Section with Sleek Glass Cards & Frosted Spoiler Veil */}
            <div className="px-5 sm:px-7 py-5 border-t border-white/[0.08] bg-black/25">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#F5C518]" />
                    <span>Community Reviews ({reviews.length})</span>
                  </h3>
                  <p className="text-xs text-[#9BA1A6] mt-0.5">
                    Reviews marked with spoilers stay veiled until tapped
                  </p>
                </div>

                {mediaUnreleased ? (
                  <span className="py-1.5 px-3 rounded-full bg-white/[0.04] border border-white/[0.1] text-[11px] font-semibold text-zinc-400">
                    Reviews &amp; logging unlock on release
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowReviewForm(!showReviewForm)}
                    className={`py-2 px-4 rounded-full text-xs font-bold uppercase tracking-wider transition-all active:scale-95 ${
                      showReviewForm
                        ? 'bg-white/[0.08] text-[#9BA1A6] hover:text-white border border-white/[0.14]'
                        : 'bg-white/[0.06] hover:bg-[#F5C518] hover:text-black text-white border border-white/[0.15]'
                    }`}
                  >
                    {showReviewForm ? 'Cancel' : '+ Write a Review'}
                  </button>
                )}
              </div>

              {showReviewForm && !mediaUnreleased && (
                <form
                  onSubmit={handlePostCommunityReview}
                  className="mb-5 p-4 sm:p-5 bg-white/[0.03] backdrop-blur-md border border-[#F5C518]/30 rounded-2xl space-y-4 view-enter"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-black text-white uppercase tracking-wider">
                      Tap Your Rating
                    </span>

                    <div className="flex items-center gap-3">
                      <div
                        ref={composerStarTrackRef}
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture?.(e.pointerId);
                          setIsDraggingComposerStars(true);
                          const val = computeComposerStar(e.clientX);
                          setNewReviewRating(val);
                          setComposerHoverRating(val);
                          triggerComposerStarPop(val);
                        }}
                        onPointerMove={(e) => {
                          const val = computeComposerStar(e.clientX);
                          if (isDraggingComposerStars) {
                            setNewReviewRating(val);
                            setComposerHoverRating(val);
                          } else if (e.pointerType === 'mouse') {
                            setComposerHoverRating(val);
                          }
                        }}
                        onPointerUp={(e) => {
                          if (!isDraggingComposerStars) return;
                          setIsDraggingComposerStars(false);
                          const val = computeComposerStar(e.clientX);
                          setNewReviewRating(val);
                          setComposerHoverRating(null);
                          triggerComposerStarPop(val);
                        }}
                        onPointerCancel={() => {
                          setIsDraggingComposerStars(false);
                          setComposerHoverRating(null);
                        }}
                        onMouseLeave={() => {
                          if (!isDraggingComposerStars) setComposerHoverRating(null);
                        }}
                        role="slider"
                        aria-label="Review star rating"
                        aria-valuemin={0.5}
                        aria-valuemax={5}
                        aria-valuenow={newReviewRating}
                        className="touch-none select-none cursor-pointer flex items-center gap-0.5 px-2.5 py-1.5 rounded-full bg-black/70 border border-white/[0.12]"
                      >
                        {[1, 2, 3, 4, 5].map((starIndex) => {
                          const activeDisplay = composerHoverRating ?? newReviewRating;
                          const isFull = activeDisplay >= starIndex;
                          const isHalf = !isFull && activeDisplay >= starIndex - 0.5;
                          const isPopped = poppedComposerStar === starIndex;

                          return (
                            <div
                              key={starIndex}
                              className={`relative w-6 h-6 flex items-center justify-center pointer-events-none transition-transform duration-200 ease-out ${
                                isPopped ? 'star-pop-active' : isFull || isHalf ? 'scale-110' : 'scale-100'
                              }`}
                            >
                              <Star className="w-4 h-4 text-white/20" />
                              {(isFull || isHalf) && (
                                <div
                                  className="absolute inset-0 flex items-center justify-center"
                                  style={isHalf ? { clipPath: 'inset(0 50% 0 0)' } : undefined}
                                >
                                  <Star className="w-4 h-4 text-[#F5C518] fill-[#F5C518]" />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <span className="px-2.5 py-1 rounded-full bg-[#F5C518]/15 border border-[#F5C518]/30 text-xs font-mono font-bold text-[#F5C518] tabular-nums">
                        ★ {(composerHoverRating ?? newReviewRating).toFixed(1)}
                      </span>
                    </div>
                  </div>

                  <textarea
                    value={newReviewContent}
                    onChange={(e) => setNewReviewContent(e.target.value)}
                    rows={3}
                    required
                    placeholder={`Share your thoughts on ${selectedMedia.title}...`}
                    className="w-full bg-black/70 border border-white/[0.12] rounded-2xl p-3.5 text-sm text-white placeholder:text-[#9BA1A6]/60 focus:outline-none focus:border-[#F5C518] transition-colors"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={newReviewSpoilers}
                      onClick={() => setNewReviewSpoilers((prev) => !prev)}
                      className={`px-3.5 py-2 rounded-full border text-xs font-bold flex items-center gap-2 transition-all active:scale-95 ${
                        newReviewSpoilers
                          ? 'bg-red-500/20 border-red-400/50 text-red-200'
                          : 'bg-white/[0.04] border-white/[0.12] text-[#9BA1A6] hover:text-white'
                      }`}
                    >
                      <span
                        className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                          newReviewSpoilers ? 'bg-red-500 justify-end' : 'bg-white/20 justify-start'
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white shadow" />
                      </span>
                      <span>Contains Spoilers</span>
                    </button>

                    <button
                      type="submit"
                      className="py-2.5 px-6 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider shadow-lg shadow-amber-500/15 active:scale-95 transition-all"
                    >
                      Post Review
                    </button>
                  </div>
                </form>
              )}

              {reviews.length === 0 ? (
                <div className="p-7 bg-white/[0.02] backdrop-blur-md border border-white/[0.08] rounded-2xl text-center text-xs text-[#9BA1A6]">
                  No reviews yet for {selectedMedia.title}. Be the first to share your take.
                </div>
              ) : (
                <div className="space-y-3">
                  {reviews.map((rev) => {
                    const isRevealed = Boolean(revealedSpoilers[rev.id]);
                    const shouldBlur = rev.hasSpoilers && !isRevealed;
                    const isLiked = Boolean(likedReviews[rev.id]);
                    const handleText =
                      rev.authorHandle ||
                      `@${(rev.authorName || 'user').toLowerCase().replace(/[^a-z0-9]+/g, '')}`;

                    return (
                      <div
                        key={rev.id}
                        className={`p-4 sm:p-5 backdrop-blur-md border rounded-2xl space-y-3 transition-colors ${
                          rev.isPro
                            ? 'bg-[#F5C518]/[0.04] border-[#F5C518]/35 hover:border-[#F5C518]/60'
                            : 'bg-white/[0.03] border-white/[0.08] hover:border-white/[0.14]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={rev.authorAvatar}
                              alt={rev.authorName}
                              referrerPolicy="no-referrer"
                              className={`w-9 h-9 rounded-full object-cover border shrink-0 ${
                                rev.isPro ? 'border-[#F5C518]' : 'border-white/[0.15]'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="text-xs sm:text-sm font-bold text-white truncate">
                                  {rev.authorName}
                                </span>
                                {rev.isPro && (
                                  <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#F5C518] to-amber-300 text-black text-[9px] font-black uppercase tracking-wider inline-flex items-center gap-0.5">
                                    <Crown className="w-2.5 h-2.5" />
                                    <span>PULSE+</span>
                                  </span>
                                )}
                                <span className="text-[11px] font-mono text-[#9BA1A6] truncate">
                                  {handleText}
                                </span>
                                {rev.seasonNumber && (
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-white/80">
                                    S{rev.seasonNumber}
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-[#9BA1A6] font-mono">
                                {rev.createdAt}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="inline-flex items-center gap-1 bg-[#F5C518]/15 border border-[#F5C518]/30 text-[#F5C518] text-xs font-mono font-bold tabular-nums px-2.5 py-1 rounded-full">
                              <Star className="w-3 h-3 fill-current" />
                              {rev.rating.toFixed(1)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (!isLiked) {
                                  likeReview(rev.id);
                                  setLikedReviews((prev) => ({ ...prev, [rev.id]: true }));
                                }
                              }}
                              className={`inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full border transition-all active:scale-95 ${
                                isLiked
                                  ? 'bg-[#F5C518]/15 border-[#F5C518]/40 text-[#F5C518]'
                                  : 'bg-white/[0.04] border-white/[0.1] text-[#9BA1A6] hover:text-white hover:border-white/25'
                              }`}
                              title="Helpful review"
                            >
                              <ThumbsUp className={`w-3 h-3 ${isLiked ? 'fill-current' : ''}`} />
                              <span className="font-mono tabular-nums">{rev.likes}</span>
                            </button>
                          </div>
                        </div>

                        {shouldBlur ? (
                          <div className="relative p-4 bg-black/50 border border-white/[0.08] rounded-xl overflow-hidden">
                            <p className="text-xs sm:text-sm text-[#9BA1A6] leading-relaxed blur-md select-none pointer-events-none">
                              {rev.content}
                            </p>
                            <div className="absolute inset-0 flex items-center justify-center bg-black/55 backdrop-blur-md">
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedSpoilers((prev) => ({ ...prev, [rev.id]: true }))
                                }
                                className="py-2 px-4 rounded-full bg-black/90 hover:bg-[#F5C518] hover:text-black text-white border border-white/20 text-xs font-bold flex items-center gap-2 shadow-xl transition-all active:scale-95"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Tap to reveal spoilers</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <p className="text-xs sm:text-sm text-[#e2e8f0] leading-relaxed">
                              {rev.content}
                            </p>
                            {rev.hasSpoilers && isRevealed && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedSpoilers((prev) => ({ ...prev, [rev.id]: false }))
                                }
                                className="text-[11px] text-[#9BA1A6] hover:text-white inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08]"
                              >
                                <EyeOff className="w-3 h-3" />
                                <span>Hide spoiler</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: INTERACTIVE SEASON & EPISODE GUIDE */}
        {isTv && activeTab === 'episodes' && (
          <div className="px-5 sm:px-7 py-5 space-y-6 view-enter">
            <div className="p-4 bg-black border border-white/[0.08] rounded-xl space-y-4">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5">
                  {availableSeasons.map((s) => (
                    <button
                      key={s}
                      onClick={() => setSelectedSeason(s)}
                      className={`px-3.5 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                        selectedSeason === s
                          ? 'bg-[#F5C518] text-black font-black'
                          : 'bg-white/[0.06] text-[#9BA1A6] hover:text-white'
                      }`}
                    >
                      Season {s}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!mediaUnreleased && (
                    <button
                      type="button"
                      onClick={() => markSeasonWatched(selectedMedia, selectedSeason)}
                      className="py-2 px-3.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-white/[0.06] hover:bg-[#F5C518] hover:text-black text-[#F5C518] border border-[#F5C518]/30 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark Season {selectedSeason} Watched</span>
                    </button>
                  )}
                </div>
              </div>

              {currentSeasonEpisodes.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-white/[0.08]">
                  <div className="flex items-center justify-between text-xs text-[#9BA1A6] font-mono">
                    <span>Season {selectedSeason} Progress</span>
                    <span>
                      <strong className="text-white font-bold tabular-nums">
                        {watchedSeasonEpisodesCount}
                      </strong>{' '}
                      / {currentSeasonEpisodes.length} Episodes ({seasonProgressPct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#F5C518] transition-all duration-300"
                      style={{ width: `${seasonProgressPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Interactive 16:9 Episode Still Rows */}
            {loadingSeason ? (
              <div className="space-y-2.5">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-4 p-3.5 bg-black border border-white/[0.06] rounded-xl animate-pulse"
                  >
                    <div className="w-36 sm:w-44 aspect-video bg-white/[0.06] rounded-lg shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-2/3 bg-white/[0.08]" />
                      <div className="h-3 w-1/3 bg-white/[0.05]" />
                      <div className="h-3 w-full bg-white/[0.04]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : currentSeasonEpisodes.length === 0 ? (
              <div className="p-8 text-center bg-black/40 border border-white/[0.08] rounded-xl text-[#9BA1A6] text-xs">
                Episode records unavailable for Season {selectedSeason}. Use &ldquo;Mark Season {selectedSeason} Watched&rdquo; above to log manually.
              </div>
            ) : (
              <div className="space-y-2.5">
                {currentSeasonEpisodes.map((ep) => {
                  const isEpWatched = isEpisodeWatched(
                    selectedMedia.id,
                    ep.season,
                    ep.episodeNumber
                  );
                  const epWatchEntry = getEpisodeWatchEntry(
                    selectedMedia.id,
                    ep.season,
                    ep.episodeNumber
                  );
                  const epCode = `E${String(ep.episodeNumber).padStart(2, '0')}`;
                  const showThumb = Boolean(ep.thumbnail) && !failedThumbs[ep.id];
                  const epRuntime =
                    ep.runtimeMinutes ||
                    (selectedMedia.runtimeMinutes && selectedMedia.runtimeMinutes < 95
                      ? selectedMedia.runtimeMinutes
                      : undefined);
                  const epDate = ep.released ? ep.released.substring(0, 10) : '';
                  const metaParts: string[] = [];
                  if (epDate) metaParts.push(epDate);
                  if (epRuntime) metaParts.push(`${epRuntime}m`);

                  const userEpRating =
                    epWatchEntry && !epWatchEntry.isSeasonReview && epWatchEntry.userRating > 0
                      ? epWatchEntry.userRating > 5
                        ? epWatchEntry.userRating / 2
                        : epWatchEntry.userRating
                      : 0;

                  const openEpisodeSheet = () =>
                    openLogModal(selectedMedia, {
                      seasonNumber: ep.season,
                      episodeNumber: ep.episodeNumber,
                      episodeTitle: ep.title,
                      editEntry:
                        epWatchEntry && !epWatchEntry.isSeasonReview ? epWatchEntry : undefined,
                    });

                  const handleCheckmarkClick = async () => {
                    if (isEpWatched) {
                      await unlogEpisode(selectedMedia, ep.season, ep.episodeNumber);
                    } else {
                      openEpisodeSheet();
                    }
                  };

                  return (
                    <div
                      key={ep.id}
                      onClick={() =>
                        setSelectedEpisodeModal({ episode: ep, seasonNumber: ep.season })
                      }
                      className={`group cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 p-3 sm:p-3.5 border rounded-xl transition-all duration-200 ${
                        isEpWatched
                          ? 'bg-[var(--accent)]/[0.06] border-[var(--accent)]/35'
                          : 'bg-[var(--bg-card)] hover:bg-black/80 border-[var(--border-color)] hover:border-[var(--accent)]/50'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                        <div
                          className={`relative w-32 sm:w-44 aspect-video bg-black border rounded-lg overflow-hidden shrink-0 ${
                            isEpWatched ? 'border-[var(--accent)]/50' : 'border-[var(--border-color)]'
                          }`}
                        >
                          {showThumb ? (
                            <img
                              src={ep.thumbnail}
                              alt={`${epCode} ${ep.title}`}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedThumbs((prev) => ({ ...prev, [ep.id]: true }))
                              }
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-neutral-900 to-black text-white/30 gap-1">
                              <Film className="w-4 h-4" />
                              <span className="font-mono text-[10px] tracking-widest uppercase">
                                S{String(ep.season).padStart(2, '0')} · {epCode}
                              </span>
                            </div>
                          )}

                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-black/85 backdrop-blur-sm border border-white/15 rounded text-[10px] font-mono font-black text-[var(--accent)] tracking-wider">
                            {epCode}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-white truncate group-hover:text-[var(--accent)] transition-colors">
                            {ep.title}
                          </h4>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9BA1A6] font-mono mt-0.5">
                            {metaParts.map((part, idx) => (
                              <React.Fragment key={part}>
                                {idx > 0 && <span className="text-white/25">•</span>}
                                <span>{part}</span>
                              </React.Fragment>
                            ))}
                            {typeof ep.voteAverage === 'number' && ep.voteAverage > 0 && (
                              <>
                                {metaParts.length > 0 && <span className="text-white/25">•</span>}
                                <span className="text-[var(--accent)] font-bold">
                                  ★ {ep.voteAverage.toFixed(1)}
                                </span>
                              </>
                            )}
                            {userEpRating > 0 && (
                              <>
                                <span className="text-white/25">•</span>
                                <span className="text-white font-bold">
                                  You: ★ {userEpRating.toFixed(1)}
                                </span>
                              </>
                            )}
                          </div>

                          {ep.overview && (
                            <p className="text-xs text-[#9BA1A6]/90 line-clamp-2 mt-1 leading-relaxed">
                              {ep.overview}
                            </p>
                          )}
                        </div>
                      </div>

                      {!mediaUnreleased && (
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEpisodeSheet();
                            }}
                            title={`Log & Rate ${epCode}`}
                            className="h-11 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.12] border border-white/[0.1] hover:border-white/[0.25] text-[#9BA1A6] hover:text-white text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span>{isEpWatched ? 'Edit Rating' : 'Log & Rate'}</span>
                          </button>

                          {/* Circular Checkmark: Clicking watched yellow ✓ immediately unlogs; unwatched opens 2-step Log sheet */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCheckmarkClick();
                            }}
                            aria-label={isEpWatched ? `Unlog ${epCode}` : `Log ${epCode} watched`}
                            title={
                              isEpWatched
                                ? 'Click to unmark watched & remove from Diary'
                                : 'Click to log episode watched'
                            }
                            className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all duration-200 active:scale-90 ${
                              isEpWatched
                                ? 'bg-[var(--accent)] hover:brightness-110 border-[var(--accent)] text-black shadow-md shadow-amber-500/20'
                                : 'bg-white/[0.04] hover:bg-[var(--accent)]/15 border-white/[0.2] hover:border-[var(--accent)] text-[#9BA1A6] hover:text-[var(--accent)]'
                            }`}
                          >
                            <Check
                              className={`w-4 h-4 stroke-[3] transition-transform duration-200 ${
                                isEpWatched ? 'scale-105' : 'opacity-60 group-hover:opacity-100'
                              }`}
                            />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Live Per-Title Recommended Next Titles */}
        {(loadingRecs || recommendations.length > 0) && (
          <div className="px-5 sm:px-7 py-5 border-t border-[var(--border-color)]">
            <h3 className="text-sm font-black text-white mb-3 uppercase tracking-wider">
              Recommended Next
            </h3>
            {loadingRecs && recommendations.length === 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={`rec_skel_${n}`}
                    className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl overflow-hidden animate-pulse"
                  >
                    <div className="aspect-[2/3] bg-white/[0.05]" />
                    <div className="p-2.5 space-y-1.5">
                      <div className="h-3 w-4/5 bg-white/[0.08] rounded" />
                      <div className="h-2.5 w-2/5 bg-white/[0.05] rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    onClick={() => fetchAndOpenMediaById(rec.id, rec.mediaType)}
                    className="group cursor-pointer bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] rounded-xl overflow-hidden transition-all"
                  >
                    <div className="aspect-[2/3] overflow-hidden bg-neutral-900">
                      <img
                        src={resolvePosterUrl(rec.id, rec.posterUrl, rec)}
                        alt={rec.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="p-2.5">
                      <h5 className="text-xs font-semibold text-white truncate group-hover:text-[var(--accent)]">
                        {rec.title}
                      </h5>
                      <div className="flex items-center justify-between text-[11px] text-[#9BA1A6] mt-1 font-mono">
                        <span>{rec.releaseYear}</span>
                        {!isUnreleased(rec) && (rec.imdbRating || rec.rating) > 0 && (
                          <span className="text-[var(--accent)] font-bold tabular-nums">
                            ★ {(rec.imdbRating || rec.rating).toFixed(1)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </motion.div>

      {/* Alternate TMDB Poster Picker Modal */}
      <PosterPickerModal
        media={selectedMedia}
        isOpen={isPosterPickerOpen}
        onClose={() => setIsPosterPickerOpen(false)}
      />

      {/* Individual Episode Detail Modal */}
      {selectedEpisodeModal && (
        <EpisodeDetailModal
          media={selectedMedia}
          episode={selectedEpisodeModal.episode}
          seasonNumber={selectedEpisodeModal.seasonNumber}
          onClose={() => setSelectedEpisodeModal(null)}
          onSelectEpisode={(ep, sNum) =>
            setSelectedEpisodeModal({ episode: ep, seasonNumber: sNum })
          }
        />
      )}
    </div>
  );
};
