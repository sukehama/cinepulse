import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Star,
  Calendar,
  Check,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Clock,
  HelpCircle,
  Minus,
  Plus,
  Bell,
  Bookmark,
  Search,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../context/AppContext';
import { useFlyingAction } from '../context/FlyingActionContext';
import { MediaItem } from '../types';
import { isUnreleased, formatReleaseStatus } from '../lib/mediaStatus';

type DateChoice = 'today' | 'release' | 'custom' | 'unknown';

function formatDisplayDate(isoDate: string): string {
  const parts = (isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const [year, month, day] = parts;
  return `${months[(month - 1) % 12]} ${day}, ${year}`;
}

export const LogWatchModal: React.FC = () => {
  const {
    isLogModalOpen,
    closeLogModal,
    selectedMedia,
    logModalPrefill,
    logWatchEntry,
    updateWatchEntry,
    isEpisodeWatched,
    mediaList,
    fetchSeasonEpisodes,
    resolvePosterUrl,
    toggleWatchlist,
    isInWatchlist,
    searchUniversalCatalog,
    isSearchingLive,
  } = useApp();
  const { triggerFlyTo } = useFlyingAction();

  const [activeMedia, setActiveMedia] = useState<MediaItem | null>(selectedMedia);
  const [step, setStep] = useState<0 | 1 | 2>(selectedMedia ? 1 : 0);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState<MediaItem[]>([]);
  const [stepDirection, setStepDirection] = useState<'forward' | 'back'>('forward');

  // Step 1: Pure rating (0.5 - 5.0) + short note
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [isDraggingStars, setIsDraggingStars] = useState(false);
  const [poppedStar, setPoppedStar] = useState<number | null>(null);
  const [note, setNote] = useState<string>('');

  // Preselected TV Episode coordinates (always episode-scoped for TV)
  const [seasonNumber, setSeasonNumber] = useState<number>(1);
  const [episodeNumber, setEpisodeNumber] = useState<number>(1);

  // Step 2: Date cards
  const todayStr = new Date().toISOString().split('T')[0];
  const [dateChoice, setDateChoice] = useState<DateChoice>('today');
  const [customDate, setCustomDate] = useState<string>(todayStr);

  const starTrackRef = useRef<HTMLDivElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);

  const editingEntry = logModalPrefill?.editEntry;

  useEffect(() => {
    if (!isLogModalOpen) return;

    setStepDirection('forward');
    setHoverRating(null);
    setIsDraggingStars(false);
    setPoppedStar(null);
    setPickerQuery('');
    setPickerResults([]);

    // NEVER silently default to mediaList[0] (fixes the Dune bug)
    const editMedia = editingEntry
      ? mediaList.find((m) => m.id === editingEntry.mediaId) || {
          id: editingEntry.mediaId,
          tmdbId: 0,
          title: editingEntry.mediaTitle,
          mediaType: editingEntry.mediaType,
          releaseYear: editingEntry.releaseYear || 2024,
          runtimeMinutes: editingEntry.mediaType === 'tv' ? 45 : 120,
          genres: [],
          director: '',
          overview: '',
          posterUrl: editingEntry.posterUrl,
          backdropUrl: '',
          rating: 0,
          voteCount: 0,
          trailerYoutubeId: '',
          streamingPlatforms: [],
          cast: [],
        }
      : null;

    const baseMedia = selectedMedia || editMedia || null;
    setActiveMedia(baseMedia);
    setStep(baseMedia ? 1 : 0);

    if (editingEntry) {
      const normalized =
        typeof editingEntry.userRating === 'number'
          ? Math.min(
              5,
              editingEntry.userRating > 5 ? editingEntry.userRating / 2 : editingEntry.userRating
            )
          : 0;
      setRating(normalized);
      setNote(editingEntry.review || '');
      setSeasonNumber(logModalPrefill?.seasonNumber || editingEntry.seasonNumber || 1);
      setEpisodeNumber(logModalPrefill?.episodeNumber || editingEntry.episodeNumber || 1);

      if (editingEntry.undated) {
        setDateChoice('unknown');
        setCustomDate(todayStr);
      } else if (editingEntry.watchedAt === todayStr) {
        setDateChoice('today');
        setCustomDate(todayStr);
      } else {
        setDateChoice('custom');
        setCustomDate(editingEntry.watchedAt || todayStr);
      }
    } else {
      setRating(0);
      setNote('');
      setDateChoice('today');
      setCustomDate(todayStr);

      if (baseMedia?.mediaType === 'tv') {
        if (logModalPrefill?.seasonNumber && logModalPrefill?.episodeNumber) {
          setSeasonNumber(logModalPrefill.seasonNumber);
          setEpisodeNumber(logModalPrefill.episodeNumber);
        } else {
          // Pick next unwatched episode automatically
          const sortedEps = [...(baseMedia.episodes || [])].sort((a, b) =>
            a.season !== b.season ? a.season - b.season : a.episodeNumber - b.episodeNumber
          );
          const nextEp = sortedEps.find(
            (ep) => !isEpisodeWatched(baseMedia.id, ep.season, ep.episodeNumber)
          );
          setSeasonNumber(nextEp?.season || 1);
          setEpisodeNumber(nextEp?.episodeNumber || 1);
        }
      }
    }
  }, [isLogModalOpen, selectedMedia?.id, logModalPrefill]);

  // Debounced live title search for Step 0 picker
  useEffect(() => {
    if (!isLogModalOpen || step !== 0) return;
    const trimmed = pickerQuery.trim();
    if (!trimmed) {
      setPickerResults(mediaList.filter((m) => !isUnreleased(m)).slice(0, 12));
      return;
    }
    const timer = window.setTimeout(async () => {
      const live = await searchUniversalCatalog(trimmed);
      setPickerResults(live.filter((m) => !isUnreleased(m)).slice(0, 16));
    }, 260);
    return () => window.clearTimeout(timer);
  }, [isLogModalOpen, step, pickerQuery, mediaList]);

  const currentItem = useMemo(() => {
    const base = activeMedia || selectedMedia || null;
    if (!base) return null;
    return mediaList.find((m) => m.id === base.id) || base;
  }, [activeMedia, selectedMedia, mediaList]);

  useEffect(() => {
    if (!isLogModalOpen || !currentItem || currentItem.mediaType !== 'tv') return;
    const hasEps = (currentItem.episodes || []).some((e) => e.season === seasonNumber);
    if (!hasEps) {
      fetchSeasonEpisodes(currentItem, seasonNumber);
    }
  }, [isLogModalOpen, currentItem?.id, currentItem?.mediaType, seasonNumber]);

  if (!isLogModalOpen) return null;

  // STEP 0 — SEARCH & PICK A TITLE (When opened from Diary with no title selected)
  if (!currentItem || step === 0) {
    return (
      <div
        className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/85 backdrop-blur-2xl"
        onClick={closeLogModal}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
          onClick={(e) => e.stopPropagation()}
          className="film-grain relative w-full sm:max-w-lg max-h-[88vh] flex flex-col bg-[var(--bg-elevated)]/98 border-t sm:border border-white/[0.14] rounded-t-3xl sm:rounded-3xl shadow-[0_32px_90px_-20px_rgba(0,0,0,0.92)] overflow-hidden"
        >
          <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] bg-black/60">
            <div>
              <h3 className="text-base font-black text-white">Log a Film or Series</h3>
              <p className="text-xs text-[#9BA1A6]">Search and pick the exact title to log</p>
            </div>
            <button
              type="button"
              onClick={closeLogModal}
              className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[var(--accent)] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
              aria-label="Close log modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 border-b border-white/[0.06]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#9BA1A6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Search movies or TV shows..."
                className="w-full h-11 pl-10 pr-4 rounded-xl bg-black border border-white/[0.14] text-sm text-white placeholder:text-[#9BA1A6]/60 focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-2 no-scrollbar">
            {isSearchingLive && (
              <p className="text-xs text-[#9BA1A6] text-center py-2">Searching catalog...</p>
            )}
            {pickerResults.length === 0 && !isSearchingLive ? (
              <p className="text-xs text-[#9BA1A6] text-center py-10">
                No released matches found for &ldquo;{pickerQuery}&rdquo;.
              </p>
            ) : (
              pickerResults.map((item) => (
                <button
                  key={`${item.mediaType}_${item.id}`}
                  type="button"
                  onClick={() => {
                    setActiveMedia(item);
                    setSeasonNumber(1);
                    setEpisodeNumber(1);
                    setStepDirection('forward');
                    setStep(1);
                  }}
                  className="w-full p-2.5 rounded-2xl bg-black/50 hover:bg-white/[0.06] border border-white/[0.07] hover:border-[var(--accent)]/50 flex items-center gap-3 text-left transition-all active:scale-[0.99]"
                >
                  <img
                    src={resolvePosterUrl(item.id, item.posterUrl, item)}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-10 h-14 rounded-lg object-cover bg-neutral-900 border border-white/10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-white truncate">{item.title}</h4>
                    <p className="text-xs font-mono text-[#9BA1A6]">
                      {item.releaseYear} · {item.mediaType === 'tv' ? 'Series' : 'Film'}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9BA1A6] shrink-0" />
                </button>
              ))
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  const isCurrentUnreleased = isUnreleased(currentItem);
  const inWatchlist = isInWatchlist(currentItem.id);
  const isTv = currentItem.mediaType === 'tv';

  const matchedEpisode = isTv
    ? (currentItem.episodes || []).find(
        (ep) => ep.season === seasonNumber && ep.episodeNumber === episodeNumber
      )
    : undefined;

  const resolvedEpisodeTitle =
    matchedEpisode?.title || logModalPrefill?.episodeTitle || `Episode ${episodeNumber}`;

  const headerSubtitle = isTv
    ? `S${String(seasonNumber).padStart(2, '0')}E${String(episodeNumber).padStart(
        2,
        '0'
      )} • ${resolvedEpisodeTitle}`
    : `${currentItem.releaseYear}${currentItem.genres?.[0] ? ` • ${currentItem.genres[0]}` : ''}`;

  const releaseDateIso = isTv
    ? matchedEpisode?.released && /^\d{4}-\d{2}-\d{2}/.test(matchedEpisode.released)
      ? matchedEpisode.released.substring(0, 10)
      : currentItem.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(currentItem.releaseDate)
      ? currentItem.releaseDate.substring(0, 10)
      : `${currentItem.releaseYear || 2024}-01-01`
    : currentItem.releaseDate && /^\d{4}-\d{2}-\d{2}/.test(currentItem.releaseDate)
    ? currentItem.releaseDate.substring(0, 10)
    : `${currentItem.releaseYear || 2024}-01-01`;

  const displayRating = hoverRating ?? rating;

  const computeStarRatingFromClientX = (clientX: number): number => {
    const rect = starTrackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return rating || 4.0;
    const ratio = Math.max(0.02, Math.min(1, (clientX - rect.left) / rect.width));
    const halfStep = Math.ceil(ratio * 10) / 2;
    return Math.max(0.5, Math.min(5, halfStep));
  };

  const triggerStarPop = (val: number) => {
    const targetStar = Math.ceil(val);
    setPoppedStar(targetStar);
    setTimeout(() => {
      setPoppedStar((curr) => (curr === targetStar ? null : curr));
    }, 240);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDraggingStars(true);
    const val = computeStarRatingFromClientX(e.clientX);
    setHoverRating(null);
    setRating(val);
    triggerStarPop(val);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const val = computeStarRatingFromClientX(e.clientX);
    if (isDraggingStars) {
      if (val !== rating) {
        setRating(val);
        triggerStarPop(val);
      }
      setHoverRating(null);
    } else if (e.pointerType === 'mouse') {
      setHoverRating(val);
    }
  };

  const handlePointerUp = () => {
    setIsDraggingStars(false);
  };

  const goToStep2 = (overrideRating?: number) => {
    if (typeof overrideRating === 'number') {
      setRating(overrideRating);
    }
    setStepDirection('forward');
    setStep(2);
  };

  const goBackToStep1 = () => {
    setStepDirection('back');
    setStep(1);
  };

  const resolveFinalDate = (): { watchedAt: string; undated: boolean } => {
    if (dateChoice === 'unknown') {
      return { watchedAt: todayStr, undated: true };
    }
    if (dateChoice === 'release') {
      return { watchedAt: releaseDateIso, undated: false };
    }
    if (dateChoice === 'custom') {
      return { watchedAt: customDate || todayStr, undated: false };
    }
    return { watchedAt: todayStr, undated: false };
  };

  const handleSaveWatch = async (sourceEl?: HTMLElement | null) => {
    const { watchedAt, undated } = resolveFinalDate();

    if (editingEntry && !editingEntry.isSeasonReview) {
      await updateWatchEntry(editingEntry.id, {
        watchedAt,
        undated,
        userRating: rating,
        review: note.trim() || undefined,
        seasonNumber: isTv ? seasonNumber : undefined,
        episodeNumber: isTv ? episodeNumber : undefined,
        episodeTitle: isTv ? resolvedEpisodeTitle : undefined,
      });
    } else {
      triggerFlyTo('diary', sourceEl, {
        posterUrl: resolvePosterUrl(currentItem.id, currentItem.posterUrl, currentItem),
      });
      await logWatchEntry({
        mediaId: currentItem.id,
        mediaTitle: currentItem.title,
        mediaType: currentItem.mediaType,
        posterUrl: currentItem.posterUrl,
        releaseYear: currentItem.releaseYear,
        watchedAt,
        undated,
        userRating: rating,
        review: note.trim() || undefined,
        isRewatch: false,
        source: 'manual',
        seasonNumber: isTv ? seasonNumber : undefined,
        episodeNumber: isTv ? episodeNumber : undefined,
        episodeTitle: isTv ? resolvedEpisodeTitle : undefined,
      });
    }

    closeLogModal();
    setNote('');
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/85 backdrop-blur-2xl">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        className="film-grain relative w-full sm:max-w-md max-h-[88vh] flex flex-col bg-[var(--bg-elevated)]/96 border-t sm:border border-white/[0.14] rounded-t-3xl sm:rounded-3xl shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9)] overflow-hidden"
      >
        {/* Mobile Drag Handle */}
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mt-2.5 sm:hidden shrink-0" />

        {/* Fixed Compact Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-white/[0.08] bg-black/60">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={resolvePosterUrl(currentItem.id, currentItem.posterUrl, currentItem)}
              alt={currentItem.title}
              referrerPolicy="no-referrer"
              className="w-10 h-14 object-cover bg-black border border-white/[0.15] rounded-lg shrink-0"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                if (currentItem.imdbId && !target.src.includes('metahub.space')) {
                  target.src = `https://images.metahub.space/poster/medium/${currentItem.imdbId}/img`;
                }
              }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className="font-black text-[#F5C518] uppercase tracking-wider">
                  {step === 1 ? 'Step 1 of 2' : 'Step 2 of 2'}
                </span>
                <span aria-hidden="true" className="text-white/25">·</span>
                <span className="text-[#9BA1A6]">
                  {step === 1 ? 'Rate This Watch' : 'When Did You Watch It?'}
                </span>
              </div>
              <h3 className="text-base font-black text-white truncate mt-0.5">
                {currentItem.title}
              </h3>
              <span className="text-xs text-[#F5C518]/90 font-mono block truncate">
                {headerSubtitle}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={closeLogModal}
            className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Close log modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* UNRELEASED LOCK VIEW */}
        {isCurrentUnreleased ? (
          <div className="p-6 space-y-5 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#F5C518]/15 border border-[#F5C518]/35 text-[#F5C518] flex items-center justify-center mx-auto">
              <Bell className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <span className="inline-flex px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.12] text-[11px] font-mono text-zinc-400">
                {formatReleaseStatus(currentItem)}
              </span>
              <h4 className="text-base font-black text-white">Not Yet Released</h4>
              <p className="text-xs text-[#9BA1A6] max-w-xs mx-auto leading-relaxed">
                Ratings and watch logs unlock once <span className="text-white font-semibold">{currentItem.title}</span> releases. Add it to your Watchlist to get notified.
              </p>
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={closeLogModal}
                className="flex-1 h-11 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.14] text-white text-xs font-bold uppercase tracking-wider"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => toggleWatchlist(currentItem.id)}
                className={`flex-1 h-11 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 ${
                  inWatchlist
                    ? 'bg-[#F5C518]/20 border border-[#F5C518] text-[#F5C518]'
                    : 'bg-[#F5C518] hover:bg-amber-400 text-black'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${inWatchlist ? 'fill-current' : ''}`} />
                <span>{inWatchlist ? 'Watchlisted ✓' : 'Notify Me'}</span>
              </button>
            </div>
          </div>
        ) : (
        <>
        {/* STEP 1 — RATE THIS WATCH (Strict Step Isolation) */}
        {step === 1 && (
          <div
            key="log-step-1"
            className={`flex flex-col flex-1 min-h-0 ${
              stepDirection === 'back' ? 'step-enter-left' : 'view-enter'
            }`}
          >
            <div className="flex-1 overflow-y-auto p-5 space-y-5 no-scrollbar">
              {/* Option to pick a different title when opened from Diary */}
              {!selectedMedia && !editingEntry && (
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="w-full px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-xs font-semibold text-[#9BA1A6] hover:text-white flex items-center justify-between transition-colors"
                >
                  <span>Change title</span>
                  <Search className="w-3.5 h-3.5 text-[var(--accent)]" />
                </button>
              )}

              {/* Tactile Stepper Rating Sheet (- 4.5 ★ +) */}
              <div className="p-5 bg-black/85 border border-white/[0.1] rounded-2xl space-y-4 text-center">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#9BA1A6]">
                    Your Rating
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border ${
                      displayRating >= 4.5
                        ? 'bg-[#F5C518]/20 border-[#F5C518]/45 text-[#F5C518]'
                        : displayRating >= 4.0
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : displayRating >= 3.0
                        ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                        : displayRating >= 2.0
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        : displayRating > 0
                        ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                        : 'bg-white/[0.06] border-white/[0.12] text-[#9BA1A6]'
                    }`}
                  >
                    {displayRating >= 4.5
                      ? 'Masterpiece!'
                      : displayRating >= 4.0
                      ? 'Great'
                      : displayRating >= 3.0
                      ? 'Good'
                      : displayRating >= 2.0
                      ? 'Decent'
                      : displayRating > 0
                      ? 'Skip'
                      : 'Unrated'}
                  </span>
                </div>

                {/* Big Tactile - [ 4.5 ★ ] + Stepper */}
                <div className="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    disabled={rating <= 0}
                    onClick={() => {
                      const next = Math.max(0, Math.round((rating - 0.5) * 2) / 2);
                      setRating(next);
                      setHoverRating(null);
                      if (next > 0) triggerStarPop(next);
                    }}
                    aria-label="Decrease rating by half star"
                    className="w-12 h-12 rounded-2xl bg-white/[0.06] hover:bg-white/[0.14] disabled:opacity-30 disabled:pointer-events-none border border-white/[0.14] text-white flex items-center justify-center transition-all active:scale-90"
                  >
                    <Minus className="w-5 h-5 stroke-[2.75]" />
                  </button>

                  <div className="min-w-[118px] py-2 px-4 rounded-2xl bg-[#0a0a0c] border border-white/[0.1] flex items-center justify-center gap-1.5">
                    <span className="text-3xl font-black font-mono tabular-nums text-[#F5C518]">
                      {displayRating > 0 ? displayRating.toFixed(1) : '—'}
                    </span>
                    <Star
                      className={`w-6 h-6 ${
                        displayRating > 0
                          ? 'text-[#F5C518] fill-[#F5C518] drop-shadow-[0_0_10px_rgba(245,197,24,0.5)]'
                          : 'text-white/20'
                      }`}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={rating >= 5}
                    onClick={() => {
                      const next = Math.min(5, Math.round(((rating || 0) + 0.5) * 2) / 2);
                      setRating(next);
                      setHoverRating(null);
                      triggerStarPop(next);
                    }}
                    aria-label="Increase rating by half star"
                    className="w-12 h-12 rounded-2xl bg-[#F5C518]/15 hover:bg-[#F5C518] hover:text-black disabled:opacity-30 disabled:pointer-events-none border border-[#F5C518]/40 text-[#F5C518] flex items-center justify-center transition-all active:scale-90"
                  >
                    <Plus className="w-5 h-5 stroke-[2.75]" />
                  </button>
                </div>

                {/* Quick 1–5 Star Preset Pills */}
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((preset) => {
                    const isSelected = rating === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setRating(preset);
                          setHoverRating(null);
                          triggerStarPop(preset);
                        }}
                        className={`h-9 rounded-xl font-mono text-xs font-black transition-all active:scale-95 flex items-center justify-center gap-0.5 ${
                          isSelected
                            ? 'bg-[#F5C518] text-black shadow-md shadow-amber-500/20'
                            : 'bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.1] text-white'
                        }`}
                      >
                        <span>{preset}</span>
                        <Star className={`w-3 h-3 ${isSelected ? 'fill-black' : 'fill-[#F5C518] text-[#F5C518]'}`} />
                      </button>
                    );
                  })}
                </div>

                <div
                  ref={starTrackRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onMouseLeave={() => {
                    if (!isDraggingStars) setHoverRating(null);
                  }}
                  role="slider"
                  aria-label="Rate 0.5 to 5 stars"
                  aria-valuemin={0}
                  aria-valuemax={5}
                  aria-valuenow={rating}
                  className="touch-none select-none cursor-pointer flex items-center justify-between px-2 py-2.5 rounded-xl bg-[#0a0a0c] border border-white/[0.08]"
                >
                  {[1, 2, 3, 4, 5].map((starIndex) => {
                    const halfVal = starIndex - 0.5;
                    const isFull = displayRating >= starIndex;
                    const isHalf = !isFull && displayRating >= halfVal;
                    const isPopped = poppedStar === starIndex;

                    return (
                      <div
                        key={starIndex}
                        className={`relative w-11 h-11 flex items-center justify-center pointer-events-none transition-transform duration-200 ease-out ${
                          isPopped
                            ? 'star-pop-active'
                            : isFull || isHalf
                            ? 'scale-110'
                            : 'scale-100'
                        }`}
                      >
                        <Star className="w-8 h-8 text-white/15" />

                        {(isFull || isHalf) && (
                          <div
                            className="absolute inset-0 flex items-center justify-center"
                            style={isHalf ? { clipPath: 'inset(0 50% 0 0)' } : undefined}
                          >
                            <Star className="w-8 h-8 text-[#F5C518] fill-[#F5C518] drop-shadow-[0_0_12px_rgba(245,197,24,0.65)]" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Optional Short Note */}
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a short note..."
                rows={3}
                className="w-full px-3.5 py-3 bg-black border border-white/[0.15] rounded-xl text-white text-sm placeholder:text-[#9BA1A6]/55 focus:outline-none focus:border-[#F5C518] resize-none"
              />
            </div>

            {/* Step 1 Sticky Footer: Just Mark as Watched (No Rating) + Next → */}
            <div className="shrink-0 px-5 py-4 border-t border-white/[0.1] bg-[#0a0a0c] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => goToStep2(0)}
                className="h-11 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.12] text-[11px] font-bold text-[#9BA1A6] hover:text-white transition-colors whitespace-nowrap"
              >
                Just Mark as Watched (No Rating)
              </button>

              <button
                type="button"
                onClick={() => goToStep2()}
                className="flex-1 h-11 px-5 rounded-xl bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-xl transition-transform active:scale-[0.98]"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4 stroke-[3]" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2 — WHEN DID YOU WATCH IT? (4 Big Clean One-Tap Cards) */}
        {step === 2 && (
          <div
            key="log-step-2"
            className="flex flex-col flex-1 min-h-0 step-enter-right"
          >
            <div className="flex-1 overflow-y-auto p-5 space-y-3 no-scrollbar">
              {/* 1. Today */}
              <button
                type="button"
                onClick={() => setDateChoice('today')}
                className={`w-full p-4 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
                  dateChoice === 'today'
                    ? 'bg-[#F5C518]/12 border-[#F5C518] ring-1 ring-[#F5C518]/40'
                    : 'bg-black border-white/[0.1] hover:border-white/[0.25]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      dateChoice === 'today'
                        ? 'bg-[#F5C518] text-black'
                        : 'bg-white/[0.06] text-[#9BA1A6]'
                    }`}
                  >
                    <Clock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-sm font-black text-white block">Today</span>
                    <span className="text-xs font-mono text-[#9BA1A6]">
                      {formatDisplayDate(todayStr)}
                    </span>
                  </div>
                </div>
                {dateChoice === 'today' && <Check className="w-5 h-5 text-[#F5C518] stroke-[3]" />}
              </button>

              {/* 2. Release Date */}
              <button
                type="button"
                onClick={() => setDateChoice('release')}
                className={`w-full p-4 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
                  dateChoice === 'release'
                    ? 'bg-[#F5C518]/12 border-[#F5C518] ring-1 ring-[#F5C518]/40'
                    : 'bg-black border-white/[0.1] hover:border-white/[0.25]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      dateChoice === 'release'
                        ? 'bg-[#F5C518] text-black'
                        : 'bg-white/[0.06] text-[#9BA1A6]'
                    }`}
                  >
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-sm font-black text-white block">Release Date</span>
                    <span className="text-xs font-mono text-[#9BA1A6]">
                      {formatDisplayDate(releaseDateIso)}
                    </span>
                  </div>
                </div>
                {dateChoice === 'release' && (
                  <Check className="w-5 h-5 text-[#F5C518] stroke-[3]" />
                )}
              </button>

              {/* 3. Pick a Date */}
              <div
                onClick={() => setDateChoice('custom')}
                className={`w-full p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  dateChoice === 'custom'
                    ? 'bg-[#F5C518]/12 border-[#F5C518] ring-1 ring-[#F5C518]/40'
                    : 'bg-black border-white/[0.1] hover:border-white/[0.25]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        dateChoice === 'custom'
                          ? 'bg-[#F5C518] text-black'
                          : 'bg-white/[0.06] text-[#9BA1A6]'
                      }`}
                    >
                      <Calendar className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-sm font-black text-white block">Pick a Date</span>
                      <span className="text-xs font-mono text-[#9BA1A6]">
                        {dateChoice === 'custom'
                          ? formatDisplayDate(customDate)
                          : 'Select from calendar'}
                      </span>
                    </div>
                  </div>
                  {dateChoice === 'custom' && (
                    <Check className="w-5 h-5 text-[#F5C518] stroke-[3]" />
                  )}
                </div>

                {dateChoice === 'custom' && (
                  <div className="mt-3 pt-3 border-t border-white/[0.08]">
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        dateInputRef.current?.showPicker?.();
                      }}
                      className="relative w-full px-3.5 py-2.5 bg-[#0a0a0c] border border-white/[0.15] rounded-xl text-white text-xs font-mono flex items-center justify-between"
                    >
                      <span>{formatDisplayDate(customDate)}</span>
                      <Calendar className="w-4 h-4 text-[#F5C518]" />
                      <input
                        ref={dateInputRef}
                        type="date"
                        aria-label="Pick watch date"
                        value={customDate}
                        onChange={(e) => setCustomDate(e.target.value)}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer [color-scheme:dark]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Unknown Date */}
              <button
                type="button"
                onClick={() => setDateChoice('unknown')}
                className={`w-full p-4 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
                  dateChoice === 'unknown'
                    ? 'bg-[#F5C518]/12 border-[#F5C518] ring-1 ring-[#F5C518]/40'
                    : 'bg-black border-white/[0.1] hover:border-white/[0.25]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      dateChoice === 'unknown'
                        ? 'bg-[#F5C518] text-black'
                        : 'bg-white/[0.06] text-[#9BA1A6]'
                    }`}
                  >
                    <HelpCircle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-sm font-black text-white block">Unknown Date</span>
                    <span className="text-xs text-[#9BA1A6]">
                      Mark watched without a Diary date
                    </span>
                  </div>
                </div>
                {dateChoice === 'unknown' && (
                  <Check className="w-5 h-5 text-[#F5C518] stroke-[3] shrink-0" />
                )}
              </button>
            </div>

            {/* Step 2 Sticky Footer: ← Back + ✓ Save Watch */}
            <div className="shrink-0 px-5 py-4 border-t border-white/[0.1] bg-[#0a0a0c] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={goBackToStep1}
                className="h-11 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-bold text-[#9BA1A6] hover:text-white flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              <button
                type="button"
                onClick={(e) => void handleSaveWatch(e.currentTarget)}
                className="flex-1 h-11 px-5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl transition-transform active:scale-[0.97]"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>Save Watch</span>
              </button>
            </div>
          </div>
        )}
        </>
        )}
      </motion.div>
    </div>
  );
};
