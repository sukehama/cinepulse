import React from 'react';
import { Star } from 'lucide-react';
import { isUnreleased, formatReleaseStatus } from '../lib/mediaStatus';

export { isUnreleased, formatReleaseStatus };

interface RatingBadgeProps {
  score: number;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const ImdbBadge: React.FC<RatingBadgeProps> = ({
  score,
  size = 'sm',
  className = '',
}) => {
  if (!score || score <= 0) return null;
  const heightCls =
    size === 'xs' ? 'h-4 text-[10px]' : size === 'md' ? 'h-6 text-xs' : 'h-5 text-[11px]';
  const markCls =
    size === 'xs'
      ? 'h-3.5 px-1 text-[8px]'
      : size === 'md'
      ? 'h-5 px-1.5 text-[10px]'
      : 'h-4 px-1 text-[9px]';

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono font-bold tabular-nums text-[#F5C518] shrink-0 ${heightCls} ${className}`}
      title={`IMDb Rating: ${score.toFixed(1)}/10`}
    >
      <svg
        viewBox="0 0 42 20"
        className={`${markCls} w-auto shrink-0 rounded-[3px] shadow-sm`}
        aria-hidden="true"
      >
        <rect x="0" y="0" width="42" height="20" rx="3" fill="#F5C518" />
        <text
          x="21"
          y="14"
          textAnchor="middle"
          fill="#000000"
          fontSize="11.5"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
          letterSpacing="-0.4"
        >
          IMDb
        </text>
      </svg>
      <span className="text-white font-bold">{score.toFixed(1)}</span>
    </span>
  );
};

export const RottenTomatoesBadge: React.FC<RatingBadgeProps> = ({
  score,
  size = 'sm',
  className = '',
}) => {
  if (!score || score <= 0) return null;
  const isFresh = score >= 60;
  const iconDim =
    size === 'xs' ? 'w-3.5 h-3.5' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const textCls =
    size === 'xs' ? 'text-[10px]' : size === 'md' ? 'text-xs' : 'text-[11px]';

  return (
    <span
      className={`inline-flex items-center gap-1 font-mono font-bold tabular-nums shrink-0 ${
        isFresh ? 'text-white' : 'text-emerald-300'
      } ${textCls} ${className}`}
      title={`Rotten Tomatoes Tomatometer: ${score}%`}
    >
      {isFresh ? (
        <svg viewBox="0 0 24 24" className={`${iconDim} shrink-0`} aria-hidden="true">
          <path
            d="M12 6.5c-4.97 0-9 3.45-9 7.85C3 19.05 6.95 22 12 22s9-2.95 9-7.65c0-4.4-4.03-7.85-9-7.85z"
            fill="#FA320A"
          />
          <ellipse
            cx="9"
            cy="11.5"
            rx="2.1"
            ry="1.15"
            transform="rotate(-24 9 11.5)"
            fill="#FF8A75"
            opacity="0.65"
          />
          <path
            d="M12 7c-.3-1.8-.9-3.3-2-4.3 1.4.2 2.4.9 2.9 2.1.7-1.1 1.7-1.8 3.1-2-1 1-1.6 2.4-1.9 4.2 1.2-.7 2.5-.9 3.8-.5-1.4.9-2.7 1.3-4.1 1.3-.6 1.1-1.2 1.6-1.8 1.6s-1.2-.5-1.8-1.6c-1.4 0-2.7-.4-4.1-1.3 1.3-.4 2.6-.2 3.9.5z"
            fill="#16A34A"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" className={`${iconDim} shrink-0`} aria-hidden="true">
          <path
            d="M12 3l2.2 3.1L18 4.8l-.6 3.7 3.6 1.4-2.4 2.9 2.1 3.2-3.7.5-.7 3.7-3.4-1.7-2.8 2.6-1.5-3.5-3.7-.3 1.3-3.5-2.9-2.3 3.4-1.8L5.4 5.8l3.7 1.1L12 3z"
            fill="#65A30D"
          />
        </svg>
      )}
      <span>{score}%</span>
    </span>
  );
};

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
      className={`inline-flex items-center gap-1 font-mono font-bold tabular-nums text-[#F5C518] shrink-0 ${heightCls} ${className}`}
      title={`User Score Average: ${score.toFixed(1)} / 5.0`}
    >
      <Star className={`${iconDim} fill-[#F5C518] text-[#F5C518] shrink-0`} />
      <span className="text-white font-bold">{score.toFixed(1)}</span>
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
  className?: string;
}

export const RatingStrip: React.FC<RatingStripProps> = ({
  media,
  size = 'sm',
  singleRow = false,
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

  const imdb = media.imdbRating || media.rating;
  const rt = media.rottenTomatoes;
  const user = media.userScore;

  if ((!imdb || imdb <= 0) && (!rt || rt <= 0) && (!user || user <= 0)) {
    return null;
  }

  const items: React.ReactNode[] = [];
  if (imdb && imdb > 0) {
    items.push(<ImdbBadge key="imdb" score={imdb} size={size} />);
  }
  if (rt && rt > 0) {
    items.push(<RottenTomatoesBadge key="rt" score={rt} size={size} />);
  }
  if (user && user > 0) {
    items.push(<UserScoreBadge key="user" score={user} size={size} />);
  }

  return (
    <div
      className={`inline-flex items-center tabular-nums ${
        singleRow
          ? 'gap-1 flex-nowrap whitespace-nowrap overflow-x-auto no-scrollbar max-w-full'
          : 'gap-2.5 flex-wrap'
      } ${className}`}
    >
      {items.map((node, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 && (
            <span aria-hidden="true" className="text-white/25 shrink-0">
              ·
            </span>
          )}
          {node}
        </React.Fragment>
      ))}
    </div>
  );
};
