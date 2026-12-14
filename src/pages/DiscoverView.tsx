import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  X,
  CheckCircle2,
  Sparkles,
  Bookmark,
  Megaphone,
  PartyPopper,
  Loader2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaCard } from '../components/MediaCard';
import { PosterCarousel } from '../components/PosterCarousel';
import { RatingStrip } from '../components/RatingBadges';
import { ContinueWatchingItem, MediaItem, MediaType } from '../types';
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
  } = useApp();

  const watchPartySectionRef = useRef<HTMLElement | null>(null);

  const [filterType, setFilterType] = useState<'all' | 'continue' | 'movie' | 'tv' | 'top' | 'party'>('all');
  const [streamingFilter, setStreamingFilter] = useState<string>('all');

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

  const allAvailableTitles = [
    ...mediaList,
    ...discoveredSections.trending.filter(
      (d) =>
        !mediaList.some(
          (m) =>
            m.mediaType === d.mediaType &&
            (m.id === d.id || (Boolean(m.imdbId) && m.imdbId === d.imdbId))
        )
    ),
  ];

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

  const filteredMedia = allAvailableTitles.filter((item) => {
    if (filterType === 'movie' && item.mediaType !== 'movie') return false;
    if (filterType === 'tv' && item.mediaType !== 'tv') return false;
    if (filterType === 'top' && (item.imdbRating || item.rating) < 8.7) return false;
    if (streamingFilter !== 'all' && !item.streamingPlatforms.includes(streamingFilter)) return false;
    return true;
  });

  const openContinueWatchingItem = (item: ContinueWatchingItem) => {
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
  };

  const trendingRail =
    discoveredSections.trending.length > 0
      ? discoveredSections.trending.slice(0, 16)
      : allAvailableTitles.slice(0, 12);

  const recommendedRail = personalizedRecommendations.slice(0, 16);
  const recommendedMatchMap = useMemo(() => {
    const map: Record<string, { matchPercent: number; reason: string }> = {};
    recommendedRail.forEach((rec) => {
      map[rec.media.id] = { matchPercent: rec.matchPercent, reason: rec.reason };
    });
    return map;
  }, [recommendedRail]);

  const topRatedRail = allAvailableTitles
    .filter((m) => (m.imdbRating || m.rating) >= 8.7)
    .slice(0, 16);

  const tvSeriesRail = allAvailableTitles
    .filter((m) => m.mediaType === 'tv')
    .slice(0, 16);

  return (
    <div className="space-y-10 view-enter">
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
      {/* CONTINUE WATCHING (ABOVE HERO SPOTLIGHT WHEN ACTIVE) */}
      {/* ============================================================== */}
      {continueWatching.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#F5C518]" />
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight uppercase">
                Continue Watching
              </h2>
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-[#F5C518]/15 border border-[#F5C518]/35 text-[#F5C518] rounded-full">
                {continueWatching.length}
              </span>
            </div>
            <span className="text-[11px] font-mono text-[#9BA1A6] hidden sm:inline">
              Final 20m auto-completes to Diary
            </span>
          </div>

          <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
            {continueWatching.map((item) => {
              const barWidth = Math.max(4, Math.min(100, item.progressPercent || 0));
              const isUpNext = item.progressPercent === 0 && item.elapsedMinutes === 0;
              return (
                <div
                  key={item.id}
                  onClick={() => openContinueWatchingItem(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openContinueWatchingItem(item);
                    }
                  }}
                  className="group relative w-[272px] sm:w-[300px] shrink-0 bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--accent)] rounded-xl overflow-hidden cursor-pointer transition-all"
                >
                  <div className="relative aspect-video w-full bg-neutral-950 overflow-hidden">
                    <img
                      src={
                        item.backdropUrl ||
                        resolvePosterUrl(item.mediaId, item.posterUrl, {
                          imdbId: item.imdbId,
                          tmdbId: item.tmdbId,
                          mediaType: item.mediaType,
                        })
                      }
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 brightness-90"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-black/20" />

                    {/* Top badges: Episode/Film + Remaining time + Dismiss */}
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-black/80 border border-white/15 text-[10px] font-mono font-bold text-white uppercase tracking-wider">
                        {item.mediaType === 'tv' && item.seasonNumber && item.episodeNumber
                          ? `S${item.seasonNumber} · E${item.episodeNumber}`
                          : 'FILM'}
                      </span>

                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-[var(--accent)] text-black text-[10px] font-black uppercase tracking-wider">
                          {isUpNext ? 'Up Next' : `${item.remainingMinutes}m left`}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            dismissContinueWatching(item.id);
                          }}
                          aria-label={`Remove ${item.title} from Continue Watching`}
                          className="w-6 h-6 rounded-full bg-black/80 hover:bg-red-600 border border-white/15 text-white flex items-center justify-center transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {/* Progress track anchored at bottom of thumbnail */}
                    <div className="absolute bottom-0 inset-x-0 h-1 bg-white/15">
                      <div
                        className="h-full bg-[var(--accent)] transition-all duration-300"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-3 flex items-center justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-[var(--accent)] transition-colors">
                        {item.title}
                      </h3>
                      <p className="text-[11px] text-[#9BA1A6] truncate mt-0.5">
                        {item.mediaType === 'tv' && item.episodeTitle
                          ? item.episodeTitle
                          : `${item.progressPercent}% watched · ${item.elapsedMinutes}/${item.totalMinutes}m`}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void markContinueWatchingWatched(item);
                      }}
                      title="Mark as Watched"
                      className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-[var(--accent)] hover:text-black border border-[var(--border-color)] text-white text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1 shrink-0 transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] group-hover:text-current" />
                      <span>Watched</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ============================================================== */}
      {/* FULL-BLEED PERSONALIZED HERO SPOTLIGHT */}
      {/* ============================================================== */}
      {spotlight && (
        <section className="relative w-full overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl">
          <div className="relative min-h-[360px] sm:min-h-0 sm:aspect-[21/9] w-full overflow-hidden flex flex-col justify-end">
            <img
              src={spotlight.backdropUrl || spotlight.posterUrl}
              alt={spotlight.title}
              referrerPolicy="no-referrer"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-center brightness-90"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-black/75 via-45% to-black/35 pointer-events-none" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#09090B]/95 via-black/60 via-45% to-transparent pointer-events-none" />
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_72%_35%,rgba(0,0,0,0.08)_0%,rgba(0,0,0,0.52)_68%,rgba(9,9,11,0.88)_100%)] pointer-events-none" />

            {/* Top-Left Frosted-Glass Match Pill */}
            <div className="absolute top-4 left-4 sm:top-6 sm:left-10 z-10 flex flex-wrap items-center gap-2">
              {spotlightRec && (
                <span className="px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-[#F5C518]/50 text-[#F5C518] text-xs font-mono font-black tracking-tight shadow-xl inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{spotlightRec.matchPercent}% Match</span>
                </span>
              )}
              {spotlightRec?.reason && (
                <span className="px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-zinc-400 text-[11px] font-medium">
                  {spotlightRec.reason}
                </span>
              )}
            </div>

            <div className="relative z-10 p-4 sm:p-10 max-w-2xl">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] sm:text-xs font-semibold mb-2 sm:mb-3 text-[#9BA1A6]">
                <RatingStrip
                  media={{
                    releaseDate: spotlight.releaseDate,
                    releaseYear: spotlight.releaseYear,
                    voteCount: spotlight.voteCount,
                    status: spotlight.status,
                    imdbRating: spotlight.imdbRating || (spotlight.rating > 0 ? spotlight.rating : undefined),
                    rottenTomatoes: spotlight.rottenTomatoes,
                    userScore: getCommunityUserScore(spotlight),
                  }}
                  size="xs"
                />
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="font-mono text-white/90">{spotlight.releaseYear}</span>
                {spotlight.genres.slice(0, 3).map((g) => (
                  <span
                    key={g}
                    className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/[0.12] text-[10px] font-semibold text-white/85"
                  >
                    {g}
                  </span>
                ))}
              </div>

              {/* Stylized Title Logo ONLY when loaded; Plain-text <h1> ONLY as fallback */}
              <div className="mb-2.5 sm:mb-3 min-h-[40px] sm:min-h-[48px] flex items-center">
                {spotlightLogoUrl && logoStatus !== 'error' && (
                  <img
                    src={spotlightLogoUrl}
                    alt={spotlight.title}
                    onLoad={() => setLogoStatus('loaded')}
                    onError={() => setLogoStatus('error')}
                    className={`max-h-12 sm:max-h-20 max-w-[230px] sm:max-w-[300px] object-contain drop-shadow-2xl transition-opacity duration-200 ${
                      logoStatus === 'loaded' ? 'opacity-100' : 'opacity-0 absolute pointer-events-none'
                    }`}
                  />
                )}
                {logoStatus === 'error' && (
                  <h1 className="text-2xl sm:text-4xl md:text-5xl font-black text-white tracking-tight leading-tight">
                    {spotlight.title}
                  </h1>
                )}
              </div>

              <p className="text-xs sm:text-sm text-[#cbd5e1] line-clamp-2 leading-relaxed mb-4 sm:mb-6 max-w-xl">
                {spotlight.overview}
              </p>

              <div
                className={`grid gap-2 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center sm:gap-3 ${
                  !spotlightUnreleased
                    ? 'grid-cols-[1.4fr_1fr_auto]'
                    : 'grid-cols-[1.4fr_1fr]'
                }`}
              >
                <button
                  onClick={() => openMediaDetail(spotlight)}
                  className="h-11 px-3 sm:px-7 rounded-full sm:rounded-xl bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs sm:text-sm tracking-wider uppercase flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-95 shadow-lg whitespace-nowrap min-w-0"
                >
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                  <span>Details</span>
                </button>

                <button
                  onClick={() => toggleWatchlist(spotlight.id)}
                  className={`h-11 px-2.5 sm:px-5 rounded-full sm:rounded-xl border backdrop-blur-md text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap active:scale-95 min-w-0 ${
                    spotlightInWatchlist
                      ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--accent)]'
                      : 'bg-black/75 hover:bg-white/[0.1] border-white/[0.18] text-white'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${spotlightInWatchlist ? 'fill-current' : ''}`} />
                  <span className="truncate">
                    {spotlightUnreleased ? (
                      spotlightInWatchlist ? 'Notify ✓' : 'Notify Me'
                    ) : spotlightInWatchlist ? (
                      <>
                        <span className="sm:hidden">Saved</span>
                        <span className="hidden sm:inline">Watchlisted</span>
                      </>
                    ) : (
                      <>
                        <span className="sm:hidden">+ Watchlist</span>
                        <span className="hidden sm:inline">+ Watchlist</span>
                      </>
                    )}
                  </span>
                </button>

                {!spotlightUnreleased && (
                  <button
                    onClick={() => openLogModal(spotlight)}
                    className="h-11 px-3.5 sm:px-5 rounded-full sm:rounded-xl bg-black/75 hover:bg-white/[0.1] text-white font-semibold text-xs sm:text-sm border border-white/[0.18] backdrop-blur-md flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap active:scale-95 shrink-0"
                  >
                    <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5] text-[var(--accent)] shrink-0" />
                    <span>Log</span>
                  </button>
                )}
              </div>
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

      {/* FRIENDS ACTIVITY LIVE SHELF */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#F5C518]" />
            <h2 className="text-lg sm:text-xl font-black text-white tracking-tight uppercase">
              Friends Activity
            </h2>
          </div>

          <button
            type="button"
            onClick={() => (firebaseUser ? setCurrentView('profile') : setAuthModalOpen(true))}
            className="text-xs font-bold text-[#F5C518] hover:text-amber-300 uppercase tracking-wider flex items-center gap-1.5 transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{firebaseUser ? 'Find Friends' : 'Sign In'}</span>
          </button>
        </div>

        {!firebaseUser ? (
          <div className="p-5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white">See what friends are watching right now</p>
              <p className="text-xs text-[#9BA1A6] mt-0.5">
                Sign in with Google or Email to connect with friends and share film logs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-4 py-2 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider shrink-0 transition-transform active:scale-95"
            >
              Sign In
            </button>
          </div>
        ) : friendActivities.length === 0 ? (
          <div className="p-5 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white">
                {acceptedFriends.length === 0
                  ? 'No friends added yet'
                  : 'Waiting on your friends’ next watch log'}
              </p>
              <p className="text-xs text-[#9BA1A6] mt-0.5">
                Search Pulse members by @username to see their ratings and reviews here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentView('search')}
              className="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-[var(--accent)] hover:text-black border border-white/[0.14] text-white text-xs font-bold uppercase tracking-wider shrink-0 transition-colors"
            >
              Search Members
            </button>
          </div>
        ) : (
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-2">
            {friendActivities.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() =>
                  fetchAndOpenMediaById(act.mediaId, act.mediaType, {
                    id: act.mediaId,
                    title: act.mediaTitle,
                    mediaType: act.mediaType,
                    posterUrl: act.posterUrl,
                    releaseYear: act.releaseYear,
                  })
                }
                className="group w-72 shrink-0 text-left p-3.5 bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--accent)] rounded-xl flex items-start gap-3 transition-all"
              >
                <img
                  src={resolvePosterUrl(act.mediaId, act.posterUrl)}
                  alt={act.mediaTitle}
                  referrerPolicy="no-referrer"
                  className="w-14 aspect-[2/3] object-cover rounded border border-white/10 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      const friendSeed = acceptedFriends.find((f) => f.uid === act.friendId);
                      openUserProfile(act.friendId, friendSeed || {
                        uid: act.friendId,
                        displayName: act.friendName,
                        handle: act.friendHandle || `@${act.friendName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`,
                        photoURL: act.friendAvatar,
                        bio: '',
                        favoriteIds: [],
                      });
                    }}
                    className="flex items-center gap-2 hover:opacity-85 cursor-pointer"
                    title={`View ${act.friendName}'s profile`}
                  >
                    <img
                      src={act.friendAvatar}
                      alt={act.friendName}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover object-[50%_18%] border border-white/15 shrink-0"
                    />
                    <span className="text-xs font-bold text-white truncate hover:text-[#F5C518] transition-colors">
                      {act.friendName}
                    </span>
                  </div>
                  <h4 className="text-xs font-semibold text-[#F5C518] truncate group-hover:underline">
                    {act.mediaTitle}
                  </h4>
                  <div className="flex items-center gap-2 text-[11px] font-mono text-[#9BA1A6]">
                    {act.rating > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[#F5C518] font-bold">
                        <Star className="w-3 h-3 fill-current" />
                        <span>
                          {(act.rating > 5 ? act.rating / 2 : act.rating).toFixed(1)}
                        </span>
                      </span>
                    )}
                    <span>{act.watchedAt}</span>
                  </div>
                  {act.review && (
                    <p className="text-[11px] text-[#9BA1A6] line-clamp-2 leading-snug">
                      &ldquo;{act.review}&rdquo;
                    </p>
                  )}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {topRatedRail.length > 0 && (
        <PosterCarousel
          title="All-Time Masterpieces (8.7+ IMDb)"
          icon={<Award className="w-4 h-4 text-[#F5C518]" />}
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

          <div className="flex items-center gap-1 bg-[var(--bg-card)] border border-[var(--border-color)] p-1 w-full sm:w-auto overflow-x-auto no-scrollbar">
            {(
              [
                { key: 'all', label: 'All' },
                ...(continueWatching.length > 0
                  ? ([{ key: 'continue', label: `Continue (${continueWatching.length})` }] as const)
                  : []),
                { key: 'movie', label: 'Movies' },
                { key: 'tv', label: 'TV Series' },
                { key: 'top', label: 'Top Rated (8.7+)' },
                { key: 'party', label: 'IRL Watch Party' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilterType(tab.key)}
                className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  filterType === tab.key
                    ? 'bg-[var(--accent)] text-black font-black'
                    : 'text-[#9BA1A6] hover:text-white'
                }`}
              >
                {tab.key === 'party' && <PartyPopper className="w-3.5 h-3.5" />}
                <span>{tab.label}</span>
              </button>
            ))}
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
                const barWidth = Math.max(4, Math.min(100, item.progressPercent || 0));
                const isUpNext = item.progressPercent === 0 && item.elapsedMinutes === 0;
                return (
                  <div
                    key={`grid_${item.id}`}
                    onClick={() => openContinueWatchingItem(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openContinueWatchingItem(item);
                      }
                    }}
                    className="group relative bg-[#0a0a0c] hover:bg-black border border-white/[0.1] hover:border-[#F5C518]/70 rounded-xl overflow-hidden cursor-pointer transition-all"
                  >
                    <div className="relative aspect-video w-full bg-neutral-950 overflow-hidden">
                      <img
                        src={item.backdropUrl || resolvePosterUrl(item.mediaId, item.posterUrl, { imdbId: item.imdbId, tmdbId: item.tmdbId, mediaType: item.mediaType })}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 brightness-90"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-black/20" />
                      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-black/80 border border-white/15 text-[10px] font-mono font-bold text-white uppercase tracking-wider">
                          {item.mediaType === 'tv' && item.seasonNumber && item.episodeNumber
                            ? `S${item.seasonNumber} · E${item.episodeNumber}`
                            : 'FILM'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#F5C518] text-black text-[10px] font-black uppercase tracking-wider">
                          {isUpNext ? 'Up Next' : `${item.remainingMinutes}m left`}
                        </span>
                      </div>
                      <div className="absolute bottom-0 inset-x-0 h-1 bg-white/15">
                        <div className="h-full bg-[#F5C518]" style={{ width: `${barWidth}%` }} />
                      </div>
                    </div>
                    <div className="p-3.5 flex items-center justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-white truncate group-hover:text-[#F5C518] transition-colors">
                          {item.title}
                        </h3>
                        <p className="text-xs text-[#9BA1A6] truncate mt-0.5">
                          {item.mediaType === 'tv' && item.episodeTitle
                            ? item.episodeTitle
                            : `${item.progressPercent}% watched`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void markContinueWatchingWatched(item);
                        }}
                        className="h-8 px-2.5 rounded-lg bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/[0.12] text-white text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F5C518]" />
                        <span>Watched</span>
                      </button>
                    </div>
                  </div>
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
