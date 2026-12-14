import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Film,
  Tv,
  Star,
  Award,
  Share2,
  Check,
  Download,
  Loader2,
  Pause,
  Play,
  Flame,
  Calendar,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaItem, WatchHistoryEntry } from '../types';
import { fetchMediaDetailsClient } from '../lib/tmdbClient';
import { PlayPulseLogo, drawPlayPulseLogoCanvas } from './PlayPulseLogo';

interface UniqueTitleGroup {
  key: string;
  mediaId: string;
  media?: MediaItem;
  mediaType: 'movie' | 'tv';
  title: string;
  posterUrl: string;
  year: number;
  entries: WatchHistoryEntry[];
  episodeCount: number;
  maxUserRating: number;
  avgUserRating: number;
}

const TOTAL_SLIDES = 7;
const SLIDE_DURATION_MS = 7200;
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const HALL_OF_FAME_SUPERLATIVES = [
  '#1 Crown Jewel',
  '#2 Silver Screen Icon',
  '#3 Cult Essential',
  '#4 Late-Night Obsession',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isRealHeadshot(url?: string): boolean {
  if (!url) return false;
  if (url.includes('ui-avatars.com')) return false;
  return true;
}

type CanvasBitmapOrImg = ImageBitmap | HTMLImageElement;

async function fetchBlobToDrawable(fetchUrl: string): Promise<CanvasBitmapOrImg | null> {
  const res = await fetch(fetchUrl, {
    mode: fetchUrl.startsWith('/') ? 'same-origin' : 'cors',
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok) return null;
  const blob = await res.blob();
  if (!blob || blob.size === 0) return null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob);
      if (bmp.width > 0 && bmp.height > 0) return bmp;
    } catch {
      // Fallback to ObjectURL Image decoding
    }
  }

  return await new Promise<HTMLImageElement | null>((resolve) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    const timer = setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    }, 4000);
    img.onload = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

async function preloadTicketBitmap(src?: string): Promise<CanvasBitmapOrImg | null> {
  if (!src) return null;
  if (src.startsWith('data:') || src.startsWith('blob:')) {
    try {
      return await fetchBlobToDrawable(src);
    } catch {
      return null;
    }
  }
  if (!src.startsWith('https://')) return null;

  // 1. Direct CORS fetch -> Blob -> Bitmap (no canvas taint)
  try {
    const direct = await fetchBlobToDrawable(src);
    if (direct) return direct;
  } catch {
    // Fallback to image proxy
  }

  // 2. Same-origin /api/image-proxy fallback
  try {
    const proxied = await fetchBlobToDrawable(`/api/image-proxy?url=${encodeURIComponent(src)}`);
    if (proxied) return proxied;
  } catch {
    // Give up on this URL
  }

  return null;
}

async function preloadTicketPosterWithFallback(
  fav: { id: string; title: string; posterUrl: string; mediaType: 'movie' | 'tv' },
  resolvedUrl: string
): Promise<CanvasBitmapOrImg | null> {
  const tried = new Set<string>();
  const candidates = [resolvedUrl, fav.posterUrl].filter(Boolean);

  for (const candidate of candidates) {
    if (tried.has(candidate)) continue;
    tried.add(candidate);
    const bmp = await preloadTicketBitmap(candidate);
    if (bmp) return bmp;
  }

  // Fallback: hydrate crisp TMDB poster URL if initial URL was dead/blocked
  try {
    const details = await fetchMediaDetailsClient(
      fav.id,
      fav.mediaType,
      undefined,
      fav.id.startsWith('tt') ? fav.id : undefined,
      fav.title
    );
    if (details) {
      const tmdbUrls = [details.posterUrl, details.backdropUrl].filter(Boolean);
      for (const u of tmdbUrls) {
        if (tried.has(u)) continue;
        tried.add(u);
        const bmp = await preloadTicketBitmap(u);
        if (bmp) return bmp;
      }
    }
  } catch {
    // Keep clean wrapped title fallback
  }

  return null;
}

function drawCoverBitmap(
  ctx: CanvasRenderingContext2D,
  img: CanvasBitmapOrImg,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const sw = 'naturalWidth' in img && img.naturalWidth ? img.naturalWidth : img.width;
  const sh = 'naturalHeight' in img && img.naturalHeight ? img.naturalHeight : img.height;
  if (!sw || !sh) return;

  const targetRatio = dw / dh;
  const imgRatio = sw / sh;
  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;

  if (imgRatio > targetRatio) {
    sWidth = sh * targetRatio;
    sx = (sw - sWidth) / 2;
  } else {
    sHeight = sw / targetRatio;
    sy = (sh - sHeight) / 2;
  }

  ctx.drawImage(img, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
}

function drawWrappedCenterText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const lines: string[] = [];
  let currentLine = words[0];

  for (let i = 1; i < words.length; i++) {
    const testLine = `${currentLine} ${words[i]}`;
    if (ctx.measureText(testLine).width <= maxWidth) {
      currentLine = testLine;
    } else {
      lines.push(currentLine);
      currentLine = words[i];
    }
  }
  lines.push(currentLine);

  const visibleLines = lines.slice(0, 3);
  const startY = centerY - ((visibleLines.length - 1) * lineHeight) / 2;
  visibleLines.forEach((line, idx) => {
    ctx.fillText(line, centerX, startY + idx * lineHeight, maxWidth);
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function getGenreThemeGradient(genre?: string): {
  overlayClass: string;
  vibeBadge: string;
} {
  const g = (genre || '').toLowerCase();
  if (g.includes('sci') || g.includes('fantasy')) {
    return {
      overlayClass: 'from-cyan-950/75 via-indigo-950/60 to-[#070709]',
      vibeBadge: 'Cosmic Odyssey',
    };
  }
  if (g.includes('thriller') || g.includes('horror') || g.includes('mystery')) {
    return {
      overlayClass: 'from-rose-950/75 via-zinc-950/75 to-[#070709]',
      vibeBadge: 'Midnight Noir',
    };
  }
  if (g.includes('action') || g.includes('adventure')) {
    return {
      overlayClass: 'from-amber-950/75 via-orange-950/55 to-[#070709]',
      vibeBadge: 'High-Octane Pulse',
    };
  }
  if (g.includes('comedy') || g.includes('animation') || g.includes('family')) {
    return {
      overlayClass: 'from-amber-900/65 via-fuchsia-950/50 to-[#070709]',
      vibeBadge: 'Electric Escapism',
    };
  }
  return {
    overlayClass: 'from-emerald-950/65 via-zinc-950/75 to-[#070709]',
    vibeBadge: 'Prestige Storyteller',
  };
}

function formatShortDateLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const m = Number(parts[1]) - 1;
  const d = Number(parts[2]);
  if (m >= 0 && m < 12 && d > 0) {
    return `${MONTH_LABELS[m]} ${d}`;
  }
  return isoDate;
}

export const Wrapped2026Modal: React.FC = () => {
  const {
    isWrappedModalOpen,
    setWrappedModalOpen,
    watchHistory,
    mediaList,
    upsertMediaItems,
    currentUser,
    resolvePosterUrl,
    getSeriesCalculatedRating,
  } = useApp();

  const [slideIndex, setSlideIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [isPaused, setIsPaused] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [slideProgress, setSlideProgress] = useState(0);
  const [activeHofIndex, setActiveHofIndex] = useState(0);

  const [copiedSummary, setCopiedSummary] = useState(false);
  const [isDownloadingCard, setIsDownloadingCard] = useState(false);
  const [isHydratingStats, setIsHydratingStats] = useState(false);
  const [localHydratedMap, setLocalHydratedMap] = useState<Record<string, MediaItem>>({});
  const attemptedHydrateRef = useRef<Set<string>>(new Set());

  // Pointer gesture refs (tap vs hold-to-pause)
  const holdTimerRef = useRef<number | null>(null);
  const isHoldingRef = useRef(false);
  const pointerDownTimeRef = useRef(0);
  const elapsedMsRef = useRef(0);

  // Animated count-up state for Slide 1
  const [animHours, setAnimHours] = useState(0);
  const [animFilms, setAnimFilms] = useState(0);
  const [animSeries, setAnimSeries] = useState(0);
  const [animEpisodes, setAnimEpisodes] = useState(0);

  const combinedMediaMap = useMemo(() => {
    const map = new Map<string, MediaItem>();
    const addToMap = (m: MediaItem) => {
      map.set(m.id, m);
      if (m.imdbId) map.set(m.imdbId, m);
      if (m.tmdbId) {
        map.set(String(m.tmdbId), m);
        map.set(`tmdb_${m.mediaType}_${m.tmdbId}`, m);
      }
      const normTitleKey = `${m.mediaType}::${m.title.trim().toLowerCase()}`;
      if (!map.has(normTitleKey)) map.set(normTitleKey, m);
    };
    mediaList.forEach(addToMap);
    Object.values(localHydratedMap).forEach(addToMap);
    return map;
  }, [mediaList, localHydratedMap]);

  const activeLogsPayload = useMemo(() => {
    const logs2026 = watchHistory.filter((h) => (h.watchedAt || '').startsWith('2026'));
    const activeLogs = logs2026.length > 0 ? logs2026 : watchHistory;
    return {
      activeLogs,
      isUsingArchiveFallback: logs2026.length === 0,
    };
  }, [watchHistory]);

  // Reset story state cleanly when modal opens
  useEffect(() => {
    if (isWrappedModalOpen) {
      setSlideIndex(0);
      setDirection(1);
      setIsPaused(false);
      setIsHolding(false);
      isHoldingRef.current = false;
      setSlideProgress(0);
      elapsedMsRef.current = 0;
      setActiveHofIndex(0);
    }
  }, [isWrappedModalOpen]);

  // Reset per-slide elapsed timer & showcase focus on slide change
  useEffect(() => {
    elapsedMsRef.current = 0;
    setSlideProgress(slideIndex === TOTAL_SLIDES - 1 ? 1 : 0);
    if (slideIndex === 3) {
      setActiveHofIndex(0);
    }
  }, [slideIndex]);

  // Hydrate top unique watched titles (especially multi-episode TV series) so cast/directors/genres are rich
  useEffect(() => {
    if (!isWrappedModalOpen) return;
    const { activeLogs } = activeLogsPayload;
    if (activeLogs.length === 0) return;

    const candidateMap = new Map<
      string,
      {
        key: string;
        mediaId: string;
        mediaType: 'movie' | 'tv';
        title: string;
        count: number;
        existing?: MediaItem;
      }
    >();

    activeLogs.forEach((entry) => {
      const cleanTitle = entry.mediaTitle.replace(/\s*\(S\d+:E\d+.*?\)$/i, '').trim();
      const media =
        combinedMediaMap.get(entry.mediaId) ||
        combinedMediaMap.get(`${entry.mediaType}::${cleanTitle.toLowerCase()}`);
      const key = media
        ? `${media.mediaType}:${media.imdbId || (media.tmdbId > 0 ? `tmdb_${media.tmdbId}` : media.id)}`
        : `${entry.mediaType}:${entry.mediaId || cleanTitle.toLowerCase()}`;

      const prev = candidateMap.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        candidateMap.set(key, {
          key,
          mediaId: media?.imdbId || media?.id || entry.mediaId,
          mediaType: entry.mediaType,
          title: media?.title || cleanTitle,
          count: 1,
          existing: media,
        });
      }
    });

    const toHydrate = Array.from(candidateMap.values())
      .filter((c) => {
        if (attemptedHydrateRef.current.has(c.key)) return false;
        if (!c.existing) return true;
        const missingCast = (c.existing.cast || []).length === 0;
        const missingDir = !c.existing.director;
        const missingGenres =
          (c.existing.genres || []).length === 0 ||
          (c.existing.genres.length === 1 && ['Cinema', 'Series'].includes(c.existing.genres[0]));
        return !c.existing.hydrated || missingCast || missingDir || missingGenres;
      })
      .sort((a, b) => {
        if (a.mediaType !== b.mediaType) return a.mediaType === 'tv' ? -1 : 1;
        return b.count - a.count;
      })
      .slice(0, 14);

    if (toHydrate.length === 0) return;

    let cancelled = false;
    setIsHydratingStats(true);

    const runHydration = async () => {
      const resolvedItems: MediaItem[] = [];
      for (let i = 0; i < toHydrate.length; i += 4) {
        if (cancelled) break;
        const batch = toHydrate.slice(i, i + 4);
        const results = await Promise.all(
          batch.map(async (item) => {
            attemptedHydrateRef.current.add(item.key);
            try {
              const tmdbHint =
                item.existing?.tmdbId && item.existing.tmdbId > 0
                  ? item.existing.tmdbId
                  : /^tmdb_(?:movie|tv)_(\d+)$/.test(item.mediaId)
                  ? Number(item.mediaId.split('_').pop())
                  : /^\d+$/.test(item.mediaId)
                  ? Number(item.mediaId)
                  : undefined;
              const imdbHint =
                item.existing?.imdbId ||
                (item.mediaId.startsWith('tt') ? item.mediaId : undefined);
              return await fetchMediaDetailsClient(
                item.mediaId,
                item.mediaType,
                tmdbHint,
                imdbHint,
                item.title
              );
            } catch {
              return null;
            }
          })
        );
        results.forEach((res) => {
          if (res) resolvedItems.push(res);
        });
      }

      if (!cancelled && resolvedItems.length > 0) {
        upsertMediaItems(resolvedItems);
        setLocalHydratedMap((prev) => {
          const next = { ...prev };
          resolvedItems.forEach((m) => {
            next[m.id] = m;
            if (m.imdbId) next[m.imdbId] = m;
          });
          return next;
        });
      }
      if (!cancelled) setIsHydratingStats(false);
    };

    void runHydration();
    return () => {
      cancelled = true;
    };
  }, [isWrappedModalOpen, activeLogsPayload]);

  const wrappedData = useMemo(() => {
    const { activeLogs, isUsingArchiveFallback } = activeLogsPayload;

    let movieLogCount = 0;
    let episodeCount = 0;
    let movieMinutes = 0;
    let seriesMinutes = 0;
    let ratingSum = 0;
    let ratingCount = 0;

    // Rhythm & velocity trackers
    const monthlyCounts = Array.from({ length: 12 }, () => 0);
    const dayCounts = new Map<string, { count: number; titles: Map<string, number> }>();
    const uniqueDayStrings = new Set<string>();

    // Group logs by unique series / film so TV episodes & cross-ID aliases collapse to 1 unique title
    const uniqueGroups = new Map<string, UniqueTitleGroup>();
    const normTitleToGroupKey = new Map<string, string>();
    const normalizeTitleKey = (t: string, type: 'movie' | 'tv') =>
      `${type}::${t.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

    activeLogs.forEach((entry) => {
      const cleanTitle = entry.mediaTitle.replace(/\s*\(S\d+:E\d+.*?\)$/i, '').trim();
      const media =
        combinedMediaMap.get(entry.mediaId) ||
        combinedMediaMap.get(`${entry.mediaType}::${cleanTitle.toLowerCase()}`);

      if (entry.mediaType === 'movie') {
        movieLogCount += 1;
        movieMinutes += media?.runtimeMinutes || 120;
      } else {
        episodeCount += 1;
        seriesMinutes +=
          media?.runtimeMinutes && media.runtimeMinutes > 0 && media.runtimeMinutes < 95
            ? media.runtimeMinutes
            : 45;
      }

      const normRating =
        entry.userRating > 0
          ? entry.userRating > 5
            ? entry.userRating / 2
            : entry.userRating
          : 0;
      if (normRating > 0) {
        ratingSum += normRating;
        ratingCount += 1;
      }

      // Parse date for monthly timeline, streak, and binge velocity
      const dateStr = (entry.watchedAt || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        const monthIdx = Number(dateStr.slice(5, 7)) - 1;
        if (monthIdx >= 0 && monthIdx < 12) {
          monthlyCounts[monthIdx] += 1;
        }
        uniqueDayStrings.add(dateStr);
        const dayEntry = dayCounts.get(dateStr) || { count: 0, titles: new Map() };
        dayEntry.count += 1;
        dayEntry.titles.set(cleanTitle, (dayEntry.titles.get(cleanTitle) || 0) + 1);
        dayCounts.set(dateStr, dayEntry);
      }

      const resolvedTitle = media?.title || cleanTitle;
      const normKey = normalizeTitleKey(resolvedTitle, entry.mediaType);
      const rawUniqueKey = media
        ? `${media.mediaType}:${
            media.imdbId || (media.tmdbId > 0 ? `tmdb_${media.tmdbId}` : media.id)
          }`
        : `${entry.mediaType}:${
            entry.mediaId.startsWith('tt') || entry.mediaId.startsWith('tmdb_')
              ? entry.mediaId
              : cleanTitle.toLowerCase()
          }`;

      const uniqueKey = normTitleToGroupKey.get(normKey) || rawUniqueKey;
      if (!normTitleToGroupKey.has(normKey)) {
        normTitleToGroupKey.set(normKey, uniqueKey);
      }

      const existing = uniqueGroups.get(uniqueKey);
      if (!existing) {
        uniqueGroups.set(uniqueKey, {
          key: uniqueKey,
          mediaId: media?.id || entry.mediaId,
          media,
          mediaType: entry.mediaType,
          title: resolvedTitle,
          posterUrl: media?.posterUrl || entry.posterUrl,
          year: media?.releaseYear || entry.releaseYear,
          entries: [entry],
          episodeCount: entry.mediaType === 'tv' ? 1 : 0,
          maxUserRating: normRating,
          avgUserRating: normRating,
        });
      } else {
        existing.entries.push(entry);
        if (entry.mediaType === 'tv') existing.episodeCount += 1;
        if (!existing.media && media) {
          existing.media = media;
          existing.mediaId = media.id;
          existing.title = media.title;
          existing.posterUrl = media.posterUrl || existing.posterUrl;
        }
        if (normRating > existing.maxUserRating) {
          existing.maxUserRating = normRating;
        }
      }
    });

    // Compute consecutive-day streak
    const sortedDays = Array.from(uniqueDayStrings).sort();
    let longestStreak = sortedDays.length > 0 ? 1 : 0;
    let currentStreak = sortedDays.length > 0 ? 1 : 0;
    for (let i = 1; i < sortedDays.length; i++) {
      const prevMs = Date.parse(`${sortedDays[i - 1]}T00:00:00Z`);
      const currMs = Date.parse(`${sortedDays[i]}T00:00:00Z`);
      const diffDays = Math.round((currMs - prevMs) / 86400000);
      if (diffDays === 1) {
        currentStreak += 1;
        if (currentStreak > longestStreak) longestStreak = currentStreak;
      } else if (diffDays > 1) {
        currentStreak = 1;
      }
    }

    // Peak watching month
    let peakMonthIdx = 0;
    monthlyCounts.forEach((cnt, idx) => {
      if (cnt > monthlyCounts[peakMonthIdx]) peakMonthIdx = idx;
    });
    const peakMonthCount = monthlyCounts[peakMonthIdx] || 0;

    // Biggest binge day
    let biggestBingeDate = '';
    let biggestBingeCount = 0;
    let biggestBingeTitle = '';
    dayCounts.forEach((val, dateStr) => {
      if (val.count > biggestBingeCount) {
        biggestBingeCount = val.count;
        biggestBingeDate = dateStr;
        let topT = '';
        let topC = 0;
        val.titles.forEach((tc, title) => {
          if (tc > topC) {
            topC = tc;
            topT = title;
          }
        });
        biggestBingeTitle = topT;
      }
    });

    // Compute per-group average user rating
    uniqueGroups.forEach((group) => {
      const ratedEntries = group.entries
        .map((e) => (e.userRating > 0 ? (e.userRating > 5 ? e.userRating / 2 : e.userRating) : 0))
        .filter((r) => r > 0);
      if (group.mediaType === 'tv') {
        const seriesCalc = getSeriesCalculatedRating(group.mediaId);
        if (seriesCalc.average && seriesCalc.average > 0) {
          group.avgUserRating = seriesCalc.average;
          return;
        }
      }
      if (ratedEntries.length > 0) {
        group.avgUserRating =
          Math.round((ratedEntries.reduce((a, b) => a + b, 0) / ratedEntries.length) * 10) / 10;
      }
    });

    const genreCounts = new Map<string, number>();
    const directorCounts = new Map<string, { name: string; titleCount: number; episodeCount: number }>();
    const actorCounts = new Map<
      string,
      { name: string; titleCount: number; episodeCount: number; photoUrl?: string }
    >();

    // Count Genres, Directors/Creators, and Cast ONCE per unique Movie / TV Series
    uniqueGroups.forEach((group) => {
      const media = group.media;
      if (!media) return;

      const seenGenres = new Set<string>();
      (media.genres || []).forEach((g) => {
        if (!g || g === 'Cinema' || g === 'Series' || seenGenres.has(g)) return;
        seenGenres.add(g);
        genreCounts.set(g, (genreCounts.get(g) || 0) + 1);
      });

      if (media.director && media.director.toLowerCase() !== 'director') {
        const seenDirs = new Set<string>();
        media.director
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 2)
          .forEach((dirName) => {
            if (seenDirs.has(dirName.toLowerCase())) return;
            seenDirs.add(dirName.toLowerCase());
            const prev = directorCounts.get(dirName);
            directorCounts.set(dirName, {
              name: dirName,
              titleCount: (prev?.titleCount || 0) + 1,
              episodeCount:
                (prev?.episodeCount || 0) + (group.mediaType === 'tv' ? group.episodeCount : 0),
            });
          });
      }

      const seenActors = new Set<string>();
      (media.cast || []).slice(0, 6).forEach((c) => {
        if (!c?.name || seenActors.has(c.name.toLowerCase())) return;
        seenActors.add(c.name.toLowerCase());
        const prev = actorCounts.get(c.name);
        const validPhoto = isRealHeadshot(c.photoUrl) ? c.photoUrl : undefined;
        actorCounts.set(c.name, {
          name: c.name,
          titleCount: (prev?.titleCount || 0) + 1,
          episodeCount:
            (prev?.episodeCount || 0) + (group.mediaType === 'tv' ? group.episodeCount : 0),
          photoUrl: prev?.photoUrl || validPhoto,
        });
      });
    });

    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([genre, count]) => ({ genre, count }));

    const topDirectors = Array.from(directorCounts.values())
      .sort((a, b) => {
        if (b.titleCount !== a.titleCount) return b.titleCount - a.titleCount;
        return b.episodeCount - a.episodeCount;
      })
      .slice(0, 3);

    const topActors = Array.from(actorCounts.values())
      .sort((a, b) => {
        if (b.titleCount !== a.titleCount) return b.titleCount - a.titleCount;
        return b.episodeCount - a.episodeCount;
      })
      .slice(0, 4);

    // Highest-Rated Picks (Slide 4 Hall of Fame + Ticket Top 4 — strictly deduplicated across ID aliases & normalized titles)
    const favSet = new Set(currentUser.favoriteFourIds || []);
    const sortedRankedCandidates = Array.from(uniqueGroups.values())
      .map((group) => {
        const userScore = group.avgUserRating || group.maxUserRating || 0;
        const catalogScore =
          group.media && (group.media.imdbRating || group.media.rating) > 0
            ? Math.round(((group.media.imdbRating || group.media.rating) / 2) * 10) / 10
            : 0;
        const displayRating = userScore > 0 ? userScore : catalogScore;
        const isFav = favSet.has(group.mediaId) || favSet.has(group.media?.imdbId || '');
        return {
          id: group.mediaId,
          imdbId: group.media?.imdbId,
          tmdbId: group.media?.tmdbId,
          title: group.title,
          posterUrl: group.posterUrl,
          rating: displayRating,
          userRated: userScore > 0,
          isFav,
          mediaType: group.mediaType,
          watchWeight: group.entries.length,
          year: group.year,
        };
      })
      .sort((a, b) => {
        if (a.userRated !== b.userRated) return a.userRated ? -1 : 1;
        if (b.rating !== a.rating) return b.rating - a.rating;
        if (a.isFav !== b.isFav) return a.isFav ? -1 : 1;
        return b.watchWeight - a.watchWeight;
      });

    const rankedFavorites: Array<{
      id: string;
      title: string;
      posterUrl: string;
      rating: number;
      userRated: boolean;
      isFav: boolean;
      mediaType: 'movie' | 'tv';
      watchWeight: number;
      year: number;
    }> = [];
    const seenFeaturedIds = new Set<string>();
    const seenFeaturedNormTitles = new Set<string>();

    const registerFeatured = (item: {
      id: string;
      imdbId?: string;
      tmdbId?: number;
      title: string;
      mediaType: 'movie' | 'tv';
    }): boolean => {
      const normTitle = normalizeTitleKey(item.title, item.mediaType);
      const idCandidates = [
        item.id,
        item.imdbId,
        item.tmdbId && item.tmdbId > 0 ? `tmdb_${item.mediaType}_${item.tmdbId}` : undefined,
      ].filter(Boolean) as string[];

      if (seenFeaturedNormTitles.has(normTitle)) return false;
      if (idCandidates.some((cid) => seenFeaturedIds.has(cid))) return false;

      seenFeaturedNormTitles.add(normTitle);
      idCandidates.forEach((cid) => seenFeaturedIds.add(cid));
      return true;
    };

    for (const candidate of sortedRankedCandidates) {
      if (rankedFavorites.length >= 4) break;
      if (!registerFeatured(candidate)) continue;
      rankedFavorites.push(candidate);
    }

    // Fill remaining Hall of Fame slots from Top 4 Showcase if < 4
    if (rankedFavorites.length < 4 && (currentUser.topFour || []).length > 0) {
      for (const tf of currentUser.topFour || []) {
        if (rankedFavorites.length >= 4) break;
        const m = combinedMediaMap.get(tf.id);
        if (
          !registerFeatured({
            id: tf.id,
            imdbId: tf.imdbId || m?.imdbId,
            tmdbId: tf.tmdbId || m?.tmdbId,
            title: m?.title || tf.title,
            mediaType: tf.mediaType,
          })
        ) {
          continue;
        }
        const catalogScore =
          m && (m.imdbRating || m.rating) > 0
            ? Math.round(((m.imdbRating || m.rating) / 2) * 10) / 10
            : 4.5;
        rankedFavorites.push({
          id: tf.id,
          title: m?.title || tf.title,
          posterUrl: m?.posterUrl || tf.posterUrl,
          rating: catalogScore,
          userRated: false,
          isFav: true,
          mediaType: tf.mediaType,
          watchWeight: 1,
          year: tf.releaseYear || 2024,
        });
      }
    }

    const movieCount = Array.from(uniqueGroups.values()).filter((g) => g.mediaType === 'movie').length;
    const seriesCount = Array.from(uniqueGroups.values()).filter((g) => g.mediaType === 'tv').length;
    const uniqueTitleCount = uniqueGroups.size;
    const totalMinutes = movieMinutes + seriesMinutes;
    const totalHours = Math.round(totalMinutes / 60);
    const filmHoursPct =
      totalMinutes > 0 ? Math.round((movieMinutes / totalMinutes) * 100) : 50;
    const seriesHoursPct = totalMinutes > 0 ? 100 - filmHoursPct : 50;
    const avgRating = ratingCount > 0 ? ratingSum / ratingCount : 0;

    // Archetype + 3-trait breakdown
    let personaTitle = 'Midnight Auteur';
    let personaDesc =
      'Drawn to bold storytelling, atmospheric worlds, and unforgettable performances.';
    if (episodeCount > movieLogCount * 2) {
      personaTitle = 'Binge Architect';
      personaDesc =
        'Lives for serialized tension, deep lore, and finishing entire seasons in a weekend.';
    } else if (
      topGenres[0]?.genre === 'Science Fiction' ||
      topGenres[0]?.genre === 'Sci-Fi' ||
      topGenres[0]?.genre === 'Sci-Fi & Fantasy'
    ) {
      personaTitle = 'Futurist Explorer';
      personaDesc =
        'Drawn to cosmic scale, high-concept sci-fi, and boundary-pushing soundscapes.';
    } else if (avgRating >= 4.2 && movieCount >= 3) {
      personaTitle = 'Critique Purist';
      personaDesc =
        'Curates high-craft cinema and rewards precision filmmaking with discerning scores.';
    }

    const traits: Array<{ label: string; detail: string }> = [
      episodeCount > movieLogCount
        ? {
            label: 'Serialized Devotee',
            detail: `${seriesCount} series · ${episodeCount} eps`,
          }
        : {
            label: 'Theatrical Purist',
            detail: `${movieCount} feature films`,
          },
      {
        label: `${topGenres[0]?.genre || 'Cinema'} Explorer`,
        detail: `${topGenres[0]?.count || uniqueTitleCount} ${
          (topGenres[0]?.count || uniqueTitleCount) === 1 ? 'title' : 'titles'
        }`,
      },
      avgRating >= 4.0
        ? {
            label: 'Generous Critic',
            detail: `★ ${avgRating.toFixed(1)} avg score`,
          }
        : avgRating > 0
        ? {
            label: 'Discerning Eye',
            detail: `★ ${avgRating.toFixed(1)} avg score`,
          }
        : {
            label: 'Archive Collector',
            detail: `${longestStreak}d peak streak`,
          },
    ];

    const collagePosters = Array.from(
      new Set([
        ...rankedFavorites.map((f) => resolvePosterUrl(f.id, f.posterUrl)),
        ...Array.from(uniqueGroups.values())
          .slice(0, 6)
          .map((g) => resolvePosterUrl(g.mediaId, g.posterUrl)),
      ])
    )
      .filter(Boolean)
      .slice(0, 4);

    return {
      isUsingArchiveFallback,
      totalLogs: activeLogs.length,
      uniqueTitleCount,
      movieCount,
      movieLogCount,
      seriesCount,
      episodeCount,
      totalHours,
      filmHoursPct,
      seriesHoursPct,
      avgRating,
      monthlyCounts,
      peakMonthName: peakMonthCount > 0 ? FULL_MONTH_NAMES[peakMonthIdx] : '2026',
      peakMonthShort: peakMonthCount > 0 ? MONTH_LABELS[peakMonthIdx] : '—',
      peakMonthCount,
      longestStreak,
      biggestBingeDate: biggestBingeDate ? formatShortDateLabel(biggestBingeDate) : '—',
      biggestBingeCount,
      biggestBingeTitle,
      topGenres,
      topDirectors,
      topActors,
      topFavorites: rankedFavorites,
      personaTitle,
      personaDesc,
      traits,
      collagePosters,
    };
  }, [activeLogsPayload, combinedMediaMap, currentUser, getSeriesCalculatedRating, resolvePosterUrl]);

  const goNext = useCallback(() => {
    setSlideIndex((curr) => {
      if (curr >= TOTAL_SLIDES - 1) return curr;
      setDirection(1);
      return curr + 1;
    });
  }, []);

  const goPrev = useCallback(() => {
    setSlideIndex((curr) => {
      if (curr <= 0) return curr;
      setDirection(-1);
      return curr - 1;
    });
  }, []);

  const jumpToSlide = (idx: number) => {
    setDirection(idx >= slideIndex ? 1 : -1);
    setSlideIndex(idx);
  };

  // Auto-advance timer with pause & hold-to-pause support
  useEffect(() => {
    if (!isWrappedModalOpen) return;
    if (slideIndex >= TOTAL_SLIDES - 1) {
      setSlideProgress(1);
      return;
    }
    if (isPaused || isHolding) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const delta = now - lastTs;
      lastTs = now;
      elapsedMsRef.current += delta;
      const pct = Math.min(1, elapsedMsRef.current / SLIDE_DURATION_MS);
      setSlideProgress(pct);

      if (pct >= 1) {
        elapsedMsRef.current = 0;
        setDirection(1);
        setSlideIndex((prev) => Math.min(TOTAL_SLIDES - 1, prev + 1));
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isWrappedModalOpen, slideIndex, isPaused, isHolding]);

  // Animated odometer count-up on Slide 1
  useEffect(() => {
    if (!isWrappedModalOpen || slideIndex !== 0) return;
    const duration = 900;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimHours(Math.round(eased * wrappedData.totalHours));
      setAnimFilms(Math.round(eased * wrappedData.movieCount));
      setAnimSeries(Math.round(eased * wrappedData.seriesCount));
      setAnimEpisodes(Math.round(eased * wrappedData.episodeCount));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isWrappedModalOpen,
    slideIndex,
    wrappedData.totalHours,
    wrappedData.movieCount,
    wrappedData.seriesCount,
    wrappedData.episodeCount,
  ]);

  if (!isWrappedModalOpen) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, [data-no-story-tap="true"]')) return;
    pointerDownTimeRef.current = performance.now();
    isHoldingRef.current = false;
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    holdTimerRef.current = window.setTimeout(() => {
      isHoldingRef.current = true;
      setIsHolding(true);
    }, 170);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    const wasHolding = isHoldingRef.current;
    isHoldingRef.current = false;
    setIsHolding(false);

    if (wasHolding) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, [data-no-story-tap="true"]')) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.3) {
      goPrev();
    } else {
      goNext();
    }
  };

  const handlePointerCancel = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    isHoldingRef.current = false;
    setIsHolding(false);
  };

  const handleShareSummary = async () => {
    const text = `My 2026 Pulse Wrapped (${currentUser.handle}): ${wrappedData.totalHours}h watched across ${wrappedData.movieCount} films & ${wrappedData.seriesCount} series (${wrappedData.episodeCount} episodes) · #1 Genre: ${
      wrappedData.topGenres[0]?.genre || 'Cinema'
    } · Archetype: ${wrappedData.personaTitle}`;

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'My 2026 Pulse Wrapped',
          text,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadTicketPng = async () => {
    if (isDownloadingCard) return;
    setIsDownloadingCard(true);
    try {
      const W = 900;
      const H = 1480;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Deep cinema backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#141418');
      bgGrad.addColorStop(0.5, '#09090B');
      bgGrad.addColorStop(1, '#040406');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const halo = ctx.createRadialGradient(W / 2, 320, 40, W / 2, 320, 520);
      halo.addColorStop(0, 'rgba(250, 204, 21, 0.2)');
      halo.addColorStop(1, 'rgba(250, 204, 21, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, W, H);

      // Ticket outer card
      const tx = 44;
      const ty = 44;
      const tw = W - 88;
      const th = H - 88;
      drawRoundedRect(ctx, tx, ty, tw, th, 36);
      ctx.fillStyle = '#0D0D11';
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Ticket side notch perforations at y = 1090
      const notchY = 1090;
      ctx.save();
      ctx.fillStyle = '#050507';
      ctx.beginPath();
      ctx.arc(tx, notchY, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(tx + tw, notchY, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([12, 12]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx + 36, notchY);
      ctx.lineTo(tx + tw - 36, notchY);
      ctx.stroke();
      ctx.restore();

      // Play-Pulse vector emblem + PULSE header
      drawPlayPulseLogoCanvas(ctx, 84, 84, 52, 42, '#0D0D11');
      ctx.fillStyle = '#FACC15';
      ctx.font = '900 30px system-ui, -apple-system, sans-serif';
      ctx.fillText('PULSE', 148, 116);

      drawRoundedRect(ctx, W - 296, 86, 212, 42, 21);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FACC15';
      ctx.font = '800 17px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('2026 ADMIT ONE', W - 190, 113);
      ctx.textAlign = 'left';

      // Preload avatar & top 4 posters via CORS Blob + /api/image-proxy + TMDB fallback
      const ticketFavorites = wrappedData.topFavorites.slice(0, 4);
      const [avatarImg, ...posterImgs] = await Promise.all([
        preloadTicketBitmap(currentUser.avatarUrl),
        ...ticketFavorites.map((f) =>
          preloadTicketPosterWithFallback(f, resolvePosterUrl(f.id, f.posterUrl))
        ),
      ]);

      // Member identity row
      const avX = 84;
      const avY = 166;
      const avSize = 84;
      ctx.save();
      ctx.beginPath();
      ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
      ctx.clip();
      if (avatarImg) {
        drawCoverBitmap(ctx, avatarImg, avX, avY, avSize, avSize);
      } else {
        ctx.fillStyle = '#18181b';
        ctx.fillRect(avX, avY, avSize, avSize);
        ctx.fillStyle = '#FACC15';
        ctx.font = '900 30px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(getInitials(currentUser.name), avX + avSize / 2, avY + 52);
        ctx.textAlign = 'left';
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 32px system-ui, -apple-system, sans-serif';
      ctx.fillText(currentUser.name || 'Pulse Member', 188, 202);
      ctx.fillStyle = '#FACC15';
      ctx.font = '700 21px ui-monospace, monospace';
      ctx.fillText(currentUser.handle || '@member', 188, 234);

      // Top 4 Posters strip
      const posterY = 294;
      const posterW = 166;
      const posterH = 249;
      const pGap = 22;
      const pStartX = (W - (posterW * 4 + pGap * 3)) / 2;

      for (let i = 0; i < 4; i++) {
        const px = pStartX + i * (posterW + pGap);
        const fav = ticketFavorites[i];
        const pImg = posterImgs[i];

        ctx.save();
        drawRoundedRect(ctx, px, posterY, posterW, posterH, 16);
        ctx.clip();
        if (pImg) {
          drawCoverBitmap(ctx, pImg, px, posterY, posterW, posterH);
        } else {
          const fallbackGrad = ctx.createLinearGradient(px, posterY, px, posterY + posterH);
          fallbackGrad.addColorStop(0, '#27272a');
          fallbackGrad.addColorStop(1, '#09090b');
          ctx.fillStyle = fallbackGrad;
          ctx.fillRect(px, posterY, posterW, posterH);
          ctx.fillStyle = '#FACC15';
          ctx.font = '800 16px system-ui, sans-serif';
          ctx.textAlign = 'center';
          drawWrappedCenterText(
            ctx,
            fav?.title || 'PULSE',
            px + posterW / 2,
            posterY + posterH / 2,
            posterW - 24,
            22
          );
          ctx.textAlign = 'left';
        }
        ctx.restore();

        drawRoundedRect(ctx, px, posterY, posterW, posterH, 16);
        ctx.strokeStyle = i === 0 ? 'rgba(250, 204, 21, 0.85)' : 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = i === 0 ? 3 : 1.5;
        ctx.stroke();
      }

      // Archetype Banner
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FACC15';
      ctx.font = '700 18px ui-monospace, monospace';
      ctx.fillText('2026 CINEPHILE ARCHETYPE', W / 2, 608);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 54px system-ui, -apple-system, sans-serif';
      ctx.fillText(wrappedData.personaTitle.toUpperCase(), W / 2, 672);

      // Stats 2x2 Grid
      ctx.textAlign = 'left';
      const statCards = [
        { label: 'HOURS WATCHED', value: `${wrappedData.totalHours}h`, accent: true },
        {
          label: 'UNIQUE TITLES',
          value: `${wrappedData.movieCount} Films · ${wrappedData.seriesCount} Series`,
          accent: false,
        },
        { label: 'EPISODES LOGGED', value: `${wrappedData.episodeCount} Episodes`, accent: false },
        {
          label: 'TOP GENRE',
          value: wrappedData.topGenres[0]?.genre || 'Cinema',
          accent: true,
        },
      ];

      const boxW = 352;
      const boxH = 128;
      const boxGap = 28;
      const gridStartX = (W - (boxW * 2 + boxGap)) / 2;
      const gridStartY = 736;

      statCards.forEach((sc, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const bx = gridStartX + col * (boxW + boxGap);
        const by = gridStartY + row * (boxH + boxGap);

        drawRoundedRect(ctx, bx, by, boxW, boxH, 20);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#9BA1A6';
        ctx.font = '800 15px ui-monospace, monospace';
        ctx.fillText(sc.label, bx + 24, by + 44);

        ctx.fillStyle = sc.accent ? '#FACC15' : '#FFFFFF';
        ctx.font = '900 28px system-ui, -apple-system, sans-serif';
        ctx.fillText(sc.value, bx + 24, by + 92, boxW - 48);
      });

      // Ticket stub barcode & footer below notch
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 22px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `Peak Month: ${wrappedData.peakMonthName} · ${wrappedData.longestStreak}d Streak`,
        W / 2,
        1172
      );

      // Faux cinema ticket barcode lines
      const barStartX = 180;
      const barW = W - 360;
      const barY = 1216;
      let cursor = barStartX;
      let idxBar = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      while (cursor < barStartX + barW) {
        const stripeW = ((idxBar * 7 + 3) % 6) + 2;
        const gapW = ((idxBar * 5 + 2) % 5) + 3;
        if (cursor + stripeW <= barStartX + barW) {
          ctx.fillRect(cursor, barY, stripeW, 74);
        }
        cursor += stripeW + gapW;
        idxBar += 1;
      }

      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '700 16px ui-monospace, monospace';
      ctx.fillText('TRACKED ON PULSE · YEAR IN FRAME 2026', W / 2, 1348);

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `pulse-2026-ticket-${(currentUser.handle || 'member').replace(/^@/, '')}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setIsDownloadingCard(false);
    }
  };

  const genreTheme = getGenreThemeGradient(wrappedData.topGenres[0]?.genre);
  const maxMonthCount = Math.max(1, ...wrappedData.monthlyCounts);

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-[#070709]/95 backdrop-blur-xl sm:p-4 animate-in fade-in duration-200">
      <div className="relative w-full h-full sm:max-w-[440px] sm:h-[92vh] sm:max-h-[820px] flex flex-col bg-[#09090B] sm:border border-[#F5C518]/35 sm:rounded-3xl shadow-[0_0_90px_rgba(250,204,21,0.14)] overflow-hidden">
        {/* Ambient Blurred Poster Collage Backdrop */}
        {wrappedData.collagePosters.length > 0 && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
            <div className="grid grid-cols-2 grid-rows-2 w-full h-full opacity-25 blur-3xl scale-125">
              {wrappedData.collagePosters.map((src, i) => (
                <img
                  key={`bg_collage_${i}`}
                  src={src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ))}
            </div>
            <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-[#09090B]/80 to-black/95" />
          </div>
        )}

        {/* Genre DNA Dynamic Color Backdrop on Slide 3 */}
        {slideIndex === 2 && (
          <div
            className={`absolute inset-0 pointer-events-none z-0 bg-gradient-to-b ${genreTheme.overlayClass} opacity-90 transition-colors duration-500`}
          />
        )}

        {/* Subtle Film Grain Texture */}
        <svg
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none z-10 opacity-[0.045] mix-blend-overlay"
        >
          <filter id="wrapped-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch" />
          </filter>
          <rect width="100%" height="100%" filter="url(#wrapped-grain)" />
        </svg>

        {/* Slide 1 Sweeping Golden Spotlight Beams */}
        {slideIndex === 0 && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
            <motion.div
              initial={{ opacity: 0.1, x: -140, rotate: -22 }}
              animate={{ opacity: [0.18, 0.34, 0.18], x: [-140, 120, -140] }}
              transition={{ duration: 7.5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-24 left-1/4 w-44 h-[140%] bg-gradient-to-b from-[#FACC15]/25 via-[#FACC15]/5 to-transparent blur-2xl"
            />
            <motion.div
              initial={{ opacity: 0.08, x: 140, rotate: 20 }}
              animate={{ opacity: [0.12, 0.26, 0.12], x: [140, -110, 140] }}
              transition={{ duration: 8.5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-24 right-1/4 w-36 h-[140%] bg-gradient-to-b from-amber-300/20 via-amber-500/5 to-transparent blur-2xl"
            />
          </div>
        )}

        {/* Top 7-Bar Story Progress Track + Header Controls */}
        <div className="relative shrink-0 px-4 pt-4 pb-2 space-y-3 bg-gradient-to-b from-black/90 via-black/50 to-transparent z-30">
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: TOTAL_SLIDES }).map((_, idx) => {
              const scaleX =
                idx < slideIndex ? 1 : idx === slideIndex ? slideProgress : 0;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => jumpToSlide(idx)}
                  aria-label={`Go to slide ${idx + 1}`}
                  className="h-1.5 rounded-full bg-white/20 overflow-hidden"
                >
                  <motion.div
                    initial={false}
                    animate={{ scaleX }}
                    transition={{ duration: 0.06, ease: 'linear' }}
                    className="h-full w-full origin-left bg-[#FACC15] rounded-full"
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <PlayPulseLogo className="w-6 h-5 shrink-0" cutoutColor="#09090B" />
              <span className="text-[11px] font-black uppercase tracking-widest text-[#FACC15] truncate">
                2026 Wrapped
              </span>
              {(isPaused || isHolding) && slideIndex < TOTAL_SLIDES - 1 && (
                <span className="text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-white shrink-0">
                  Paused
                </span>
              )}
              {wrappedData.isUsingArchiveFallback && !isPaused && !isHolding && (
                <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-white/10 text-white/75 shrink-0">
                  Archive
                </span>
              )}
              {isHydratingStats && (
                <Loader2 className="w-3 h-3 animate-spin text-[#FACC15]/80 shrink-0" />
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {slideIndex < TOTAL_SLIDES - 1 && (
                <button
                  type="button"
                  onClick={() => setIsPaused((p) => !p)}
                  aria-label={isPaused ? 'Resume story' : 'Pause story'}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
                >
                  {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setWrappedModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-[#FACC15] hover:text-black text-white flex items-center justify-center transition-colors"
                aria-label="Close 2026 Wrapped"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Main Interactive Story Stage (Tap Left/Right + Hold to Pause) */}
        <div
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          className="relative z-20 flex-1 overflow-y-auto px-5 sm:px-6 pb-6 pt-2 flex flex-col justify-center no-scrollbar select-none cursor-pointer touch-pan-y"
        >
          <AnimatePresence mode="wait" custom={direction}>
            {/* SLIDE 1: OPENING TITLE SEQUENCE */}
            {slideIndex === 0 && (
              <motion.div
                key="slide_0"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -direction * 28 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="space-y-6 text-center"
              >
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4 }}
                  className="space-y-2"
                >
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FACC15]/15 border border-[#FACC15]/40 text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-[#FACC15]">
                    <Sparkles className="w-3 h-3" />
                    2026 Premiere
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white uppercase leading-none">
                    Your Year in Frame
                  </h2>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.45, delay: 0.1 }}
                  className="py-2"
                >
                  <div className="text-6xl sm:text-7xl font-black font-mono tabular-nums text-[#FACC15] drop-shadow-[0_0_28px_rgba(250,204,21,0.4)]">
                    {animHours}h
                  </div>
                  <p className="text-xs font-mono uppercase tracking-[0.2em] text-[#9BA1A6] mt-1">
                    Total Hours Watched
                  </p>
                </motion.div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-2xl bg-black/65 backdrop-blur-md border border-white/[0.12]">
                    <Film className="w-4 h-4 text-[#FACC15] mx-auto mb-1.5" />
                    <span className="text-xl font-black font-mono tabular-nums text-white block leading-none">
                      {animFilms}
                    </span>
                    <span className="text-[10px] text-[#9BA1A6] uppercase tracking-wider block mt-1.5">
                      Unique Films
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-black/65 backdrop-blur-md border border-white/[0.12]">
                    <Tv className="w-4 h-4 text-amber-200 mx-auto mb-1.5" />
                    <span className="text-xl font-black font-mono tabular-nums text-white block leading-none">
                      {animSeries}
                    </span>
                    <span className="text-[10px] text-[#9BA1A6] uppercase tracking-wider block mt-1.5">
                      Unique Series
                    </span>
                  </div>

                  <div className="p-3 rounded-2xl bg-black/65 backdrop-blur-md border border-white/[0.12]">
                    <Star className="w-4 h-4 text-[#FACC15] fill-current mx-auto mb-1.5" />
                    <span className="text-xl font-black font-mono tabular-nums text-white block leading-none">
                      {animEpisodes}
                    </span>
                    <span className="text-[10px] text-[#9BA1A6] uppercase tracking-wider block mt-1.5">
                      Episodes Logged
                    </span>
                  </div>
                </div>

                {wrappedData.avgRating > 0 && (
                  <p className="text-xs text-white/75 font-mono">
                    Average Rating Given:{' '}
                    <span className="text-[#FACC15] font-bold">
                      ★ {wrappedData.avgRating.toFixed(1)} / 5.0
                    </span>
                  </p>
                )}
              </motion.div>
            )}

            {/* SLIDE 2: WATCHING RHYTHM & BINGE VELOCITY */}
            {slideIndex === 1 && (
              <motion.div
                key="slide_1"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -direction * 28 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="space-y-5"
              >
                <div className="text-center space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#9BA1A6]">
                    Watching Rhythm
                  </span>
                  <h3 className="text-2xl sm:text-3xl font-black text-white uppercase tracking-tight">
                    Binge Velocity
                  </h3>
                  <p className="text-xs text-[#FACC15] font-semibold">
                    Peak Month: {wrappedData.peakMonthName} ({wrappedData.peakMonthCount} logs)
                  </p>
                </div>

                {/* Monthly Timeline Bar Chart */}
                <div className="p-4 rounded-2xl bg-black/70 border border-white/[0.12]">
                  <div className="h-28 flex items-end justify-between gap-1.5">
                    {wrappedData.monthlyCounts.map((cnt, idx) => {
                      const heightPct = cnt > 0 ? Math.max(14, Math.round((cnt / maxMonthCount) * 100)) : 6;
                      const isPeak = cnt > 0 && cnt === maxMonthCount;
                      return (
                        <div key={MONTH_LABELS[idx]} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <motion.div
                            initial={{ height: '0%' }}
                            animate={{ height: `${heightPct}%` }}
                            transition={{ duration: 0.55, delay: idx * 0.035, ease: 'easeOut' }}
                            className={`w-full rounded-t-md ${
                              isPeak
                                ? 'bg-[#FACC15] shadow-[0_0_12px_rgba(250,204,21,0.5)]'
                                : cnt > 0
                                ? 'bg-white/45'
                                : 'bg-white/10'
                            }`}
                          />
                          <span
                            className={`text-[9px] font-mono ${
                              isPeak ? 'text-[#FACC15] font-bold' : 'text-[#9BA1A6]'
                            }`}
                          >
                            {MONTH_LABELS[idx].slice(0, 1)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Streak & Biggest Binge Day */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3.5 rounded-2xl bg-black/70 border border-white/[0.12] space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-[#FACC15]">
                      <Flame className="w-3.5 h-3.5" />
                      <span>Longest Streak</span>
                    </div>
                    <div className="text-2xl font-black font-mono tabular-nums text-white">
                      {wrappedData.longestStreak}{' '}
                      <span className="text-xs font-normal text-[#9BA1A6]">
                        {wrappedData.longestStreak === 1 ? 'day' : 'days'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-black/70 border border-white/[0.12] space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-amber-200">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Biggest Binge</span>
                    </div>
                    <div className="text-2xl font-black font-mono tabular-nums text-white">
                      {wrappedData.biggestBingeCount}{' '}
                      <span className="text-xs font-normal text-[#9BA1A6]">
                        on {wrappedData.biggestBingeDate}
                      </span>
                    </div>
                    {wrappedData.biggestBingeTitle && (
                      <p className="text-[10px] text-[#9BA1A6] truncate">
                        {wrappedData.biggestBingeTitle}
                      </p>
                    )}
                  </div>
                </div>

                {/* Film vs Series Time Split Bar */}
                <div className="p-3.5 rounded-2xl bg-black/70 border border-white/[0.12] space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono font-bold">
                    <span className="text-[#FACC15]">FILMS {wrappedData.filmHoursPct}%</span>
                    <span className="text-white/80">SERIES {wrappedData.seriesHoursPct}%</span>
                  </div>
                  <div className="w-full h-3 rounded-full bg-white/10 overflow-hidden flex">
                    <motion.div
                      initial={{ width: '50%' }}
                      animate={{ width: `${wrappedData.filmHoursPct}%` }}
                      transition={{ duration: 0.7, ease: 'easeOut' }}
                      className="h-full bg-[#FACC15]"
                    />
                    <motion.div
                      initial={{ width: '50%' }}
                      animate={{ width: `${wrappedData.seriesHoursPct}%` }}
                      transition={{ duration: 0.7, ease: 'easeOut' }}
                      className="h-full bg-white/60"
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {/* SLIDE 3: GENRE DNA */}
            {slideIndex === 2 && (
              <motion.div
                key="slide_2"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -direction * 28 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="space-y-5"
              >
                <div className="text-center space-y-2">
                  <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#9BA1A6]">
                    The Worlds You Lived In
                  </span>
                  <h3 className="text-3xl sm:text-4xl font-black text-[#FACC15] tracking-tight">
                    {wrappedData.topGenres[0]?.genre || 'Cinema'}
                  </h3>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] font-bold uppercase tracking-wider text-white">
                    Signature Vibe: {genreTheme.vibeBadge}
                  </span>
                </div>

                <div className="space-y-3.5 p-4 rounded-2xl bg-black/55 backdrop-blur-md border border-white/[0.12]">
                  {wrappedData.topGenres.length === 0 ? (
                    <p className="text-xs text-center text-[#9BA1A6]">
                      Log more movies and series to reveal your genre DNA.
                    </p>
                  ) : (
                    wrappedData.topGenres.map((g, idx) => {
                      const max = wrappedData.topGenres[0].count || 1;
                      const pct = Math.max(18, Math.round((g.count / max) * 100));
                      return (
                        <div key={g.genre} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-white">
                              #{idx + 1} {g.genre}
                            </span>
                            <span className="font-mono tabular-nums text-[#FACC15]">
                              {g.count} {g.count === 1 ? 'title' : 'titles'}
                            </span>
                          </div>
                          <div className="w-full h-3 rounded-full bg-white/[0.1] overflow-hidden">
                            <motion.div
                              initial={{ width: '0%' }}
                              animate={{ width: `${pct}%` }}
                              transition={{ duration: 0.65, delay: idx * 0.1, ease: 'easeOut' }}
                              className="h-full bg-gradient-to-r from-amber-500 to-[#FACC15] rounded-full shadow-[0_0_12px_rgba(250,204,21,0.45)]"
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <p className="text-[11px] text-center font-mono text-[#9BA1A6]">
                  Counted once per unique film &amp; series watched
                </p>
              </motion.div>
            )}

            {/* SLIDE 4: 2026 HALL OF FAME (3D TILTED FAN-OUT + SPOTLIGHT) */}
            {slideIndex === 3 && (
              <motion.div
                key="slide_3"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -direction * 28 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="space-y-4"
              >
                <div className="text-center space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#9BA1A6]">
                    2026 Hall of Fame
                  </span>
                  <h3 className="text-2xl font-black text-white uppercase tracking-tight">
                    Your Crown Jewels
                  </h3>
                </div>

                {wrappedData.topFavorites.length === 0 ? (
                  <p className="text-xs text-center text-[#9BA1A6]">
                    Rate titles in your Diary to spotlight your 2026 Hall of Fame.
                  </p>
                ) : (
                  <>
                    {/* Fanned 3D Poster Deck */}
                    <div
                      data-no-story-tap="true"
                      className="flex items-center justify-center gap-2 sm:gap-2.5 pt-1"
                    >
                      {wrappedData.topFavorites.map((fav, idx) => {
                        const isSelected = idx === activeHofIndex;
                        const tiltAngles = [-6, -2, 2, 6];
                        const tilt = isSelected ? 0 : tiltAngles[idx] || 0;
                        return (
                          <motion.button
                            key={fav.id}
                            type="button"
                            onClick={() => setActiveHofIndex(idx)}
                            initial={{ opacity: 0, y: 18, rotate: tilt }}
                            animate={{
                              opacity: isSelected ? 1 : 0.72,
                              y: isSelected ? -6 : 4,
                              scale: isSelected ? 1.07 : 0.94,
                              rotate: tilt,
                            }}
                            transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                            className={`relative w-[22%] aspect-[2/3] rounded-xl overflow-hidden border transition-shadow ${
                              isSelected
                                ? 'border-[#FACC15] shadow-[0_0_24px_rgba(250,204,21,0.45)] z-20'
                                : 'border-white/20 hover:border-white/40 z-10'
                            }`}
                          >
                            <img
                              src={resolvePosterUrl(fav.id, fav.posterUrl)}
                              alt={fav.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-mono font-black text-[#FACC15]">
                              #{idx + 1}
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>

                    {/* Active Spotlight Card */}
                    {(() => {
                      const active = wrappedData.topFavorites[activeHofIndex] || wrappedData.topFavorites[0];
                      return (
                        <motion.div
                          key={active.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22 }}
                          className="p-3.5 rounded-2xl bg-black/80 backdrop-blur-md border border-[#FACC15]/40 flex items-center gap-3.5 shadow-2xl"
                        >
                          <img
                            src={resolvePosterUrl(active.id, active.posterUrl)}
                            alt={active.title}
                            referrerPolicy="no-referrer"
                            className="w-16 aspect-[2/3] rounded-lg object-cover border border-white/15 shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <span className="inline-block px-2 py-0.5 rounded-full bg-[#FACC15]/15 border border-[#FACC15]/40 text-[#FACC15] text-[10px] font-mono font-bold uppercase tracking-wider">
                              {HALL_OF_FAME_SUPERLATIVES[activeHofIndex] || `#${activeHofIndex + 1} Pick`}
                            </span>
                            <h4 className="text-base font-black text-white truncate">{active.title}</h4>
                            <div className="flex items-center gap-2 text-xs font-mono text-[#9BA1A6]">
                              <span>{active.year}</span>
                              <span>·</span>
                              <span className="uppercase">
                                {active.mediaType === 'tv' ? 'Series' : 'Film'}
                              </span>
                              {active.rating > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#FACC15] font-black">
                                    ★ {active.rating.toFixed(1)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      );
                    })()}
                  </>
                )}
              </motion.div>
            )}

            {/* SLIDE 5: DIRECTORS & CAST ("THE AUTEURS & ICONS") */}
            {slideIndex === 4 && (
              <motion.div
                key="slide_4"
                initial={{ opacity: 0, x: direction * 28 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -direction * 28 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="space-y-4"
              >
                <div className="text-center space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#9BA1A6]">
                    The Auteurs &amp; Icons
                  </span>
                  <h3 className="text-2xl font-black text-white uppercase tracking-tight">
                    Most Featured Talent
                  </h3>
                </div>

                <div className="space-y-3">
                  <div className="p-4 rounded-2xl bg-black/75 backdrop-blur-md border border-white/[0.12]">
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#FACC15] block mb-2.5">
                      Top Directors &amp; Creators
                    </span>
                    {wrappedData.topDirectors.length === 0 ? (
                      <p className="text-xs text-[#9BA1A6]">Watch more titles to unlock creator stats.</p>
                    ) : (
                      <div className="space-y-2">
                        {wrappedData.topDirectors.map((d, i) => (
                          <div key={d.name} className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-white truncate">
                              #{i + 1} {d.name}
                            </span>
                            <span className="font-mono text-[#9BA1A6] shrink-0 tabular-nums">
                              {d.titleCount} {d.titleCount === 1 ? 'title' : 'titles'}
                              {d.episodeCount > 0 ? ` · ${d.episodeCount} eps` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="p-4 rounded-2xl bg-black/75 backdrop-blur-md border border-white/[0.12]">
                    <span className="text-[10px] font-black uppercase tracking-widest text-[#FACC15] block mb-2.5">
                      Starring On Your Screen
                    </span>
                    {wrappedData.topActors.length === 0 ? (
                      <p className="text-xs text-[#9BA1A6]">Watch more titles to unlock cast stats.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {wrappedData.topActors.map((a) => (
                          <div key={a.name} className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {a.photoUrl ? (
                                <img
                                  src={a.photoUrl}
                                  alt={a.name}
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-full object-cover object-[50%_18%] border border-[#FACC15]/45 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-zinc-900 border border-white/15 text-[#FACC15] text-[10px] font-black flex items-center justify-center shrink-0">
                                  {getInitials(a.name)}
                                </div>
                              )}
                              <span className="font-bold text-white truncate">{a.name}</span>
                            </div>
                            <span className="font-mono text-[#9BA1A6] shrink-0 tabular-nums">
                              {a.titleCount} {a.titleCount === 1 ? 'title' : 'titles'}
                              {a.episodeCount > 0 ? ` · ${a.episodeCount} eps` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {/* SLIDE 6: 2026 CINEPHILE ARCHETYPE (3D CARD-FLIP REVEAL) */}
            {slideIndex === 5 && (
              <motion.div
                key="slide_5"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="space-y-4 [perspective:1100px]"
              >
                <div className="text-center space-y-1">
                  <span className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#9BA1A6]">
                    Your 2026 Cinephile Archetype
                  </span>
                </div>

                <motion.div
                  initial={{ rotateY: 180, scale: 0.9, opacity: 0 }}
                  animate={{ rotateY: 0, scale: 1, opacity: 1 }}
                  transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
                  className="relative p-5 rounded-3xl bg-gradient-to-br from-[#1B1810] via-[#0B0B0E] to-[#050507] border border-[#FACC15]/55 shadow-[0_0_55px_rgba(250,204,21,0.22)] text-center space-y-4"
                >
                  <div className="w-14 h-14 rounded-2xl bg-[#FACC15]/15 border border-[#FACC15]/40 mx-auto flex items-center justify-center shadow-[0_0_24px_rgba(250,204,21,0.25)]">
                    <Award className="w-7 h-7 text-[#FACC15]" />
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FACC15]">
                      Class Unlocked
                    </span>
                    <h3 className="text-3xl font-black uppercase tracking-tight text-white">
                      {wrappedData.personaTitle}
                    </h3>
                    <p className="text-xs text-[#CBD5E1] leading-relaxed max-w-xs mx-auto">
                      {wrappedData.personaDesc}
                    </p>
                  </div>

                  {/* 3-Trait Breakdown */}
                  <div className="grid grid-cols-1 gap-2 text-left pt-1">
                    {wrappedData.traits.map((tr) => (
                      <div
                        key={tr.label}
                        className="px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/[0.1] flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-bold text-white">{tr.label}</span>
                        <span className="text-[11px] font-mono text-[#FACC15] shrink-0">
                          {tr.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              </motion.div>
            )}

            {/* SLIDE 7: COLLECTIBLE SHAREABLE CINEMA TICKET CARD */}
            {slideIndex === 6 && (
              <motion.div
                key="slide_6"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.3, ease: 'easeOut' }}
                className="space-y-3"
              >
                {/* Vertical Perforated Cinema Ticket */}
                <div className="relative rounded-3xl bg-gradient-to-br from-[#161510] via-[#0B0B0E] to-[#050507] border border-[#FACC15]/55 shadow-[0_0_45px_rgba(250,204,21,0.16)] overflow-hidden">
                  {/* Top Ticket Body */}
                  <div className="p-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <PlayPulseLogo className="w-6 h-5 shrink-0" cutoutColor="#121212" />
                        <span className="text-[11px] font-black tracking-widest text-[#FACC15]">
                          PULSE
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FACC15]/15 border border-[#FACC15]/45 text-[9px] font-mono font-bold uppercase tracking-wider text-[#FACC15]">
                        Admit One · 2026
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <img
                        src={currentUser.avatarUrl}
                        alt={currentUser.name}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 rounded-full object-cover object-[50%_18%] border-2 border-[#FACC15] shrink-0"
                      />
                      <div className="min-w-0">
                        <h4 className="text-sm font-black text-white truncate">
                          {currentUser.name}
                        </h4>
                        <p className="text-[11px] font-mono text-[#FACC15] truncate">
                          {currentUser.handle} · {wrappedData.personaTitle}
                        </p>
                      </div>
                    </div>

                    {/* Top 4 Posters Strip */}
                    {wrappedData.topFavorites.length > 0 && (
                      <div className="grid grid-cols-4 gap-2">
                        {wrappedData.topFavorites.slice(0, 4).map((f) => (
                          <div
                            key={`ticket_p_${f.id}`}
                            className="aspect-[2/3] rounded-lg overflow-hidden border border-white/15 bg-black"
                          >
                            <img
                              src={resolvePosterUrl(f.id, f.posterUrl)}
                              alt={f.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-4 gap-1.5 text-center">
                      <div className="py-2 px-1 rounded-xl bg-black/70 border border-white/10">
                        <span className="text-xs font-black font-mono text-[#FACC15] block">
                          {wrappedData.totalHours}h
                        </span>
                        <span className="text-[9px] text-[#9BA1A6] uppercase">Hours</span>
                      </div>
                      <div className="py-2 px-1 rounded-xl bg-black/70 border border-white/10">
                        <span className="text-xs font-black font-mono text-white block">
                          {wrappedData.movieCount}
                        </span>
                        <span className="text-[9px] text-[#9BA1A6] uppercase">Films</span>
                      </div>
                      <div className="py-2 px-1 rounded-xl bg-black/70 border border-white/10">
                        <span className="text-xs font-black font-mono text-white block">
                          {wrappedData.seriesCount}
                        </span>
                        <span className="text-[9px] text-[#9BA1A6] uppercase">Series</span>
                      </div>
                      <div className="py-2 px-1 rounded-xl bg-black/70 border border-white/10">
                        <span className="text-xs font-black font-mono text-white block">
                          {wrappedData.episodeCount}
                        </span>
                        <span className="text-[9px] text-[#9BA1A6] uppercase">Episodes</span>
                      </div>
                    </div>
                  </div>

                  {/* Perforated Tear Divider */}
                  <div className="relative flex items-center px-4">
                    <span className="absolute -left-2.5 w-5 h-5 rounded-full bg-[#09090B] border-r border-[#FACC15]/40" />
                    <div className="w-full border-t border-dashed border-white/20" />
                    <span className="absolute -right-2.5 w-5 h-5 rounded-full bg-[#09090B] border-l border-[#FACC15]/40" />
                  </div>

                  {/* Ticket Stub Footer */}
                  <div className="px-4 py-3 flex items-center justify-between text-[10px] font-mono text-[#9BA1A6] bg-black/45">
                    <span>TOP GENRE: {wrappedData.topGenres[0]?.genre || 'Cinema'}</span>
                    <span className="text-[#FACC15] font-bold">
                      {wrappedData.peakMonthShort.toUpperCase()} PEAK
                    </span>
                  </div>
                </div>

                {/* Save Image + Share Actions */}
                <div data-no-story-tap="true" className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleDownloadTicketPng}
                    disabled={isDownloadingCard}
                    className="flex-1 py-3 px-4 rounded-xl bg-[#FACC15] hover:bg-amber-300 disabled:opacity-60 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-colors shadow-lg"
                  >
                    {isDownloadingCard ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Rendering Ticket...</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4 stroke-[2.5]" />
                        <span>Save Image</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleShareSummary}
                    className="py-3 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.16] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {copiedSummary ? (
                      <>
                        <Check className="w-4 h-4 text-[#FACC15]" />
                        <span className="text-[#FACC15]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-4 h-4 text-[#FACC15]" />
                        <span>Share</span>
                      </>
                    )}
                  </button>
                </div>

                <div data-no-story-tap="true" className="text-center">
                  <button
                    type="button"
                    onClick={() => jumpToSlide(0)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#9BA1A6] hover:text-[#FACC15] transition-colors py-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Replay 2026 Story</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Subtle Controls / Slide Indicator */}
        <div className="relative z-20 shrink-0 px-5 py-2.5 border-t border-white/[0.06] bg-black/80 flex items-center justify-between text-[10px] font-mono text-[#9BA1A6]">
          <span>
            {slideIndex + 1} / {TOTAL_SLIDES}
          </span>
          <span>Hold to pause · Tap edges to navigate</span>
        </div>
      </div>
    </div>
  );
};
