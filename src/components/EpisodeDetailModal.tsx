import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Star,
  Check,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Clock,
  Minus,
  Plus,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Episode, MediaItem } from '../types';

interface EpisodeDetailModalProps {
  media: MediaItem;
  episode: Episode;
  seasonNumber: number;
  onClose: () => void;
  onSelectEpisode?: (ep: Episode, seasonNum: number) => void;
}

export const EpisodeDetailModal: React.FC<EpisodeDetailModalProps> = ({
  media,
  episode,
  seasonNumber,
  onClose,
  onSelectEpisode,
}) => {
  const {
    logWatchEntry,
    updateWatchEntry,
    unlogEpisode,
    getEpisodeWatchEntry,
    openActorProfile,
  } = useApp();

  const episodesList = [...(media.episodes || [])].sort((a, b) =>
    a.season !== b.season ? a.season - b.season : a.episodeNumber - b.episodeNumber
  );
  const currentIdx = episodesList.findIndex(
    (e) => e.season === seasonNumber && e.episodeNumber === episode.episodeNumber
  );

  const prevEpisode = currentIdx > 0 ? episodesList[currentIdx - 1] : null;
  const nextEpisode =
    currentIdx >= 0 && currentIdx < episodesList.length - 1
      ? episodesList[currentIdx + 1]
      : null;

  const existingEntry = getEpisodeWatchEntry(media.id, seasonNumber, episode.episodeNumber);
  const isWatched = Boolean(existingEntry && !existingEntry.isSeasonReview);

  const normalizedExistingRating = existingEntry?.userRating
    ? existingEntry.userRating > 5
      ? existingEntry.userRating / 2
      : existingEntry.userRating
    : 0;

  const [userRating, setUserRating] = useState<number>(normalizedExistingRating);
  const [hoverRating, setHoverRating] = useState<number>(0);

  useEffect(() => {
    setUserRating(normalizedExistingRating);
    setHoverRating(0);
  }, [episode.id, seasonNumber, episode.episodeNumber, normalizedExistingRating]);

  const handleToggleWatched = async () => {
    if (isWatched) {
      await unlogEpisode(media, seasonNumber, episode.episodeNumber);
      setUserRating(0);
    } else {
      await logWatchEntry({
        mediaId: media.id,
        mediaTitle: media.title,
        mediaType: 'tv',
        posterUrl: media.posterUrl,
        releaseYear: media.releaseYear,
        watchedAt: new Date().toISOString().split('T')[0],
        userRating: userRating > 0 ? userRating : 0,
        isRewatch: false,
        source: 'manual',
        seasonNumber,
        episodeNumber: episode.episodeNumber,
        episodeTitle: episode.title,
      });
    }
  };

  const handleRate = async (stars: number) => {
    const clamped = Math.max(0, Math.min(5, Math.round(stars * 2) / 2));
    setUserRating(clamped);
    if (existingEntry && !existingEntry.isSeasonReview) {
      await updateWatchEntry(existingEntry.id, { userRating: clamped });
    } else if (clamped > 0) {
      await logWatchEntry({
        mediaId: media.id,
        mediaTitle: media.title,
        mediaType: 'tv',
        posterUrl: media.posterUrl,
        releaseYear: media.releaseYear,
        watchedAt: new Date().toISOString().split('T')[0],
        userRating: clamped,
        isRewatch: false,
        source: 'manual',
        seasonNumber,
        episodeNumber: episode.episodeNumber,
        episodeTitle: episode.title,
      });
    }
  };

  const displayRating = hoverRating || userRating;
  const stillUrl = episode.thumbnail || media.backdropUrl || media.posterUrl;
  const guestStars = episode.guestStars || [];

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center sm:p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-200"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-lg max-h-[92vh] flex flex-col bg-[var(--bg-elevated)] border-t sm:border border-[var(--border-color)] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
      >
        {/* Still Image / Header */}
        <div className="relative w-full aspect-video bg-neutral-950 shrink-0">
          <img
            src={stillUrl}
            alt={episode.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-elevated)] via-black/40 to-black/60" />

          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-black/75 hover:bg-[var(--accent)] hover:text-black border border-white/20 text-white flex items-center justify-center transition-colors"
            aria-label="Close episode modal"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="absolute bottom-4 left-5 right-5 space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent)]/20 border border-[var(--accent)]/50 text-[var(--accent)] text-[10px] font-mono font-black uppercase tracking-wider">
                S{String(seasonNumber).padStart(2, '0')}E{String(episode.episodeNumber).padStart(2, '0')}
              </span>
              <span className="text-xs text-white/80 font-semibold truncate">{media.title}</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white truncate">{episode.title}</h3>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 no-scrollbar">
          {/* Metadata Bar */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#9BA1A6] font-mono border-b border-[var(--border-color)] pb-3">
            {episode.released && (
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>{episode.released}</span>
              </div>
            )}
            {episode.runtimeMinutes && episode.runtimeMinutes > 0 && (
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span className="tabular-nums">{episode.runtimeMinutes}m</span>
              </div>
            )}
            {episode.voteAverage && episode.voteAverage > 0 && (
              <div className="flex items-center gap-1 text-[var(--accent)] font-bold tabular-nums">
                <Star className="w-3.5 h-3.5 fill-current" />
                <span>{episode.voteAverage.toFixed(1)} TMDB</span>
              </div>
            )}
          </div>

          {/* Synopsis */}
          <div className="space-y-2">
            <h4 className="text-xs font-black uppercase tracking-widest text-[#9BA1A6]">Synopsis</h4>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              {episode.overview || media.overview || 'No synopsis available for this episode.'}
            </p>
          </div>

          {/* Guest Stars (Clickable to Actor Profile) */}
          {guestStars.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--accent)]" />
                <h4 className="text-xs font-black uppercase tracking-widest text-[#9BA1A6]">
                  Guest Stars ({guestStars.length})
                </h4>
              </div>
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                {guestStars.map((gs) => (
                  <button
                    key={`${gs.id || gs.name}_${gs.character}`}
                    type="button"
                    onClick={() =>
                      openActorProfile(gs.name, {
                        personId: gs.id,
                        photoUrl: gs.photoUrl,
                      })
                    }
                    className="group w-24 shrink-0 text-left bg-[var(--bg-canvas)] border border-[var(--border-color)] hover:border-[var(--accent)] rounded-xl overflow-hidden transition-all active:scale-95"
                  >
                    <div className="w-full aspect-[3/4] bg-neutral-900 overflow-hidden">
                      <img
                        src={gs.photoUrl}
                        alt={gs.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                            gs.name
                          )}&background=18181b&color=F5C518&size=185&bold=true`;
                        }}
                        className="w-full h-full object-cover object-[50%_18%] group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="p-1.5">
                      <span className="text-[11px] font-bold text-white block truncate group-hover:text-[var(--accent)]">
                        {gs.name}
                      </span>
                      <span className="text-[10px] text-[#9BA1A6] block truncate">
                        {gs.character}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Rate & Mark Watched Actions */}
          <div className="p-4 rounded-2xl bg-[var(--bg-canvas)]/80 border border-[var(--border-color)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-white uppercase tracking-wider block">
                  Your Episode Rating
                </span>
                <span className="text-[11px] font-mono font-bold text-[var(--accent)] tabular-nums">
                  {displayRating > 0 ? `${displayRating.toFixed(1)} / 5.0 ★` : 'Unrated'}
                </span>
              </div>

              <button
                type="button"
                onClick={handleToggleWatched}
                className={`h-10 px-3.5 rounded-xl border text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 ${
                  isWatched
                    ? 'bg-emerald-500/20 hover:bg-rose-500/20 border-emerald-500/60 hover:border-rose-400/60 text-emerald-300 hover:text-rose-200'
                    : 'bg-[var(--accent)] hover:brightness-110 border-[var(--accent)] text-black'
                }`}
              >
                {isWatched && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                <span>{isWatched ? 'Watched ✓' : 'Mark Watched'}</span>
              </button>
            </div>

            {/* Tactile Half-Star Stepper + Interactive Stars */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleRate(Math.max(0, userRating - 0.5))}
                disabled={userRating <= 0}
                aria-label="Decrease rating by half star"
                className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-[var(--border-color)] text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Minus className="w-4 h-4" />
              </button>

              <div className="flex items-center justify-center gap-1">
                {[1, 2, 3, 4, 5].map((starVal) => {
                  const isFull = displayRating >= starVal;
                  const isHalf = !isFull && displayRating >= starVal - 0.5;
                  return (
                    <button
                      key={starVal}
                      type="button"
                      onMouseEnter={() => setHoverRating(starVal)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => handleRate(starVal)}
                      className="relative p-1.5 hover:scale-110 transition-transform"
                      aria-label={`Rate ${starVal} stars`}
                    >
                      <Star className="w-6 h-6 text-zinc-700" />
                      {(isFull || isHalf) && (
                        <div
                          className="absolute inset-1.5 pointer-events-none"
                          style={isHalf ? { clipPath: 'inset(0 50% 0 0)' } : undefined}
                        >
                          <Star className="w-6 h-6 fill-[var(--accent)] text-[var(--accent)]" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => handleRate(Math.min(5, (userRating || 0) + 0.5))}
                disabled={userRating >= 5}
                aria-label="Increase rating by half star"
                className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-[var(--border-color)] text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {userRating > 0 && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => handleRate(0)}
                  className="text-[11px] font-semibold text-[#9BA1A6] hover:text-white underline underline-offset-2"
                >
                  Clear rating
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer Navigation (Prev / Next Episode) */}
        <div className="shrink-0 px-5 py-3.5 border-t border-[var(--border-color)] bg-[var(--bg-canvas)]/80 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={!prevEpisode}
            onClick={() =>
              prevEpisode && onSelectEpisode && onSelectEpisode(prevEpisode, prevEpisode.season)
            }
            className="h-10 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-[var(--border-color)] text-xs font-bold text-white flex items-center gap-1.5 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev Episode</span>
          </button>

          <button
            type="button"
            disabled={!nextEpisode}
            onClick={() =>
              nextEpisode && onSelectEpisode && onSelectEpisode(nextEpisode, nextEpisode.season)
            }
            className="h-10 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-[var(--border-color)] text-xs font-bold text-white flex items-center gap-1.5 transition-colors"
          >
            <span>Next Episode</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </motion.div>
    </div>
  );
};
