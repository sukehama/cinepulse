import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import {
  Star,
  Repeat,
  ArrowUpDown,
  Plus,
  Film,
  Eye,
  MoreHorizontal,
  Pencil,
  Trash2,
  Search as SearchIcon,
  X,
  Tv,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaItem, WatchHistoryEntry } from '../types';

type DiaryFilter = 'all' | 'films' | 'episodes' | 'rewatches';
type DiarySort = 'date-desc' | 'date-asc' | 'rating-desc' | 'year-desc';

const DIARY_PAGE_SIZE = 40;

const MONTH_NAMES = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function parseDateParts(iso: string) {
  const match = (iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    return {
      monthKey: 'RECENT',
      monthLabel: 'RECENT LOGS',
      day: '—',
      weekday: '',
      timestamp: 0,
    };
  }
  const year = Number(match[1]);
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  const day = match[3];
  const dateObj = new Date(year, monthIdx, Number(day));
  return {
    monthKey: `${year}-${match[2]}`,
    monthLabel: `${MONTH_NAMES[monthIdx]} ${year}`,
    day,
    weekday: WEEKDAYS[dateObj.getDay()] || '',
    timestamp: dateObj.getTime(),
  };
}

function getRatingPillStyle(normalizedRating: number) {
  if (normalizedRating >= 4.5) {
    return 'bg-[var(--accent)]/18 border-[var(--accent)]/50 text-[var(--accent)]';
  }
  if (normalizedRating >= 4.0) {
    return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
  }
  if (normalizedRating >= 3.0) {
    return 'bg-sky-500/15 border-sky-500/40 text-sky-300';
  }
  if (normalizedRating >= 2.0) {
    return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
  }
  return 'bg-rose-500/15 border-rose-500/40 text-rose-300';
}

function formatShowTitleAndEpisode(entry: WatchHistoryEntry) {
  const cleanTitle = entry.mediaTitle.replace(/\s*\(S\d+:E\d+.*?\)|\s*\(Season \d+\)$/, '');
  if (entry.mediaType !== 'tv') {
    return { cleanTitle, episodeCode: null, episodeTitle: null };
  }

  if (entry.seasonNumber && entry.episodeNumber) {
    const code = `S${String(entry.seasonNumber).padStart(2, '0')}E${String(
      entry.episodeNumber
    ).padStart(2, '0')}`;
    return {
      cleanTitle,
      episodeCode: code,
      episodeTitle: entry.episodeTitle || null,
    };
  }

  if (entry.seasonNumber && entry.isSeasonReview) {
    return {
      cleanTitle,
      episodeCode: `S${String(entry.seasonNumber).padStart(2, '0')}`,
      episodeTitle: `Season ${entry.seasonNumber} Review`,
    };
  }

  return { cleanTitle, episodeCode: null, episodeTitle: null };
}

interface DiaryRowProps {
  entry: WatchHistoryEntry;
  posterUrl: string;
  isMenuOpen: boolean;
  isReviewExpanded: boolean;
  isSpoilerHidden: boolean;
  onOpenMedia: (entry: WatchHistoryEntry) => void;
  onToggleMenu: (entryId: string) => void;
  onToggleReview: (entryId: string) => void;
  onRevealSpoiler: (entryId: string) => void;
  onEdit: (entry: WatchHistoryEntry) => void;
  onDelete: (entryId: string) => void;
}

const DiaryRowInner: React.FC<DiaryRowProps> = ({
  entry,
  posterUrl,
  isMenuOpen,
  isReviewExpanded,
  isSpoilerHidden,
  onOpenMedia,
  onToggleMenu,
  onToggleReview,
  onRevealSpoiler,
  onEdit,
  onDelete,
}) => {
  const { day, weekday } = parseDateParts(entry.watchedAt);
  const { cleanTitle, episodeCode, episodeTitle } = formatShowTitleAndEpisode(entry);
  const normalizedRating =
    entry.userRating > 0 ? (entry.userRating > 5 ? entry.userRating / 2 : entry.userRating) : 0;
  const isHighRated = normalizedRating >= 4.5;

  return (
    <div className="relative group hover:bg-white/[0.03] transition-colors">
      <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 px-3 sm:px-4 py-3">
        {/* Prominent Day Square */}
        <div
          className={`w-11 h-11 shrink-0 rounded-xl border flex flex-col items-center justify-center leading-none ${
            isHighRated
              ? 'bg-[var(--accent)]/12 border-[var(--accent)]/35 text-[var(--accent)]'
              : 'bg-white/[0.04] border-white/[0.09] text-white'
          }`}
        >
          {weekday && (
            <span className="text-[9px] font-bold tracking-wider opacity-70 mb-0.5">
              {weekday}
            </span>
          )}
          <span className="font-mono font-black text-sm tabular-nums">{day}</span>
        </div>

        {/* Crisp 2:3 Mini-Poster + Details */}
        <div
          onClick={() => onOpenMedia(entry)}
          className="flex items-start sm:items-center gap-3 min-w-0 flex-1 cursor-pointer"
        >
          <img
            src={posterUrl}
            alt={cleanTitle}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={(e) => {
              const target = e.target as HTMLImageElement;
              if (entry.mediaId && !target.src.includes('metahub.space')) {
                target.src = `https://images.metahub.space/poster/medium/${entry.mediaId}/img`;
              }
            }}
            className="w-10 sm:w-11 aspect-[2/3] rounded-lg object-cover bg-neutral-900 border border-white/[0.12] shrink-0 shadow-md group-hover:border-[var(--accent)]/50 transition-colors"
          />

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h4 className="text-sm font-bold text-white truncate max-w-full group-hover:text-[var(--accent)] transition-colors">
                {cleanTitle}
              </h4>
              <span className="text-[11px] text-[#9BA1A6] font-mono tabular-nums shrink-0">
                {entry.releaseYear}
              </span>
              {episodeCode && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.07] border border-white/[0.1] text-[10px] font-mono font-bold text-[var(--accent)] shrink-0">
                  <Tv className="w-2.5 h-2.5" />
                  <span>{episodeCode}</span>
                </span>
              )}
              {entry.isRewatch && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/12 border border-sky-500/30 text-[10px] font-bold text-sky-300 shrink-0">
                  <Repeat className="w-2.5 h-2.5" />
                  <span>Rewatch</span>
                </span>
              )}
            </div>

            {episodeTitle && (
              <p className="text-[11px] text-zinc-300/80 font-medium truncate">{episodeTitle}</p>
            )}

            {/* Inline Review Snippet Preview */}
            {entry.review && (
              <div className="pt-0.5">
                {isSpoilerHidden ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRevealSpoiler(entry.id);
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-300 bg-rose-950/35 border border-rose-500/25 rounded-full px-2.5 py-0.5 hover:bg-rose-950/55 transition-colors"
                  >
                    <Eye className="w-2.5 h-2.5" />
                    <span>Spoiler note · Click to reveal</span>
                  </button>
                ) : (
                  <p
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleReview(entry.id);
                    }}
                    className={`text-xs text-[#9BA1A6] italic leading-relaxed pl-2.5 border-l-2 border-[var(--accent)]/40 cursor-pointer hover:text-zinc-200 transition-colors ${
                      isReviewExpanded ? '' : 'line-clamp-1'
                    }`}
                  >
                    &ldquo;{entry.review}&rdquo;
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Side: Color-Coded Rating Pill & Overflow Menu */}
        <div className="flex items-center gap-2 shrink-0 self-start sm:self-center pt-0.5 sm:pt-0">
          {normalizedRating > 0 && (
            <span
              className={`inline-flex items-center gap-1 border px-2.5 py-1 rounded-full font-mono text-[11px] font-black tabular-nums ${getRatingPillStyle(
                normalizedRating
              )}`}
            >
              <Star className="w-3 h-3 fill-current" />
              <span>{normalizedRating.toFixed(1)}</span>
            </span>
          )}

          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleMenu(entry.id);
              }}
              aria-label="Entry options"
              className="w-7 h-7 flex items-center justify-center text-[#9BA1A6] hover:text-white hover:bg-white/[0.08] rounded-md transition-colors active:scale-95"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {isMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-full mt-1 w-32 bg-[var(--bg-elevated)]/96 backdrop-blur-xl border border-white/[0.12] rounded-xl shadow-2xl z-30 py-1 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => onEdit(entry)}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-white hover:bg-white/[0.08] flex items-center gap-2 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(entry.id)}
                  className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-400 hover:bg-rose-950/40 flex items-center gap-2 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const DiaryRow = React.memo(DiaryRowInner);

export const DiaryView: React.FC = () => {
  const {
    watchHistory,
    deleteWatchEntry,
    openLogModal,
    getMediaById,
    fetchAndOpenMediaById,
    resolvePosterUrl,
  } = useApp();

  const [mediaFilter, setMediaFilter] = useState<DiaryFilter>('all');
  const [sortBy, setSortBy] = useState<DiarySort>('date-desc');
  const [searchQuery, setSearchQuery] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [expandedReviewIds, setExpandedReviewIds] = useState<Record<string, boolean>>({});
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState<number>(DIARY_PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCount(DIARY_PAGE_SIZE);
  }, [mediaFilter, sortBy, searchQuery]);

  useEffect(() => {
    if (!openMenuId) return;
    const closeMenu = () => setOpenMenuId(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, [openMenuId]);

  const datedHistory = useMemo(
    () => watchHistory.filter((entry) => !entry.undated),
    [watchHistory]
  );

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return datedHistory.filter((entry) => {
      if (mediaFilter === 'films' && entry.mediaType !== 'movie') return false;
      if (mediaFilter === 'episodes' && entry.mediaType !== 'tv') return false;
      if (mediaFilter === 'rewatches' && !entry.isRewatch) return false;
      if (q) {
        const hay = `${entry.mediaTitle} ${entry.episodeTitle || ''} ${entry.review || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [datedHistory, mediaFilter, searchQuery]);

  const sortedHistory = useMemo(() => {
    return [...filteredHistory].sort((a, b) => {
      if (sortBy === 'date-desc') {
        return parseDateParts(b.watchedAt).timestamp - parseDateParts(a.watchedAt).timestamp;
      }
      if (sortBy === 'date-asc') {
        return parseDateParts(a.watchedAt).timestamp - parseDateParts(b.watchedAt).timestamp;
      }
      if (sortBy === 'rating-desc') {
        return (b.userRating || 0) - (a.userRating || 0);
      }
      if (sortBy === 'year-desc') {
        return (b.releaseYear || 0) - (a.releaseYear || 0);
      }
      return 0;
    });
  }, [filteredHistory, sortBy]);

  const visibleEntries = useMemo(
    () => sortedHistory.slice(0, visibleCount),
    [sortedHistory, visibleCount]
  );

  const hasMore = visibleCount < sortedHistory.length;

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(sortedHistory.length, prev + DIARY_PAGE_SIZE));
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, sortedHistory.length]);

  const groupedSections = useMemo(() => {
    const computeAvg = (entries: WatchHistoryEntry[]) => {
      const rated = entries
        .map((e) => (e.userRating > 5 ? e.userRating / 2 : e.userRating))
        .filter((v) => v > 0);
      if (rated.length === 0) return null;
      return rated.reduce((s, v) => s + v, 0) / rated.length;
    };

    if (sortBy === 'rating-desc') {
      return [
        {
          key: 'rating-sorted',
          label: 'HIGHEST RATED LOGS',
          entries: visibleEntries,
          avg: computeAvg(visibleEntries),
        },
      ];
    }
    if (sortBy === 'year-desc') {
      return [
        {
          key: 'year-sorted',
          label: 'BY RELEASE YEAR',
          entries: visibleEntries,
          avg: computeAvg(visibleEntries),
        },
      ];
    }

    const groups: Array<{
      key: string;
      label: string;
      entries: WatchHistoryEntry[];
      avg: number | null;
    }> = [];
    const indexMap = new Map<string, number>();

    visibleEntries.forEach((entry) => {
      const { monthKey, monthLabel } = parseDateParts(entry.watchedAt);
      const existingIdx = indexMap.get(monthKey);
      if (existingIdx !== undefined) {
        groups[existingIdx].entries.push(entry);
      } else {
        indexMap.set(monthKey, groups.length);
        groups.push({ key: monthKey, label: monthLabel, entries: [entry], avg: null });
      }
    });

    groups.forEach((g) => {
      g.avg = computeAvg(g.entries);
    });

    return groups;
  }, [visibleEntries, sortBy]);

  const handleOpenMedia = useCallback(
    (entry: WatchHistoryEntry) => {
      fetchAndOpenMediaById(entry.mediaId, entry.mediaType);
    },
    [fetchAndOpenMediaById]
  );

  const handleToggleMenu = useCallback((entryId: string) => {
    setOpenMenuId((curr) => (curr === entryId ? null : entryId));
  }, []);

  const handleToggleReview = useCallback((entryId: string) => {
    setExpandedReviewIds((prev) => ({
      ...prev,
      [entryId]: !prev[entryId],
    }));
  }, []);

  const handleRevealSpoiler = useCallback((entryId: string) => {
    setRevealedSpoilers((prev) => ({ ...prev, [entryId]: true }));
  }, []);

  const handleDeleteEntry = useCallback(
    (entryId: string) => {
      setOpenMenuId(null);
      deleteWatchEntry(entryId);
    },
    [deleteWatchEntry]
  );

  const handleEditEntry = useCallback(
    (entry: WatchHistoryEntry) => {
      setOpenMenuId(null);
      const existing = getMediaById(entry.mediaId);
      const fallbackMedia: MediaItem = existing || {
        id: entry.mediaId,
        tmdbId: 0,
        title: entry.mediaTitle.replace(/\s*\(S\d+:E\d+.*?\)|\s*\(Season \d+\)$/, ''),
        mediaType: entry.mediaType,
        releaseYear: entry.releaseYear || 2024,
        runtimeMinutes: entry.mediaType === 'tv' ? 45 : 120,
        genres: ['Cinema'],
        director: '',
        overview: '',
        posterUrl: entry.posterUrl,
        backdropUrl: entry.posterUrl,
        rating: entry.userRating || 0,
        voteCount: 0,
        trailerYoutubeId: '',
        streamingPlatforms: [],
        cast: [],
      };
      openLogModal(fallbackMedia, {
        seasonNumber: entry.seasonNumber,
        episodeNumber: entry.episodeNumber,
        isSeasonReview: entry.isSeasonReview,
        editEntry: entry,
      });
    },
    [getMediaById, openLogModal]
  );

  return (
    <div className="space-y-6">
      {/* Header & Quick Log Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-white tracking-tight uppercase">Diary</h2>
          <p className="text-xs text-[#9BA1A6] mt-0.5 tabular-nums">
            Chronological log of dated films &amp; episodes ({datedHistory.length}{' '}
            {datedHistory.length === 1 ? 'entry' : 'entries'})
          </p>
        </div>

        <button
          onClick={() => openLogModal()}
          className="h-10 px-5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-[0.97] shadow-lg self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Log Watched</span>
        </button>
      </div>

      {/* Search + Filter Pills + Sort Controls */}
      <div className="space-y-3 p-3 rounded-2xl bg-[var(--bg-card)]/90 border border-white/[0.08] backdrop-blur-md">
        <div className="relative">
          <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA1A6]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Quick search your diary by title, episode, or review note..."
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-black/60 border border-white/[0.1] text-sm text-white placeholder:text-[#9BA1A6] focus:outline-none focus:border-[var(--accent)] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear diary search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9BA1A6] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-0.5 p-1 rounded-full bg-white/[0.04] border border-white/[0.06] overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'films', label: 'Films' },
                { id: 'episodes', label: 'Episodes' },
                { id: 'rewatches', label: 'Rewatches' },
              ] as const
            ).map((f) => {
              const isActive = mediaFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMediaFilter(f.id)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 active:scale-[0.97] ${
                    isActive ? 'text-black' : 'text-[#9BA1A6] hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="diary-filter-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-[var(--accent)] -z-10"
                    />
                  )}
                  <span>{f.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-[#9BA1A6] px-1">
            <ArrowUpDown className="w-3.5 h-3.5 text-white/40" />
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as DiarySort)}
              className="bg-black/70 border border-white/[0.12] rounded-full text-white px-3 py-1.5 text-xs focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="date-desc">Date Watched (Newest)</option>
              <option value="date-asc">Date Watched (Oldest)</option>
              <option value="rating-desc">Highest Rated</option>
              <option value="year-desc">Release Year</option>
            </select>
          </div>
        </div>
      </div>

      {/* Grouped Month & Year Rows */}
      {groupedSections.length > 0 ? (
        <div className="space-y-6">
          {groupedSections.map((group) => (
            <section key={group.key} className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-white/[0.1] pb-2 px-1">
                <h3 className="text-xs font-black text-[var(--accent)] tracking-[0.18em] uppercase font-mono">
                  {group.label}
                </h3>
                <div className="flex items-center gap-2.5 text-[11px] font-mono text-[#9BA1A6] tabular-nums">
                  {group.avg !== null && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-white/85">
                      <Star className="w-2.5 h-2.5 text-[var(--accent)] fill-current" />
                      <span>avg {group.avg.toFixed(1)}</span>
                    </span>
                  )}
                  <span>
                    {group.entries.length} {group.entries.length === 1 ? 'log' : 'logs'}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-white/[0.06] rounded-2xl overflow-hidden bg-[var(--bg-card)]/90 border border-white/[0.08]">
                {group.entries.map((entry) => (
                  <DiaryRow
                    key={entry.id}
                    entry={entry}
                    posterUrl={resolvePosterUrl(entry.mediaId, entry.posterUrl)}
                    isMenuOpen={openMenuId === entry.id}
                    isReviewExpanded={Boolean(expandedReviewIds[entry.id])}
                    isSpoilerHidden={Boolean(entry.hasSpoilers) && !revealedSpoilers[entry.id]}
                    onOpenMedia={handleOpenMedia}
                    onToggleMenu={handleToggleMenu}
                    onToggleReview={handleToggleReview}
                    onRevealSpoiler={handleRevealSpoiler}
                    onEdit={handleEditEntry}
                    onDelete={handleDeleteEntry}
                  />
                ))}
              </div>
            </section>
          ))}

          {hasMore && (
            <div ref={sentinelRef} className="pt-2 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((prev) => Math.min(sortedHistory.length, prev + DIARY_PAGE_SIZE))
                }
                className="h-10 px-6 rounded-full bg-white/[0.06] hover:bg-[var(--accent)] hover:text-black border border-white/[0.12] text-white text-xs font-bold tracking-wide transition-all active:scale-[0.97] tabular-nums"
              >
                Load More ({sortedHistory.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="p-12 rounded-2xl bg-[var(--bg-card)]/90 border border-white/[0.08] text-center">
          <Film className="w-10 h-10 text-[#9BA1A6] mx-auto mb-2 opacity-50" />
          <h3 className="text-base font-bold text-white uppercase tracking-tight">
            {searchQuery.trim()
              ? `No entries matching "${searchQuery.trim()}"`
              : mediaFilter === 'all'
              ? 'Your diary is empty'
              : `No ${mediaFilter} logged yet`}
          </h3>
          <p className="text-xs text-[#9BA1A6] mt-1 max-w-sm mx-auto">
            {searchQuery.trim()
              ? 'Try another title or clear your diary search filter.'
              : 'Log the films and episodes you watch, or import your history via Settings.'}
          </p>
        </div>
      )}
    </div>
  );
};
