import React, { useState } from 'react';
import { X, Star, Check, Play, ChevronLeft, ChevronRight, Calendar, Clock } from 'lucide-react';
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
  const { watchHistory, logWatchEntry, getEpisodeWatchEntry } = useApp();

  const episodesList = media.episodes || [];
  const currentIdx = episodesList.findIndex(
    (e) => e.season === seasonNumber && e.episodeNumber === episode.episodeNumber
  );

  const prevEpisode = currentIdx > 0 ? episodesList[currentIdx - 1] : null;
  const nextEpisode = currentIdx >= 0 && currentIdx < episodesList.length - 1 ? episodesList[currentIdx + 1] : null;

  const existingEntry = getEpisodeWatchEntry(media.id, seasonNumber, episode.episodeNumber);
  const isWatched = Boolean(existingEntry);

  const [userRating, setUserRating] = useState<number>(existingEntry?.userRating || 0);
  const [hoverRating, setHoverRating] = useState<number>(0);

  const handleToggleWatched = async () => {
    if (isWatched && existingEntry) {
      // already watched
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
    setUserRating(stars);
    await logWatchEntry({
      mediaId: media.id,
      mediaTitle: media.title,
      mediaType: 'tv',
      posterUrl: media.posterUrl,
      releaseYear: media.releaseYear,
      watchedAt: new Date().toISOString().split('T')[0],
      userRating: stars,
      isRewatch: false,
      source: 'manual',
      seasonNumber,
      episodeNumber: episode.episodeNumber,
      episodeTitle: episode.title,
    });
  };

  const stillUrl = episode.thumbnail || media.backdropUrl || media.posterUrl;

  return (
    <div className="fixed inset-0 z-[72] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg max-h-[90vh] flex flex-col bg-[#0c0c10] border border-white/[0.15] rounded-3xl shadow-2xl overflow-hidden">
        {/* Still Image / Header */}
        <div className="relative w-full aspect-video bg-neutral-950 shrink-0">
          <img
            src={stillUrl}
            alt={episode.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0c0c10] via-black/40 to-black/60" />

          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 z-20 w-9 h-9 rounded-full bg-black/70 hover:bg-[#FACC15] hover:text-black border border-white/20 text-white flex items-center justify-center transition-colors"
            aria-label="Close episode modal"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="absolute bottom-4 left-5 right-5 space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#FACC15]/20 border border-[#FACC15]/50 text-[#FACC15] text-[10px] font-mono font-black uppercase tracking-wider">
                S{String(seasonNumber).padStart(2, '0')}E{String(episode.episodeNumber).padStart(2, '0')}
              </span>
              <span className="text-xs text-white/70 font-semibold">{media.title}</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white truncate">{episode.title}</h3>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 no-scrollbar">
          {/* Metadata Bar */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#9BA1A6] font-mono border-b border-white/[0.08] pb-3">
            {episode.released && (
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>{episode.released}</span>
              </div>
            )}
            {episode.runtimeMinutes && episode.runtimeMinutes > 0 && (
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>{episode.runtimeMinutes}m</span>
              </div>
            )}
            {episode.voteAverage && episode.voteAverage > 0 && (
              <div className="flex items-center gap-1 text-[#FACC15] font-bold">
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

          {/* Rate & Mark Watched Actions */}
          <div className="p-4 rounded-2xl bg-black/60 border border-white/[0.1] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white uppercase tracking-wider">Episode Rating</span>
              <button
                type="button"
                onClick={handleToggleWatched}
                className={`px-3.5 py-1.5 rounded-xl border text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all ${
                  isWatched
                    ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-400'
                    : 'bg-[#FACC15] hover:bg-amber-300 border-[#FACC15] text-black'
                }`}
              >
                <Check className={`w-3.5 h-3.5 stroke-[3] ${isWatched ? '' : 'hidden'}`} />
                <span>{isWatched ? 'Watched ✓' : 'Mark Watched'}</span>
              </button>
            </div>

            {/* Interactive Star Stepper */}
            <div className="flex items-center justify-center gap-1.5 py-1">
              {[1, 2, 3, 4, 5].map((starVal) => {
                const active = (hoverRating || userRating) >= starVal;
                return (
                  <button
                    key={starVal}
                    type="button"
                    onMouseEnter={() => setHoverRating(starVal)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => handleRate(starVal)}
                    className="p-1.5 text-zinc-600 hover:scale-110 transition-transform"
                    aria-label={`Rate ${starVal} stars`}
                  >
                    <Star
                      className={`w-6 h-6 transition-colors ${
                        active ? 'fill-[#FACC15] text-[#FACC15]' : 'text-zinc-600'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Navigation (Prev / Next Episode) */}
        <div className="shrink-0 px-5 py-3.5 border-t border-white/[0.08] bg-black/80 flex items-center justify-between">
          <button
            type="button"
            disabled={!prevEpisode}
            onClick={() => prevEpisode && onSelectEpisode && onSelectEpisode(prevEpisode, prevEpisode.season)}
            className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-white/[0.12] text-xs font-bold text-white flex items-center gap-1.5 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev Episode</span>
          </button>

          <button
            type="button"
            disabled={!nextEpisode}
            onClick={() => nextEpisode && onSelectEpisode && onSelectEpisode(nextEpisode, nextEpisode.season)}
            className="px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-white/[0.12] text-xs font-bold text-white flex items-center gap-1.5 transition-colors"
          >
            <span>Next Episode</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
