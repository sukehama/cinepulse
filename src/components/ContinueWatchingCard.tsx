import React from 'react';
import { Check, X } from 'lucide-react';
import { ContinueWatchingItem } from '../types';

interface ContinueWatchingCardProps {
  item: ContinueWatchingItem;
  resolvedImage: string;
  onOpen: (item: ContinueWatchingItem) => void;
  onMarkWatched: (item: ContinueWatchingItem, sourceEl: HTMLElement) => void;
  onDismiss?: (id: string) => void;
  variant?: 'carousel' | 'grid';
}

const ContinueWatchingCardInner: React.FC<ContinueWatchingCardProps> = ({
  item,
  resolvedImage,
  onOpen,
  onMarkWatched,
  onDismiss,
  variant = 'carousel',
}) => {
  const progressPct = Math.max(0, Math.min(100, item.progressPercent || 0));
  const barScale = Math.max(0.03, progressPct / 100);
  const isUpNext = progressPct === 0 && (item.elapsedMinutes || 0) === 0;
  const episodeTag =
    item.mediaType === 'tv' && item.seasonNumber && item.episodeNumber
      ? `S${String(item.seasonNumber).padStart(2, '0')}E${String(item.episodeNumber).padStart(2, '0')}`
      : 'FILM';

  return (
    <div
      onClick={() => onOpen(item)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(item);
        }
      }}
      className={`group relative rounded-2xl bg-[var(--bg-card)]/90 border border-white/[0.08] hover:border-[var(--accent)]/60 overflow-hidden cursor-pointer transition-transform duration-200 ease-out hover:-translate-y-1 active:scale-[0.985] flex flex-col ${
        variant === 'carousel' ? 'w-full min-w-0 snap-start' : 'w-full min-w-0'
      }`}
    >
      {/* 16:9 Cinematic Still */}
      <div className="relative aspect-video w-full bg-neutral-950 overflow-hidden">
        <img
          src={resolvedImage}
          alt={item.title}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 brightness-95"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/30 pointer-events-none" />
        <div className="poster-specular absolute inset-0 pointer-events-none" aria-hidden="true" />

        {/* Top Row: Minimal Short-Code Badge + Dismiss */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <span className="px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[10px] font-mono font-bold text-white/95 uppercase tracking-wider">
            {episodeTag}
          </span>

          {onDismiss && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss(item.id);
              }}
              aria-label={`Remove ${item.title} from Continue Watching`}
              className="w-7 h-7 rounded-full bg-black/65 hover:bg-rose-600/90 backdrop-blur-md border border-white/15 text-white/90 hover:text-white flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-all active:scale-90"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Bottom-Edge Glowing Progress Track (GPU transform scaleX only) */}
        <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/15 overflow-hidden">
          <div
            className="h-full w-full origin-left bg-[var(--accent)] transition-transform duration-300 ease-out"
            style={{
              transform: `scaleX(${barScale.toFixed(4)})`,
              boxShadow: '0 0 10px var(--accent-glow)',
            }}
          />
        </div>
      </div>

      {/* Footer Info (Geometric Sans) & Unclipped Tactile ✓ Watched Pill */}
      <div className="p-3.5 flex items-center justify-between gap-3 min-w-0">
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] sm:text-sm font-semibold text-white truncate group-hover:text-[var(--accent)] transition-colors tracking-tight">
            {item.title}
          </h3>
          <p className="text-[11px] font-medium tabular-nums text-[#9BA1A6] truncate mt-0.5">
            {isUpNext ? (
              item.mediaType === 'tv' && item.episodeTitle ? (
                item.episodeTitle
              ) : (
                'Up Next'
              )
            ) : (
              <>
                <span>{progressPct}% watched</span>
                <span aria-hidden="true" className="mx-1 text-white/30">•</span>
                <span className="font-mono text-white/80">{item.remainingMinutes}m</span>
                <span> left</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMarkWatched(item, e.currentTarget);
          }}
          title="Mark as Watched"
          className="h-8 px-3 rounded-full bg-[var(--accent)]/12 hover:bg-[var(--accent)] border border-[var(--accent)]/40 hover:border-[var(--accent)] text-[var(--accent)] hover:text-black text-[11px] font-semibold tracking-wide inline-flex items-center gap-1 shrink-0 transition-all active:scale-[0.94] whitespace-nowrap"
        >
          <Check className="w-3.5 h-3.5 stroke-[2.75]" />
          <span>Watched</span>
        </button>
      </div>
    </div>
  );
};

export const ContinueWatchingCard = React.memo(ContinueWatchingCardInner);
