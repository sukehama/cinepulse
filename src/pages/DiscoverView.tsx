import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  Play,
  TrendingUp,
  Award,
  Tv,
  Check,
  Filter,
  Users,
  Star,
  UserPlus,
  Clock,
  Sparkles,
  Bookmark,
  Megaphone,
  PartyPopper,
  Loader2,
  Globe,
  Heart,
  Copy,
  ListOrdered,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFlyingAction } from '../context/FlyingActionContext';
import { MediaCard } from '../components/MediaCard';
import { ContinueWatchingCard } from '../components/ContinueWatchingCard';
import { PosterCarousel } from '../components/PosterCarousel';
import { RatingStrip } from '../components/RatingBadges';
import { ContinueWatchingItem, CustomList, MediaItem, MediaType } from '../types';
import { getCached, setCached } from '../lib/mediaCache';
import { fetchDiscoverCatalogClient } from '../lib/tmdbClient';
import { isUnreleased } from '../lib/mediaStatus';

interface DiscoverFeedPayload {
  trending: MediaItem[];
  topMovies: MediaItem[];
  topSeries: MediaItem[];
}

export const DiscoverView: React.FC = () => {
  const {
    mediaList,
    upsertMediaItems,
    openMediaDetail,
    openLogModal,
    fetchAndOpenMediaById,
    resolvePosterUrl,
    firebaseUser,
    setAuthModalOpen,
    setCurrentView,
    acceptedFriends,
    friendActivities,
    communityActivities,
    communityReviews,
    followingUids,
    isFollowing,
    toggleFollow,
    publicLists,
    likedPublicListIds,
    toggleLikePublicList,
    clonePublicList,
    continueWatching,
    markContinueWatchingWatched,
    dismissContinueWatching,
    appConfig,
    personalizedRecommendations,
    toggleWatchlist,
    isInWatchlist,
    watchlist,
    watchHistory,
    openUserProfile,
    fetchFriendWatchData,
    getCommunityUserScore,
    watchPartyPreselectedUids,
    clearWatchPartyPreselection,
    communityMembers,
    getMediaById,
  } = useApp();

  const { triggerFlyTo } = useFlyingAction();
  const watchPartySectionRef = useRef<HTMLElement | null>(null);

  const [filterType, setFilterType] = useState<'all' | 'continue' | 'movie' | 'tv' | 'top' | 'party'>('all');
  const [streamingFilter, setStreamingFilter] = useState<string>('all');
  const [socialTab, setSocialTab] = useState<'community' | 'following' | 'lists'>('community');

  // IRL Watch Party state
  const [selectedPartyFriendUids, setSelectedPartyFriendUids] = useState<string[]>([]);
  const [isLoadingParty, setIsLoadingParty] = useState(false);
  const [partyFriendData, setPartyFriendData] = useState<
    Record<
      string,
      {
        watchedIds: Set<string>;
        watchlistItems: {
          mediaId: string;
          title: string;
          mediaType: MediaType;
          posterUrl: string;
          releaseYear: number;
        }[];
      }
    >
  >({});

  const cachedFeed = getCached<DiscoverFeedPayload>('discover_feed_v3');
  const [isLoadingDiscover, setIsLoadingDiscover] = useState<boolean>(!cachedFeed);
  const [logoStatus, setLogoStatus] = useState<'loading' | 'loaded' | 'error'>('loading');

  const [discoveredSections, setDiscoveredSections] = useState<DiscoverFeedPayload>(
    cachedFeed || {
      trending: [],
      topMovies: [],
      topSeries: [],
    }
  );

  useEffect(() => {
    if (cachedFeed) {
      upsertMediaItems([
        ...(cachedFeed.trending || []),
        ...(cachedFeed.topMovies || []),
        ...(cachedFeed.topSeries || []),
      ]);
      return;
    }

    let active = true;
    setIsLoadingDiscover(true);
    fetchDiscoverCatalogClient()
      .then((data) => {
        if (!active || !data) return;
        const payload: DiscoverFeedPayload = {
          trending: data.trending || [],
          topMovies: data.topMovies || [],
          topSeries: data.topSeries || [],
        };
        setCached('discover_feed_v3', payload, 1000 * 60 * 15);
        setDiscoveredSections(payload);
        upsertMediaItems([
          ...payload.trending,
          ...payload.topMovies,
          ...payload.topSeries,
        ]);
      })
      .catch(() => null)
      .finally(() => {
        if (active) setIsLoadingDiscover(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const streamingServices = ['Netflix', 'Max', 'Apple TV+', 'Prime Video', 'Disney+', 'Hulu'];

  const allAvailableTitles = useMemo(
    () => [
      ...mediaList,
      ...discoveredSections.trending.filter(
        (d) =>
          !mediaList.some(
            (m) =>
              m.mediaType === d.mediaType &&
              (m.id === d.id || (Boolean(m.imdbId) && m.imdbId === d.imdbId))
          )
      ),
    ],
    [mediaList, discoveredSections.trending]
  );

  const spotlightRec = personalizedRecommendations[0];
  const spotlight = spotlightRec?.media || mediaList[0] || allAvailableTitles[0];
  const spotlightUnreleased = spotlight ? isUnreleased(spotlight) : false;
  const spotlightInWatchlist = spotlight ? isInWatchlist(spotlight.id) : false;
  const spotlightLogoUrl =
    spotlight?.logoUrl ||
    (spotlight?.imdbId ? `https://images.metahub.space/logo/medium/${spotlight.imdbId}/img` : undefined);

  useEffect(() => {
    setLogoStatus(spotlightLogoUrl ? 'loading' : 'error');
  }, [spotlight?.id, spotlightLogoUrl]);

  // Consume Watch Party friend handoff from Taste Match modal
  useEffect(() => {
    if (!watchPartyPreselectedUids || watchPartyPreselectedUids.length === 0) return;
    setFilterType('party');
    setSelectedPartyFriendUids((prev) =>
      Array.from(new Set([...prev, ...watchPartyPreselectedUids]))
    );
    clearWatchPartyPreselection();
    const timer = setTimeout(() => {
      watchPartySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => clearTimeout(timer);
  }, [watchPartyPreselectedUids]);

  // Fetch friend watchlists & watched sets whenever Watch Party participants change
  useEffect(() => {
    if (filterType !== 'party' || selectedPartyFriendUids.length === 0) return;
    let cancelled = false;
    setIsLoadingParty(true);
    fetchFriendWatchData(selectedPartyFriendUids)
      .then((res) => {
        if (!cancelled) setPartyFriendData(res);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingParty(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filterType, selectedPartyFriendUids]);

  const togglePartyFriend = (uid: string) => {
    setSelectedPartyFriendUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  // Compute IRL Watch Party results (Mutual Watchlist Hits + High-Compatibility Group Picks)
  const watchPartyResults = useMemo(() => {
    if (selectedPartyFriendUids.length === 0) {
      return { mutualWatchlist: [] as { media: MediaItem; count: number }[], groupPicks: [] as MediaItem[] };
    }

    const myWatchedIds = new Set<string>();
    watchHistory.forEach((h) => myWatchedIds.add(h.mediaId));

    const isWatchedByAnyone = (id: string, imdbId?: string, tmdbId?: number) => {
      const keys = [id, imdbId, tmdbId ? String(tmdbId) : undefined].filter(Boolean) as string[];
      if (keys.some((k) => myWatchedIds.has(k))) return true;
      for (const uid of selectedPartyFriendUids) {
        const fData = partyFriendData[uid];
        if (!fData) continue;
        if (keys.some((k) => fData.watchedIds.has(k))) return true;
      }
      return false;
    };

    const watchlistHitMap = new Map<string, { media: MediaItem; count: number }>();

    // Include current user's watchlist first
    watchlist.forEach((wid) => {
      const m = allAvailableTitles.find((item) => item.id === wid || item.imdbId === wid);
      if (m && !isWatchedByAnyone(m.id, m.imdbId, m.tmdbId)) {
        watchlistHitMap.set(m.id, { media: m, count: 1 });
      }
    });

    // Count selected friends' watchlists
    selectedPartyFriendUids.forEach((uid) => {
      const fData = partyFriendData[uid];
      if (!fData) return;
      const seenForFriend = new Set<string>();
      fData.watchlistItems.forEach((wItem) => {
        const existingMedia = allAvailableTitles.find(
          (m) => m.id === wItem.mediaId || m.imdbId === wItem.mediaId
        );
        const mediaObj: MediaItem = existingMedia || {
          id: wItem.mediaId,
          tmdbId: /^\d+$/.test(wItem.mediaId) ? Number(wItem.mediaId) : 0,
          title: wItem.title,
          mediaType: wItem.mediaType,
          releaseYear: wItem.releaseYear || 2024,
          runtimeMinutes: wItem.mediaType === 'tv' ? 45 : 115,
          genres: ['Cinema'],
          director: '',
          overview: '',
          posterUrl: wItem.posterUrl,
          backdropUrl: wItem.posterUrl,
          rating: 0,
          voteCount: 0,
          trailerYoutubeId: '',
          streamingPlatforms: [],
          cast: [],
        };
        if (isWatchedByAnyone(mediaObj.id, mediaObj.imdbId, mediaObj.tmdbId)) return;
        if (seenForFriend.has(mediaObj.id)) return;
        seenForFriend.add(mediaObj.id);
        const prev = watchlistHitMap.get(mediaObj.id);
        watchlistHitMap.set(mediaObj.id, {
          media: prev?.media || mediaObj,
          count: (prev?.count || 0) + 1,
        });
      });
    });

    const mutualWatchlist = Array.from(watchlistHitMap.values())
      .filter((entry) => entry.count >= 2)
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const mutualIds = new Set(mutualWatchlist.map((m) => m.media.id));
    const groupPicks = allAvailableTitles
      .filter(
        (m) =>
          !mutualIds.has(m.id) &&
          !isWatchedByAnyone(m.id, m.imdbId, m.tmdbId) &&
          (m.imdbRating || m.rating) >= 6.8
      )
      .sort((a, b) => (b.imdbRating || b.rating) - (a.imdbRating || a.rating))
      .slice(0, 10);

    return { mutualWatchlist, groupPicks };
  }, [selectedPartyFriendUids, partyFriendData, watchHistory, watchlist, allAvailableTitles]);

  const filteredMedia = useMemo(
    () =>
      allAvailableTitles.filter((item) => {
        if (filterType === 'movie' && item.mediaType !== 'movie') return false;
        if (filterType === 'tv' && item.mediaType !== 'tv') return false;
        if (filterType === 'top' && (item.imdbRating || item.rating) < 8.7) return false;
        if (streamingFilter !== 'all' && !item.streamingPlatforms.includes(streamingFilter)) return false;
        return true;
      }),
    [allAvailableTitles, filterType, streamingFilter]
  );

  const openContinueWatchingItem = useCallback(
    (item: ContinueWatchingItem) => {
      fetchAndOpenMediaById(item.imdbId || item.mediaId, item.mediaType, {
        id: item.mediaId,
        imdbId: item.imdbId,
        tmdbId: item.tmdbId,
        title: item.title,
        mediaType: item.mediaType,
        posterUrl: item.posterUrl,
        backdropUrl: item.backdropUrl,
        releaseYear: item.releaseYear,
      });
    },
    [fetchAndOpenMediaById]
  );

  const handleMarkContinueWatched = useCallback(
    (item: ContinueWatchingItem, sourceEl: HTMLElement) => {
      const poster = resolvePosterUrl(item.mediaId, item.posterUrl, {
        imdbId: item.imdbId,
        tmdbId: item.tmdbId,
        mediaType: item.mediaType,
      });
      triggerFlyTo('diary', sourceEl, { posterUrl: poster });
      void markContinueWatchingWatched(item);
    },
    [resolvePosterUrl, triggerFlyTo, markContinueWatchingWatched]
  );

  const trendingRail = useMemo(
    () =>
      discoveredSections.trending.length > 0
        ? discoveredSections.trending.slice(0, 16)
        : allAvailableTitles.slice(0, 12),
    [discoveredSections.trending, allAvailableTitles]
  );

  const recommendedRail = useMemo(
    () => personalizedRecommendations.slice(0, 16),
    [personalizedRecommendations]
  );

  const recommendedMatchMap = useMemo(() => {
    const map: Record<string, { matchPercent: number; reason: string }> = {};
    recommendedRail.forEach((rec) => {
      map[rec.media.id] = { matchPercent: rec.matchPercent, reason: rec.reason };
    });
    return map;
  }, [recommendedRail]);

  const topRatedRail = useMemo(
    () =>
      allAvailableTitles
        .filter((m) => (m.imdbRating || m.rating) >= 8.7)
        .slice(0, 16),
    [allAvailableTitles]
  );

  const tvSeriesRail = useMemo(
    () => allAvailableTitles.filter((m) => m.mediaType === 'tv').slice(0, 16),
    [allAvailableTitles]
  );

  // Social Pulse Feed: merge friend logs, community logs, and recent reviews (including episode reviews),
  // boosting followed accounts to the top.
  const mergedSocialFeed = useMemo(() => {
    interface SocialFeedEntry {
      id: string;
      kind: 'log' | 'review';
      authorUid: string;
      authorName: string;
      authorHandle: string;
      authorAvatar: string;
      mediaId: string;
      mediaTitle: string;
      mediaType: MediaType;
      posterUrl: string;
      releaseYear: number;
      rating: number;
      review?: string;
      dateLabel: string;
      episodeTag?: string;
      sortScore: number;
      isFollowed: boolean;
    }

    const items: SocialFeedEntry[] = [];
    const seenKeys = new Set<string>();
    const acceptedFriendUids = new Set(acceptedFriends.map((f) => f.uid));

    const pushLog = (act: (typeof friendActivities)[number], isFriendSource: boolean) => {
      const dedupeKey = `log_${act.friendId}_${act.mediaId}_${act.watchedAt}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      const followed = followingUids.has(act.friendId) || acceptedFriendUids.has(act.friendId);
      const ts = Date.parse(act.watchedAt) || 0;
      items.push({
        id: act.id,
        kind: 'log',
        authorUid: act.friendId,
        authorName: act.friendName,
        authorHandle:
          act.friendHandle || `@${act.friendName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
        authorAvatar: act.friendAvatar,
        mediaId: act.mediaId,
        mediaTitle: act.mediaTitle,
        mediaType: act.mediaType,
        posterUrl: act.posterUrl,
        releaseYear: act.releaseYear,
        rating: act.rating > 5 ? act.rating / 2 : act.rating,
        review: act.review,
        dateLabel: act.watchedAt,
        sortScore: ts + (followed ? 1000 * 60 * 60 * 24 * 365 : isFriendSource ? 1000 * 60 * 60 * 24 * 30 : 0),
        isFollowed: followed,
      });
    };

    friendActivities.forEach((a) => pushLog(a, true));
    communityActivities.forEach((a) => pushLog(a, false));

    communityReviews.slice(0, 24).forEach((rev) => {
      const authorUid = rev.userId || rev.authorName;
      const followed = Boolean(rev.userId && (followingUids.has(rev.userId) || acceptedFriendUids.has(rev.userId)));
      const mediaObj = getMediaById(rev.mediaId);
      const dedupeKey = `rev_${rev.id}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      const ts = Date.parse(rev.createdAt) || 0;
      const episodeTag =
        rev.seasonNumber && rev.episodeNumber
          ? `S${String(rev.seasonNumber).padStart(2, '0')}E${String(rev.episodeNumber).padStart(2, '0')}`
          : undefined;
      items.push({
        id: dedupeKey,
        kind: 'review',
        authorUid,
        authorName: rev.authorName,
        authorHandle:
          rev.authorHandle || `@${rev.authorName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
        authorAvatar: rev.authorAvatar,
        mediaId: rev.mediaId,
        mediaTitle: rev.mediaTitle || mediaObj?.title || rev.mediaId,
        mediaType: rev.mediaType || mediaObj?.mediaType || 'movie',
        posterUrl: rev.mediaPoster || mediaObj?.posterUrl || '',
        releaseYear: mediaObj?.releaseYear || 0,
        rating: rev.rating > 5 ? rev.rating / 2 : rev.rating,
        review: rev.content,
        dateLabel: rev.createdAt,
        episodeTag,
        sortScore: ts + (followed ? 1000 * 60 * 60 * 24 * 365 : 0),
        isFollowed: followed,
      });
    });

    items.sort((a, b) => b.sortScore - a.sortScore);
    return items;
  }, [friendActivities, communityActivities, communityReviews, followingUids, acceptedFriends, getMediaById]);

  const displayedSocialItems = useMemo(() => {
    const base =
      socialTab === 'following'
        ? mergedSocialFeed.filter((item) => item.isFollowed)
        : mergedSocialFeed;
    return base.slice(0, 12);
  }, [mergedSocialFeed, socialTab]);

  const getPublicListCollage = useCallback(
    (list: CustomList): string[] => {
      if (list.coverPosters && list.coverPosters.length > 0) {
        return list.coverPosters.slice(0, 4);
      }
      return list.mediaIds
        .slice(0, 4)
        .map((id) => {
          const m = getMediaById(id);
          return m ? resolvePosterUrl(m.id, m.posterUrl, m) : '';
        })
        .filter(Boolean);
    },
    [getMediaById, resolvePosterUrl]
  );

  const spotlightPulseScore = spotlight ? (getCommunityUserScore(spotlight) ?? 0) : 0;

  return (
    <div className="space-y-10 sm:space-y-12">
      {/* ============================================================== */}
      {/* SITEWIDE ADMIN ANNOUNCEMENT BANNER */}
      {/* ============================================================== */}
      {appConfig.announcementActive && appConfig.announcementBanner?.trim() && (
        <div className="px-4 py-3 rounded-2xl bg-gradient-to-r from-[#F5C518]/18 via-[#F5C518]/10 to-black border border-[#F5C518]/40 flex items-center gap-3 shadow-lg">
          <div className="w-8 h-8 rounded-xl bg-[#F5C518] text-black flex items-center justify-center shrink-0">
            <Megaphone className="w-4 h-4 stroke-[2.5]" />
          </div>
          <p className="text-xs sm:text-sm font-semibold text-white leading-snug">
            {appConfig.announcementBanner}
          </p>
        </div>
      )}

      {/* ============================================================== */}
      {/* EXPANSIVE EDGE-TO-EDGE CINEMATIC HERO SPOTLIGHT */}
      {/* ============================================================== */}
      {spotlight && (
        <section className="relative -mx-4 sm:-mx-6 lg:-mx-8 overflow-hidden">
          <div className="relative min-h-[420px] sm:min-h-[480px] lg:min-h-[540px] w-full flex flex-col justify-end overflow-hidden">
            <img
              src={spotlight.backdropUrl || spotlight.posterUrl}
              alt={spotlight.title}
              referrerPolicy="no-referrer"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-[center_22%] brightness-[0.88] scale-[1.01]"
            />
            {/* Multi-stop cinematic vignettes seamlessly blending into page canvas */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(to top, var(--bg-canvas, #09090b) 0%, rgba(9,9,11,0.78) 28%, rgba(9,9,11,0.28) 62%, rgba(9,9,11,0.55) 100%)',
              }}
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(to right, var(--bg-canvas, #09090b) 0%, rgba(9,9,11,0.72) 34%, transparent 72%)',
              }}
            />
            <div
              className="hidden lg:block absolute inset-y-0 right-0 w-32 pointer-events-none"
              style={{
                background: 'linear-gradient(to left, var(--bg-canvas, #09090b), transparent)',
              }}
            />

            <div className="relative z-10 w-full px-4 sm:px-6 lg:px-8 pt-20 pb-8 sm:pb-12 max-w-2xl">
              {/* Frosted Metadata Pills */}
              <div className="flex flex-wrap items-center gap-2 mb-3.5">
                {spotlightRec && (
                  <span className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md border border-[var(--accent)]/45 text-[var(--accent)] text-[11px] font-mono font-bold tracking-tight inline-flex items-center gap-1 tabular-nums">
                    <Sparkles className="w-3 h-3" />
                    <span>{spotlightRec.matchPercent}% Match</span>
                  </span>
                )}
                {(spotlightUnreleased || spotlightPulseScore > 0) && (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/[0.12]">
                    <RatingStrip
                      media={{
                        releaseDate: spotlight.releaseDate,
                        releaseYear: spotlight.releaseYear,
                        voteCount: spotlight.voteCount,
                        status: spotlight.status,
                        userScore: spotlightPulseScore,
                      }}
                      size="xs"
                    />
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/[0.12] text-[11px] font-mono text-white/90 tabular-nums">
                  {spotlight.releaseYear}
                </span>
                {spotlight.genres.slice(0, 2).map((g) => (
                  <span
                    key={g}
                    className="hidden sm:inline-flex px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md border border-white/[0.1] text-[11px] font-medium text-white/85"
                  >
                    {g}
                  </span>
                ))}
              </div>

              {/* Stylized Title Lockup */}
              <div className="mb-3 min-h-[44px] sm:min-h-[56px] flex items-center">
                {spotlightLogoUrl && logoStatus !== 'error' && (
                  <img
                    src={spotlightLogoUrl}
                    alt={spotlight.title}
                    onLoad={() => setLogoStatus('loaded')}
                    onError={() => setLogoStatus('error')}
                    className={`max-h-14 sm:max-h-20 max-w-[260px] sm:max-w-[340px] object-contain drop-shadow-2xl transition-opacity duration-200 ${
                      logoStatus === 'loaded' ? 'opacity-100' : 'opacity-0 absolute pointer-events-none'
                    }`}
                  />
                )}
                {logoStatus === 'error' && (
                  <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight leading-[1.08] text-balance drop-shadow-lg">
                    {spotlight.title}
                  </h1>
                )}
              </div>

              <p className="text-xs sm:text-sm text-zinc-200/90 line-clamp-2 sm:line-clamp-3 leading-relaxed mb-5 sm:mb-6 max-w-xl">
                {spotlight.overview}
              </p>

              {/* Prominent Tactile Action Row */}
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2.5 w-full sm:w-auto">
                <button
                  onClick={() => openMediaDetail(spotlight)}
                  className="h-11 w-full sm:w-auto px-5 sm:px-7 rounded-full bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs sm:text-sm tracking-wide flex items-center justify-center gap-2 transition-all active:scale-[0.97] shadow-[0_10px_30px_-8px_var(--accent-glow)] whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                  <span>Details</span>
                </button>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 w-full sm:w-auto">
                  <button
                    onClick={(e) => {
                      if (!spotlightInWatchlist) {
                        triggerFlyTo('watchlist', e.currentTarget, {
                          posterUrl: resolvePosterUrl(spotlight.id, spotlight.posterUrl, spotlight),
                        });
                      }
                      toggleWatchlist(spotlight.id);
                    }}
                    className={`h-11 px-4 sm:px-5 rounded-full border backdrop-blur-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap active:scale-[0.97] w-full sm:w-auto ${
                      spotlightInWatchlist
                        ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--accent)]'
                        : 'bg-white/[0.08] hover:bg-white/[0.14] border-white/[0.16] text-white'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                        spotlightInWatchlist ? 'fill-current' : ''
                      }`}
                    />
                    <span className="truncate">
                      {spotlightUnreleased
                        ? spotlightInWatchlist
                          ? 'Notify ✓'
                          : 'Notify Me'
                        : spotlightInWatchlist
                        ? 'Watchlisted'
                        : 'Watchlist'}
                    </span>
                  </button>

                  {!spotlightUnreleased && (
                    <button
                      onClick={() => openLogModal(spotlight)}
                      className="h-11 px-4 sm:px-5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white font-semibold text-xs sm:text-sm border border-white/[0.16] backdrop-blur-xl flex items-center justify-center gap-1.5 transition-all whitespace-nowrap active:scale-[0.97] w-full sm:w-auto"
                    >
                      <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.75] text-[var(--accent)] shrink-0" />
                      <span>Log</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ============================================================== */}
      {/* UPGRADED "CONTINUE WATCHING" HORIZONTAL STRIP */}
      {/* ============================================================== */}
      {continueWatching.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Continue Watching
              </h2>
              <span className="text-xs font-medium tabular-nums text-[#9BA1A6]">
                · {continueWatching.length}
              </span>
            </div>
            <span className="text-xs font-medium text-[#9BA1A6] hidden sm:inline">
              Final 20m auto-logs to Diary
            </span>
          </div>

          <div className="relative">
            <div className="grid grid-flow-col auto-cols-[minmax(280px,82%)] sm:auto-cols-[minmax(280px,46%)] lg:auto-cols-[minmax(280px,32%)] gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 pr-6 -mx-4 pl-4 sm:mx-0 sm:pl-0">
              {continueWatching.map((item) => {
                const img =
                  item.backdropUrl ||
                  resolvePosterUrl(item.mediaId, item.posterUrl, {
                    imdbId: item.imdbId,
                    tmdbId: item.tmdbId,
                    mediaType: item.mediaType,
                  });
                return (
                  <ContinueWatchingCard
                    key={item.id}
                    item={item}
                    resolvedImage={img}
                    onOpen={openContinueWatchingItem}
                    onMarkWatched={handleMarkContinueWatched}
                    onDismiss={dismissContinueWatching}
                  />
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* ============================================================== */}
      {/* PERSONALIZED "RECOMMENDED FOR YOU" CAROUSEL */}
      {/* ============================================================== */}
      {recommendedRail.length > 0 && (
        <PosterCarousel
          title="Recommended For You"
          icon={<Sparkles className="w-4 h-4 text-[#F5C518]" />}
          items={recommendedRail.map((r) => r.media)}
          matchMap={recommendedMatchMap}
        />
      )}

      {/* Continue Watching rendered above Hero Spotlight */}

      {/* ============================================================== */}
      {/* DESKTOP-FIRST HORIZONTAL CAROUSELS */}
      {/* ============================================================== */}
      <PosterCarousel
        title="Trending & Most Watched"
        icon={<TrendingUp className="w-4 h-4 text-[#F5C518]" />}
        items={trendingRail}
        isLoading={isLoadingDiscover && trendingRail.length === 0}
      />

      {/* SOCIAL PULSE FEED: FOLLOWING, COMMUNITY & PUBLIC LISTS */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-lg sm:text-xl font-black text-white tracking-tight uppercase">
              Pulse Social Feed
            </h2>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-0.5 p-1 rounded-full bg-white/[0.04] border border-white/[0.08]">
              {(
                [
                  { id: 'community', label: 'Community' },
                  { id: 'following', label: 'Following' },
                  { id: 'lists', label: `Public Lists${publicLists.length > 0 ? ` (${publicLists.length})` : ''}` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSocialTab(tab.id)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold tracking-wide transition-colors whitespace-nowrap ${
                    socialTab === tab.id
                      ? 'bg-[var(--accent)] text-black'
                      : 'text-[#9BA1A6] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setCurrentView(socialTab === 'lists' ? 'lists' : 'search')}
              className="text-xs font-bold text-[var(--accent)] hover:brightness-110 uppercase tracking-wider flex items-center gap-1 transition-colors px-2"
            >
              {socialTab === 'lists' ? (
                <>
                  <ListOrdered className="w-3.5 h-3.5" />
                  <span>All Lists</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Find People</span>
                </>
              )}
            </button>
          </div>
        </div>

        {socialTab === 'lists' ? (
          publicLists.length === 0 ? (
            <div className="p-6 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-white">No public lists published yet</p>
                <p className="text-xs text-[#9BA1A6] mt-0.5">
                  Create a list and toggle it Public to share your curated rankings with Pulse.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCurrentView('lists')}
                className="px-4 py-2 rounded-full bg-[var(--accent)] text-black text-xs font-black uppercase tracking-wider shrink-0"
              >
                Create List
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {publicLists.slice(0, 6).map((list) => {
                const collage = getPublicListCollage(list);
                const isLiked = likedPublicListIds.has(list.id);
                const isOwner = Boolean(firebaseUser && list.userId === firebaseUser.uid);
                return (
                  <div
                    key={list.id}
                    onClick={() => setCurrentView('lists')}
                    className="group cursor-pointer rounded-2xl overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 transition-all flex flex-col"
                  >
                    <div className="h-32 bg-neutral-950 grid grid-cols-4 gap-px overflow-hidden">
                      {collage.length > 0 ? (
                        Array.from({ length: 4 }).map((_, idx) => {
                          const src = collage[idx % collage.length];
                          return (
                            <img
                              key={idx}
                              src={src}
                              alt=""
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                            />
                          );
                        })
                      ) : (
                        <div className="col-span-4 flex items-center justify-center bg-gradient-to-br from-neutral-900 to-black text-white/20">
                          <Globe className="w-8 h-8" />
                        </div>
                      )}
                    </div>
                    <div className="p-3.5 flex-1 flex flex-col gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)] mb-0.5">
                          <Globe className="w-3 h-3" />
                          <span>{list.isRanked ? 'Ranked' : 'Collection'}</span>
                          <span className="text-[#9BA1A6] font-mono">· {list.mediaIds.length} titles</span>
                        </div>
                        <h4 className="text-sm font-bold text-white truncate group-hover:text-[var(--accent)] transition-colors">
                          {list.title}
                        </h4>
                      </div>
                      <div className="mt-auto pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (list.userId) {
                              openUserProfile(list.userId, {
                                uid: list.userId,
                                displayName: list.ownerName || 'Pulse Member',
                                handle: list.ownerHandle || '@member',
                                photoURL:
                                  list.ownerAvatar ||
                                  `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                    list.ownerName || 'Pulse'
                                  )}&background=18181b&color=F5C518`,
                                bio: '',
                                favoriteIds: [],
                              });
                            }
                          }}
                          className="flex items-center gap-1.5 min-w-0 hover:opacity-80"
                        >
                          <img
                            src={
                              list.ownerAvatar ||
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                list.ownerName || 'Pulse'
                              )}&background=18181b&color=F5C518`
                            }
                            alt={list.ownerName || 'Member'}
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 rounded-full object-cover border border-white/15 shrink-0"
                          />
                          <span className="text-[11px] font-semibold text-[#9BA1A6] truncate">
                            {list.ownerName || 'Pulse Member'}
                          </span>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLikePublicList(list.id);
                            }}
                            className={`px-2 py-1 rounded-full text-[11px] font-mono flex items-center gap-1 border transition-colors ${
                              isLiked
                                ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                                : 'bg-white/[0.04] border-white/[0.08] text-[#9BA1A6] hover:text-white'
                            }`}
                          >
                            <Heart className={`w-3 h-3 ${isLiked ? 'fill-current' : ''}`} />
                            <span className="tabular-nums">{list.likesCount || 0}</span>
                          </button>
                          {!isOwner && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void clonePublicList(list);
                              }}
                              title="Clone list to My Lists"
                              className="p-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[#9BA1A6] hover:text-[var(--accent)] hover:border-[var(--accent)]/40 transition-colors"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : displayedSocialItems.length === 0 ? (
          <div className="p-6 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white">
                {socialTab === 'following'
                  ? firebaseUser
                    ? 'Your Following feed is quiet right now'
                    : 'Sign in to see logs from people you follow'
                  : 'No community activity yet'}
              </p>
              <p className="text-xs text-[#9BA1A6] mt-0.5">
                {socialTab === 'following'
                  ? 'Follow members from the Community feed or Universal Search to boost their logs here.'
                  : 'Be the first to log a film or post an episode review on Pulse.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                socialTab === 'following' && !firebaseUser
                  ? setAuthModalOpen(true)
                  : socialTab === 'following'
                  ? setSocialTab('community')
                  : setCurrentView('search')
              }
              className="px-4 py-2 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider shrink-0"
            >
              {socialTab === 'following' && !firebaseUser
                ? 'Sign In'
                : socialTab === 'following'
                ? 'Browse Community'
                : 'Find Members'}
            </button>
          </div>
        ) : (
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
            {displayedSocialItems.map((act) => {
              const isSelf = Boolean(firebaseUser && act.authorUid === firebaseUser.uid);
              const canFollow =
                !isSelf && Boolean(act.authorUid) && !act.authorUid.includes(' ') && act.authorUid.length > 4;
              const followed = isFollowing(act.authorUid);
              return (
                <div
                  key={act.id}
                  onClick={() =>
                    fetchAndOpenMediaById(act.mediaId, act.mediaType, {
                      id: act.mediaId,
                      title: act.mediaTitle,
                      mediaType: act.mediaType,
                      posterUrl: act.posterUrl,
                      releaseYear: act.releaseYear,
                    })
                  }
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fetchAndOpenMediaById(act.mediaId, act.mediaType, {
                        id: act.mediaId,
                        title: act.mediaTitle,
                        mediaType: act.mediaType,
                        posterUrl: act.posterUrl,
                        releaseYear: act.releaseYear,
                      });
                    }
                  }}
                  className="group w-80 shrink-0 text-left p-3.5 bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 rounded-2xl flex items-start gap-3 transition-all cursor-pointer"
                >
                  <img
                    src={resolvePosterUrl(act.mediaId, act.posterUrl)}
                    alt={act.mediaTitle}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className="w-14 aspect-[2/3] object-cover rounded-lg border border-white/10 shrink-0 bg-neutral-900"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (canFollow || isSelf) {
                            const friendSeed = acceptedFriends.find((f) => f.uid === act.authorUid);
                            openUserProfile(
                              act.authorUid,
                              friendSeed || {
                                uid: act.authorUid,
                                displayName: act.authorName,
                                handle: act.authorHandle,
                                photoURL: act.authorAvatar,
                                bio: '',
                                favoriteIds: [],
                              }
                            );
                          }
                        }}
                        className="flex items-center gap-1.5 min-w-0 hover:opacity-85"
                      >
                        <img
                          src={act.authorAvatar}
                          alt={act.authorName}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-5 h-5 rounded-full object-cover object-[50%_18%] border border-white/15 shrink-0"
                        />
                        <span className="text-xs font-bold text-white truncate hover:text-[var(--accent)] transition-colors">
                          {act.authorName}
                        </span>
                      </button>

                      {canFollow && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleFollow({
                              uid: act.authorUid,
                              displayName: act.authorName,
                              handle: act.authorHandle,
                              photoURL: act.authorAvatar,
                            });
                          }}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 shrink-0 transition-colors ${
                            followed
                              ? 'bg-white/[0.08] text-[#9BA1A6] hover:text-white'
                              : 'bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent)] hover:bg-[var(--accent)] hover:text-black'
                          }`}
                        >
                          {followed ? (
                            <>
                              <UserCheck className="w-2.5 h-2.5" />
                              <span>Following</span>
                            </>
                          ) : (
                            <span>+ Follow</span>
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 min-w-0">
                      <h4 className="text-xs font-bold text-[var(--accent)] truncate group-hover:underline">
                        {act.mediaTitle}
                      </h4>
                      {act.episodeTag && (
                        <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[9px] font-mono font-bold text-white/90 shrink-0">
                          {act.episodeTag}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-mono text-[#9BA1A6]">
                      {act.rating > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[var(--accent)] font-bold tabular-nums">
                          <Star className="w-3 h-3 fill-current" />
                          <span>{act.rating.toFixed(1)}</span>
                        </span>
                      )}
                      <span className="truncate">{act.dateLabel}</span>
                    </div>

                    {act.review && (
                      <p className="text-[11px] text-zinc-300/85 line-clamp-2 leading-snug">
                        &ldquo;{act.review}&rdquo;
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {topRatedRail.length > 0 && (
        <PosterCarousel
          title="Acclaimed Essentials"
          icon={<Award className="w-4 h-4 text-[var(--accent)]" />}
          items={topRatedRail}
          isLoading={isLoadingDiscover && topRatedRail.length === 0}
        />
      )}

      {tvSeriesRail.length > 0 && (
        <PosterCarousel
          title="Binge-Worthy Television Series"
          icon={<Tv className="w-4 h-4 text-[#F5C518]" />}
          items={tvSeriesRail}
          isLoading={isLoadingDiscover && tvSeriesRail.length === 0}
        />
      )}

      {/* ============================================================== */}
      {/* BROWSE ALL TITLES */}
      {/* ============================================================== */}
      <section
        id="irl-watch-party"
        ref={watchPartySectionRef}
        className="space-y-6 pt-6 border-t border-white/[0.08]"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Explore All Titles & Shows
            </h2>
            <p className="text-xs text-[#9BA1A6] mt-0.5">
              {filterType === 'continue'
                ? `${continueWatching.length} in-progress titles`
                : filterType === 'party'
                ? 'Select friends watching together to find unwatched mutual picks'
                : `${filteredMedia.length} titles ready to track`}
            </p>
          </div>

          <div className="flex items-center gap-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] p-1 w-full sm:w-auto overflow-x-auto no-scrollbar">
            {(
              [
                { key: 'all', label: 'All' },
                ...(continueWatching.length > 0
                  ? ([{ key: 'continue', label: `Continue (${continueWatching.length})` }] as const)
                  : []),
                { key: 'movie', label: 'Movies' },
                { key: 'tv', label: 'TV Series' },
                { key: 'top', label: 'Top Rated' },
                { key: 'party', label: 'Watch Party' },
              ] as const
            ).map((tab) => {
              const isTabActive = filterType === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setFilterType(tab.key)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 active:scale-[0.97] ${
                    isTabActive ? 'text-black font-bold' : 'text-[#9BA1A6] hover:text-white'
                  }`}
                >
                  {isTabActive && (
                    <motion.span
                      layoutId="discover-filter-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-[var(--accent)] -z-10"
                    />
                  )}
                  {tab.key === 'party' && <PartyPopper className="w-3.5 h-3.5" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Streaming Filter Strip (hidden on IRL Watch Party & Continue tabs) */}
        {filterType !== 'party' && filterType !== 'continue' && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            <span className="text-xs font-semibold text-[#9BA1A6] mr-1 shrink-0 flex items-center gap-1">
              <Filter className="w-3.5 h-3.5" />
              <span>Platform:</span>
            </span>
            <button
              onClick={() => setStreamingFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                streamingFilter === 'all'
                  ? 'bg-white text-black font-bold'
                  : 'text-[#9BA1A6] hover:text-white bg-[var(--bg-card)] border border-[var(--border-color)]'
              }`}
            >
              All Platforms
            </button>
            {streamingServices.map((service) => (
              <button
                key={service}
                onClick={() => setStreamingFilter(service)}
                className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  streamingFilter === service
                    ? 'bg-[var(--accent)] text-black font-bold'
                    : 'text-[#9BA1A6] hover:text-white bg-[var(--bg-card)] border border-[var(--border-color)]'
                }`}
              >
                {service}
              </button>
            ))}
          </div>
        )}

        {filterType === 'party' ? (
          !firebaseUser ? (
            <div className="p-8 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl text-center space-y-3">
              <PartyPopper className="w-8 h-8 text-[var(--accent)] mx-auto" />
              <h3 className="text-base font-bold text-white">Sign in to host an IRL Watch Party</h3>
              <p className="text-xs text-[#9BA1A6] max-w-md mx-auto">
                Cross-reference watchlists and watched history with your Pulse friends so nobody has already seen the pick.
              </p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-5 py-2.5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider"
              >
                Sign In
              </button>
            </div>
          ) : acceptedFriends.length === 0 && selectedPartyFriendUids.length === 0 ? (
            <div className="p-8 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl text-center space-y-3">
              <Users className="w-8 h-8 text-[var(--accent)] mx-auto" />
              <h3 className="text-base font-bold text-white">Add friends to start a Watch Party</h3>
              <p className="text-xs text-[#9BA1A6] max-w-md mx-auto">
                Search Pulse members by @username to connect, then select who’s in the room tonight.
              </p>
              <button
                type="button"
                onClick={() => setCurrentView('search')}
                className="px-5 py-2.5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider"
              >
                Find Friends
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Friend Toggle Chips */}
              <div className="p-4 bg-[#0a0a0c] border border-white/[0.1] rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-white">
                    Who’s watching tonight? ({selectedPartyFriendUids.length} selected)
                  </span>
                  {selectedPartyFriendUids.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedPartyFriendUids([])}
                      className="text-[11px] font-bold text-[#9BA1A6] hover:text-white"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    ...acceptedFriends,
                    ...selectedPartyFriendUids
                      .filter((uid) => !acceptedFriends.some((af) => af.uid === uid))
                      .map((uid) => {
                        const foundMember = communityMembers.find((m) => m.uid === uid);
                        return (
                          foundMember || {
                            uid,
                            displayName: 'Watch Partner',
                            handle: '@member',
                            photoURL: `https://ui-avatars.com/api/?name=Member&background=18181b&color=F5C518`,
                            bio: '',
                            favoriteIds: [],
                          }
                        );
                      }),
                  ].map((fr) => {
                    const isSelected = selectedPartyFriendUids.includes(fr.uid);
                    return (
                      <button
                        key={fr.uid}
                        type="button"
                        onClick={() => togglePartyFriend(fr.uid)}
                        className={`h-10 pl-1.5 pr-3.5 rounded-full border flex items-center gap-2 text-xs font-bold transition-all active:scale-95 ${
                          isSelected
                            ? 'bg-[#F5C518] border-[#F5C518] text-black shadow-md shadow-amber-500/20'
                            : 'bg-black border-white/[0.14] text-white hover:border-[#F5C518]/60'
                        }`}
                      >
                        <img
                          src={fr.photoURL}
                          alt={fr.displayName}
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-full object-cover object-[50%_18%] shrink-0"
                        />
                        <span>{fr.displayName}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {selectedPartyFriendUids.length === 0 ? (
                <div className="p-8 bg-[#0a0a0c] border border-white/[0.08] rounded-2xl text-center text-xs text-[#9BA1A6]">
                  Tap one or more friends above to generate Mutual Watchlist Hits and Unwatched Group Picks.
                </div>
              ) : isLoadingParty ? (
                <div className="p-10 bg-[#0a0a0c] border border-white/[0.08] rounded-2xl flex flex-col items-center gap-2 text-xs text-[#9BA1A6]">
                  <Loader2 className="w-5 h-5 text-[#F5C518] animate-spin" />
                  <span>Comparing watchlists &amp; diary history across {selectedPartyFriendUids.length + 1} viewers...</span>
                </div>
              ) : (
                <div className="space-y-8">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#F5C518]" />
                      <h3 className="text-sm font-black uppercase tracking-wider text-white">
                        Mutual Watchlist Hits ({watchPartyResults.mutualWatchlist.length})
                      </h3>
                    </div>
                    {watchPartyResults.mutualWatchlist.length === 0 ? (
                      <p className="text-xs text-[#9BA1A6] p-4 bg-[#0a0a0c] border border-white/[0.08] rounded-xl">
                        No overlapping watchlist titles unwatched by everyone yet — check the Group Picks below!
                      </p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                        {watchPartyResults.mutualWatchlist.map(({ media, count }) => (
                          <MediaCard
                            key={`party_mutual_${media.id}`}
                            media={media}
                            matchReason={`On ${count} watchlists · Unwatched by all`}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Award className="w-4 h-4 text-[#F5C518]" />
                      <h3 className="text-sm font-black uppercase tracking-wider text-white">
                        High-Compatibility Group Picks ({watchPartyResults.groupPicks.length})
                      </h3>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                      {watchPartyResults.groupPicks.map((media) => (
                        <MediaCard
                          key={`party_pick_${media.id}`}
                          media={media}
                          matchReason="Unwatched by everyone tonight"
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        ) : filterType === 'continue' ? (
          continueWatching.length === 0 ? (
            <div className="p-10 bg-[#0a0a0c] border border-white/[0.08] rounded-xl text-center">
              <p className="text-sm font-semibold text-white">No titles in progress</p>
              <p className="text-xs text-[#9BA1A6] mt-1">
                Install the Stremio Scrobbler or sync your Stremio account in Settings to populate Continue Watching.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {continueWatching.map((item) => {
                const img =
                  item.backdropUrl ||
                  resolvePosterUrl(item.mediaId, item.posterUrl, {
                    imdbId: item.imdbId,
                    tmdbId: item.tmdbId,
                    mediaType: item.mediaType,
                  });
                return (
                  <ContinueWatchingCard
                    key={`grid_${item.id}`}
                    item={item}
                    resolvedImage={img}
                    onOpen={openContinueWatchingItem}
                    onMarkWatched={handleMarkContinueWatched}
                    variant="grid"
                  />
                );
              })}
            </div>
          )
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 md:gap-5">
            {filteredMedia.map((media) => (
              <MediaCard key={`${media.mediaType}_${media.id}`} media={media} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
