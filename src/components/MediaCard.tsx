import React from 'react';
import { Check, Bookmark, Star, Bell, Eye } from 'lucide-react';
import { MediaItem } from '../types';
import { useApp } from '../context/AppContext';
import { useFlyingAction } from '../context/FlyingActionContext';
import { RatingStrip } from './RatingBadges';
import { isUnreleased, formatReleaseStatus } from '../lib/mediaStatus';

interface MediaCardProps {
  media: MediaItem;
  onSelect?: (media: MediaItem) => void;
  matchPercent?: number;
  matchReason?: string;
}

const MediaCardInner: React.FC<MediaCardProps> = ({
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
  const { triggerFlyTo } = useFlyingAction();

  const unreleased = isUnreleased(media);
  const inWatchlist = isInWatchlist(media.id);
  const watched = !unreleased && isWatched(media.id);
  const displayPosterUrl = resolvePosterUrl(media.id, media.posterUrl, media);

  const userScore = !unreleased ? getCommunityUserScore(media) : undefined;
  const releaseStatusLabel = unreleased ? formatReleaseStatus(media) : '';

  const handleOpen = () => {
    if (onSelect) {
      onSelect(media);
    } else {
      openMediaDetail(media);
    }
  };

  const handleWatchlistClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!inWatchlist) {
      triggerFlyTo('watchlist', e.currentTarget, { posterUrl: displayPosterUrl });
    }
    toggleWatchlist(media.id);
  };

  const handleLogClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    openLogModal(media);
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
      className="group relative flex flex-col cursor-pointer text-left transition-transform duration-200 ease-out hover:-translate-y-1 active:scale-[0.97]"
    >
      {/* Rounded 2:3 Poster Image Container */}
      <div className="relative w-full aspect-[2/3] rounded-2xl bg-[var(--bg-card)] border border-white/[0.08] group-hover:border-[var(--accent)]/65 overflow-hidden select-none shadow-lg shadow-black/40 transition-colors duration-200">
        <img
          src={displayPosterUrl}
          alt={media.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
          onError={(e) => {
            const target = e.target as HTMLImageElement;
            if (media.imdbId && media.imdbId.startsWith('tt') && !target.src.includes('metahub.space')) {
              target.src = `https://images.metahub.space/poster/medium/${media.imdbId}/img`;
            }
          }}
        />

        {/* Dynamic Specular Sheen Sweep on Hover (GPU transform-only) */}
        <div className="poster-specular absolute inset-0 pointer-events-none" aria-hidden="true" />

        {/* Soft Bottom Vignette Scrim on Hover */}
        <div className="hidden md:block absolute inset-0 bg-gradient-to-t from-black/92 via-black/25 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none" />

        {/* Minimal Top-Left Watched Indicator or Series Tag */}
        <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 pointer-events-none">
          {watched && (
            <span
              className="w-5 h-5 rounded-full bg-[var(--accent)] text-black flex items-center justify-center shadow-md"
              title="Watched"
            >
              <Check className="w-3 h-3 stroke-[3]" />
            </span>
          )}
          {media.mediaType === 'tv' && (
            <span className="px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[9px] font-bold tracking-wider uppercase text-[var(--accent)]">
              Series
            </span>
          )}
        </div>

        {/* Frosted Match Pill (Bottom-Left) when personalized matchPercent is present */}
        {!unreleased && typeof matchPercent === 'number' && matchPercent > 0 && (
          <div className="absolute bottom-2 left-2 z-10 pointer-events-none md:group-hover:opacity-0 transition-opacity duration-200">
            <span className="px-2 py-0.5 rounded-full bg-black/75 backdrop-blur-md border border-[var(--accent)]/45 text-[var(--accent)] text-[10px] font-mono font-bold tracking-tight tabular-nums">
              {matchPercent}% Match
            </span>
          </div>
        )}

        {/* Mobile Quick Action (Top-Right) */}
        {unreleased ? (
          <button
            type="button"
            onClick={handleWatchlistClick}
            title={inWatchlist ? 'Notify Me Enabled (Watchlisted)' : 'Watchlist & Notify on Release'}
            aria-label={`Watchlist ${media.title}`}
            className={`md:hidden absolute top-2 right-2 z-20 w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center shadow-lg active:scale-90 transition-all ${
              inWatchlist
                ? 'bg-[var(--accent)] border-[var(--accent)] text-black'
                : 'bg-black/70 border-white/20 text-white'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleWatchlistClick}
            title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
            aria-label={`Watchlist ${media.title}`}
            className={`md:hidden absolute top-2 right-2 z-20 w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center shadow-lg active:scale-90 transition-all ${
              inWatchlist
                ? 'bg-[var(--accent)] border-[var(--accent)] text-black'
                : 'bg-black/70 border-white/20 text-white'
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${inWatchlist ? 'fill-current' : ''}`} />
          </button>
        )}

        {/* Desktop Bottom-Edge Quick Actions Reveal (+ Watchlist, ✓ Log, Details) */}
        <div className="hidden md:flex absolute bottom-2.5 inset-x-2.5 z-20 flex-col gap-1.5 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 ease-out">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleWatchlistClick}
              title={inWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
              aria-label="Toggle Watchlist"
              className={`h-8 rounded-full border backdrop-blur-md flex items-center justify-center gap-1 text-[10px] font-bold transition-all active:scale-95 ${
                unreleased ? 'flex-1 px-2.5' : 'w-8 shrink-0'
              } ${
                inWatchlist
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-black'
                  : 'bg-black/75 border-white/20 text-white hover:border-[var(--accent)] hover:text-[var(--accent)]'
              }`}
            >
              {unreleased ? (
                <>
                  <Bell className="w-3 h-3" />
                  <span>{inWatchlist ? 'Saved' : 'Notify'}</span>
                </>
              ) : (
                <Bookmark className={`w-3.5 h-3.5 ${inWatchlist ? 'fill-current' : ''}`} />
              )}
            </button>

            {!unreleased && (
              <button
                type="button"
                onClick={handleLogClick}
                title="Log as Watched"
                className="flex-1 h-8 px-2.5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-[10px] font-black tracking-wide flex items-center justify-center gap-1 shadow-lg active:scale-95 transition-all"
              >
                <Check className="w-3 h-3 stroke-[3]" />
                <span>Log</span>
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpen();
              }}
              title="Open Details"
              aria-label={`Details for ${media.title}`}
              className="w-8 h-8 rounded-full bg-black/75 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center backdrop-blur-md shrink-0 transition-all active:scale-95"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Clean Unboxed Metadata Directly Below Rounded Poster */}
      <div className="pt-2.5 px-0.5 flex flex-col gap-0.5">
        <h4 className="text-xs sm:text-[13px] font-semibold text-white line-clamp-1 group-hover:text-[var(--accent)] transition-colors tracking-tight">
          {media.title}
        </h4>

        {matchReason && (
          <span className="text-[11px] text-zinc-400 line-clamp-1 block">
            {matchReason}
          </span>
        )}

        {!showCriticBadgesOnCards && (
          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#9BA1A6]">
            {unreleased ? (
              <span className="truncate">{releaseStatusLabel}</span>
            ) : (
              <>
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
              </>
            )}
          </div>
        )}

        {showCriticBadgesOnCards && (
          <div className="pt-1">
            <RatingStrip
              media={{
                releaseDate: media.releaseDate,
                releaseYear: media.releaseYear,
                voteCount: media.voteCount,
                status: media.status,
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

export const MediaCard = React.memo(MediaCardInner);
