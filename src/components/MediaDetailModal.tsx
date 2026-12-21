import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Star,
  Play,
  Bookmark,
  Check,
  Heart,
  CheckCheck,
  Plus,
  Eye,
  EyeOff,
  MessageSquare,
  ThumbsUp,
  Film,
  Layers,
  Tv,
  ChevronDown,
  ChevronUp,
  Crown,
  LayoutList,
  LayoutGrid,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFlyingAction } from '../context/FlyingActionContext';
import { getProviderDirectUrl } from '../lib/watchProviders';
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
  const { triggerFlyTo } = useFlyingAction();

  const [isPlayingTrailer, setIsPlayingTrailer] = useState(false);
  const [isPosterPickerOpen, setIsPosterPickerOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'episodes' | 'reviews'>('overview');
  const [episodeViewMode, setEpisodeViewMode] = useState<'list' | 'compact'>('list');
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

  // Pulse community rating only (external IMDb / RT / TMDB scores removed from UI)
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

  const handleLogNextEpisode = async (sourceEl?: HTMLElement | null) => {
    if (!nextEpisode) return;
    triggerFlyTo('diary', sourceEl || null, {
      posterUrl: effectivePosterUrl || selectedMedia.posterUrl,
    });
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
      className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center sm:p-4 overflow-y-auto bg-black/85 backdrop-blur-2xl"
      onClick={closeMediaDetail}
    >
      <motion.div
        key={selectedMedia.id}
        initial={{ opacity: 0, scale: 0.96, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 390, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        className="film-grain relative w-full sm:max-w-4xl max-h-[94vh] sm:max-h-[92vh] overflow-y-auto bg-[var(--bg-canvas)]/98 border-t sm:border border-white/[0.12] rounded-t-3xl sm:rounded-3xl shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9)] no-scrollbar"
      >
        {/* FLOATING FROSTED CLOSE BUTTON (No separate black top bar) */}
        <button
          type="button"
          onClick={closeMediaDetail}
          className="fixed sm:absolute top-4 right-4 z-50 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-all active:scale-95 shadow-lg"
          aria-label="Close details"
        >
          <X className="w-4 h-4" />
        </button>

        {/* EDGE-TO-EDGE FULL-BLEED HERO & UNIFIED ABOVE-THE-FOLD LOCKUP */}
        <div className="relative overflow-hidden bg-[var(--bg-canvas)]">
          {/* Full-Bleed Widescreen Backdrop (100% edge-to-edge) */}
          <div className="relative w-full min-h-[340px] sm:min-h-[380px] flex flex-col justify-end overflow-hidden">
            {isPlayingTrailer && selectedMedia.trailerYoutubeId ? (
              <div className="relative z-30 w-full aspect-video max-h-[420px] bg-black">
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
                  className="absolute top-4 left-4 px-3.5 py-2 rounded-full bg-black/65 hover:bg-[var(--accent)] hover:text-black text-white text-xs font-semibold border border-white/20 backdrop-blur-md flex items-center gap-1.5 transition-all active:scale-95"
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
                  className="absolute inset-0 w-full h-full object-cover object-[center_22%] brightness-[0.82]"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    if (selectedMedia.imdbId && !target.src.includes('metahub.space')) {
                      target.src = `https://images.metahub.space/background/medium/${selectedMedia.imdbId}/img`;
                    }
                  }}
                />
                {/* Smooth multi-stop dark vignettes blending cleanly into modal surface */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(to bottom, rgba(9,9,11,0.38) 0%, rgba(9,9,11,0.52) 38%, rgba(9,9,11,0.88) 76%, var(--bg-canvas, #09090b) 100%)',
                  }}
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'linear-gradient(to right, rgba(9,9,11,0.82) 0%, rgba(9,9,11,0.45) 45%, transparent 80%)',
                  }}
                />

                {/* Unified Above-the-Fold Hero Lockup — Balanced 2-Column Bottom-Aligned Grid */}
                <div className="relative z-10 px-5 sm:px-8 pt-20 pb-6 space-y-5">
                  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-4 sm:gap-6">
                    {/* Poster Card (aspect-[2/3], subtle ring/shadow + diffused poster glow) */}
                    <div className="relative shrink-0">
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -inset-4 rounded-2xl transition-colors duration-700"
                        style={{
                          backgroundColor: `rgb(${ambientRgb.r}, ${ambientRgb.g}, ${ambientRgb.b})`,
                          filter: 'blur(42px)',
                          opacity: 0.34,
                        }}
                      />
                      <div className="group relative w-24 sm:w-36 aspect-[2/3] rounded-2xl overflow-hidden ring-1 ring-white/20 bg-neutral-950 shadow-2xl shadow-black/70">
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

                        {/* Poster Swap Button */}
                        <button
                          type="button"
                          onClick={() => setIsPosterPickerOpen(true)}
                          title="Change Poster"
                          aria-label="Change Poster"
                          className="absolute top-2 left-2 z-20 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-black/60 hover:bg-[var(--accent)] text-white hover:text-black border border-white/20 backdrop-blur-md flex items-center justify-center shadow-lg transition-all active:scale-90 opacity-85 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                          <Layers className="w-3.5 h-3.5" />
                        </button>

                        {watched && (
                          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-[var(--accent)] text-black text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-xl whitespace-nowrap">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                            <span>Watched</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Title, Creator, Metadata Pills & Ratings */}
                    <div className="flex-1 min-w-0 space-y-2 pb-0.5">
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
                        <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight text-balance leading-[1.08] drop-shadow-md">
                          {selectedMedia.title}
                        </h1>
                      )}

                      {hasValidCreator ? (
                        <p className="text-xs sm:text-sm font-medium text-white/85 truncate">
                          <span>{isTv ? 'Created by ' : 'Directed by '}</span>
                          <button
                            type="button"
                            onClick={() => openActorProfile(rawCreator.split(',')[0].trim())}
                            className="font-semibold text-white hover:text-[var(--accent)] underline decoration-white/25 hover:decoration-[var(--accent)] underline-offset-2 transition-colors"
                          >
                            {rawCreator}
                          </button>
                        </p>
                      ) : (
                        <p className="text-xs sm:text-sm font-medium text-white/75">
                          {creatorLabel}
                        </p>
                      )}

                      {/* Compact Frosted Metadata Pills (2017 • 50m • 5 Seasons) */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs font-medium text-white/90">
                        <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.12] backdrop-blur-md tabular-nums">
                          {selectedMedia.releaseYear}
                        </span>
                        {selectedMedia.runtimeMinutes > 0 && (
                          <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.12] backdrop-blur-md font-mono tabular-nums">
                            {selectedMedia.runtimeMinutes}m
                          </span>
                        )}
                        {selectedMedia.seasonsCount && (
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent)]/15 border border-[var(--accent)]/35 backdrop-blur-md text-[var(--accent)] font-semibold tabular-nums">
                            {selectedMedia.seasonsCount}{' '}
                            {selectedMedia.seasonsCount === 1 ? 'Season' : 'Seasons'}
                          </span>
                        )}
                        {selectedMedia.genres.slice(0, 2).map((g) => (
                          <span
                            key={g}
                            className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full bg-black/40 border border-white/[0.1] backdrop-blur-md text-white/80"
                          >
                            {g}
                          </span>
                        ))}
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
                                  userScore: effectivePulseScore,
                                }}
                                size="sm"
                                showEmptyLabel={!mediaUnreleased}
                              />
                              {!mediaUnreleased && effectivePulseScore === undefined && (
                                <p className="text-[11px] font-medium text-[#9BA1A6] mt-1">
                                  {isTv
                                    ? 'Rate episodes to build a Pulse score.'
                                    : 'Tap stars below to add the first rating.'}
                                </p>
                              )}
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Unified Action Bar (+ Log, Watchlist, ♡, ▶ Trailer) */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {!mediaUnreleased && (
                        <button
                          type="button"
                          onClick={handleLogButtonClick}
                          className="h-10 sm:h-11 px-5 sm:px-6 rounded-full bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs tracking-wide flex items-center justify-center gap-1.5 shadow-[0_8px_24px_-6px_var(--accent-glow)] transition-all active:scale-[0.97] whitespace-nowrap"
                        >
                          <Plus className="w-4 h-4 stroke-[3] shrink-0" />
                          <span>{isTv ? 'Log Episode' : watched ? 'Log Again' : 'Log'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          if (!inWatchlist) {
                            triggerFlyTo('watchlist', e.currentTarget, {
                              posterUrl: effectivePosterUrl || selectedMedia.posterUrl,
                            });
                          }
                          toggleWatchlist(selectedMedia.id);
                        }}
                        className={`h-10 sm:h-11 px-4 sm:px-5 rounded-full border backdrop-blur-md text-xs font-semibold tracking-wide flex items-center justify-center gap-1.5 transition-all active:scale-[0.97] whitespace-nowrap ${
                          inWatchlist
                            ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent)]'
                            : mediaUnreleased
                            ? 'bg-[var(--accent)] hover:brightness-110 border-[var(--accent)] text-black font-black'
                            : 'bg-white/[0.08] hover:bg-white/[0.14] border-white/[0.16] text-white'
                        }`}
                      >
                        <Bookmark className={`w-3.5 h-3.5 shrink-0 ${inWatchlist ? 'fill-current' : ''}`} />
                        <span>
                          {mediaUnreleased
                            ? inWatchlist
                              ? 'Notify On Release ✓'
                              : 'Notify Me'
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
                        className={`w-10 h-10 sm:w-11 sm:h-11 shrink-0 rounded-full border backdrop-blur-md flex items-center justify-center transition-all duration-200 active:scale-90 ${
                          heartAnimating ? 'scale-125' : 'scale-100'
                        } ${
                          isFavorite
                            ? 'bg-rose-600 text-white border-rose-500 shadow-lg shadow-rose-500/25'
                            : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/85 hover:text-white border-white/[0.16]'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                      </button>

                      {selectedMedia.trailerYoutubeId && (
                        <button
                          type="button"
                          onClick={() => setIsPlayingTrailer(true)}
                          className="h-10 sm:h-11 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.16] backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-[0.97] whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current text-[var(--accent)]" />
                          <span>Trailer</span>
                        </button>
                      )}
                    </div>

                    {/* Interactive Half-Star Bar (Movies Only & Released Only) */}
                    {!isTv && !mediaUnreleased && (
                      <div className="inline-flex items-center gap-2.5 h-10 px-3.5 rounded-full bg-black/55 backdrop-blur-md border border-white/[0.12]">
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
                                    <Star className="w-5 h-5 text-[var(--accent)] fill-[var(--accent)] drop-shadow-[0_0_10px_var(--accent-glow)]" />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <span className="text-xs font-semibold tabular-nums min-w-[2.8rem] text-[var(--accent)]">
                          {displayMovieRating > 0 ? `${displayMovieRating.toFixed(1)} ★` : 'Rate'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Ultra-Thin Series Progress Line right under Hero (TV Only) */}
          {isTv && totalSeriesEpisodes > 0 && (
            <div className="w-full h-[2px] bg-white/[0.08] overflow-hidden">
              <div
                className="h-full w-full origin-left bg-[var(--accent)] transition-transform duration-300 ease-out"
                style={{
                  transform: `scaleX(${Math.max(0.01, overallSeriesPct / 100).toFixed(4)})`,
                }}
              />
            </div>
          )}
        </div>

        {/* CLEAN HORIZONTAL UNDERLINE TABS (Overview, Episodes, Reviews) */}
        <div className="sticky top-0 z-30 px-5 sm:px-8 bg-[var(--bg-canvas)]/92 backdrop-blur-xl border-b border-white/[0.08] flex items-center gap-6 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'overview', label: 'Overview' },
              ...(isTv ? ([{ id: 'episodes', label: 'Episodes' }] as const) : []),
              { id: 'reviews', label: `Reviews (${reviews.length})` },
            ] as const
          ).map((tab) => {
            const isTabActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-3.5 text-xs sm:text-sm font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 ${
                  isTabActive ? 'text-white' : 'text-[#9BA1A6] hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {isTabActive && (
                  <motion.span
                    layoutId="detail-modal-tab-underline"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[var(--accent)]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* TAB 1: OVERVIEW (Synopsis, Friends Rated, Where to Watch, Elevated Cast Cards) */}
        {activeTab === 'overview' && (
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

                    {visibleProviders.map((prov) => {
                      const directUrl = getProviderDirectUrl(prov.providerName, selectedMedia.title);
                      return (
                        <a
                          key={`${prov.tier}_${prov.providerId}_${prov.providerName}`}
                          href={directUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Find on ${prov.providerName} (${prov.tier})`}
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
                      );
                    })}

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

                <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x">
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
                      className="group relative w-32 sm:w-36 aspect-[2/3] shrink-0 snap-start rounded-2xl overflow-hidden bg-neutral-900 ring-1 ring-white/[0.08] hover:ring-[var(--accent)]/70 transition-all duration-200 hover:-translate-y-1 active:scale-[0.97] text-left shadow-lg"
                    >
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
                        className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                      />
                      {/* Subtle dark bottom scrim inside portrait card */}
                      <div
                        className="absolute inset-x-0 bottom-0 h-1/2 pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.58) 52%, transparent 100%)',
                        }}
                      />
                      <div className="absolute inset-x-0 bottom-0 p-2.5">
                        <span className="text-xs font-semibold text-white block truncate group-hover:text-[var(--accent)] transition-colors leading-tight">
                          {c.name}
                        </span>
                        <span className="text-[10px] font-medium text-white/65 block truncate mt-0.5 leading-tight">
                          {c.character}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DEDICATED REVIEWS TAB */}
        {activeTab === 'reviews' && (
            <div className="px-5 sm:px-8 py-5 bg-black/20 view-enter">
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
        )}

        {/* TAB 2: REDESIGNED SEASON & EPISODE GUIDE */}
        {isTv && activeTab === 'episodes' && (
          <div className="px-5 sm:px-8 py-5 space-y-5 view-enter">
            {/* Series Progress Header inside Episodes Tab */}
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm font-medium">
                  <span className="text-[var(--accent)] font-semibold">
                    {nextEpisode ? 'Up Next:' : 'Complete'}
                  </span>
                  {nextEpisode && (
                    <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] font-mono text-[11px] font-bold text-white">
                      S{String(nextEpisode.season).padStart(2, '0')}E{String(nextEpisode.episodeNumber).padStart(2, '0')}
                    </span>
                  )}
                  <span className="text-[#9BA1A6] tabular-nums">
                    • {watchedTotalCount} / {totalSeriesEpisodes || watchedTotalCount} episodes
                  </span>
                </div>

                {!mediaUnreleased && nextEpisode && (
                  <button
                    type="button"
                    onClick={(e) => void handleLogNextEpisode(e.currentTarget)}
                    className="h-9 px-3.5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-bold flex items-center gap-1 transition-all active:scale-95 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Next Ep</span>
                  </button>
                )}
              </div>

              <div className="w-full h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
                <div
                  className="h-full w-full origin-left bg-[var(--accent)] transition-transform duration-300 ease-out"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, overallSeriesPct / 100)).toFixed(4)})`,
                  }}
                />
              </div>
            </div>

            {/* Sleek Horizontal Underline Season Selector + Mark Season Watched + View Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.08]">
              <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
                {availableSeasons.map((s) => {
                  const seasonMeta = (selectedMedia.seasons || []).find((sm) => sm.seasonNumber === s);
                  const loadedSeasonEps = sortedEpisodes.filter((ep) => ep.season === s);
                  const seasonTotal = seasonMeta?.episodeCount || loadedSeasonEps.length;
                  const seasonWatchedCount =
                    loadedSeasonEps.length > 0
                      ? loadedSeasonEps.filter((ep) =>
                          isEpisodeWatched(selectedMedia.id, ep.season, ep.episodeNumber)
                        ).length
                      : Array.from(watchedEpisodeKeys).filter((k) => k.startsWith(`s${s}e`)).length;
                  const isSeasonComplete = seasonTotal > 0 && seasonWatchedCount >= seasonTotal;
                  const isSelected = selectedSeason === s;

                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSelectedSeason(s)}
                      className={`relative pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                        isSelected ? 'text-white' : 'text-[#9BA1A6] hover:text-white'
                      }`}
                    >
                      <span>Season {s}</span>
                      {isSeasonComplete ? (
                        <Check className="w-3.5 h-3.5 text-[var(--accent)] stroke-[3]" />
                      ) : seasonTotal > 0 && seasonWatchedCount > 0 ? (
                        <span className="text-[11px] font-medium tabular-nums text-[var(--accent)]/85">
                          {seasonWatchedCount}/{seasonTotal}
                        </span>
                      ) : null}
                      {isSelected && (
                        <motion.span
                          layoutId="season-tab-underline"
                          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[var(--accent)]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 pb-2.5 shrink-0">
                {!mediaUnreleased && (
                  <button
                    type="button"
                    onClick={() => markSeasonWatched(selectedMedia, selectedSeason)}
                    className="h-8 px-3 rounded-full text-xs font-medium text-[#9BA1A6] hover:text-[var(--accent)] hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark Season Watched</span>
                  </button>
                )}

                {/* List / Compact Toggle */}
                <div className="inline-flex items-center p-0.5 rounded-full bg-white/[0.05] border border-white/[0.1]">
                  <button
                    type="button"
                    onClick={() => setEpisodeViewMode('list')}
                    aria-label="List view"
                    title="List View"
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                      episodeViewMode === 'list'
                        ? 'bg-[var(--accent)] text-black'
                        : 'text-[#9BA1A6] hover:text-white'
                    }`}
                  >
                    <LayoutList className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEpisodeViewMode('compact')}
                    aria-label="Compact grid view"
                    title="Compact View"
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                      episodeViewMode === 'compact'
                        ? 'bg-[var(--accent)] text-black'
                        : 'text-[#9BA1A6] hover:text-white'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Episode List / Compact Grid */}
            {loadingSeason ? (
              <div className="space-y-3">
                {[1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-4 p-3 bg-white/[0.02] border border-white/[0.06] rounded-2xl animate-pulse"
                  >
                    <div className="w-36 sm:w-44 aspect-video bg-white/[0.06] rounded-xl shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 w-2/3 rounded bg-white/[0.08]" />
                      <div className="h-3 w-1/3 rounded bg-white/[0.05]" />
                      <div className="h-3 w-full rounded bg-white/[0.04]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : currentSeasonEpisodes.length === 0 ? (
              <div className="p-8 text-center bg-white/[0.02] border border-white/[0.08] rounded-2xl text-[#9BA1A6] text-xs font-medium">
                Episode records unavailable for Season {selectedSeason}. Use &ldquo;Mark Season Watched&rdquo; above to log manually.
              </div>
            ) : episodeViewMode === 'compact' ? (
              /* COMPACT VIEW: Dense 2-3 Column Episode Cards for Fast Binge-Logging */
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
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
                  const userEpRating =
                    epWatchEntry && !epWatchEntry.isSeasonReview && epWatchEntry.userRating > 0
                      ? epWatchEntry.userRating > 5
                        ? epWatchEntry.userRating / 2
                        : epWatchEntry.userRating
                      : 0;

                  const handleQuickToggle = async (e: React.MouseEvent<HTMLButtonElement>) => {
                    e.stopPropagation();
                    if (isEpWatched) {
                      await unlogEpisode(selectedMedia, ep.season, ep.episodeNumber);
                    } else {
                      triggerFlyTo('diary', e.currentTarget, {
                        posterUrl: ep.thumbnail || effectivePosterUrl || selectedMedia.posterUrl,
                      });
                      await logEpisodeWatched(selectedMedia, ep.season, ep.episodeNumber, ep.title);
                    }
                  };

                  return (
                    <div
                      key={ep.id}
                      onClick={() =>
                        setSelectedEpisodeModal({ episode: ep, seasonNumber: ep.season })
                      }
                      className={`group cursor-pointer rounded-2xl overflow-hidden border transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] flex flex-col ${
                        isEpWatched
                          ? 'bg-[var(--accent)]/[0.06] border-[var(--accent)]/40'
                          : 'bg-[var(--bg-card)]/90 hover:bg-[var(--bg-elevated)] border-white/[0.08] hover:border-[var(--accent)]/50'
                      }`}
                    >
                      <div className="relative aspect-video bg-black overflow-hidden">
                        {showThumb ? (
                          <img
                            src={ep.thumbnail}
                            alt={`${epCode} ${ep.title}`}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            onError={() =>
                              setFailedThumbs((prev) => ({ ...prev, [ep.id]: true }))
                            }
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-neutral-900 to-black text-white/30">
                            <Film className="w-4 h-4" />
                          </div>
                        )}
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 bg-black/75 backdrop-blur-sm border border-white/15 rounded-md text-[10px] font-mono font-bold text-[var(--accent)]">
                          {epCode}
                        </span>
                        {!mediaUnreleased && (
                          <button
                            type="button"
                            onClick={handleQuickToggle}
                            aria-label={isEpWatched ? `Unlog ${epCode}` : `Mark ${epCode} watched`}
                            className={`absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center border backdrop-blur-md transition-all active:scale-90 ${
                              isEpWatched
                                ? 'bg-[var(--accent)] border-[var(--accent)] text-black shadow-md'
                                : 'bg-black/60 hover:bg-[var(--accent)]/25 border-white/25 text-white hover:border-[var(--accent)] hover:text-[var(--accent)]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </button>
                        )}
                      </div>

                      <div className="p-2.5 space-y-0.5">
                        <h4 className="text-xs font-semibold text-white truncate group-hover:text-[var(--accent)] transition-colors">
                          {ep.title}
                        </h4>
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#9BA1A6] tabular-nums">
                          {epRuntime && <span className="font-mono">{epRuntime}m</span>}
                          {epRuntime && (userEpRating > 0 || (ep.voteAverage && ep.voteAverage > 0)) && (
                            <span className="text-white/25">•</span>
                          )}
                          {userEpRating > 0 ? (
                            <span className="text-[var(--accent)] font-semibold">
                              ★ {userEpRating.toFixed(1)}
                            </span>
                          ) : ep.voteAverage && ep.voteAverage > 0 ? (
                            <span className="text-white/75">★ {ep.voteAverage.toFixed(1)}</span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* LIST VIEW: Clean 16:9 Still, Inline Sans Metadata, 2-Line Synopsis, Single Circular Watched Button */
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

                  const userEpRating =
                    epWatchEntry && !epWatchEntry.isSeasonReview && epWatchEntry.userRating > 0
                      ? epWatchEntry.userRating > 5
                        ? epWatchEntry.userRating / 2
                        : epWatchEntry.userRating
                      : 0;

                  const handleQuickToggle = async (e: React.MouseEvent<HTMLButtonElement>) => {
                    e.stopPropagation();
                    if (isEpWatched) {
                      await unlogEpisode(selectedMedia, ep.season, ep.episodeNumber);
                    } else {
                      triggerFlyTo('diary', e.currentTarget, {
                        posterUrl: ep.thumbnail || effectivePosterUrl || selectedMedia.posterUrl,
                      });
                      await logEpisodeWatched(selectedMedia, ep.season, ep.episodeNumber, ep.title);
                    }
                  };

                  return (
                    <div
                      key={ep.id}
                      onClick={() =>
                        setSelectedEpisodeModal({ episode: ep, seasonNumber: ep.season })
                      }
                      className={`group cursor-pointer flex items-center justify-between gap-3.5 p-3 rounded-2xl border transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.99] ${
                        isEpWatched
                          ? 'bg-[var(--accent)]/[0.06] border-[var(--accent)]/35'
                          : 'bg-[var(--bg-card)]/85 hover:bg-[var(--bg-elevated)] border-white/[0.08] hover:border-[var(--accent)]/50'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
                        <div
                          className={`relative w-28 sm:w-40 aspect-video bg-black border rounded-xl overflow-hidden shrink-0 ${
                            isEpWatched ? 'border-[var(--accent)]/50' : 'border-white/[0.1]'
                          }`}
                        >
                          {showThumb ? (
                            <img
                              src={ep.thumbnail}
                              alt={`${epCode} ${ep.title}`}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              decoding="async"
                              onError={() =>
                                setFailedThumbs((prev) => ({ ...prev, [ep.id]: true }))
                              }
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-neutral-900 to-black text-white/30 gap-1">
                              <Film className="w-4 h-4" />
                              <span className="font-mono text-[10px] tracking-widest uppercase">
                                {epCode}
                              </span>
                            </div>
                          )}

                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-black/75 backdrop-blur-sm border border-white/15 rounded-md text-[10px] font-mono font-bold text-[var(--accent)]">
                            {epCode}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-semibold text-white truncate group-hover:text-[var(--accent)] transition-colors">
                            {ep.title}
                          </h4>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#9BA1A6] mt-0.5 tabular-nums">
                            {epDate && <span>{epDate}</span>}
                            {epDate && epRuntime && <span className="text-white/25">•</span>}
                            {epRuntime && <span className="font-mono">{epRuntime}m</span>}
                            {typeof ep.voteAverage === 'number' && ep.voteAverage > 0 && (
                              <>
                                {(epDate || epRuntime) && <span className="text-white/25">•</span>}
                                <span className="text-[var(--accent)] font-semibold">
                                  ★ {ep.voteAverage.toFixed(1)}
                                </span>
                              </>
                            )}
                            {userEpRating > 0 && (
                              <>
                                <span className="text-white/25">•</span>
                                <span className="text-white font-semibold">
                                  You: ★ {userEpRating.toFixed(1)}
                                </span>
                              </>
                            )}
                          </div>

                          {ep.overview && (
                            <p className="text-xs font-normal text-[#9BA1A6]/90 line-clamp-2 mt-1 leading-relaxed">
                              {ep.overview}
                            </p>
                          )}
                        </div>
                      </div>

                      {!mediaUnreleased && (
                        <button
                          type="button"
                          onClick={handleQuickToggle}
                          aria-label={isEpWatched ? `Unlog ${epCode}` : `Mark ${epCode} watched`}
                          title={
                            isEpWatched
                              ? 'Unmark watched & remove from Diary'
                              : 'Mark episode watched'
                          }
                          className={`w-10 h-10 rounded-full flex items-center justify-center border shrink-0 transition-all duration-200 active:scale-90 ${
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
                        {!isUnreleased(rec) && (getCommunityUserScore(rec) ?? 0) > 0 && (
                          <span className="text-[var(--accent)] font-bold tabular-nums">
                            ★ {(getCommunityUserScore(rec) ?? 0).toFixed(1)}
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
