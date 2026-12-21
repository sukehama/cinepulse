import React, { useMemo } from 'react';
import {
  Clock,
  Flame,
  TrendingUp,
  Star,
  Award,
  Film,
  Tv,
  Lock,
  Sparkles,
} from 'lucide-react';
import { WatchHistoryEntry, MediaItem } from '../types';

interface CinemaAnalyticsViewProps {
  history: WatchHistoryEntry[];
  mediaList: MediaItem[];
  locked?: boolean;
  onUnlockClick?: () => void;
  compact?: boolean;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const CinemaAnalyticsView: React.FC<CinemaAnalyticsViewProps> = ({
  history,
  mediaList,
  locked = false,
  onUnlockClick,
  compact = false,
}) => {
  const analytics = useMemo(() => {
    const mediaMap = new Map<string, MediaItem>();
    mediaList.forEach((m) => {
      mediaMap.set(m.id, m);
      if (m.imdbId) mediaMap.set(m.imdbId, m);
      if (m.tmdbId) mediaMap.set(String(m.tmdbId), m);
    });

    const monthlyHours = Array(12).fill(0);
    const genreCounts = new Map<string, number>();
    const decadeCounts = new Map<number, number>();
    const directorCounts = new Map<string, number>();
    const actorCounts = new Map<string, number>();
    const ratingBuckets = new Map<number, number>();
    [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].forEach((s) => ratingBuckets.set(s, 0));

    const dayLogs = new Map<string, number>();
    const currentYear = new Date().getFullYear();
    let totalMinutes = 0;
    let movieCount = 0;
    let epCount = 0;
    let ratingSum = 0;
    let ratingN = 0;

    for (const entry of history) {
      const m = mediaMap.get(entry.mediaId);
      const mins =
        entry.mediaType === 'movie'
          ? m?.runtimeMinutes || 118
          : entry.isSeasonReview
          ? (m?.seasons?.find((s) => s.seasonNumber === entry.seasonNumber)?.episodeCount || 10) *
            (m?.runtimeMinutes && m.runtimeMinutes < 90 ? m.runtimeMinutes : 45)
          : m?.runtimeMinutes && m.runtimeMinutes < 90
          ? m.runtimeMinutes
          : 45;
      totalMinutes += mins;

      if (entry.mediaType === 'movie') movieCount += 1;
      else epCount += 1;

      if (entry.watchedAt && /^\d{4}-\d{2}-\d{2}/.test(entry.watchedAt)) {
        const y = Number(entry.watchedAt.slice(0, 4));
        const mo = Number(entry.watchedAt.slice(5, 7)) - 1;
        if (y === currentYear && mo >= 0 && mo < 12) {
          monthlyHours[mo] += mins / 60;
        }
        const dayKey = entry.watchedAt.slice(0, 10);
        dayLogs.set(dayKey, (dayLogs.get(dayKey) || 0) + 1);
      }

      if (entry.userRating > 0) {
        const norm = entry.userRating > 5 ? Math.round(entry.userRating) / 2 : entry.userRating;
        const snapped = Math.max(0.5, Math.min(5, Math.round(norm * 2) / 2));
        ratingBuckets.set(snapped, (ratingBuckets.get(snapped) || 0) + 1);
        ratingSum += norm;
        ratingN += 1;
      }

      if (m) {
        for (const g of m.genres || []) {
          if (g === 'Cinema' || g === 'Series') continue;
          genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
        }
        if (m.releaseYear && m.releaseYear > 1900) {
          const dec = Math.floor(m.releaseYear / 10) * 10;
          decadeCounts.set(dec, (decadeCounts.get(dec) || 0) + 1);
        }
        if (m.director) {
          m.director
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean)
            .slice(0, 2)
            .forEach((d) => directorCounts.set(d, (directorCounts.get(d) || 0) + 1));
        }
        (m.cast || []).slice(0, 4).forEach((c) => {
          if (c.name) actorCounts.set(c.name, (actorCounts.get(c.name) || 0) + 1);
        });
      }
    }

    const maxMonth = Math.max(1, ...monthlyHours);
    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const maxGenre = Math.max(1, ...topGenres.map((g) => g[1]));

    const decades = Array.from(decadeCounts.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(-7);
    const maxDecade = Math.max(1, ...decades.map((d) => d[1]));

    const topDirectors = Array.from(directorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const topActors = Array.from(actorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    const ratingSeries = Array.from(ratingBuckets.entries()).sort((a, b) => a[0] - b[0]);
    const maxRatingBucket = Math.max(1, ...ratingSeries.map((r) => r[1]));

    const peakDayCount = Math.max(0, ...Array.from(dayLogs.values()));
    const avgPerActiveDay =
      dayLogs.size > 0 ? Math.round((history.length / dayLogs.size) * 10) / 10 : 0;

    return {
      totalHours: Math.round(totalMinutes / 60),
      movieCount,
      epCount,
      avgRating: ratingN > 0 ? Math.round((ratingSum / ratingN) * 10) / 10 : 0,
      monthlyHours,
      maxMonth,
      topGenres,
      maxGenre,
      decades,
      maxDecade,
      topDirectors,
      topActors,
      ratingSeries,
      maxRatingBucket,
      peakDayCount,
      avgPerActiveDay,
      activeDays: dayLogs.size,
      currentYear,
    };
  }, [history, mediaList]);

  const hasData = history.length > 0;

  return (
    <div className="relative">
      <div className={`space-y-4 ${locked ? 'blur-[6px] select-none pointer-events-none opacity-65' : ''}`}>
        {/* Top KPI Strip */}
        <div className={`grid ${compact ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 lg:grid-cols-4'} gap-3`}>
          <div className="p-3.5 rounded-2xl bg-black/50 border border-white/[0.08]">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-[#9BA1A6]">
              <Clock className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Screen Time</span>
            </div>
            <p className="text-xl font-black text-white font-mono tabular-nums mt-1">
              {hasData ? `${analytics.totalHours}h` : '42h'}
            </p>
            <p className="text-[11px] text-[#9BA1A6] mt-0.5">
              {hasData ? `${analytics.movieCount} films · ${analytics.epCount} eps` : 'Sample preview'}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-black/50 border border-white/[0.08]">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-[#9BA1A6]">
              <Flame className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Binge Velocity</span>
            </div>
            <p className="text-xl font-black text-white font-mono tabular-nums mt-1">
              {hasData ? `${analytics.avgPerActiveDay}/day` : '2.4/day'}
            </p>
            <p className="text-[11px] text-[#9BA1A6] mt-0.5">
              Peak: {hasData ? analytics.peakDayCount : 7} titles in 1 day
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-black/50 border border-white/[0.08]">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-[#9BA1A6]">
              <Star className="w-3.5 h-3.5 text-[#FACC15] fill-current" />
              <span>Avg Score</span>
            </div>
            <p className="text-xl font-black text-white font-mono tabular-nums mt-1">
              {hasData && analytics.avgRating > 0 ? analytics.avgRating.toFixed(1) : '4.2'}
              <span className="text-xs text-[#9BA1A6] font-normal"> /5</span>
            </p>
            <p className="text-[11px] text-[#9BA1A6] mt-0.5">Personal rating curve</p>
          </div>

          <div className="p-3.5 rounded-2xl bg-black/50 border border-white/[0.08]">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-[#9BA1A6]">
              <TrendingUp className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Active Days</span>
            </div>
            <p className="text-xl font-black text-white font-mono tabular-nums mt-1">
              {hasData ? analytics.activeDays : 18}
            </p>
            <p className="text-[11px] text-[#9BA1A6] mt-0.5">Logged sessions</p>
          </div>
        </div>

        {/* Monthly Watch-Time Trends */}
        <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.08] space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-white">
              Monthly Watch-Time ({analytics.currentYear})
            </h4>
            <span className="text-[10px] font-mono text-[#FACC15]">Hours logged</span>
          </div>
          <div className="grid grid-cols-12 gap-1.5 h-28 items-end pt-2">
            {analytics.monthlyHours.map((hrs, idx) => {
              const displayHrs = hasData ? hrs : [3, 5, 4, 7, 6, 9, 8, 5, 6, 7, 8, 10][idx];
              const maxVal = hasData ? analytics.maxMonth : 10;
              const pct = Math.max(8, Math.round((displayHrs / maxVal) * 100));
              return (
                <div key={MONTH_LABELS[idx]} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div
                    className="w-full rounded-t-md bg-gradient-to-t from-[#FACC15]/40 to-[#FACC15] transition-all duration-300"
                    style={{ height: `${pct}%` }}
                    title={`${MONTH_LABELS[idx]}: ${displayHrs.toFixed(1)}h`}
                  />
                  <span className="text-[9px] font-mono text-[#9BA1A6]">
                    {MONTH_LABELS[idx][0]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Genre Breakdown + Rating Distribution Curve */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.08] space-y-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-[#FACC15]" />
              <span>Genre Radar</span>
            </h4>
            <div className="space-y-2">
              {(hasData && analytics.topGenres.length > 0
                ? analytics.topGenres
                : ([
                    ['Sci-Fi', 12],
                    ['Drama', 9],
                    ['Thriller', 8],
                    ['Crime', 6],
                    ['Mystery', 5],
                  ] as [string, number][])
              ).map(([genre, count]) => {
                const maxG = hasData && analytics.topGenres.length > 0 ? analytics.maxGenre : 12;
                const pct = Math.max(10, Math.round((count / maxG) * 100));
                return (
                  <div key={genre} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-200 font-medium">{genre}</span>
                      <span className="font-mono text-[#9BA1A6] tabular-nums">{count}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-[#FACC15]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.08] space-y-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5 text-[#FACC15] fill-current" />
              <span>Rating Curve</span>
            </h4>
            <div className="grid grid-cols-10 gap-1 h-24 items-end pt-2">
              {analytics.ratingSeries.map(([stars, count], idx) => {
                const fallbackVals = [0, 1, 1, 2, 3, 5, 7, 10, 8, 6];
                const val = hasData && analytics.avgRating > 0 ? count : fallbackVals[idx];
                const maxR =
                  hasData && analytics.avgRating > 0 ? analytics.maxRatingBucket : 10;
                const pct = Math.max(6, Math.round((val / maxR) * 100));
                return (
                  <div key={stars} className="flex flex-col items-center gap-1 h-full justify-end">
                    <div
                      className="w-full rounded-t bg-[#FACC15]/85 hover:bg-[#FACC15] transition-colors"
                      style={{ height: `${pct}%` }}
                      title={`${stars}★: ${val} titles`}
                    />
                    <span className="text-[8px] font-mono text-[#9BA1A6] tabular-nums">
                      {stars % 1 === 0 ? stars : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Decades + Loyalty Rankings */}
        {!compact && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.08] space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>Director &amp; Actor Loyalty</span>
              </h4>
              <div className="space-y-2 text-xs">
                {analytics.topDirectors.length > 0 || analytics.topActors.length > 0 ? (
                  <>
                    {analytics.topDirectors.slice(0, 3).map(([name, c]) => (
                      <div key={`d_${name}`} className="flex items-center justify-between py-1 border-b border-white/[0.05]">
                        <span className="text-zinc-200 truncate">
                          {name} <span className="text-[10px] text-[#9BA1A6]">· Director</span>
                        </span>
                        <span className="font-mono text-[#FACC15] font-bold tabular-nums">{c}x</span>
                      </div>
                    ))}
                    {analytics.topActors.slice(0, 3).map(([name, c]) => (
                      <div key={`a_${name}`} className="flex items-center justify-between py-1 border-b border-white/[0.05] last:border-0">
                        <span className="text-zinc-200 truncate">
                          {name} <span className="text-[10px] text-[#9BA1A6]">· Cast</span>
                        </span>
                        <span className="font-mono text-[#9BA1A6] tabular-nums">{c}x</span>
                      </div>
                    ))}
                  </>
                ) : (
                  <p className="text-[11px] text-[#9BA1A6]">
                    Log more films &amp; series to unlock your director and actor loyalty rankings.
                  </p>
                )}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-black/50 border border-white/[0.08] space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                <Tv className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>Decade Breakdown</span>
              </h4>
              <div className="grid grid-cols-6 gap-1.5 h-24 items-end pt-2">
                {(hasData && analytics.decades.length > 0
                  ? analytics.decades.slice(-6)
                  : ([
                      [1970, 2],
                      [1980, 4],
                      [1990, 6],
                      [2000, 9],
                      [2010, 12],
                      [2020, 15],
                    ] as [number, number][])
                ).map(([dec, count]) => {
                  const maxD = hasData && analytics.decades.length > 0 ? analytics.maxDecade : 15;
                  const pct = Math.max(12, Math.round((count / maxD) * 100));
                  return (
                    <div key={dec} className="flex flex-col items-center gap-1 h-full justify-end">
                      <div
                        className="w-full rounded-t bg-gradient-to-t from-white/15 to-[#FACC15]/85"
                        style={{ height: `${pct}%` }}
                      />
                      <span className="text-[9px] font-mono text-[#9BA1A6]">{dec}s</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Lock overlay for Free tier preview */}
      {locked && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center rounded-2xl bg-black/35">
          <div className="w-11 h-11 rounded-2xl bg-[#FACC15]/20 border border-[#FACC15]/45 flex items-center justify-center text-[#FACC15] mb-3">
            <Lock className="w-5 h-5" />
          </div>
          <h4 className="text-sm font-black text-white uppercase tracking-tight">
            Deep Cinema Analytics
          </h4>
          <p className="text-xs text-zinc-300 mt-1 max-w-xs">
            Unlock monthly watch-time trends, genre radar, loyalty rankings, rating curves, and binge velocity with Pulse+.
          </p>
          {onUnlockClick && (
            <button
              type="button"
              onClick={onUnlockClick}
              className="mt-4 px-5 py-2 rounded-full bg-gradient-to-r from-[#FACC15] to-amber-400 text-black font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 shadow-lg active:scale-95 transition-transform"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Upgrade to Pulse+</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
