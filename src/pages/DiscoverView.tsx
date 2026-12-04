import React, { useState, useEffect } from 'react';
import { Play, TrendingUp, Award, Tv, Check, Filter, Users, Star, UserPlus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaCard } from '../components/MediaCard';
import { PosterCarousel } from '../components/PosterCarousel';
import { ImdbBadge, RottenTomatoesBadge } from '../components/RatingBadges';
import { MediaItem } from '../types';
import { getCached, setCached } from '../lib/mediaCache';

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
    firebaseUser,
    setAuthModalOpen,
    setCurrentView,
    acceptedFriends,
    friendActivities,
  } = useApp();

  const [filterType, setFilterType] = useState<'all' | 'movie' | 'tv' | 'top'>('all');
  const [streamingFilter, setStreamingFilter] = useState<string>('all');

  const cachedFeed = getCached<DiscoverFeedPayload>('discover_feed_v1');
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
    fetch('/api/media/discover')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.trending) {
          const payload: DiscoverFeedPayload = {
            trending: data.trending || [],
            topMovies: data.topMovies || [],
            topSeries: data.topSeries || [],
          };
          setCached('discover_feed_v1', payload, 1000 * 60 * 15);
          setDiscoveredSections(payload);
          upsertMediaItems([
            ...payload.trending,
            ...payload.topMovies,
            ...payload.topSeries,
          ]);
        }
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
      (d) => !mediaList.some((m) => m.id === d.id || (m.imdbId && m.imdbId === d.imdbId))
    ),
  ];

  const spotlight = mediaList[0] || allAvailableTitles[0];
  const spotlightLogoUrl =
    spotlight?.logoUrl ||
    (spotlight?.imdbId ? `https://images.metahub.space/logo/medium/${spotlight.imdbId}/img` : undefined);

  useEffect(() => {
    setLogoStatus(spotlightLogoUrl ? 'loading' : 'error');
  }, [spotlight?.id, spotlightLogoUrl]);

  const filteredMedia = allAvailableTitles.filter((item) => {
    if (filterType === 'movie' && item.mediaType !== 'movie') return false;
    if (filterType === 'tv' && item.mediaType !== 'tv') return false;
    if (filterType === 'top' && (item.imdbRating || item.rating) < 8.7) return false;
    if (streamingFilter !== 'all' && !item.streamingPlatforms.includes(streamingFilter)) return false;
    return true;
  });

  const trendingRail =
    discoveredSections.trending.length > 0
      ? discoveredSections.trending.slice(0, 16)
      : allAvailableTitles.slice(0, 12);

  const topRatedRail = allAvailableTitles
    .filter((m) => (m.imdbRating || m.rating) >= 8.7)
    .slice(0, 16);

  const tvSeriesRail = allAvailableTitles
    .filter((m) => m.mediaType === 'tv')
    .slice(0, 16);

  return (
    <div className="space-y-12 view-enter">
      {/* ============================================================== */}
      {/* CINEMATIC HERO SPOTLIGHT */}
      {/* ============================================================== */}
      {spotlight && (
        <section className="relative w-full overflow-hidden bg-[#0a0a0c] border border-white/[0.08]">
          <div className="relative min-h-[340px] sm:min-h-0 sm:aspect-[21/9] w-full overflow-hidden flex flex-col justify-end">
            <img
              src={spotlight.backdropUrl || spotlight.posterUrl}
              alt={spotlight.title}
              referrerPolicy="no-referrer"
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover object-center brightness-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/80 to-black/25 sm:via-[#000000]/60 sm:to-transparent" />
            <div className="hidden sm:block absolute inset-0 bg-gradient-to-r from-[#000000]/95 via-[#000000]/50 to-transparent" />

            <div className="relative z-10 p-4 sm:p-10 max-w-2xl">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] sm:text-xs font-semibold mb-2 sm:mb-3 text-[#9BA1A6]">
                <span className="text-[#F5C518] tracking-widest uppercase font-black text-[10px] sm:text-[11px]">
                  Featured Spotlight
                </span>
                <span aria-hidden="true" className="text-white/30">·</span>
                <ImdbBadge score={spotlight.imdbRating || spotlight.rating} size="xs" />
                {spotlight.rottenTomatoes && (
                  <>
                    <span aria-hidden="true" className="text-white/30">·</span>
                    <RottenTomatoesBadge score={spotlight.rottenTomatoes} size="xs" />
                  </>
                )}
                <span aria-hidden="true" className="text-white/30">·</span>
                <span className="font-mono">{spotlight.releaseYear}</span>
                <span aria-hidden="true" className="hidden sm:inline text-white/30">·</span>
                <span className="hidden sm:inline">{spotlight.genres.slice(0, 2).join(', ')}</span>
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

              <p className="text-xs sm:text-sm text-[#9BA1A6] line-clamp-2 leading-relaxed mb-4 sm:mb-6 max-w-xl">
                {spotlight.overview}
              </p>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 sm:gap-3">
                <button
                  onClick={() => openMediaDetail(spotlight)}
                  className="h-10 sm:h-11 px-3 sm:px-7 bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs sm:text-sm tracking-wider uppercase flex items-center justify-center gap-1.5 sm:gap-2 transition-all active:scale-95 shadow-lg shadow-amber-500/10 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                  <span className="sm:hidden">View Details</span>
                  <span className="hidden sm:inline">View Details &amp; Cast</span>
                </button>

                <button
                  onClick={() => openLogModal(spotlight)}
                  className="h-10 sm:h-11 px-3 sm:px-6 bg-[#0a0a0c]/85 hover:bg-white/[0.08] text-white font-semibold text-xs sm:text-sm border border-white/[0.15] backdrop-blur-md flex items-center justify-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap active:scale-95"
                >
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5] text-[#F5C518] shrink-0" />
                  <span className="sm:hidden">Log</span>
                  <span className="hidden sm:inline">Log Watched</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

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
          <div className="p-5 bg-[#0a0a0c] border border-white/[0.08] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white">See what friends are watching right now</p>
              <p className="text-xs text-[#9BA1A6] mt-0.5">
                Sign in with Google or Email to connect with friends and share film logs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="px-4 py-2 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider shrink-0 transition-transform active:scale-95"
            >
              Sign In
            </button>
          </div>
        ) : friendActivities.length === 0 ? (
          <div className="p-5 bg-[#0a0a0c] border border-white/[0.08] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-white">
                {acceptedFriends.length === 0
                  ? 'No friends added yet'
                  : 'Waiting on your friends’ next watch log'}
              </p>
              <p className="text-xs text-[#9BA1A6] mt-0.5">
                Search CinePulse members by @username to see their ratings and reviews here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentView('search')}
              className="px-4 py-2 rounded-full bg-white/[0.08] hover:bg-[#F5C518] hover:text-black border border-white/[0.14] text-white text-xs font-bold uppercase tracking-wider shrink-0 transition-colors"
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
                className="group w-72 shrink-0 text-left p-3.5 bg-[#0a0a0c] hover:bg-black border border-white/[0.08] hover:border-[#F5C518]/60 rounded-xl flex items-start gap-3 transition-all"
              >
                <img
                  src={act.posterUrl}
                  alt={act.mediaTitle}
                  referrerPolicy="no-referrer"
                  className="w-14 aspect-[2/3] object-cover rounded border border-white/10 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <img
                      src={act.friendAvatar}
                      alt={act.friendName}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover border border-white/15 shrink-0"
                    />
                    <span className="text-xs font-bold text-white truncate">{act.friendName}</span>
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
      <section className="space-y-6 pt-6 border-t border-white/[0.08]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Explore All Titles & Shows
            </h2>
            <p className="text-xs text-[#9BA1A6] mt-0.5">
              {filteredMedia.length} titles ready to track
            </p>
          </div>

          <div className="flex items-center gap-1 bg-[#0a0a0c] border border-white/[0.08] p-1 w-full sm:w-auto overflow-x-auto no-scrollbar">
            {(
              [
                { key: 'all', label: 'All' },
                { key: 'movie', label: 'Movies' },
                { key: 'tv', label: 'TV Series' },
                { key: 'top', label: 'Top Rated (8.7+)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilterType(tab.key)}
                className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                  filterType === tab.key
                    ? 'bg-[#F5C518] text-black font-black'
                    : 'text-[#9BA1A6] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Streaming Filter Strip */}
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
                : 'text-[#9BA1A6] hover:text-white bg-[#0a0a0c] border border-white/[0.08]'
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
                  ? 'bg-[#F5C518] text-black font-bold'
                  : 'text-[#9BA1A6] hover:text-white bg-[#0a0a0c] border border-white/[0.08]'
              }`}
            >
              {service}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 md:gap-5">
          {filteredMedia.map((media) => (
            <MediaCard key={media.id} media={media} />
          ))}
        </div>
      </section>
    </div>
  );
};
