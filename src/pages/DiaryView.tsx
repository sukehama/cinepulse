import React, { useState, useMemo, useEffect } from 'react';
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
  MessageSquare,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaItem, WatchHistoryEntry } from '../types';

type DiaryFilter = 'all' | 'films' | 'episodes' | 'rewatches';
type DiarySort = 'date-desc' | 'date-asc' | 'rating-desc' | 'year-desc';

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

function parseDateParts(iso: string) {
  const match = (iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    return {
      monthKey: 'RECENT',
      monthLabel: 'RECENT LOGS',
      day: '—',
      timestamp: 0,
    };
  }
  const year = Number(match[1]);
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  const day = match[3];
  return {
    monthKey: `${year}-${match[2]}`,
    monthLabel: `${MONTH_NAMES[monthIdx]} ${year}`,
    day,
    timestamp: new Date(year, monthIdx, Number(day)).getTime(),
  };
}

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
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [expandedReviewIds, setExpandedReviewIds] = useState<Record<string, boolean>>({});
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!openMenuId) return;
    const closeMenu = () => setOpenMenuId(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, [openMenuId]);

  // Exclude undated ("Unknown Date") logs from chronological Diary
  const datedHistory = useMemo(
    () => watchHistory.filter((entry) => !entry.undated),
    [watchHistory]
  );

  const filteredHistory = useMemo(() => {
    return datedHistory.filter((entry) => {
      if (mediaFilter === 'films') return entry.mediaType === 'movie';
      if (mediaFilter === 'episodes') return entry.mediaType === 'tv';
      if (mediaFilter === 'rewatches') return Boolean(entry.isRewatch);
      return true;
    });
  }, [datedHistory, mediaFilter]);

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

  const groupedSections = useMemo(() => {
    if (sortBy === 'rating-desc') {
      return [
        {
          key: 'rating-sorted',
          label: 'HIGHEST RATED LOGS',
          entries: sortedHistory,
        },
      ];
    }
    if (sortBy === 'year-desc') {
      return [
        {
          key: 'year-sorted',
          label: 'BY RELEASE YEAR',
          entries: sortedHistory,
        },
      ];
    }

    const groups: Array<{ key: string; label: string; entries: WatchHistoryEntry[] }> = [];
    const indexMap = new Map<string, number>();

    sortedHistory.forEach((entry) => {
      const { monthKey, monthLabel } = parseDateParts(entry.watchedAt);
      const existingIdx = indexMap.get(monthKey);
      if (existingIdx !== undefined) {
        groups[existingIdx].entries.push(entry);
      } else {
        indexMap.set(monthKey, groups.length);
        groups.push({ key: monthKey, label: monthLabel, entries: [entry] });
      }
    });

    return groups;
  }, [sortedHistory, sortBy]);

  const formatShowTitleAndEpisode = (entry: WatchHistoryEntry) => {
    const cleanTitle = entry.mediaTitle.replace(/\s*\(S\d+:E\d+.*?\)|\s*\(Season \d+\)$/, '');
    if (entry.mediaType !== 'tv') {
      return { cleanTitle, episodeLine: null };
    }

    if (entry.seasonNumber && entry.episodeNumber) {
      const code = `S${String(entry.seasonNumber).padStart(2, '0')}E${String(
        entry.episodeNumber
      ).padStart(2, '0')}`;
      return {
        cleanTitle,
        episodeLine: entry.episodeTitle ? `${code} • ${entry.episodeTitle}` : code,
      };
    }

    if (entry.seasonNumber && entry.isSeasonReview) {
      return {
        cleanTitle,
        episodeLine: `Season ${entry.seasonNumber} Review`,
      };
    }

    return { cleanTitle, episodeLine: null };
  };

  const handleEditEntry = (entry: WatchHistoryEntry) => {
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
      rating: entry.userRating || 4.0,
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
  };

  return (
    <div className="space-y-6 view-enter">
      {/* Header & Quick Log Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-white tracking-tight uppercase">
            Diary
          </h2>
          <p className="text-xs text-[#9BA1A6] mt-0.5">
            Chronological log of dated films &amp; episodes ({datedHistory.length}{' '}
            {datedHistory.length === 1 ? 'entry' : 'entries'})
          </p>
        </div>

        <button
          onClick={() => openLogModal()}
          className="py-2.5 px-5 bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 shadow-lg self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>Log Watched</span>
        </button>
      </div>

      {/* Media Filter Pills & Sort Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-[var(--bg-card)] border border-[var(--border-color)] transition-colors">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'films', label: 'Films' },
              { id: 'episodes', label: 'Episodes' },
              { id: 'rewatches', label: 'Rewatches' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setMediaFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                mediaFilter === f.id
                  ? 'bg-[var(--accent)] text-black'
                  : 'bg-white/[0.04] text-[#9BA1A6] hover:text-white border border-[var(--border-color)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs text-[#9BA1A6]">
          <ArrowUpDown className="w-3.5 h-3.5 text-white/40" />
          <span>Sort:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DiarySort)}
            className="bg-black border border-[var(--border-color)] text-white px-2.5 py-1 text-xs focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="date-desc">Date Watched (Newest)</option>
            <option value="date-asc">Date Watched (Oldest)</option>
            <option value="rating-desc">Highest Rated</option>
            <option value="year-desc">Release Year</option>
          </select>
        </div>
      </div>

      {/* Grouped Month & Year Sleek Rows */}
      {groupedSections.length > 0 ? (
        <div className="space-y-6">
          {groupedSections.map((group) => (
            <section key={group.key} className="space-y-2">
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                <h3 className="text-xs font-black text-[var(--accent)] tracking-[0.18em] uppercase font-mono">
                  {group.label}
                </h3>
                <span className="text-[11px] font-mono text-[#9BA1A6] tabular-nums">
                  {group.entries.length} {group.entries.length === 1 ? 'log' : 'logs'}
                </span>
              </div>

              <div className="divide-y divide-white/[0.06] bg-[var(--bg-card)] border border-[var(--border-color)] transition-colors">
                {group.entries.map((entry) => {
                  const { day } = parseDateParts(entry.watchedAt);
                  const { cleanTitle, episodeLine } = formatShowTitleAndEpisode(entry);
                  const isMenuOpen = openMenuId === entry.id;
                  const isReviewExpanded = Boolean(expandedReviewIds[entry.id]);
                  const isSpoilerHidden =
                    Boolean(entry.hasSpoilers) && !revealedSpoilers[entry.id];

                  return (
                    <div key={entry.id} className="relative group hover:bg-white/[0.02] transition-colors">
                      <div className="flex items-center gap-3 px-3 sm:px-4 py-2.5">
                        {/* Day Badge */}
                        <div className="w-9 shrink-0 text-center">
                          <span className="inline-flex items-center justify-center w-8 h-8 bg-black border border-[var(--border-color)] text-white font-mono font-black text-xs tabular-nums">
                            {day}
                          </span>
                        </div>

                        {/* Mini 2:3 Poster + Title/Episode */}
                        <div
                          onClick={() => fetchAndOpenMediaById(entry.mediaId, entry.mediaType)}
                          className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                        >
                          <img
                            src={resolvePosterUrl(entry.mediaId, entry.posterUrl)}
                            alt={cleanTitle}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const target = e.target as HTMLImageElement;
                              if (entry.mediaId && !target.src.includes('metahub.space')) {
                                target.src = `https://images.metahub.space/poster/medium/${entry.mediaId}/img`;
                              }
                            }}
                            className="w-9 sm:w-10 aspect-[2/3] object-cover bg-neutral-900 border border-white/[0.12] shrink-0"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <h4 className="text-sm font-bold text-white truncate group-hover:text-[var(--accent)] transition-colors">
                                {cleanTitle}
                              </h4>
                              <span className="text-[11px] text-[#9BA1A6] font-mono shrink-0">
                                {entry.releaseYear}
                              </span>
                            </div>

                            {episodeLine && (
                              <p className="text-[11px] font-mono font-semibold text-[var(--accent)] truncate mt-0.5">
                                {episodeLine}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Right Indicators: Rewatch, Review Icon, Star Rating Pill & Three-Dot Menu */}
                        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                          {entry.isRewatch && (
                            <span
                              title="Rewatch"
                              className="text-[var(--accent)] p-1"
                              aria-label="Rewatch"
                            >
                              <Repeat className="w-3.5 h-3.5" />
                            </span>
                          )}

                          {entry.review && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedReviewIds((prev) => ({
                                  ...prev,
                                  [entry.id]: !prev[entry.id],
                                }));
                              }}
                              title="Read review note"
                              aria-label="Toggle review note"
                              className={`p-1 transition-colors ${
                                isReviewExpanded
                                  ? 'text-[var(--accent)]'
                                  : 'text-[#9BA1A6] hover:text-white'
                              }`}
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {entry.userRating > 0 && (
                            <span className="inline-flex items-center gap-1 bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[var(--accent)] px-2 py-0.5 rounded-full font-mono text-[11px] font-black tabular-nums">
                              <Star className="w-3 h-3 fill-current" />
                              <span>
                                {(entry.userRating > 5
                                  ? entry.userRating / 2
                                  : entry.userRating
                                ).toFixed(1)}
                              </span>
                            </span>
                          )}

                          {/* Three-Dot Overflow Menu */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId((curr) => (curr === entry.id ? null : entry.id));
                              }}
                              aria-label="Entry options"
                              className="w-7 h-7 flex items-center justify-center text-[#9BA1A6] hover:text-white hover:bg-white/[0.08] rounded-md transition-colors"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {isMenuOpen && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="absolute right-0 top-full mt-1 w-32 bg-[var(--bg-elevated)] border border-[var(--border-color)] rounded-lg shadow-2xl z-30 py-1 overflow-hidden"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleEditEntry(entry)}
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-white hover:bg-white/[0.08] flex items-center gap-2 transition-colors"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-[var(--accent)]" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    deleteWatchEntry(entry.id);
                                  }}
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

                      {/* Optional Expandable Review Note Row */}
                      {entry.review && isReviewExpanded && (
                        <div className="px-4 pb-3 pl-[3.75rem] sm:pl-[4.25rem]">
                          {isSpoilerHidden ? (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedSpoilers((prev) => ({ ...prev, [entry.id]: true }))
                              }
                              className="inline-flex items-center gap-1.5 text-[11px] text-red-300 bg-red-950/30 border border-red-500/20 px-2.5 py-1 hover:bg-red-950/50 transition-colors"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Spoiler review hidden · Click to reveal</span>
                            </button>
                          ) : (
                            <p className="text-xs text-[#9BA1A6] italic leading-relaxed border-l-2 border-[var(--accent)]/40 pl-3">
                              &ldquo;{entry.review}&rdquo;
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="p-12 bg-[var(--bg-card)] border border-[var(--border-color)] text-center transition-colors">
          <Film className="w-10 h-10 text-[#9BA1A6] mx-auto mb-2 opacity-50" />
          <h3 className="text-base font-bold text-white uppercase tracking-tight">
            {mediaFilter === 'all' ? 'Your diary is empty' : `No ${mediaFilter} logged yet`}
          </h3>
          <p className="text-xs text-[#9BA1A6] mt-1 max-w-sm mx-auto">
            {mediaFilter === 'all'
              ? 'Log the films and episodes you watch, or import your history via Settings.'
              : 'Try switching filters or log a new watch above.'}
          </p>
        </div>
      )}
    </div>
  );
};
