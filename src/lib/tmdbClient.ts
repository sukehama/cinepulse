import {
  TMDB_CONFIG,
  getTmdbApiKey,
  getOmdbApiKey,
  isTmdbClientConfigured,
  buildAvatarFallback,
  buildTmdbProfileUrl,
  buildTmdbStillUrl,
  buildTmdbPosterUrl,
  buildTmdbProviderLogoUrl,
} from './tmdbConfig';
import { getCached, setCached } from './mediaCache';
import {
  ActorProfile,
  Episode,
  MediaItem,
  MediaType,
  PosterVariant,
  WatchProvider,
  WatchProvidersData,
} from '../types';

import { isUnreleased as isUnreleasedCheck } from './mediaStatus';

const TMDB_BASE = TMDB_CONFIG.apiBaseUrl;
const TMDB_IMG = TMDB_CONFIG.imageBaseUrl;

const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10762: 'Kids',
  10765: 'Sci-Fi & Fantasy',
  10768: 'War & Politics',
};

function mapTmdbGenreIds(genreIds: unknown, mediaType: MediaType): string[] {
  if (Array.isArray(genreIds) && genreIds.length > 0) {
    const names = genreIds
      .map((id) => TMDB_GENRE_MAP[Number(id)])
      .filter((name): name is string => Boolean(name));
    if (names.length > 0) return names;
  }
  return [mediaType === 'movie' ? 'Cinema' : 'Series'];
}

export interface OmdbRatingsResult {
  imdbRating?: number;
  imdbVotes?: string;
  rottenTomatoes?: number;
  metacritic?: number;
}

export async function fetchOmdbRatingsClient(imdbId?: string): Promise<OmdbRatingsResult | null> {
  const cleanImdb = (imdbId || '').trim();
  const omdbKey = getOmdbApiKey();
  if (!cleanImdb || !cleanImdb.startsWith('tt') || !omdbKey) return null;

  const cacheKey = `omdb_ratings_v1_${cleanImdb}`;
  const cached = getCached<OmdbRatingsResult>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(
      `https://www.omdbapi.com/?i=${encodeURIComponent(cleanImdb)}&apikey=${encodeURIComponent(omdbKey)}`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.Response === 'False') return null;

    const parsedImdb =
      data.imdbRating && data.imdbRating !== 'N/A' ? parseFloat(data.imdbRating) : undefined;
    const imdbRating =
      parsedImdb !== undefined && Number.isFinite(parsedImdb) && parsedImdb > 0
        ? Math.round(parsedImdb * 10) / 10
        : undefined;

    const rtEntry = Array.isArray(data.Ratings)
      ? data.Ratings.find((r: any) => r?.Source === 'Rotten Tomatoes')
      : null;
    const rtParsed = rtEntry?.Value ? parseInt(String(rtEntry.Value).replace('%', ''), 10) : undefined;
    const rottenTomatoes =
      rtParsed !== undefined && Number.isFinite(rtParsed) && rtParsed > 0 ? rtParsed : undefined;

    const metaParsed =
      data.Metascore && data.Metascore !== 'N/A' ? parseInt(String(data.Metascore), 10) : undefined;
    const metacritic =
      metaParsed !== undefined && Number.isFinite(metaParsed) && metaParsed > 0
        ? metaParsed
        : undefined;

    const result: OmdbRatingsResult = {
      imdbRating,
      imdbVotes: data.imdbVotes && data.imdbVotes !== 'N/A' ? String(data.imdbVotes) : undefined,
      rottenTomatoes,
      metacritic,
    };
    setCached(cacheKey, result, 1000 * 60 * 60 * 24);
    return result;
  } catch {
    return null;
  }
}

export function normalizeProviderBaseName(rawName: string): string {
  let name = String(rawName || '').trim();
  // Strip Amazon/Apple TV/Roku channel, tier, and ads suffixes
  name = name
    .replace(/\s+(?:on\s+)?(?:amazon|apple\s*tv\+?|roku|youtube|google\s*play|fubo|philo|plex|sling|directv)(?:\s+premium)?\s+channel\b.*$/i, '')
    .replace(/\s+channel\b.*$/i, '')
    .replace(/\s+(?:standard|basic|premium|essential|plus)?\s*with\s+ads\b.*$/i, '')
    .replace(/\s+ad[- ]free\b.*$/i, '')
    .replace(/\s+essential\b.*$/i, '')
    .trim();

  const lower = name.toLowerCase();
  if (lower === 'paramount plus' || lower.startsWith('paramount+')) return 'Paramount+';
  if (lower === 'apple tv plus' || lower.startsWith('apple tv+')) return 'Apple TV+';
  if (lower === 'disney plus' || lower.startsWith('disney+')) return 'Disney+';
  if (lower === 'amazon prime video' || lower === 'amazon video') return 'Prime Video';
  if (lower === 'hbo max' || lower === 'max') return 'Max';
  if (lower.startsWith('peacock')) return 'Peacock';
  if (lower.startsWith('netflix')) return 'Netflix';
  if (lower.startsWith('hulu')) return 'Hulu';
  if (lower.startsWith('amc+') || lower === 'amc plus') return 'AMC+';
  if (lower.startsWith('mgm+') || lower === 'mgm plus' || lower === 'epix') return 'MGM+';
  if (lower.startsWith('starz')) return 'Starz';
  if (lower.startsWith('showtime')) return 'Showtime';
  if (lower.startsWith('crunchyroll')) return 'Crunchyroll';
  if (lower.startsWith('mubi')) return 'MUBI';
  if (lower.startsWith('criterion')) return 'Criterion Channel';
  return name || 'Provider';
}

function normalizeWatchProviders(rawProviders: any): WatchProvidersData | undefined {
  const results = rawProviders?.results;
  if (!results || typeof results !== 'object') return undefined;
  const regionEntry =
    results.US ||
    results.CA ||
    results.GB ||
    Object.values(results).find(
      (r: any) => r && (r.flatrate?.length || r.rent?.length || r.buy?.length)
    );
  if (!regionEntry || typeof regionEntry !== 'object') return undefined;

  const regionKey = results.US ? 'US' : results.CA ? 'CA' : results.GB ? 'GB' : undefined;
  const mapList = (arr: any): WatchProvider[] => {
    if (!Array.isArray(arr)) return [];
    const seenIds = new Set<number>();
    const seenNames = new Set<string>();
    const out: WatchProvider[] = [];
    for (const p of arr) {
      const pid = Number(p?.provider_id);
      if (!pid || seenIds.has(pid)) continue;
      const canonical = normalizeProviderBaseName(String(p.provider_name || 'Provider'));
      const normKey = canonical.toLowerCase();
      if (seenNames.has(normKey)) continue;
      seenIds.add(pid);
      seenNames.add(normKey);
      out.push({
        providerId: pid,
        providerName: canonical,
        logoUrl: buildTmdbProviderLogoUrl(p.logo_path),
      });
    }
    return out;
  };

  const flatrate = mapList((regionEntry as any).flatrate);
  const rent = mapList((regionEntry as any).rent);
  const buy = mapList((regionEntry as any).buy);
  if (flatrate.length === 0 && rent.length === 0 && buy.length === 0) return undefined;

  return {
    link: typeof (regionEntry as any).link === 'string' ? (regionEntry as any).link : undefined,
    region: regionKey,
    flatrate,
    rent,
    buy,
  };
}

export interface ClientSearchPerson {
  type: 'person';
  id: string;
  name: string;
  photoUrl: string;
  hasPhoto: boolean;
  popularity: number;
  knownFor?: string;
}

export interface ClientSearchResult {
  source: 'tmdb' | 'demo';
  movies: MediaItem[];
  series: MediaItem[];
  actors: ClientSearchPerson[];
  notableActors: ClientSearchPerson[];
}

export interface ClientDiscoverResult {
  dataSource: 'tmdb' | 'demo';
  trending: MediaItem[];
  topMovies: MediaItem[];
  topSeries: MediaItem[];
}

function normalizePosterVariants(rawPosters: any[]): PosterVariant[] {
  if (!Array.isArray(rawPosters) || rawPosters.length === 0) return [];
  const seen = new Set<string>();
  const sorted = [...rawPosters]
    .filter((p) => p && typeof p.file_path === 'string' && p.file_path.length > 0)
    .sort((a, b) => {
      const aEn = a.iso_639_1 === 'en' ? 1 : a.iso_639_1 === null ? 0.5 : 0;
      const bEn = b.iso_639_1 === 'en' ? 1 : b.iso_639_1 === null ? 0.5 : 0;
      if (aEn !== bEn) return bEn - aEn;
      const aScore = (Number(a.vote_average) || 0) * Math.log10((Number(a.vote_count) || 0) + 2);
      const bScore = (Number(b.vote_average) || 0) * Math.log10((Number(b.vote_count) || 0) + 2);
      if (bScore !== aScore) return bScore - aScore;
      return (Number(b.vote_count) || 0) - (Number(a.vote_count) || 0);
    });

  const variants: PosterVariant[] = [];
  for (const p of sorted) {
    if (seen.has(p.file_path)) continue;
    seen.add(p.file_path);
    variants.push({
      id: p.file_path,
      filePath: p.file_path,
      previewUrl: `${TMDB_IMG}/w342${p.file_path}`,
      posterUrl: `${TMDB_IMG}/w500${p.file_path}`,
      voteAverage: typeof p.vote_average === 'number' ? Math.round(p.vote_average * 10) / 10 : 0,
      voteCount: typeof p.vote_count === 'number' ? p.vote_count : 0,
      width: p.width,
      height: p.height,
      language: p.iso_639_1 ?? null,
    });
    if (variants.length >= 16) break;
  }
  return variants;
}

function extractScopedTmdbId(rawId: string, type: MediaType): number | null {
  const scoped = String(rawId || '').match(/^tmdb_(movie|tv)_(\d+)$/);
  if (scoped && scoped[1] === type && Number(scoped[2]) > 0) {
    return Number(scoped[2]);
  }
  if (/^\d+$/.test(String(rawId)) && Number(rawId) > 0) {
    return Number(rawId);
  }
  return null;
}

export async function resolveTmdbIdClient(
  id: string,
  type: MediaType,
  explicitTmdbId?: number | string,
  explicitImdbId?: string,
  titleHint?: string
): Promise<number | null> {
  const apiKey = getTmdbApiKey();
  if (!apiKey) return null;

  const imdbLookup =
    explicitImdbId && explicitImdbId.startsWith('tt')
      ? explicitImdbId
      : id.startsWith('tt')
      ? id
      : null;

  // Prefer verified IMDb /find lookup whenever an IMDb ID exists so stale/wrong tmdbIds never collide
  if (imdbLookup) {
    const cacheKey = `tmdb_find_v2_${type}_${imdbLookup}`;
    const cached = getCached<number>(cacheKey);
    if (cached) return cached;

    try {
      const res = await fetch(
        `${TMDB_BASE}/find/${encodeURIComponent(imdbLookup)}?api_key=${apiKey}&external_source=imdb_id`
      );
      if (res.ok) {
        const data = await res.json();
        const hit =
          type === 'tv'
            ? data.tv_results?.[0] || data.movie_results?.[0]
            : data.movie_results?.[0] || data.tv_results?.[0];
        if (hit?.id) {
          setCached(cacheKey, Number(hit.id), 1000 * 60 * 60 * 24);
          return Number(hit.id);
        }
      }
    } catch {
      // continue to explicit numeric ID / title hint fallback
    }
  }

  const expNum = explicitTmdbId ? Number(explicitTmdbId) : 0;
  if (Number.isFinite(expNum) && expNum > 0) return expNum;

  const scopedNum = extractScopedTmdbId(id, type);
  if (scopedNum) return scopedNum;

  if (titleHint && titleHint.trim().length > 1) {
    try {
      const res = await fetch(
        `${TMDB_BASE}/search/${type}?api_key=${apiKey}&query=${encodeURIComponent(
          titleHint.trim()
        )}&include_adult=false`
      );
      if (res.ok) {
        const data = await res.json();
        const hit = data.results?.[0];
        if (hit?.id) return Number(hit.id);
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export async function fetchDiscoverCatalogClient(): Promise<ClientDiscoverResult | null> {
  const cacheKey = 'client_discover_feed_v3';
  const cached = getCached<ClientDiscoverResult>(cacheKey);
  if (cached) return cached;

  const apiKey = getTmdbApiKey();
  if (apiKey) {
    try {
      const [movieRes, tvRes] = await Promise.all([
        fetch(`${TMDB_BASE}/trending/movie/week?api_key=${apiKey}`)
          .then((r) => (r.ok ? r.json() : { results: [] }))
          .catch(() => ({ results: [] })),
        fetch(`${TMDB_BASE}/trending/tv/week?api_key=${apiKey}`)
          .then((r) => (r.ok ? r.json() : { results: [] }))
          .catch(() => ({ results: [] })),
      ]);

      const formatTmdbDiscover = (m: any, mediaType: MediaType): MediaItem => {
        const releaseDate = m.release_date || m.first_air_date || undefined;
        const releaseYear = releaseDate ? parseInt(releaseDate.substring(0, 4), 10) || 2024 : 2024;
        const voteCount = Number(m.vote_count) || 0;
        const unreleased = isUnreleasedCheck({ releaseDate, releaseYear, voteCount });
        const score =
          !unreleased && voteCount > 0 && typeof m.vote_average === 'number' && m.vote_average > 0
            ? Math.round(m.vote_average * 10) / 10
            : 0;
        return {
          id: `tmdb_${mediaType}_${m.id}`,
          tmdbId: m.id,
          title: m.title || m.name,
          mediaType,
          releaseYear,
          releaseDate,
          runtimeMinutes: mediaType === 'movie' ? 125 : 50,
          overview: m.overview || 'Synopsis coming soon.',
          posterUrl: buildTmdbPosterUrl(m.poster_path, 'w342'),
          backdropUrl: m.backdrop_path ? `${TMDB_IMG}/w780${m.backdrop_path}` : '',
          rating: score,
          imdbRating: score > 0 ? score : undefined,
          voteCount,
          genres: mapTmdbGenreIds(m.genre_ids, mediaType),
          director: '',
          trailerYoutubeId: '',
          streamingPlatforms: [],
          cast: [],
          dataSource: 'tmdb',
        };
      };

      const movies: MediaItem[] = (movieRes.results || [])
        .slice(0, 20)
        .map((m: any) => formatTmdbDiscover(m, 'movie'));
      const series: MediaItem[] = (tvRes.results || [])
        .slice(0, 20)
        .map((m: any) => formatTmdbDiscover(m, 'tv'));

      if (movies.length > 0 || series.length > 0) {
        const payload: ClientDiscoverResult = {
          dataSource: 'tmdb',
          trending: [...movies.slice(0, 12), ...series.slice(0, 12)],
          topMovies: movies,
          topSeries: series,
        };
        setCached(cacheKey, payload, 1000 * 60 * 15);
        return payload;
      }
    } catch {
      // Fallback to Cinemeta below
    }
  }

  // Client-side CORS fallback (Cinemeta open archive)
  try {
    const [moviesRes, seriesRes] = await Promise.all([
      fetch('https://v3-cinemeta.strem.io/catalog/movie/top.json')
        .then((r) => r.json())
        .catch(() => ({ metas: [] })),
      fetch('https://v3-cinemeta.strem.io/catalog/series/top.json')
        .then((r) => r.json())
        .catch(() => ({ metas: [] })),
    ]);

    const formatCinemeta = (m: any, mediaType: MediaType): MediaItem => {
      const parsedScore = m.imdbRating ? parseFloat(m.imdbRating) : 0;
      const imdbScore = Number.isFinite(parsedScore) && parsedScore > 0 ? parsedScore : 0;
      const idKey = m.imdb_id || m.id;
      const releaseYear = m.releaseInfo ? parseInt(m.releaseInfo.substring(0, 4), 10) || 2024 : 2024;
      const unreleased = isUnreleasedCheck({ releaseYear, voteCount: imdbScore > 0 ? 100 : 0 });
      return {
        id: idKey,
        tmdbId: 0,
        imdbId: idKey,
        title: m.name,
        mediaType,
        releaseYear,
        runtimeMinutes: m.runtime ? parseInt(m.runtime.replace(/\D/g, ''), 10) || 120 : 120,
        overview: m.description || 'Critically acclaimed title available to stream.',
        posterUrl: m.poster || `https://images.metahub.space/poster/medium/${idKey}/img`,
        backdropUrl: m.background || `https://images.metahub.space/background/medium/${idKey}/img`,
        logoUrl: `https://images.metahub.space/logo/medium/${idKey}/img`,
        rating: unreleased ? 0 : imdbScore,
        imdbRating: !unreleased && imdbScore > 0 ? imdbScore : undefined,
        voteCount: !unreleased && imdbScore > 0 ? 1800 : 0,
        genres: m.genres && m.genres.length > 0 ? m.genres : [mediaType === 'movie' ? 'Cinema' : 'Series'],
        director: Array.isArray(m.director)
          ? m.director.join(', ')
          : m.director || (Array.isArray(m.writer) ? m.writer.slice(0, 2).join(', ') : m.writer) || '',
        trailerYoutubeId: '',
        streamingPlatforms: [],
        cast: (m.cast || []).slice(0, 16).map((actorName: string) => ({
          id: actorName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          name: actorName,
          character: 'Cast',
          photoUrl: buildAvatarFallback(actorName),
        })),
        dataSource: 'demo',
      };
    };

    const movies: MediaItem[] = (moviesRes.metas || []).map((m: any) => formatCinemeta(m, 'movie'));
    const series: MediaItem[] = (seriesRes.metas || []).map((m: any) => formatCinemeta(m, 'tv'));
    const payload: ClientDiscoverResult = {
      dataSource: 'demo',
      trending: [...movies.slice(0, 15), ...series.slice(0, 15)],
      topMovies: movies,
      topSeries: series,
    };
    setCached(cacheKey, payload, 1000 * 60 * 15);
    return payload;
  } catch {
    return null;
  }
}

export async function searchMultiClient(rawQuery: string): Promise<ClientSearchResult> {
  const trimmedQuery = rawQuery.trim();
  if (!trimmedQuery) {
    return { source: 'demo', movies: [], series: [], actors: [], notableActors: [] };
  }

  const cacheKey = `client_search_v2_${trimmedQuery.toLowerCase()}`;
  const cached = getCached<ClientSearchResult>(cacheKey);
  if (cached) return cached;

  const apiKey = getTmdbApiKey();
  if (apiKey) {
    try {
      const url = `${TMDB_BASE}/search/multi?api_key=${apiKey}&query=${encodeURIComponent(
        trimmedQuery
      )}&include_adult=false`;
      const response = await fetch(url);
      if (response.ok) {
        const data = await response.json();
        const movies: MediaItem[] = [];
        const series: MediaItem[] = [];
        const rawActors: ClientSearchPerson[] = [];

        for (const item of data.results || []) {
          if (item.media_type === 'person') {
            const hasPhoto = Boolean(item.profile_path);
            rawActors.push({
              type: 'person',
              id: String(item.id),
              name: item.name,
              photoUrl: hasPhoto
                ? `${TMDB_IMG}/w185${item.profile_path}`
                : buildAvatarFallback(item.name),
              hasPhoto,
              popularity: typeof item.popularity === 'number' ? item.popularity : 0,
              knownFor: item.known_for_department || 'Acting',
            });
            continue;
          }

          if (item.media_type !== 'movie' && item.media_type !== 'tv') continue;
          const mediaType: MediaType = item.media_type === 'tv' ? 'tv' : 'movie';
          const dateStr = item.release_date || item.first_air_date || '';
          const parsedYear = dateStr ? parseInt(dateStr.substring(0, 4), 10) : new Date().getFullYear();
          const releaseYear = Number.isFinite(parsedYear) ? parsedYear : new Date().getFullYear();
          const voteCount = item.vote_count || 0;
          const unreleased = isUnreleasedCheck({ releaseDate: dateStr || undefined, releaseYear, voteCount });
          const score =
            !unreleased && voteCount > 0 && typeof item.vote_average === 'number' && item.vote_average > 0
              ? Math.round(item.vote_average * 10) / 10
              : 0;

          const mapped: MediaItem = {
            id: `tmdb_${mediaType}_${item.id}`,
            tmdbId: item.id,
            title: item.title || item.name,
            mediaType,
            releaseYear,
            releaseDate: dateStr || undefined,
            runtimeMinutes: mediaType === 'tv' ? 45 : 120,
            genres: mapTmdbGenreIds(item.genre_ids, mediaType),
            director: '',
            overview: item.overview || 'Synopsis from TMDB archive.',
            posterUrl: item.poster_path
              ? `${TMDB_IMG}/w342${item.poster_path}`
              : buildAvatarFallback(item.title || item.name || 'Title', 342),
            backdropUrl: item.backdrop_path ? `${TMDB_IMG}/w780${item.backdrop_path}` : '',
            rating: score,
            imdbRating: score > 0 ? score : undefined,
            voteCount,
            trailerYoutubeId: '',
            streamingPlatforms: [],
            cast: [],
            dataSource: 'tmdb',
          };

          if (mediaType === 'movie') movies.push(mapped);
          else series.push(mapped);
        }

        const actors = rawActors.sort((a, b) => {
          if (a.hasPhoto !== b.hasPhoto) return a.hasPhoto ? -1 : 1;
          return (b.popularity || 0) - (a.popularity || 0);
        });
        const notableActors = actors.filter((a) => a.hasPhoto && (a.popularity || 0) >= 1.0);

        const payload: ClientSearchResult = {
          source: 'tmdb',
          movies,
          series,
          actors,
          notableActors,
        };
        setCached(cacheKey, payload, 1000 * 60 * 10);
        return payload;
      }
    } catch {
      // Fallback to Cinemeta below
    }
  }

  // Demo fallback: Cinemeta + Wikipedia Opensearch
  const [movieRes, seriesRes] = await Promise.all([
    fetch(
      `https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(
        trimmedQuery
      )}.json`
    )
      .then((r) => r.json())
      .catch(() => ({ metas: [] })),
    fetch(
      `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(
        trimmedQuery
      )}.json`
    )
      .then((r) => r.json())
      .catch(() => ({ metas: [] })),
  ]);

  const mapCinemetaSearch = (m: any, mediaType: MediaType): MediaItem => {
    const parsedScore = m.imdbRating ? parseFloat(m.imdbRating) : 0;
    const score = Number.isFinite(parsedScore) && parsedScore > 0 ? parsedScore : 0;
    const idKey = m.imdb_id || m.id;
    const releaseYear = m.releaseInfo ? parseInt(m.releaseInfo.substring(0, 4), 10) || 2024 : 2024;
    const unreleased = isUnreleasedCheck({ releaseYear, voteCount: score > 0 ? 100 : 0 });
    return {
      id: idKey,
      tmdbId: 0,
      imdbId: idKey,
      title: m.name,
      mediaType,
      releaseYear,
      runtimeMinutes: mediaType === 'tv' ? 45 : 120,
      genres: m.genres || [mediaType === 'movie' ? 'Cinema' : 'Series'],
      director: '',
      overview: m.description || 'Synopsis from global archive.',
      posterUrl: m.poster || `https://images.metahub.space/poster/small/${m.id}/img`,
      backdropUrl: m.background || `https://images.metahub.space/background/medium/${m.id}/img`,
      logoUrl: `https://images.metahub.space/logo/medium/${m.id}/img`,
      rating: unreleased ? 0 : score,
      imdbRating: !unreleased && score > 0 ? score : undefined,
      voteCount: !unreleased && score > 0 ? 1500 : 0,
      trailerYoutubeId: '',
      streamingPlatforms: [],
      cast: [],
      dataSource: 'demo',
    };
  };

  const movies: MediaItem[] = (movieRes.metas || [])
    .slice(0, 10)
    .map((m: any) => mapCinemetaSearch(m, 'movie'));
  const series: MediaItem[] = (seriesRes.metas || [])
    .slice(0, 10)
    .map((m: any) => mapCinemetaSearch(m, 'tv'));

  let actors: ClientSearchPerson[] = [];
  if (trimmedQuery.length >= 3) {
    try {
      const wikiRes = await fetch(
        `https://en.wikipedia.org/w/api.php?origin=*&action=opensearch&search=${encodeURIComponent(
          trimmedQuery
        )}&limit=4&namespace=0&format=json`,
        { signal: AbortSignal.timeout(2500) }
      )
        .then((r) => r.json())
        .catch(() => []);
      if (Array.isArray(wikiRes) && Array.isArray(wikiRes[1])) {
        actors = wikiRes[1].slice(0, 4).map((actorName: string) => ({
          type: 'person',
          id: actorName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          name: actorName,
          photoUrl: buildAvatarFallback(actorName),
          hasPhoto: false,
          popularity: 1.0,
          knownFor: 'Actor / Performer',
        }));
      }
    } catch {
      // ignore
    }
  }

  const payload: ClientSearchResult = {
    source: 'demo',
    movies,
    series,
    actors,
    notableActors: [],
  };
  setCached(cacheKey, payload, 1000 * 60 * 10);
  return payload;
}

export async function fetchSeasonEpisodesClient(
  id: string,
  seasonNumber: number,
  explicitTmdbId?: number | string,
  explicitImdbId?: string,
  titleHint?: string
): Promise<Episode[]> {
  const cleanSeason = Math.max(1, seasonNumber || 1);
  const cacheKey = `client_season_v2_${id}_${explicitTmdbId || ''}_${cleanSeason}`;
  const cached = getCached<Episode[]>(cacheKey);
  if (cached && cached.length > 0) return cached;

  const apiKey = getTmdbApiKey();
  const resolvedTmdbId = await resolveTmdbIdClient(id, 'tv', explicitTmdbId, explicitImdbId, titleHint);

  if (apiKey && resolvedTmdbId) {
    try {
      const res = await fetch(
        `${TMDB_BASE}/tv/${resolvedTmdbId}/season/${cleanSeason}?api_key=${apiKey}`
      );
      if (res.ok) {
        const data = await res.json();
        const episodes: Episode[] = (data.episodes || []).map((ep: any) => ({
          id: `tmdb_${resolvedTmdbId}_s${cleanSeason}e${ep.episode_number}`,
          title: ep.name || `Episode ${ep.episode_number}`,
          season: ep.season_number || cleanSeason,
          episodeNumber: ep.episode_number || 1,
          overview: ep.overview || '',
          thumbnail: buildTmdbStillUrl(ep.still_path),
          released: ep.air_date || '',
          runtimeMinutes: ep.runtime || undefined,
          voteAverage:
            typeof ep.vote_average === 'number' && ep.vote_average > 0
              ? Math.round(ep.vote_average * 10) / 10
              : undefined,
          guestStars: Array.isArray(ep.guest_stars)
            ? ep.guest_stars.slice(0, 8).map((gs: any) => ({
                id: gs.id,
                name: gs.name || 'Guest Cast',
                character: gs.character || 'Guest Role',
                photoUrl: gs.profile_path
                  ? `https://image.tmdb.org/t/p/w185${gs.profile_path}`
                  : buildAvatarFallback(gs.name || 'Guest'),
              }))
            : undefined,
        }));
        if (episodes.length > 0) {
          setCached(cacheKey, episodes, 1000 * 60 * 30);
          return episodes;
        }
      }
    } catch {
      // Fallback to TVMaze
    }
  }

  // Fallback: TVMaze open API (CORS enabled)
  const imdbLookup = explicitImdbId?.startsWith('tt')
    ? explicitImdbId
    : id.startsWith('tt')
    ? id
    : '';
  if (imdbLookup) {
    try {
      const showRes = await fetch(
        `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbLookup)}`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (showRes.ok) {
        const showData = await showRes.json();
        if (showData?.id) {
          const epRes = await fetch(
            `https://api.tvmaze.com/shows/${showData.id}/episodes`,
            { signal: AbortSignal.timeout(3500) }
          );
          if (epRes.ok) {
            const allEps = await epRes.json();
            const seasonEps: Episode[] = (allEps || [])
              .filter((ep: any) => ep.season === cleanSeason)
              .map((ep: any) => ({
                id: `tvm_${showData.id}_s${cleanSeason}e${ep.number}`,
                title: ep.name || `Episode ${ep.number}`,
                season: ep.season || cleanSeason,
                episodeNumber: ep.number || 1,
                overview: ep.summary ? String(ep.summary).replace(/<[^>]+>/g, '') : '',
                thumbnail: ep.image?.medium || ep.image?.original || '',
                released: ep.airdate || '',
                runtimeMinutes: ep.runtime || undefined,
                voteAverage: ep.rating?.average || undefined,
              }));
            if (seasonEps.length > 0) {
              setCached(cacheKey, seasonEps, 1000 * 60 * 30);
            }
            return seasonEps;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return [];
}

export async function fetchMediaDetailsClient(
  id: string,
  type: MediaType,
  explicitTmdbId?: number | string,
  explicitImdbId?: string,
  titleHint?: string
): Promise<MediaItem | null> {
  const cacheKey = `client_detail_v2_${type}_${id}_${explicitTmdbId || ''}_${explicitImdbId || ''}`;
  const cached = getCached<MediaItem>(cacheKey);
  if (cached) return cached;

  const apiKey = getTmdbApiKey();
  const resolvedTmdbId = await resolveTmdbIdClient(
    id,
    type,
    explicitTmdbId,
    explicitImdbId,
    titleHint
  );

  // 1. Direct Client-Side TMDB v3 Call
  if (apiKey && resolvedTmdbId) {
    try {
      const append =
        type === 'tv'
          ? 'aggregate_credits,credits,videos,external_ids,images,watch/providers'
          : 'credits,videos,external_ids,images,watch/providers';
      const url = `${TMDB_BASE}/${type}/${resolvedTmdbId}?api_key=${apiKey}&append_to_response=${append}&include_image_language=en,null`;
      const response = await fetch(url);
      if (response.ok) {
        const data = await response.json();
        const returnedImdbId: string | undefined = data.external_ids?.imdb_id || data.imdb_id;
        if (
          explicitImdbId &&
          explicitImdbId.startsWith('tt') &&
          returnedImdbId &&
          returnedImdbId !== explicitImdbId
        ) {
          return null;
        }
        const trailer =
          data.videos?.results?.find((v: any) => v.type === 'Trailer' && v.site === 'YouTube')
            ?.key ||
          data.videos?.results?.find((v: any) => v.site === 'YouTube')?.key ||
          '';

        const rawTvCast =
          data.aggregate_credits?.cast && data.aggregate_credits.cast.length > 0
            ? data.aggregate_credits.cast
            : data.credits?.cast || [];

        const cast =
          type === 'tv'
            ? rawTvCast.slice(0, 48).map((c: any) => ({
                id: String(c.id),
                name: c.name,
                character: c.roles?.[0]?.character || c.character || 'Cast',
                episodeCount: c.total_episode_count || undefined,
                photoUrl: buildTmdbProfileUrl(c.profile_path, c.name),
              }))
            : (data.credits?.cast || []).slice(0, 48).map((c: any) => ({
                id: String(c.id),
                name: c.name,
                character: c.character || 'Cast',
                photoUrl: buildTmdbProfileUrl(c.profile_path, c.name),
              }));

        let episodes: Episode[] = [];
        let seasons: NonNullable<MediaItem['seasons']> = [];
        if (type === 'tv') {
          seasons = (data.seasons || [])
            .filter((s: any) => s.season_number > 0)
            .map((s: any) => ({
              seasonNumber: s.season_number,
              name: s.name || `Season ${s.season_number}`,
              episodeCount: s.episode_count || 0,
              airDate: s.air_date || '',
              posterUrl: s.poster_path ? `${TMDB_IMG}/w342${s.poster_path}` : undefined,
            }));

          const firstSeason = seasons[0]?.seasonNumber || 1;
          episodes = await fetchSeasonEpisodesClient(
            String(resolvedTmdbId),
            firstSeason,
            resolvedTmdbId
          );
        }

        const imdbId =
          data.external_ids?.imdb_id ||
          data.imdb_id ||
          (id.startsWith('tt') ? id : undefined);
        const releaseDate = data.release_date || data.first_air_date || undefined;
        const releaseYear = releaseDate
          ? parseInt(releaseDate.substring(0, 4), 10) || new Date().getFullYear()
          : new Date().getFullYear();
        const voteCount = Number(data.vote_count) || 0;
        const unreleased = isUnreleasedCheck({
          status: data.status,
          releaseDate,
          releaseYear,
          voteCount,
        });

        const tmdbScore =
          !unreleased && voteCount > 0 && typeof data.vote_average === 'number' && data.vote_average > 0
            ? Math.round(data.vote_average * 10) / 10
            : 0;

        const omdbRatings = !unreleased && imdbId ? await fetchOmdbRatingsClient(imdbId) : null;
        const watchProviders = normalizeWatchProviders(data['watch/providers']);

        const logos = Array.isArray(data.images?.logos) ? data.images.logos : [];
        const preferredLogo =
          logos.find((l: any) => l.iso_639_1 === 'en' && l.file_path) ||
          logos.find((l: any) => l.file_path);
        const tmdbLogoUrl = preferredLogo?.file_path
          ? `${TMDB_IMG}/w500${preferredLogo.file_path}`
          : undefined;

        const alternatePosters = normalizePosterVariants(data.images?.posters || []);
        if (alternatePosters.length > 0) {
          setCached(`posters_${type}_${resolvedTmdbId}`, alternatePosters, 1000 * 60 * 60);
        }

        const finalImdb = !unreleased
          ? omdbRatings?.imdbRating || (tmdbScore > 0 ? tmdbScore : undefined)
          : undefined;

        const payload: MediaItem = {
          id: id.startsWith('tt') ? id : id.startsWith('tmdb_') ? id : `tmdb_${type}_${data.id}`,
          tmdbId: data.id,
          imdbId,
          title: data.title || data.name,
          mediaType: type,
          releaseYear,
          releaseDate,
          runtimeMinutes:
            data.runtime || data.episode_run_time?.[0] || (type === 'tv' ? 50 : 120),
          genres: (data.genres || []).map((g: any) => g.name),
          director:
            type === 'tv'
              ? data.created_by?.map((c: any) => c.name).join(', ') ||
                data.credits?.crew?.find(
                  (c: any) => c.job === 'Executive Producer' || c.job === 'Creator'
                )?.name ||
                ''
              : data.credits?.crew?.find((c: any) => c.job === 'Director')?.name || '',
          overview: data.overview || 'No synopsis available.',
          posterUrl: data.poster_path ? `${TMDB_IMG}/w342${data.poster_path}` : '',
          backdropUrl: data.backdrop_path ? `${TMDB_IMG}/w780${data.backdrop_path}` : '',
          logoUrl:
            tmdbLogoUrl ||
            (imdbId ? `https://images.metahub.space/logo/medium/${imdbId}/img` : undefined),
          rating: tmdbScore,
          imdbRating: finalImdb,
          imdbVotes: omdbRatings?.imdbVotes,
          rottenTomatoes: !unreleased ? omdbRatings?.rottenTomatoes : undefined,
          metacritic: !unreleased ? omdbRatings?.metacritic : undefined,
          voteCount,
          trailerYoutubeId: trailer,
          streamingPlatforms: watchProviders?.flatrate.map((p) => p.providerName) || [],
          watchProviders,
          cast,
          episodes,
          seasons,
          seasonsCount: data.number_of_seasons,
          episodesCount: data.number_of_episodes,
          alternatePosters,
          status: data.status,
          dataSource: 'tmdb',
          hydrated: true,
        };
        setCached(cacheKey, payload, 1000 * 60 * 30);
        return payload;
      }
    } catch {
      // Fallback to Cinemeta
    }
  }

  // 2. Demo Fallback: Cinemeta + TVMaze Open API
  const cinemetaType = type === 'tv' ? 'series' : 'movie';
  const lookupKey = explicitImdbId || id;
  try {
    const response = await fetch(`https://v3-cinemeta.strem.io/meta/${cinemetaType}/${lookupKey}.json`);
    if (!response.ok) return null;
    const data = await response.json();
    if (!data.meta) return null;

    const m = data.meta;
    let trailerId = '';
    if (m.trailer) {
      const match = m.trailer.match(/(?:v=|\/embed\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
      if (match) trailerId = match[1];
    }

    let cast = (m.cast || []).map((actorName: string) => ({
      id: actorName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name: actorName,
      character: 'Cast',
      photoUrl: buildAvatarFallback(actorName),
    }));

    let episodes: Episode[] = (m.videos || []).map((v: any) => ({
      id: v.id,
      title: v.name || v.title || `Episode ${v.number || v.episode}`,
      season: v.season || 1,
      episodeNumber: v.number || v.episode || 1,
      overview: v.overview || v.description,
      thumbnail: v.thumbnail || '',
      released: v.released || v.firstAired,
    }));

    const idKey = m.imdb_id || m.id;
    if (type === 'tv' && idKey.startsWith('tt')) {
      try {
        const tvMazeRes = await fetch(
          `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(idKey)}`,
          { signal: AbortSignal.timeout(3500) }
        );
        if (tvMazeRes.ok) {
          const tvShow = await tvMazeRes.json();
          if (tvShow?.id) {
            const detailRes = await fetch(
              `https://api.tvmaze.com/shows/${tvShow.id}?embed[]=episodes&embed[]=cast`,
              { signal: AbortSignal.timeout(3500) }
            );
            if (detailRes.ok) {
              const tvDetail = await detailRes.json();
              const embeddedCast = tvDetail._embedded?.cast || [];
              if (embeddedCast.length > 0) {
                cast = embeddedCast.slice(0, 28).map((c: any) => ({
                  id: String(c.person?.id || c.person?.name),
                  name: c.person?.name || 'Actor',
                  character: c.character?.name || 'Cast',
                  photoUrl:
                    c.person?.image?.medium ||
                    c.person?.image?.original ||
                    buildAvatarFallback(c.person?.name || 'Actor'),
                }));
              }
              const embeddedEps = tvDetail._embedded?.episodes || [];
              if (embeddedEps.length > 0) {
                episodes = embeddedEps.map((ep: any) => ({
                  id: `tvm_${tvShow.id}_s${ep.season}e${ep.number}`,
                  title: ep.name || `Episode ${ep.number}`,
                  season: ep.season || 1,
                  episodeNumber: ep.number || 1,
                  overview: ep.summary ? String(ep.summary).replace(/<[^>]+>/g, '') : '',
                  thumbnail: ep.image?.medium || ep.image?.original || '',
                  released: ep.airdate || '',
                  runtimeMinutes: ep.runtime || undefined,
                  voteAverage: ep.rating?.average || undefined,
                }));
              }
            }
          }
        }
      } catch {
        // Keep Cinemeta data
      }
    }

    const parsedImdb = m.imdbRating ? parseFloat(m.imdbRating) : 0;
    const imdbScore = Number.isFinite(parsedImdb) && parsedImdb > 0 ? parsedImdb : 0;
    const seasonNumbers = Array.from(
      new Set<number>(episodes.map((e) => e.season).filter((s) => s > 0))
    ).sort((a, b) => a - b);
    const releaseDate =
      typeof m.released === 'string' && /^\d{4}-\d{2}-\d{2}/.test(m.released)
        ? m.released.substring(0, 10)
        : undefined;
    const releaseYear = m.year ? parseInt(String(m.year).substring(0, 4), 10) || 2024 : 2024;
    const unreleased = isUnreleasedCheck({ releaseDate, releaseYear, voteCount: imdbScore > 0 ? 100 : 0 });
    const omdbRatings = !unreleased && idKey.startsWith('tt') ? await fetchOmdbRatingsClient(idKey) : null;

    const details: MediaItem = {
      id: idKey,
      tmdbId: explicitTmdbId ? Number(explicitTmdbId) : 0,
      imdbId: idKey,
      title: m.name,
      mediaType: type,
      releaseYear,
      releaseDate,
      runtimeMinutes: m.runtime ? parseInt(m.runtime.replace(/\D/g, ''), 10) || 110 : 110,
      genres: m.genres || ['Drama'],
      director:
        type === 'tv'
          ? Array.isArray(m.writer)
            ? m.writer.slice(0, 2).join(', ')
            : m.writer || (Array.isArray(m.director) ? m.director.join(', ') : m.director) || ''
          : Array.isArray(m.director)
          ? m.director.join(', ')
          : m.director || '',
      overview: m.description || 'Plot summary provided by the global archive.',
      posterUrl: m.poster || `https://images.metahub.space/poster/medium/${idKey}/img`,
      backdropUrl: m.background || `https://images.metahub.space/background/medium/${idKey}/img`,
      logoUrl: `https://images.metahub.space/logo/medium/${idKey}/img`,
      rating: unreleased ? 0 : omdbRatings?.imdbRating || imdbScore,
      imdbRating: !unreleased ? omdbRatings?.imdbRating || (imdbScore > 0 ? imdbScore : undefined) : undefined,
      imdbVotes: omdbRatings?.imdbVotes,
      rottenTomatoes: !unreleased ? omdbRatings?.rottenTomatoes : undefined,
      metacritic: !unreleased ? omdbRatings?.metacritic : undefined,
      voteCount: !unreleased && imdbScore > 0 ? 1800 : 0,
      trailerYoutubeId: trailerId,
      streamingPlatforms: [],
      cast,
      episodes,
      seasons: seasonNumbers.map((sNum) => ({
        seasonNumber: sNum,
        name: `Season ${sNum}`,
        episodeCount: episodes.filter((e) => e.season === sNum).length,
      })),
      seasonsCount: seasonNumbers.length > 0 ? Math.max(...seasonNumbers) : undefined,
      episodesCount: episodes.length > 0 ? episodes.length : undefined,
      dataSource: 'demo',
      hydrated: true,
    };

    setCached(cacheKey, details, 1000 * 60 * 30);
    return details;
  } catch {
    return null;
  }
}

export async function fetchMediaPosterVariantsClient(media: MediaItem): Promise<PosterVariant[]> {
  if (media.alternatePosters && media.alternatePosters.length > 0) {
    return media.alternatePosters;
  }

  const apiKey = getTmdbApiKey();
  const type = media.mediaType === 'tv' ? 'tv' : 'movie';
  const resolvedTmdbId = await resolveTmdbIdClient(
    media.id,
    type,
    media.tmdbId,
    media.imdbId,
    media.title
  );

  if (apiKey && resolvedTmdbId) {
    const cacheKey = `posters_${type}_${resolvedTmdbId}`;
    const cached = getCached<PosterVariant[]>(cacheKey);
    if (cached && cached.length > 0) return cached;

    try {
      const res = await fetch(
        `${TMDB_BASE}/${type}/${resolvedTmdbId}/images?api_key=${apiKey}&include_image_language=en,null`
      );
      if (res.ok) {
        const data = await res.json();
        const variants = normalizePosterVariants(data.posters || []);
        if (variants.length > 0) {
          setCached(cacheKey, variants, 1000 * 60 * 60);
          return variants;
        }
      }
    } catch {
      // Fallback gracefully below
    }
  }

  // Fallback variant list if TMDB key isn't set or no alternate posters found
  const fallback: PosterVariant[] = [];
  if (media.posterUrl) {
    fallback.push({
      id: 'default_poster',
      filePath: media.posterUrl,
      previewUrl: media.posterUrl,
      posterUrl: media.posterUrl,
      voteAverage: media.imdbRating || 8.0,
      voteCount: media.voteCount || 1,
      language: 'en',
    });
  }
  return fallback;
}

export async function lookupPersonClient(
  name: string,
  personIdParam?: string
): Promise<Partial<ActorProfile> | null> {
  const cleanName = name.trim();
  const cleanId = (personIdParam || '').trim();
  const isNumericId = /^\d+$/.test(cleanId);
  if (!cleanName && !isNumericId) return null;

  const cacheKey = isNumericId
    ? `client_person_id_${cleanId}`
    : `client_person_name_${cleanName.toLowerCase()}`;
  const cached = getCached<Partial<ActorProfile>>(cacheKey);
  if (cached) return cached;

  const apiKey = getTmdbApiKey();
  if (apiKey) {
    try {
      let resolvedPersonId = isNumericId ? cleanId : '';
      if (!resolvedPersonId && cleanName) {
        const searchRes = await fetch(
          `${TMDB_BASE}/search/person?api_key=${apiKey}&query=${encodeURIComponent(
            cleanName
          )}&include_adult=false`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          const topPerson = searchData?.results?.[0];
          if (topPerson?.id) resolvedPersonId = String(topPerson.id);
        }
      }

      if (resolvedPersonId) {
        const personRes = await fetch(
          `${TMDB_BASE}/person/${resolvedPersonId}?api_key=${apiKey}&append_to_response=combined_credits`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (personRes.ok) {
          const p = await personRes.json();
          const rawCast = Array.isArray(p.combined_credits?.cast) ? p.combined_credits.cast : [];
          const rawCrew = Array.isArray(p.combined_credits?.crew) ? p.combined_credits.crew : [];
          const TARGET_CREW_JOBS = new Set([
            'Director',
            'Creator',
            'Executive Producer',
            'Writer',
            'Screenplay',
            'Story',
          ]);
          const JOB_PRIORITY: Record<string, number> = {
            Director: 5,
            Creator: 4,
            Writer: 3,
            Screenplay: 2,
            Story: 2,
            'Executive Producer': 1,
          };

          type MergedCredit = {
            mediaId: string;
            mediaTitle: string;
            mediaType: MediaType;
            posterUrl: string;
            year: number;
            rating: number;
            popularity: number;
            voteCount: number;
            castChars: string[];
            crewJobs: string[];
            isTalkOrNews: boolean;
          };

          const creditMap = new Map<string, MergedCredit>();
          const upsertCredit = (c: any): MergedCredit | null => {
            const mediaType: MediaType = c.media_type === 'tv' ? 'tv' : 'movie';
            const title = c.title || c.name;
            if (!title || !c.id) return null;
            const dedupKey = `${mediaType}_${c.id}`;
            let entry = creditMap.get(dedupKey);
            if (!entry) {
              const dateStr = c.release_date || c.first_air_date || '';
              const year = dateStr ? parseInt(dateStr.substring(0, 4), 10) : 0;
              const genreIds = Array.isArray(c.genre_ids) ? c.genre_ids : [];
              entry = {
                mediaId: String(c.id),
                mediaTitle: title,
                mediaType,
                posterUrl: c.poster_path
                  ? `${TMDB_IMG}/w342${c.poster_path}`
                  : buildAvatarFallback(title, 342),
                year: year || new Date().getFullYear(),
                rating:
                  !isUnreleasedCheck({ releaseDate: dateStr || undefined, releaseYear: year || undefined, voteCount: c.vote_count || 0 }) &&
                  typeof c.vote_average === 'number' &&
                  c.vote_average > 0 &&
                  (c.vote_count || 0) > 0
                    ? Math.round(c.vote_average * 10) / 10
                    : 0,
                popularity: typeof c.popularity === 'number' ? c.popularity : 0,
                voteCount: typeof c.vote_count === 'number' ? c.vote_count : 0,
                castChars: [],
                crewJobs: [],
                isTalkOrNews: genreIds.includes(10767) || genreIds.includes(10763),
              };
              creditMap.set(dedupKey, entry);
            }
            return entry;
          };

          for (const c of rawCrew) {
            const rawJob = String(c.job || '').trim();
            if (!TARGET_CREW_JOBS.has(rawJob)) continue;
            const entry = upsertCredit(c);
            if (!entry) continue;
            const normalizedJob =
              rawJob === 'Screenplay' || rawJob === 'Story' ? 'Writer' : rawJob;
            if (!entry.crewJobs.includes(normalizedJob)) {
              entry.crewJobs.push(normalizedJob);
            }
          }

          for (const c of rawCast) {
            const entry = upsertCredit(c);
            if (!entry) continue;
            const charName = String(c.character || '').trim() || 'Featured Role';
            if (!entry.castChars.includes(charName)) {
              entry.castChars.push(charName);
            }
          }

          const knownDept = String(p.known_for_department || 'Acting');
          const isDirectorPrimary = knownDept.toLowerCase() === 'directing';

          const isSelfAppearance = (chars: string[]) =>
            chars.length > 0 &&
            chars.every((ch) =>
              /^(self|himself|herself|guest|panelist|host|narrator|archive footage)/i.test(
                ch.trim()
              )
            );

          const scoredRoles = Array.from(creditMap.values()).map((entry) => {
            const sortedCrewJobs = [...entry.crewJobs].sort(
              (a, b) => (JOB_PRIORITY[b] || 0) - (JOB_PRIORITY[a] || 0)
            );
            const hasCrew = sortedCrewJobs.length > 0;
            const primaryJob = hasCrew ? sortedCrewJobs[0] : undefined;
            const selfOnly = !hasCrew && isSelfAppearance(entry.castChars);

            let rankScore = entry.voteCount * 0.65 + entry.popularity * 14;
            if (entry.isTalkOrNews || selfOnly) {
              rankScore *= 0.015;
            }
            if (hasCrew && (primaryJob === 'Director' || primaryJob === 'Creator')) {
              rankScore *= isDirectorPrimary ? 1.5 : 1.15;
            }

            const cleanCharacter =
              entry.castChars.length > 0
                ? entry.castChars.slice(0, 2).join(' / ')
                : primaryJob || 'Featured Role';

            return {
              mediaId: entry.mediaId,
              mediaTitle: entry.mediaTitle,
              mediaType: entry.mediaType,
              character: cleanCharacter,
              creditType: hasCrew ? ('crew' as const) : ('cast' as const),
              job: primaryJob || (selfOnly ? 'Self / Guest' : 'Actor'),
              year: entry.year,
              posterUrl: entry.posterUrl,
              rating: entry.rating,
              popularity: entry.popularity,
              voteCount: entry.voteCount,
              _rankScore: rankScore,
            };
          });

          scoredRoles.sort((a, b) => b._rankScore - a._rankScore);
          const roles = scoredRoles.map(({ _rankScore: _ignored, ...rest }) => rest);

          const hasAnyDirectorCredits = roles.some(
            (r) => r.creditType === 'crew' && (r.job === 'Director' || r.job === 'Creator')
          );
          const primaryCraft = isDirectorPrimary
            ? 'Director'
            : knownDept === 'Writing'
            ? 'Writer'
            : knownDept === 'Production'
            ? 'Producer'
            : hasAnyDirectorCredits && !roles.some((r) => r.creditType === 'cast')
            ? 'Director'
            : 'Actor';

          const result: Partial<ActorProfile> = {
            id: String(p.id),
            personId: String(p.id),
            name: p.name || cleanName,
            photoUrl: buildTmdbProfileUrl(p.profile_path, p.name || cleanName),
            biography:
              p.biography ||
              `${p.name || cleanName} is an acclaimed filmmaker and screen talent recognized across world cinema.`,
            placeOfBirth: p.place_of_birth || 'World Cinema Archive',
            birthday: p.birthday || '',
            knownFor: knownDept,
            primaryCraft,
            roles,
          };

          setCached(`client_person_id_${p.id}`, result, 1000 * 60 * 30);
          if (p.name) setCached(`client_person_name_${p.name.toLowerCase()}`, result, 1000 * 60 * 30);
          if (cleanName) setCached(`client_person_name_${cleanName.toLowerCase()}`, result, 1000 * 60 * 30);
          return result;
        }
      }
    } catch {
      // Fallback to Wikipedia/Wikidata below
    }
  }

  // Demo fallback: Wikipedia + Wikidata SPARQL (CORS supported)
  try {
    const lookupName = cleanName || 'Actor';
    const formatted = encodeURIComponent(lookupName.replace(/ /g, '_'));
    let response = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${formatted}`);
    if (!response.ok) {
      response = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${formatted}_(actor)`
      );
    }

    let wikibaseItem = '';
    let actorBio = `${lookupName} is an acclaimed screen performer and filmmaker recognized across world cinema.`;
    let photoUrl: string | null = null;
    let actorName = lookupName;

    if (response.ok) {
      const data = await response.json();
      actorName = data.title?.replace(/ \(actor\)/, '') || lookupName;
      photoUrl = data.thumbnail?.source || null;
      actorBio = data.extract || actorBio;
      wikibaseItem = data.wikibase_item || '';
    }

    let roles: ActorProfile['roles'] = [];
    if (wikibaseItem) {
      try {
        const sparql = `SELECT DISTINCT ?itemLabel ?imdbId ?year ?typeLabel ?roleKind WHERE {
          { ?item wdt:P57 wd:${wikibaseItem}. BIND("Director" AS ?roleKind) }
          UNION
          { ?item wdt:P161 wd:${wikibaseItem}. BIND("Actor" AS ?roleKind) }
          OPTIONAL { ?item wdt:P345 ?imdbId. }
          OPTIONAL { ?item wdt:P577 ?date. BIND(YEAR(?date) AS ?year) }
          OPTIONAL { ?item wdt:P31 ?type. }
          SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
        } ORDER BY DESC(?year) LIMIT 35`;
        const sparqlRes = await fetch(
          `https://query.wikidata.org/sparql?query=${encodeURIComponent(sparql)}`,
          {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(3500),
          }
        );
        if (sparqlRes.ok) {
          const sparqlData = await sparqlRes.json();
          const bindings = sparqlData?.results?.bindings || [];
          const seen = new Set<string>();
          roles = bindings
            .filter((b: any) => {
              const title = b.itemLabel?.value;
              if (!title || (title.startsWith('Q') && /^\d+$/.test(title.substring(1)))) {
                return false;
              }
              if (seen.has(title.toLowerCase())) return false;
              seen.add(title.toLowerCase());
              return true;
            })
            .map((b: any) => {
              const imdbId = b.imdbId?.value;
              const typeStr = (b.typeLabel?.value || '').toLowerCase();
              const isTv =
                typeStr.includes('television') ||
                typeStr.includes('series') ||
                typeStr.includes('serial');
              const isDir = (b.roleKind?.value || 'Actor') === 'Director';
              return {
                mediaId: imdbId || b.itemLabel.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                mediaTitle: b.itemLabel.value,
                mediaType: isTv ? 'tv' : 'movie',
                character: isDir ? 'Director' : 'Principal Role',
                creditType: isDir ? 'crew' : 'cast',
                job: isDir ? 'Director' : 'Actor',
                year: b.year?.value ? parseInt(b.year.value, 10) : 2020,
                posterUrl: imdbId
                  ? `https://images.metahub.space/poster/medium/${imdbId}/img`
                  : buildAvatarFallback(b.itemLabel.value, 342),
                rating: 0,
                popularity: isDir ? 20 : 10,
                voteCount: 0,
              };
            });
        }
      } catch {
        // ignore SPARQL errors
      }
    }

    const result: Partial<ActorProfile> = {
      personId: isNumericId ? cleanId : undefined,
      name: actorName,
      photoUrl: photoUrl || buildAvatarFallback(actorName),
      biography: actorBio,
      placeOfBirth: 'World Cinema Archive',
      birthday: '',
      knownFor: roles.some((r) => r.creditType === 'crew') ? 'Directing' : 'Acting',
      primaryCraft: roles.some((r) => r.creditType === 'crew') ? 'Director' : 'Actor',
      roles,
    };
    setCached(cacheKey, result, 1000 * 60 * 30);
    return result;
  } catch {
    return null;
  }
}

export async function hydrateTraktImportItem(params: {
  imdbId?: string;
  tmdbId?: number;
  type: MediaType;
  title?: string;
  year?: number;
}): Promise<{
  mediaId: string;
  title: string;
  posterUrl: string;
  releaseYear: number;
  mediaItem?: MediaItem;
}> {
  const cleanType: MediaType = params.type === 'tv' ? 'tv' : 'movie';
  const fallbackId =
    params.imdbId && params.imdbId.startsWith('tt')
      ? params.imdbId
      : params.tmdbId && params.tmdbId > 0
      ? `tmdb_${cleanType}_${params.tmdbId}`
      : (params.title || 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '_');

  const apiKey = getTmdbApiKey();
  const cacheKey = `trakt_hyd_${cleanType}_${params.imdbId || ''}_${params.tmdbId || ''}_${(params.title || '').toLowerCase()}`;
  const cached = getCached<{
    mediaId: string;
    title: string;
    posterUrl: string;
    releaseYear: number;
    mediaItem?: MediaItem;
  }>(cacheKey);
  if (cached) return cached;

  if (apiKey) {
    try {
      let tmdbData: any = null;
      const resolvedId = await resolveTmdbIdClient(
        fallbackId,
        cleanType,
        params.tmdbId,
        params.imdbId,
        params.title
      );
      if (resolvedId) {
        const res = await fetch(
          `${TMDB_BASE}/${cleanType}/${resolvedId}?api_key=${apiKey}&append_to_response=external_ids`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (res.ok) tmdbData = await res.json();
      }
      if (tmdbData?.id) {
        const imdbId = tmdbData.external_ids?.imdb_id || params.imdbId;
        const releaseDate = tmdbData.release_date || tmdbData.first_air_date || undefined;
        const releaseYear = releaseDate
          ? parseInt(releaseDate.substring(0, 4), 10) || params.year || 2024
          : params.year || 2024;
        const canonicalId = imdbId || `tmdb_${cleanType}_${tmdbData.id}`;
        const posterUrl = tmdbData.poster_path
          ? `${TMDB_IMG}/w342${tmdbData.poster_path}`
          : imdbId
          ? `https://images.metahub.space/poster/medium/${imdbId}/img`
          : '';
        const backdropUrl = tmdbData.backdrop_path
          ? `${TMDB_IMG}/w780${tmdbData.backdrop_path}`
          : '';
        const voteCount = Number(tmdbData.vote_count) || 0;
        const unreleased = isUnreleasedCheck({
          status: tmdbData.status,
          releaseDate,
          releaseYear,
          voteCount,
        });
        const score =
          !unreleased && voteCount > 0 && typeof tmdbData.vote_average === 'number'
            ? Math.round(tmdbData.vote_average * 10) / 10
            : 0;
        const mediaItem: MediaItem = {
          id: canonicalId,
          tmdbId: tmdbData.id,
          imdbId,
          title: tmdbData.title || tmdbData.name || params.title || canonicalId,
          mediaType: cleanType,
          releaseYear,
          releaseDate,
          runtimeMinutes:
            tmdbData.runtime || tmdbData.episode_run_time?.[0] || (cleanType === 'tv' ? 45 : 115),
          genres: Array.isArray(tmdbData.genres)
            ? tmdbData.genres.map((g: any) => g.name)
            : [cleanType === 'tv' ? 'Series' : 'Cinema'],
          director: '',
          overview: tmdbData.overview || '',
          posterUrl,
          backdropUrl,
          rating: score,
          imdbRating: score > 0 ? score : undefined,
          voteCount,
          trailerYoutubeId: '',
          streamingPlatforms: [],
          cast: [],
          status: tmdbData.status,
          dataSource: 'tmdb',
        };
        const out = {
          mediaId: canonicalId,
          title: mediaItem.title,
          posterUrl,
          releaseYear,
          mediaItem,
        };
        setCached(cacheKey, out, 1000 * 60 * 60 * 24);
        return out;
      }
    } catch {
      // fallback below
    }
  }

  const metahubPoster =
    params.imdbId && params.imdbId.startsWith('tt')
      ? `https://images.metahub.space/poster/medium/${params.imdbId}/img`
      : '';
  const out = {
    mediaId: fallbackId,
    title: params.title || fallbackId,
    posterUrl: metahubPoster,
    releaseYear: params.year || 2024,
  };
  setCached(cacheKey, out, 1000 * 60 * 60);
  return out;
}

export async function fetchTmdbRecommendationsClient(
  tmdbId: number,
  mediaType: MediaType
): Promise<MediaItem[]> {
  const apiKey = getTmdbApiKey();
  if (!apiKey || !tmdbId) return [];
  const cacheKey = `tmdb_recs_v2_${mediaType}_${tmdbId}`;
  const cached = getCached<MediaItem[]>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(
      `${TMDB_BASE}/${mediaType}/${tmdbId}/recommendations?api_key=${apiKey}`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const mapped: MediaItem[] = (data.results || [])
      .slice(0, 14)
      .map((m: any) => {
        const releaseDate = m.release_date || m.first_air_date || undefined;
        const releaseYear = releaseDate
          ? parseInt(releaseDate.substring(0, 4), 10) || new Date().getFullYear()
          : new Date().getFullYear();
        const voteCount = Number(m.vote_count) || 0;
        const unreleased = isUnreleasedCheck({ releaseDate, releaseYear, voteCount });
        const score =
          !unreleased && voteCount > 0 && typeof m.vote_average === 'number' && m.vote_average > 0
            ? Math.round(m.vote_average * 10) / 10
            : 0;
        return {
          id: `tmdb_${mediaType}_${m.id}`,
          tmdbId: m.id,
          title: m.title || m.name,
          mediaType,
          releaseYear,
          releaseDate,
          runtimeMinutes: mediaType === 'tv' ? 45 : 120,
          genres: mapTmdbGenreIds(m.genre_ids, mediaType),
          director: '',
          overview: m.overview || '',
          posterUrl: buildTmdbPosterUrl(m.poster_path, 'w342'),
          backdropUrl: m.backdrop_path ? `${TMDB_IMG}/w780${m.backdrop_path}` : '',
          rating: score,
          imdbRating: score > 0 ? score : undefined,
          voteCount,
          trailerYoutubeId: '',
          streamingPlatforms: [],
          cast: [],
          dataSource: 'tmdb',
        } as MediaItem;
      })
      .filter((item: MediaItem) => Boolean(item.posterUrl));

    setCached(cacheKey, mapped, 1000 * 60 * 30);
    return mapped;
  } catch {
    return [];
  }
}

export { isTmdbClientConfigured };
