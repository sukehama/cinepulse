import React from 'react';
import { Star } from 'lucide-react';
import { isUnreleased, formatReleaseStatus } from '../lib/mediaStatus';

export { isUnreleased, formatReleaseStatus };

interface RatingBadgeProps {
  score: number;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

/** External IMDb / Rotten Tomatoes badges are intentionally suppressed — Pulse shows local user ratings only. */
export const ImdbBadge: React.FC<RatingBadgeProps> = () => null;
export const RottenTomatoesBadge: React.FC<RatingBadgeProps> = () => null;

export const UserScoreBadge: React.FC<RatingBadgeProps> = ({
  score,
  size = 'sm',
  className = '',
}) => {
  if (!score || score <= 0) return null;
  const heightCls =
    size === 'xs' ? 'h-4 text-[10px]' : size === 'md' ? 'h-6 text-xs' : 'h-5 text-[11px]';
  const iconDim = size === 'xs' ? 'w-3 h-3' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono font-bold tabular-nums text-[#FACC15] shrink-0 ${heightCls} ${className}`}
      title={`Pulse Rating: ${score.toFixed(1)} / 5.0`}
    >
      <Star className={`${iconDim} fill-[#FACC15] text-[#FACC15] shrink-0`} />
      <span className="text-white font-bold">{score.toFixed(1)}</span>
      <span className="text-zinc-400 font-normal text-[10px]">/5</span>
    </span>
  );
};

interface RatingStripProps {
  media: {
    releaseDate?: string;
    releaseYear?: number;
    voteCount?: number;
    status?: string;
    imdbRating?: number;
    rating?: number;
    rottenTomatoes?: number;
    userScore?: number;
  };
  size?: 'xs' | 'sm' | 'md';
  singleRow?: boolean;
  showEmptyLabel?: boolean;
  className?: string;
}

export const RatingStrip: React.FC<RatingStripProps> = ({
  media,
  size = 'sm',
  singleRow = false,
  showEmptyLabel = false,
  className = '',
}) => {
  if (isUnreleased(media)) {
    const label = formatReleaseStatus(media);
    const badgeSizeCls =
      size === 'xs'
        ? 'px-2 py-0.5 text-[9px]'
        : size === 'md'
        ? 'px-3 py-1 text-xs'
        : 'px-2.5 py-0.5 text-[10px]';
    return (
      <span
        className={`inline-flex items-center font-mono font-bold uppercase tracking-wider bg-white/[0.08] border border-white/[0.15] text-[#9BA1A6] rounded-full whitespace-nowrap ${badgeSizeCls} ${className}`}
      >
        {label}
      </span>
    );
  }

  const user = media.userScore;

  if (!user || user <= 0) {
    if (!showEmptyLabel) return null;
    const textCls = size === 'xs' ? 'text-[10px]' : size === 'md' ? 'text-xs' : 'text-[11px]';
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium text-[#9BA1A6] whitespace-nowrap ${textCls} ${className}`}
      >
        <Star className="w-3 h-3 text-white/25 shrink-0" />
        <span>No ratings yet</span>
      </span>
    );
  }

  return (
    <div
      className={`inline-flex items-center tabular-nums ${
        singleRow
          ? 'gap-1 flex-nowrap whitespace-nowrap overflow-x-auto no-scrollbar max-w-full'
          : 'gap-2 flex-wrap'
      } ${className}`}
    >
      <UserScoreBadge score={user} size={size} />
    </div>
  );
};
