import React, { useEffect, useState } from 'react';
import { X, Check, RotateCcw, Sparkles, Star, Loader2, Image as ImageIcon } from 'lucide-react';
import { MediaItem, PosterVariant } from '../types';
import { useApp } from '../context/AppContext';
import { fetchMediaPosterVariantsClient } from '../lib/tmdbClient';

interface PosterPickerModalProps {
  media: MediaItem;
  isOpen: boolean;
  onClose: () => void;
}

export const PosterPickerModal: React.FC<PosterPickerModalProps> = ({
  media,
  isOpen,
  onClose,
}) => {
  const { customPosters, setCustomPoster, resolvePosterUrl } = useApp();
  const [variants, setVariants] = useState<PosterVariant[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const activePosterUrl = resolvePosterUrl(media.id, media.posterUrl, media);
  const hasCustomOverride = Boolean(
    customPosters[media.id] ||
      (media.imdbId && customPosters[media.imdbId]) ||
      (media.tmdbId && customPosters[String(media.tmdbId)])
  );

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoading(true);
    fetchMediaPosterVariantsClient(media)
      .then((res) => {
        if (!cancelled) {
          setVariants(res);
        }
      })
      .catch(() => {
        if (!cancelled) setVariants([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, media.id, media.tmdbId, media.imdbId]);

  if (!isOpen) return null;

  const handleSelectPoster = async (url: string) => {
    await setCustomPoster(media.id, url, media);
    onClose();
  };

  const handleResetDefault = async () => {
    await setCustomPoster(media.id, null, media);
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-2xl max-h-[86vh] flex flex-col bg-[#08080b] border-t sm:border border-white/[0.15] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Sticky Modal Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] bg-black/70 backdrop-blur-md flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#F5C518] shrink-0" />
              <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-tight truncate">
                Choose Alternate Poster
              </h3>
            </div>
            <p className="text-xs text-[#9BA1A6] truncate mt-0.5">
              {media.title} · Official TMDB artwork sorted by community votes
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close poster picker"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable 3-Column Poster Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 no-scrollbar">
          {isLoading ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs text-[#F5C518] font-semibold">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading official poster variants...</span>
              </div>
              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[2/3] rounded-xl bg-white/[0.05] border border-white/[0.08] animate-pulse"
                  />
                ))}
              </div>
            </div>
          ) : variants.length === 0 ? (
            <div className="py-12 px-4 text-center bg-black/40 border border-white/[0.08] rounded-2xl space-y-2">
              <ImageIcon className="w-8 h-8 text-white/25 mx-auto" />
              <p className="text-sm font-bold text-white">No alternate posters available</p>
              <p className="text-xs text-[#9BA1A6] max-w-sm mx-auto">
                Configure <span className="font-mono text-[#F5C518]">VITE_TMDB_API_KEY</span> to browse and swap official alternate TMDB posters for any film or series.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              {variants.map((variant, idx) => {
                const isSelected =
                  activePosterUrl === variant.posterUrl ||
                  activePosterUrl === variant.previewUrl ||
                  activePosterUrl.includes(variant.filePath);

                return (
                  <button
                    key={variant.id}
                    type="button"
                    onClick={() => handleSelectPoster(variant.posterUrl)}
                    className={`group relative aspect-[2/3] rounded-xl overflow-hidden bg-neutral-950 border transition-all duration-200 active:scale-95 text-left ${
                      isSelected
                        ? 'border-[#F5C518] ring-2 ring-[#F5C518]/60 shadow-[0_0_24px_rgba(245,197,24,0.28)]'
                        : 'border-white/[0.1] hover:border-[#F5C518]/70'
                    }`}
                  >
                    <img
                      src={variant.previewUrl}
                      alt={`${media.title} poster ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />

                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />

                    {isSelected && (
                      <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#F5C518] text-black flex items-center justify-center shadow-lg">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                    )}

                    {variant.voteCount > 0 && (
                      <div className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-md border border-white/15 inline-flex items-center gap-1 text-[10px] font-mono text-white/90">
                        <Star className="w-2.5 h-2.5 text-[#F5C518] fill-current" />
                        <span>{variant.voteAverage.toFixed(1)}</span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 px-5 py-3.5 border-t border-white/[0.08] bg-black/75 flex items-center justify-between gap-3">
          {hasCustomOverride ? (
            <button
              type="button"
              onClick={handleResetDefault}
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.15] text-xs font-bold text-white flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#F5C518]" />
              <span>Reset to Default</span>
            </button>
          ) : (
            <span className="text-[11px] text-[#9BA1A6]">
              Updates Detail Page, Top 4, Diary &amp; Showcase
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.15] text-xs font-bold uppercase tracking-wider text-white transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
