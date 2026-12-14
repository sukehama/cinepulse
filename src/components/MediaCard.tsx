import React from 'react';
import { Check, Bookmark, Plus, Star, Bell } from 'lucide-react';
import { MediaItem } from '../types';
import { useApp } from '../context/AppContext';
import { RatingStrip } from './RatingBadges';
import { isUnreleased, formatReleaseStatus } from '../lib/mediaStatus';

interface MediaCardProps {
  media: MediaItem;
  onSelect?: (media: MediaItem) => void;
  matchPercent?: number;
  matchReason?: string;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  media,
  onSelect,
  matchPercent,
  matchReason,
}) => {
  const {
    openMediaDetail,
    toggleWatchlist,
    isInWatchlist,
    isWatched,
    openLogModal,
    resolvePosterUrl,
    getCommunityUserScore,
    showCriticBadgesOnCards,
  } = useApp();

  const unreleased = isUnreleased(media);
  const inWatchlist = isInWatchlist(media.id);
  const watched = !unreleased && isWatched(media.id);
  const displayPosterUrl = resolvePosterUrl(media.id, media.posterUrl, media);

  const realImdbScore = !unreleased
    ? media.imdbRating || (media.rating > 0 ? media.rating : undefined)
    : undefined;
  const realRtScore =
    !unreleased && media.rottenTomatoes && media.rottenTomatoes > 0
      ? media.rottenTomatoes
      : undefined;
  const userScore = !unreleased ? getCommunityUserScore(media) : undefined;
  const releaseStatusLabel = unreleased ? formatReleaseStatus(media) : '';

  const handleOpen = () => {
    if (onSelect) {
      onSelect(media);
    } else {
      openMediaDetail(media);
    }
  };

  return (
    <div
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpen();
        }
      }}
      className="group relative flex flex-col bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] hover:shadow-[0_12px_32px_-8px_var(--accent-glow)] transition-all duration-200 ease-out hover:-translate-y-0.5 cursor-pointer text-left"
    >
      {/* Edge-to-Edge Poster Image Container (2:3 Aspect Ratio) */}
      <div className="relative w-full aspect-[2/3] bg-black overflow-hidden select-none">
        <img
          src={displayPosterUrl}
          alt={media.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            if (media.imdbId && media.imdbId.startsWith('tt') && !target.src.includes('metahub.space')) {
              target.src = `https://images.metahub.space/poster/medium/${media.imdbId}/img`;
            }
          }}
        />

        {/* Subtle Dark Gradient Scrim on hover */}
        <div className="hidden md:block absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 ease-out pointer-events-none" />

        {/* Subtle FILM / SERIES Pill Badge (Top-Left) */}
        <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 pointer-events-none">
          <span
            className={`px-2 py-0.5 rounded-full text-[9px] font-black tracking-widest uppercase backdrop-blur-md border ${
              media.mediaType === 'tv'
                ? 'bg-black/80 text-[var(--accent)] border-[var(--border-color)]'
                : 'bg-black/80 text-white/90 border-white/15'
            }`}
          >
            {media.mediaType === 'tv' ? 'SERIES' : 'FILM'}
          </span>
          {watched && (
            <span
              className="w-5 h-5 rounded-full bg-[var(--accent)] text-black flex items-center justify-center shadow"
              title="Watched"
            >
              <Check className="w-3 h-3 stroke-[3]" />
            </span>
          )}
        </div>

        {/* Frosted-Glass Match Pill (Bottom-Left) when personalized matchPercent is present */}
        {!unreleased && typeof matchPercent === 'number' && matchPercent > 0 && (
          <div className="absolute bottom-2 left-2 z-10 pointer-events-none md:group-hover:opacity-0 transition-opacity">
            <span className="px-2 py-0.5 rounded-full bg-black/75 backdrop-blur-md border border-[var(--accent)]/45 text-[var(--accent)] text-[10px] font-mono font-black tracking-tight shadow-lg tabular-nums">
              ✦ {matchPercent}%
            </span>
          </div>
        )}

        {/* Top-Right Quick Action: + Log for released titles, Watchlist Bookmark for unreleased */}
        {unreleased ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleWatchlist(media.id);
            }}
            title={inWatchlist ? 'Notify Me Enabled (Watchlisted)' : 'Watchlist & Notify on Release'}
            aria-label={`Watchlist ${media.title}`}
            className={`absolute top-2 right-2 z-20 w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center shadow-lg active:scale-90 transition-all md:opacity-0 md:group-hover:opacity-100 ${
              inWatchlist
                ? 'bg-[var(--accent)] border-[var(--accent)] text-black'
                : 'bg-black/75 border-white/20 text-white hover:border-[var(--accent)] hover:text-[var(--accent)]'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openLogModal(media);
            }}
            title="Quick Log"
            aria-label={`Log ${media.title}`}
            className="absolute top-2 right-2 z-20 w-7 h-7 rounded-full bg-black/75 backdrop-blur-md border border-white/20 text-[var(--accent)] hover:bg-[var(--accent)] hover:text-black md:opacity-0 md:group-hover:opacity-100 flex items-center justify-center shadow-lg active:scale-90 transition-all"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.75]" />
          </button>
        )}

        {/* Desktop Hover Quick-Action Overlay */}
        <div className="hidden md:flex absolute bottom-2.5 left-2.5 right-2.5 z-20 items-center justify-between gap-2 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 ease-out">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleWatchlist(media.id);
            }}
            className={`${
              unreleased ? 'flex-1 py-1.5 px-2.5 text-[10px] font-black uppercase tracking-wider gap-1.5' : 'w-8 h-8'
            } flex items-center justify-center border backdrop-blur-md transition-colors ${
              inWatchlist
                ? 'bg-[var(--accent)] border-[var(--accent)] text-black'
                : 'bg-black/80 border-white/20 text-white hover:border-[var(--accent)] hover:text-[var(--accent)]'
            }`}
            title={inWatchlist ? 'Remove from Watchlist' : 'Save to Watchlist'}
            aria-label="Toggle Watchlist"
          >
            <Bookmark className={`w-3.5 h-3.5 ${inWatchlist ? 'fill-current' : ''}`} />
            {unreleased && <span>{inWatchlist ? 'Watchlisted' : 'Notify Me'}</span>}
          </button>

          {!unreleased && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openLogModal(media);
              }}
              title="Log as Watched"
              className="flex-1 py-1.5 px-2.5 bg-[var(--accent)] hover:brightness-110 text-black text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 shadow-xl active:scale-95 transition-all"
            >
              <Plus className="w-3 h-3 stroke-[3]" />
              <span>Log</span>
            </button>
          )}
        </div>
      </div>

      {/* Metadata & Ratings cleanly below poster */}
      <div className="p-3 flex flex-col justify-between flex-1 bg-[var(--bg-card)] transition-colors duration-300">
        <div>
          <h4 className="text-xs sm:text-sm font-semibold text-white line-clamp-1 group-hover:text-[var(--accent)] transition-colors tracking-tight">
            {media.title}
          </h4>

          {matchReason && (
            <span className="text-[11px] text-zinc-400 line-clamp-1 mt-0.5 block">
              {matchReason}
            </span>
          )}

          {!showCriticBadgesOnCards && (
            <div className="mt-1 flex items-center gap-1.5 min-h-[20px]">
              {unreleased ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.06] border border-[var(--border-color)] text-[10px] font-mono font-semibold text-zinc-400">
                  {releaseStatusLabel}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-400">
                  <span>{media.releaseYear}</span>
                  {typeof userScore === 'number' && userScore > 0 && (
                    <>
                      <span aria-hidden="true" className="text-white/25">·</span>
                      <span className="inline-flex items-center gap-0.5 text-[var(--accent)] font-bold">
                        <Star className="w-3 h-3 fill-current shrink-0" />
                        <span>{userScore.toFixed(1)}</span>
                      </span>
                    </>
                  )}
                </span>
              )}
            </div>
          )}

          {showCriticBadgesOnCards && (
            <span className="text-[11px] text-zinc-400 font-mono tabular-nums block mt-0.5">
              {media.releaseYear}
            </span>
          )}
        </div>

        {/* Optional Critic Badges Strip (only when enabled in Settings → Catalog) */}
        {showCriticBadgesOnCards && (
          <div className="flex items-center justify-between gap-1 mt-2.5 pt-2 border-t border-[var(--border-color)] min-h-[26px]">
            <RatingStrip
              media={{
                releaseDate: media.releaseDate,
                releaseYear: media.releaseYear,
                voteCount: media.voteCount,
                status: media.status,
                imdbRating: realImdbScore,
                rottenTomatoes: realRtScore,
                userScore,
              }}
              size="xs"
              singleRow
            />
          </div>
        )}
      </div>
    </div>
  );
};
