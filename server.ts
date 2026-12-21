import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleStremioRequest } from './api/stremio/index';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

// Stremio Scrobbler Addon & Account Sync Routes (matches Vercel /api/stremio/* behavior)
app.all('/api/stremio/*', (req: Request, res: Response) => {
  void handleStremioRequest(req as any, res as any);
});

// Clean server-side API key configuration
const TMDB_API_KEY = process.env.TMDB_API_KEY || '';
const OMDB_API_KEY = process.env.OMDB_API_KEY || '';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p';

function isTmdbConfigured(): boolean {
  return Boolean(TMDB_API_KEY && TMDB_API_KEY !== 'YOUR_TMDB_API_KEY');
}

function isOmdbConfigured(): boolean {
  return Boolean(OMDB_API_KEY && OMDB_API_KEY !== 'YOUR_OMDB_API_KEY');
}

function avatarFallback(name: string): string {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=18181b&color=F5C518&size=185&bold=true`;
}

// Fast in-memory server cache for TMDB discover, search, details, and seasons
const serverResponseCache = new Map<string, { data: any; expiresAt: number }>();

function getServerCache<T>(key: string): T | null {
  const entry = serverResponseCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt > Date.now()) return entry.data as T;
  serverResponseCache.delete(key);
  return null;
}

function setServerCache(key: string, data: any, ttlMs: number = 1000 * 60 * 15) {
  if (serverResponseCache.size > 400) {
    const oldestKey = serverResponseCache.keys().next().value;
    if (oldestKey) serverResponseCache.delete(oldestKey);
  }
  serverResponseCache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

async function resolveTmdbId(
  id: string,
  type: 'movie' | 'tv',
  explicitTmdbId?: string,
  explicitImdbId?: string
): Promise<number | null> {
  if (!isTmdbConfigured()) return null;

  if (explicitTmdbId && /^\d+$/.test(explicitTmdbId) && Number(explicitTmdbId) > 0) {
    return Number(explicitTmdbId);
  }
  if (/^\d+$/.test(id) && Number(id) > 0) {
    return Number(id);
  }

  const imdbLookup = explicitImdbId?.startsWith('tt')
    ? explicitImdbId
    : id.startsWith('tt')
    ? id
    : null;

  if (imdbLookup) {
    try {
      const findRes = await fetch(
        `${TMDB_BASE}/find/${encodeURIComponent(imdbLookup)}?api_key=${TMDB_API_KEY}&external_source=imdb_id`
      );
      if (findRes.ok) {
        const findData = await findRes.json();
        const hit =
          type === 'tv'
            ? findData.tv_results?.[0] || findData.movie_results?.[0]
            : findData.movie_results?.[0] || findData.tv_results?.[0];
        if (hit?.id) return Number(hit.id);
      }
    } catch {
      // ignore lookup failure
    }
  }

  return null;
}

async function fetchTmdbSeasonEpisodes(tmdbId: number, seasonNumber: number) {
  if (!isTmdbConfigured()) return [];
  try {
    const res = await fetch(
      `${TMDB_BASE}/tv/${tmdbId}/season/${seasonNumber}?api_key=${TMDB_API_KEY}`
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.episodes || []).map((ep: any) => ({
      id: `tmdb_${tmdbId}_s${seasonNumber}e${ep.episode_number}`,
      title: ep.name || `Episode ${ep.episode_number}`,
      season: ep.season_number || seasonNumber,
      episodeNumber: ep.episode_number || 1,
      overview: ep.overview || '',
      thumbnail: ep.still_path ? `${TMDB_IMG}/w300${ep.still_path}` : '',
      released: ep.air_date || '',
      runtimeMinutes: ep.runtime || undefined,
      voteAverage:
        typeof ep.vote_average === 'number' && ep.vote_average > 0
          ? Math.round(ep.vote_average * 10) / 10
          : undefined,
    }));
  } catch {
    return [];
  }
}

// Status endpoint
app.get('/api/status', (req: Request, res: Response) => {
  res.json({
    tmdbConfigured: isTmdbConfigured(),
    omdbConfigured: isOmdbConfigured(),
    mode: isTmdbConfigured() ? 'live_tmdb' : 'demo_fallback',
    services: {
      universalCatalog: isTmdbConfigured()
        ? 'Live TMDB v3 + Cinemeta'
        : 'Demo Fallback (Cinemeta + Open TV Archive)',
      ratings: isOmdbConfigured()
        ? 'Live OMDb (Rotten Tomatoes & IMDb)'
        : 'Integrated Critical Archive',
    },
  });
});

// Safe Same-Origin Image Proxy for Showcase PNG Canvas Export (strict allowlist prevents SSRF)
const ALLOWED_IMAGE_HOSTS = new Set([
  'image.tmdb.org',
  'images.metahub.space',
  'live.metahub.space',
  'episodes.metahub.space',
  'm.media-amazon.com',
  'ia.media-imdb.com',
  'static.tvmaze.com',
  'lh3.googleusercontent.com',
  'images.unsplash.com',
  'ui-avatars.com',
]);

app.get('/api/image-proxy', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) return res.status(400).json({ error: 'url required' });

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'invalid url' });
    }

    if (parsed.protocol !== 'https:' || !ALLOWED_IMAGE_HOSTS.has(parsed.hostname)) {
      return res.status(403).json({ error: 'image host not allowed' });
    }

    const upstream = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'Pulse/1.0' },
      signal: AbortSignal.timeout(6000),
    });

    if (!upstream.ok) {
      return res.status(upstream.status).end();
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      return res.status(415).json({ error: 'upstream is not an image' });
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.send(buf);
  } catch {
    return res.status(502).end();
  }
});

// Proxy: Live Ratings from OMDb (IMDb, Rotten Tomatoes, Metacritic)
app.get('/api/ratings', async (req: Request, res: Response) => {
  try {
    const { title, year, imdbId } = req.query;

    if (!isOmdbConfigured()) {
      return res.json({
        configured: false,
        message: 'OMDB_API_KEY not configured.',
      });
    }

    let url = `https://www.omdbapi.com/?apikey=${OMDB_API_KEY}`;
    if (imdbId) {
      url += `&i=${encodeURIComponent(String(imdbId))}`;
    } else if (title) {
      url += `&t=${encodeURIComponent(String(title))}`;
      if (year) url += `&y=${encodeURIComponent(String(year))}`;
    } else {
      return res.status(400).json({ error: 'title or imdbId required' });
    }

    const response = await fetch(url);
    const data = await response.json();

    if (data.Response === 'False') {
      return res.json({ configured: true, found: false });
    }

    let rottenTomatoes: number | undefined;
    let metacritic: number | undefined;

    if (Array.isArray(data.Ratings)) {
      const rtObj = data.Ratings.find((r: any) => r.Source === 'Rotten Tomatoes');
      if (rtObj?.Value) {
        rottenTomatoes = parseInt(rtObj.Value.replace('%', ''), 10);
      }
      const metaObj = data.Ratings.find((r: any) => r.Source === 'Metacritic');
      if (metaObj?.Value) {
        metacritic = parseInt(metaObj.Value.split('/')[0], 10);
      }
    }

    const imdbRating =
      data.imdbRating && data.imdbRating !== 'N/A' ? parseFloat(data.imdbRating) : undefined;

    return res.json({
      configured: true,
      found: true,
      imdbId: data.imdbID,
      imdbRating,
      imdbVotes: data.imdbVotes,
      rottenTomatoes,
      metacritic,
      rated: data.Rated,
      awards: data.Awards,
    });
  } catch (error: any) {
    console.error('Error fetching OMDb ratings:', error.message);
    res.status(500).json({ error: 'Failed to fetch external ratings' });
  }
});

// Discover Catalog Endpoint (TMDB Trending when key is set, Cinemeta fallback in demo mode)
app.get('/api/media/discover', async (req: Request, res: Response) => {
  try {
    const cachedDiscover = getServerCache<any>('discover_feed');
    if (cachedDiscover) {
      return res.json(cachedDiscover);
    }

    if (isTmdbConfigured()) {
      const [movieRes, tvRes] = await Promise.all([
        fetch(`${TMDB_BASE}/trending/movie/week?api_key=${TMDB_API_KEY}`).then((r) => r.json()).catch(() => ({ results: [] })),
        fetch(`${TMDB_BASE}/trending/tv/week?api_key=${TMDB_API_KEY}`).then((r) => r.json()).catch(() => ({ results: [] })),
      ]);

      const formatTmdbDiscover = (m: any, type: 'movie' | 'tv') => {
        const voteCount = typeof m.vote_count === 'number' ? m.vote_count : 0;
        const score = m.vote_average && voteCount > 0 ? Math.round(m.vote_average * 10) / 10 : 0;
        return {
          id: String(m.id),
          tmdbId: m.id,
          title: m.title || m.name,
          mediaType: type,
          releaseYear: (m.release_date || m.first_air_date || '2024').substring(0, 4)
            ? parseInt((m.release_date || m.first_air_date || '2024').substring(0, 4), 10)
            : 2024,
          releaseDate: m.release_date || m.first_air_date || undefined,
          runtimeMinutes: type === 'movie' ? 125 : 50,
          overview: m.overview || 'Critically acclaimed title.',
          posterUrl: m.poster_path ? `${TMDB_IMG}/w342${m.poster_path}` : '',
          backdropUrl: m.backdrop_path ? `${TMDB_IMG}/w780${m.backdrop_path}` : '',
          rating: score,
          imdbRating: score > 0 ? score : undefined,
          voteCount,
          genres: [type === 'movie' ? 'Cinema' : 'Series'],
          director: '',
          streamingPlatforms: ['Netflix', 'Max', 'Apple TV+'],
          cast: [],
          dataSource: 'tmdb' as const,
        };
      };

      const movies = (movieRes.results || []).slice(0, 20).map((m: any) => formatTmdbDiscover(m, 'movie'));
      const series = (tvRes.results || []).slice(0, 20).map((m: any) => formatTmdbDiscover(m, 'tv'));

      if (movies.length > 0 || series.length > 0) {
        const payload = {
          dataSource: 'tmdb',
          trending: [...movies.slice(0, 12), ...series.slice(0, 12)],
          topMovies: movies,
          topSeries: series,
        };
        setServerCache('discover_feed', payload, 1000 * 60 * 10);
        return res.json(payload);
      }
    }

    // Demo fallback mode (Cinemeta open catalog)
    const [moviesRes, seriesRes] = await Promise.all([
      fetch('https://v3-cinemeta.strem.io/catalog/movie/top.json').then((r) => r.json()).catch(() => ({ metas: [] })),
      fetch('https://v3-cinemeta.strem.io/catalog/series/top.json').then((r) => r.json()).catch(() => ({ metas: [] })),
    ]);

    const formatItem = (m: any, type: 'movie' | 'tv') => {
      const parsedScore = m.imdbRating ? parseFloat(m.imdbRating) : 0;
      const imdbScore = Number.isFinite(parsedScore) && parsedScore > 0 ? parsedScore : 0;
      const idKey = m.imdb_id || m.id;
      return {
        id: idKey,
        tmdbId: 0,
        imdbId: idKey,
        title: m.name,
        mediaType: type,
        releaseYear: m.releaseInfo ? parseInt(m.releaseInfo.substring(0, 4), 10) : 2024,
        runtimeMinutes: m.runtime ? parseInt(m.runtime.replace(/\D/g, ''), 10) || 120 : 120,
        overview: m.description || 'Critically acclaimed title available to stream.',
        posterUrl: m.poster || `https://images.metahub.space/poster/medium/${idKey}/img`,
        backdropUrl: m.background || `https://images.metahub.space/background/medium/${idKey}/img`,
        logoUrl: `https://images.metahub.space/logo/medium/${idKey}/img`,
        rating: imdbScore,
        imdbRating: imdbScore > 0 ? imdbScore : undefined,
        voteCount: imdbScore > 0 ? 1800 : 0,
        genres: m.genres && m.genres.length > 0 ? m.genres : [type === 'movie' ? 'Cinema' : 'Series'],
        director: Array.isArray(m.director)
          ? m.director.join(', ')
          : m.director || (Array.isArray(m.writer) ? m.writer.slice(0, 2).join(', ') : m.writer) || '',
        streamingPlatforms: ['Netflix', 'Max', 'Apple TV+', 'Prime Video'].slice(0, 3),
        cast: (m.cast || []).slice(0, 16).map((actorName: string) => ({
          id: actorName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          name: actorName,
          character: 'Cast',
          photoUrl: avatarFallback(actorName),
        })),
        dataSource: 'demo' as const,
      };
    };

    const movies = (moviesRes.metas || []).map((m: any) => formatItem(m, 'movie'));
    const series = (seriesRes.metas || []).map((m: any) => formatItem(m, 'tv'));

    res.json({
      dataSource: 'demo',
      trending: [...movies.slice(0, 15), ...series.slice(0, 15)],
      topMovies: movies,
      topSeries: series,
    });
  } catch (error: any) {
    console.error('Error fetching discover catalog:', error.message);
    res.status(500).json({ error: 'Failed to fetch discover catalog' });
  }
});

// Universal Search: Searches TMDB or Cinemeta (All movies & shows worldwide)
app.get('/api/media/search', async (req: Request, res: Response) => {
  try {
    const { query } = req.query;
    if (!query || typeof query !== 'string') return res.json({ results: [] });

    const trimmedQuery = query.trim();
    const searchCacheKey = `search_${trimmedQuery.toLowerCase()}`;
    const cachedSearch = getServerCache<any>(searchCacheKey);
    if (cachedSearch) {
      return res.json(cachedSearch);
    }

    // 1. If TMDB key is provided, query TMDB multi-search with fast w342 posters & w185 actor avatars
    if (isTmdbConfigured()) {
      const url = `${TMDB_BASE}/search/multi?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(
        trimmedQuery
      )}&include_adult=false`;

      const response = await fetch(url);
      const data = await response.json();

      const rawMapped = (data.results || []).map((item: any) => {
        const isMovie = item.media_type === 'movie';
        const isTv = item.media_type === 'tv';
        const isPerson = item.media_type === 'person';

        if (isPerson) {
          const hasPhoto = Boolean(item.profile_path);
          return {
            type: 'person',
            id: String(item.id),
            name: item.name,
            photoUrl: hasPhoto
              ? `${TMDB_IMG}/w185${item.profile_path}`
              : avatarFallback(item.name),
            hasPhoto,
            popularity: typeof item.popularity === 'number' ? item.popularity : 0,
            knownFor: item.known_for_department || 'Acting',
          };
        }

        const voteCount = typeof item.vote_count === 'number' ? item.vote_count : 0;
        const score = item.vote_average && voteCount > 0 ? Math.round(item.vote_average * 10) / 10 : 0;

        return {
          type: isMovie ? 'movie' : isTv ? 'tv' : item.media_type,
          id: String(item.id),
          tmdbId: item.id,
          title: item.title || item.name,
          releaseYear: item.release_date
            ? parseInt(item.release_date.substring(0, 4), 10)
            : item.first_air_date
            ? parseInt(item.first_air_date.substring(0, 4), 10)
            : 2024,
          releaseDate: item.release_date || item.first_air_date || undefined,
          overview: item.overview,
          posterUrl: item.poster_path ? `${TMDB_IMG}/w342${item.poster_path}` : avatarFallback(item.title || item.name || 'Title'),
          backdropUrl: item.backdrop_path ? `${TMDB_IMG}/w780${item.backdrop_path}` : null,
          rating: score,
          imdbRating: score > 0 ? score : undefined,
          voteCount,
          popularity: typeof item.popularity === 'number' ? item.popularity : 0,
        };
      });

      const movies = rawMapped.filter((r: any) => r.type === 'movie');
      const series = rawMapped.filter((r: any) => r.type === 'tv');
      const allActors = rawMapped
        .filter((r: any) => r.type === 'person')
        .sort((a: any, b: any) => {
          if (a.hasPhoto !== b.hasPhoto) return a.hasPhoto ? -1 : 1;
          return (b.popularity || 0) - (a.popularity || 0);
        });
      const notableActors = allActors.filter(
        (a: any) => a.hasPhoto && (a.popularity || 0) >= 1.0
      );
      const results = [...movies, ...series, ...notableActors];

      const payload = {
        source: 'tmdb',
        results,
        movies,
        series,
        actors: allActors,
      };
      setServerCache(searchCacheKey, payload, 1000 * 60 * 10);
      return res.json(payload);
    }

    // 2. Demo Fallback: Cinemeta + Wikipedia Opensearch
    const [movieRes, seriesRes] = await Promise.all([
      fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(trimmedQuery)}.json`).then((r) => r.json()).catch(() => ({ metas: [] })),
      fetch(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(trimmedQuery)}.json`).then((r) => r.json()).catch(() => ({ metas: [] })),
    ]);

    const movieMetas = (movieRes.metas || []).slice(0, 10).map((m: any) => ({
      type: 'movie',
      id: m.imdb_id || m.id,
      imdbId: m.imdb_id || m.id,
      title: m.name,
      releaseYear: m.releaseInfo ? parseInt(m.releaseInfo.substring(0, 4), 10) : undefined,
      overview: m.description,
      posterUrl: m.poster || `https://images.metahub.space/poster/small/${m.id}/img`,
      backdropUrl: m.background || `https://images.metahub.space/background/medium/${m.id}/img`,
      rating: m.imdbRating ? parseFloat(m.imdbRating) : 8.0,
      imdbRating: m.imdbRating ? parseFloat(m.imdbRating) : undefined,
      voteCount: 1500,
      genres: m.genres || ['Cinema'],
    }));

    const seriesMetas = (seriesRes.metas || []).slice(0, 10).map((m: any) => ({
      type: 'tv',
      id: m.imdb_id || m.id,
      imdbId: m.imdb_id || m.id,
      title: m.name,
      releaseYear: m.releaseInfo ? parseInt(m.releaseInfo.substring(0, 4), 10) : undefined,
      overview: m.description,
      posterUrl: m.poster || `https://images.metahub.space/poster/small/${m.id}/img`,
      backdropUrl: m.background || `https://images.metahub.space/background/medium/${m.id}/img`,
      rating: m.imdbRating ? parseFloat(m.imdbRating) : 8.2,
      imdbRating: m.imdbRating ? parseFloat(m.imdbRating) : undefined,
      voteCount: 2200,
      genres: m.genres || ['Series'],
    }));

    let actorMetas: any[] = [];
    if (trimmedQuery.length >= 3) {
      try {
        const wikiRes = await fetch(
          `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(trimmedQuery)}&limit=4&namespace=0&format=json`,
          { headers: { 'User-Agent': 'Pulse/1.0' }, signal: AbortSignal.timeout(2000) }
        ).then((r) => r.json()).catch(() => []);
        if (Array.isArray(wikiRes) && Array.isArray(wikiRes[1])) {
          actorMetas = wikiRes[1].slice(0, 4).map((actorName: string) => ({
            type: 'person',
            id: actorName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            name: actorName,
            photoUrl: avatarFallback(actorName),
            hasPhoto: false,
            popularity: 1.0,
            knownFor: 'Actor / Performer',
          }));
        }
      } catch {
        // Continue gracefully
      }
    }

    const results = [...movieMetas, ...seriesMetas, ...actorMetas];
    res.json({
      source: 'demo',
      results,
      movies: movieMetas,
      series: seriesMetas,
      actors: actorMetas,
    });
  } catch (error: any) {
    console.error('Error in universal search:', error.message);
    res.status(500).json({ error: 'Search failed' });
  }
});

// Live TMDB Season Episode Guide Endpoint (with TVMaze/Cinemeta demo fallback)
app.get('/api/media/season', async (req: Request, res: Response) => {
  try {
    const { id = '', tmdbId: tmdbIdParam, imdbId: imdbIdParam, season = '1' } = req.query;
    const seasonNumber = Math.max(1, parseInt(String(season), 10) || 1);

    const seasonCacheKey = `season_${id}_${tmdbIdParam || ''}_${seasonNumber}`;
    const cachedSeason = getServerCache<any>(seasonCacheKey);
    if (cachedSeason) {
      return res.json(cachedSeason);
    }

    const resolvedTmdbId = await resolveTmdbId(
      String(id),
      'tv',
      tmdbIdParam ? String(tmdbIdParam) : undefined,
      imdbIdParam ? String(imdbIdParam) : undefined
    );

    if (resolvedTmdbId && isTmdbConfigured()) {
      const episodes = await fetchTmdbSeasonEpisodes(resolvedTmdbId, seasonNumber);
      const payload = { dataSource: 'tmdb', seasonNumber, episodes };
      setServerCache(seasonCacheKey, payload, 1000 * 60 * 30);
      return res.json(payload);
    }

    // Fallback: TVMaze open API by IMDb ID for real 16:9 stills, runtimes, air dates, ratings
    const imdbLookup = String(imdbIdParam || (String(id).startsWith('tt') ? id : ''));
    if (imdbLookup.startsWith('tt')) {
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
              const seasonEps = (allEps || [])
                .filter((ep: any) => ep.season === seasonNumber)
                .map((ep: any) => ({
                  id: `tvm_${showData.id}_s${seasonNumber}e${ep.number}`,
                  title: ep.name || `Episode ${ep.number}`,
                  season: ep.season || seasonNumber,
                  episodeNumber: ep.number || 1,
                  overview: ep.summary ? String(ep.summary).replace(/<[^>]+>/g, '') : '',
                  thumbnail: ep.image?.medium || ep.image?.original || '',
                  released: ep.airdate || '',
                  runtimeMinutes: ep.runtime || undefined,
                  voteAverage: ep.rating?.average || undefined,
                }));
              return res.json({ dataSource: 'demo', seasonNumber, episodes: seasonEps });
            }
          }
        }
      } catch {
        // Fallback to empty
      }
    }

    return res.json({ dataSource: 'demo', seasonNumber, episodes: [] });
  } catch (error: any) {
    console.error('Error fetching season episodes:', error.message);
    res.status(500).json({ error: 'Failed to fetch season episodes' });
  }
});

// Universal Details: Fetches full details, w185 cast headshots, character names, episode counts & 16:9 stills
app.get('/api/media/details', async (req: Request, res: Response) => {
  try {
    const { id, type = 'movie', tmdbId: tmdbIdParam, imdbId: imdbIdParam } = req.query;
    if (!id || typeof id !== 'string') return res.status(400).json({ error: 'id required' });

    const mediaType: 'movie' | 'tv' = type === 'tv' ? 'tv' : 'movie';
    const detailCacheKey = `details_${mediaType}_${id}_${tmdbIdParam || ''}_${imdbIdParam || ''}`;
    const cachedDetail = getServerCache<any>(detailCacheKey);
    if (cachedDetail) {
      return res.json(cachedDetail);
    }

    const resolvedTmdbId = await resolveTmdbId(
      id,
      mediaType,
      tmdbIdParam ? String(tmdbIdParam) : undefined,
      imdbIdParam ? String(imdbIdParam) : undefined
    );

    // 1. Live TMDB v3 Path (Movies & TV Shows with w185 cast headshots, full aggregate_credits/credits, w342/w780 artwork & w300 stills)
    if (resolvedTmdbId && isTmdbConfigured()) {
      const append =
        mediaType === 'tv'
          ? 'aggregate_credits,credits,videos,external_ids,recommendations,images'
          : 'credits,videos,external_ids,recommendations,images';
      const url = `${TMDB_BASE}/${mediaType}/${resolvedTmdbId}?api_key=${TMDB_API_KEY}&append_to_response=${append}&include_image_language=en,null`;
      const response = await fetch(url);
      if (response.ok) {
        const data = await response.json();
        const trailer =
          data.videos?.results?.find((v: any) => v.type === 'Trailer' && v.site === 'YouTube')?.key || '';

        const rawTvCast =
          data.aggregate_credits?.cast && data.aggregate_credits.cast.length > 0
            ? data.aggregate_credits.cast
            : data.credits?.cast || [];

        const cast =
          mediaType === 'tv'
            ? rawTvCast.slice(0, 48).map((c: any) => ({
                id: String(c.id),
                name: c.name,
                character: c.roles?.[0]?.character || c.character || 'Cast',
                episodeCount: c.total_episode_count || undefined,
                photoUrl:
                  c.profile_path !== null && c.profile_path
                    ? `${TMDB_IMG}/w185${c.profile_path}`
                    : avatarFallback(c.name),
              }))
            : (data.credits?.cast || []).slice(0, 48).map((c: any) => ({
                id: String(c.id),
                name: c.name,
                character: c.character || 'Cast',
                photoUrl:
                  c.profile_path !== null && c.profile_path
                    ? `${TMDB_IMG}/w185${c.profile_path}`
                    : avatarFallback(c.name),
              }));

        let episodes: any[] = [];
        let seasons: any[] = [];
        if (mediaType === 'tv') {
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
          episodes = await fetchTmdbSeasonEpisodes(resolvedTmdbId, firstSeason);
        }

        const imdbId = data.external_ids?.imdb_id || data.imdb_id || (id.startsWith('tt') ? id : undefined);
        const voteCount = typeof data.vote_count === 'number' ? data.vote_count : 0;
        const tmdbScore = data.vote_average && voteCount > 0 ? Math.round(data.vote_average * 10) / 10 : 0;
        const logos = Array.isArray(data.images?.logos) ? data.images.logos : [];
        const preferredLogo =
          logos.find((l: any) => l.iso_639_1 === 'en' && l.file_path) ||
          logos.find((l: any) => l.file_path);
        const tmdbLogoUrl = preferredLogo?.file_path
          ? `${TMDB_IMG}/w500${preferredLogo.file_path}`
          : undefined;

        const payload = {
          id: id.startsWith('tt') ? id : String(data.id),
          tmdbId: data.id,
          imdbId,
          title: data.title || data.name,
          mediaType,
          releaseYear: data.release_date
            ? parseInt(data.release_date.substring(0, 4), 10)
            : data.first_air_date
            ? parseInt(data.first_air_date.substring(0, 4), 10)
            : 2024,
          releaseDate: data.release_date || data.first_air_date || undefined,
          status: data.status || undefined,
          runtimeMinutes: data.runtime || data.episode_run_time?.[0] || (mediaType === 'tv' ? 50 : 120),
          genres: (data.genres || []).map((g: any) => g.name),
          director:
            mediaType === 'tv'
              ? data.created_by?.map((c: any) => c.name).join(', ') ||
                data.credits?.crew?.find((c: any) => c.job === 'Executive Producer' || c.job === 'Creator')
                  ?.name ||
                ''
              : data.credits?.crew?.find((c: any) => c.job === 'Director')?.name || '',
          overview: data.overview || 'No synopsis available.',
          posterUrl: data.poster_path ? `${TMDB_IMG}/w342${data.poster_path}` : '',
          backdropUrl: data.backdrop_path ? `${TMDB_IMG}/w780${data.backdrop_path}` : '',
          logoUrl:
            tmdbLogoUrl ||
            (imdbId ? `https://images.metahub.space/logo/medium/${imdbId}/img` : undefined),
          rating: tmdbScore,
          imdbRating: tmdbScore > 0 ? tmdbScore : undefined,
          voteCount,
          trailerYoutubeId: trailer,
          streamingPlatforms: ['Max', 'Apple TV+', 'Prime Video', 'Netflix'],
          cast,
          episodes,
          seasons,
          seasonsCount: data.number_of_seasons,
          episodesCount: data.number_of_episodes,
          dataSource: 'tmdb',
          hydrated: true,
        };
        setServerCache(detailCacheKey, payload, 1000 * 60 * 20);
        return res.json(payload);
      }
    }

    // 2. Demo Fallback Mode: Cinemeta + TVMaze Open Archive (real headshots, character roles, and 16:9 stills)
    const cinemetaType = mediaType === 'tv' ? 'series' : 'movie';
    const lookupKey = imdbIdParam ? String(imdbIdParam) : id;
    const cinemetaUrl = `https://v3-cinemeta.strem.io/meta/${cinemetaType}/${lookupKey}.json`;
    const response = await fetch(cinemetaUrl);
    const data = await response.json();

    if (!data.meta) {
      return res.status(404).json({ error: 'Title not found' });
    }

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
      photoUrl: avatarFallback(actorName),
    }));

    let episodes = (m.videos || []).map((v: any) => ({
      id: v.id,
      title: v.name || v.title || `Episode ${v.number || v.episode}`,
      season: v.season || 1,
      episodeNumber: v.number || v.episode || 1,
      overview: v.overview || v.description,
      thumbnail: v.thumbnail || '',
      released: v.released || v.firstAired,
    }));

    const idKey = m.imdb_id || m.id;

    // Enrich TV shows in demo mode via TVMaze free open API (real w185-sized portraits, character names, air dates, runtimes, ratings, 16:9 stills)
    if (mediaType === 'tv' && idKey.startsWith('tt')) {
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
                    avatarFallback(c.person?.name || 'Actor'),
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
        // Keep Cinemeta episodes/cast
      }
    }

    const parsedImdb = m.imdbRating ? parseFloat(m.imdbRating) : 0;
    const imdbScore = Number.isFinite(parsedImdb) && parsedImdb > 0 ? parsedImdb : 0;

    const seasonNumbers = Array.from(
      new Set<number>(episodes.map((e: any) => e.season).filter((s: number) => s > 0))
    ).sort((a, b) => a - b);

    const seasons = seasonNumbers.map((sNum) => ({
      seasonNumber: sNum,
      name: `Season ${sNum}`,
      episodeCount: episodes.filter((e: any) => e.season === sNum).length,
    }));

    const details = {
      id: idKey,
      tmdbId: tmdbIdParam ? Number(tmdbIdParam) : 0,
      imdbId: idKey,
      title: m.name,
      mediaType: mediaType === 'tv' ? 'tv' : 'movie',
      releaseYear: m.year ? parseInt(String(m.year).substring(0, 4), 10) : 2024,
      releaseDate:
        typeof m.released === 'string' && /^\d{4}-\d{2}-\d{2}/.test(m.released)
          ? m.released.substring(0, 10)
          : undefined,
      runtimeMinutes: m.runtime ? parseInt(m.runtime.replace(/\D/g, ''), 10) || 110 : 110,
      genres: m.genres || ['Drama'],
      director:
        mediaType === 'tv'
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
      rating: imdbScore,
      imdbRating: imdbScore > 0 ? imdbScore : undefined,
      imdbVotes: imdbScore > 0 ? '150,000+' : undefined,
      trailerYoutubeId: trailerId,
      streamingPlatforms: ['Netflix', 'Max', 'Apple TV+', 'Prime Video'].slice(0, 3),
      cast,
      episodes,
      seasons,
      seasonsCount: seasonNumbers.length > 0 ? Math.max(...seasonNumbers) : undefined,
      episodesCount: episodes.length > 0 ? episodes.length : undefined,
      dataSource: 'demo',
      hydrated: true,
    };

    res.json(details);
  } catch (error: any) {
    console.error('Error fetching universal details:', error.message);
    res.status(500).json({ error: 'Failed to fetch details' });
  }
});

const actorCache = new Map<string, any>();
const actorInFlight = new Map<string, Promise<any>>();

// Fast TMDB-first Actor portrait, biography & deduplicated filmography lookup (with cache + request dedup)
app.get('/api/actors/lookup', async (req: Request, res: Response) => {
  try {
    const name = String(req.query.name || '').trim();
    const personIdParam = String(req.query.personId || '').trim();
    if (!name && !personIdParam) return res.status(400).json({ error: 'Name or personId required' });

    const isNumericId = /^\d+$/.test(personIdParam);
    const cacheKey = isNumericId ? `id:${personIdParam}` : `name:${name.toLowerCase()}`;

    if (actorCache.has(cacheKey)) {
      return res.json(actorCache.get(cacheKey));
    }

    if (actorInFlight.has(cacheKey)) {
      const sharedResult = await actorInFlight.get(cacheKey);
      return res.json(sharedResult);
    }

    const fetchPromise = (async () => {
      // 1. Live TMDB Person + Combined Credits (single fast call)
      if (isTmdbConfigured()) {
        try {
          let resolvedPersonId = isNumericId ? personIdParam : '';

          if (!resolvedPersonId && name) {
            const searchRes = await fetch(
              `${TMDB_BASE}/search/person?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(name)}&include_adult=false`,
              { signal: AbortSignal.timeout(4000) }
            );
            if (searchRes.ok) {
              const searchData = await searchRes.json();
              const topPerson = searchData?.results?.[0];
              if (topPerson?.id) resolvedPersonId = String(topPerson.id);
            }
          }

          if (resolvedPersonId) {
            const idCacheKey = `id:${resolvedPersonId}`;
            if (actorCache.has(idCacheKey)) {
              const cached = actorCache.get(idCacheKey);
              if (name) actorCache.set(`name:${name.toLowerCase()}`, cached);
              return cached;
            }

            const personRes = await fetch(
              `${TMDB_BASE}/person/${resolvedPersonId}?api_key=${TMDB_API_KEY}&append_to_response=combined_credits`,
              { signal: AbortSignal.timeout(4500) }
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
                mediaType: 'movie' | 'tv';
                posterUrl: string;
                year: number;
                rating: number;
                popularity: number;
                voteCount: number;
                genreIds: number[];
                castChars: string[];
                crewJobs: string[];
                isTalkOrNews: boolean;
              };

              const creditMap = new Map<string, MergedCredit>();
              const upsertCredit = (c: any): MergedCredit | null => {
                const mediaType: 'movie' | 'tv' = c.media_type === 'tv' ? 'tv' : 'movie';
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
                      : avatarFallback(title),
                    year: year || 2024,
                    rating:
                      typeof c.vote_average === 'number' && c.vote_average > 0
                        ? Math.round(c.vote_average * 10) / 10
                        : 7.5,
                    popularity: typeof c.popularity === 'number' ? c.popularity : 0,
                    voteCount: typeof c.vote_count === 'number' ? c.vote_count : 0,
                    genreIds,
                    castChars: [],
                    crewJobs: [],
                    isTalkOrNews: genreIds.includes(10767) || genreIds.includes(10763),
                  };
                  creditMap.set(dedupKey, entry);
                }
                return entry;
              };

              // 1. Add filtered crew credits (Director, Creator, Executive Producer, Writer)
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

              // 2. Add cast credits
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

                // Compute clean rank score so feature films & scripted series come far above talk-show guest spots
                let rankScore = entry.voteCount * 0.65 + entry.popularity * 14;
                if (entry.isTalkOrNews || selfOnly) {
                  rankScore *= 0.015;
                }
                if (
                  hasCrew &&
                  (primaryJob === 'Director' || primaryJob === 'Creator')
                ) {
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
                (r) =>
                  r.creditType === 'crew' &&
                  (r.job === 'Director' || r.job === 'Creator')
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

              const result = {
                personId: String(p.id),
                name: p.name || name,
                photoUrl: p.profile_path
                  ? `${TMDB_IMG}/w185${p.profile_path}`
                  : avatarFallback(p.name || name),
                biography:
                  p.biography ||
                  `${p.name || name} is an acclaimed filmmaker and screen talent recognized across world cinema.`,
                placeOfBirth: p.place_of_birth || 'World Cinema Archive',
                birthday: p.birthday || '',
                knownFor: knownDept,
                primaryCraft,
                roles,
              };

              actorCache.set(`id:${p.id}`, result);
              if (p.name) actorCache.set(`name:${p.name.toLowerCase()}`, result);
              if (name) actorCache.set(`name:${name.toLowerCase()}`, result);
              return result;
            }
          }
        } catch (err: any) {
          console.warn('TMDB actor lookup fallback triggered:', err.message);
        }
      }

      // 2. Demo Fallback: Wikipedia + Wikidata SPARQL (Includes both Director wdt:P57 and Cast wdt:P161)
      const lookupName = name || 'Actor';
      const formatted = encodeURIComponent(lookupName.replace(/ /g, '_'));
      let response = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${formatted}`);
      if (!response.ok) {
        response = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${formatted}_(actor)`);
      }

      let wikibaseItem = '';
      let actorBio = `${lookupName} is an acclaimed screen performer and filmmaker recognized across world cinema.`;
      let photoUrl = null;
      let actorName = lookupName;

      if (response.ok) {
        const data = await response.json();
        actorName = data.title?.replace(/ \(actor\)/, '') || lookupName;
        photoUrl = data.thumbnail?.source || null;
        actorBio = data.extract || actorBio;
        wikibaseItem = data.wikibase_item || '';
      }

      let roles: any[] = [];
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
          const sparqlUrl = `https://query.wikidata.org/sparql?query=${encodeURIComponent(sparql)}`;
          const sparqlRes = await fetch(sparqlUrl, {
            headers: {
              Accept: 'application/json',
              'User-Agent': 'Pulse/1.0 (pulse@pulse.app)',
            },
            signal: AbortSignal.timeout(3500),
          });

          if (sparqlRes.ok) {
            const sparqlData = await sparqlRes.json();
            const bindings = sparqlData?.results?.bindings || [];
            const seen = new Set<string>();
            roles = bindings
              .filter((b: any) => {
                const title = b.itemLabel?.value;
                if (!title || (title.startsWith('Q') && /^\d+$/.test(title.substring(1)))) return false;
                if (seen.has(title.toLowerCase())) return false;
                seen.add(title.toLowerCase());
                return true;
              })
              .map((b: any) => {
                const imdbId = b.imdbId?.value;
                const typeStr = (b.typeLabel?.value || '').toLowerCase();
                const isTv = typeStr.includes('television') || typeStr.includes('series') || typeStr.includes('serial');
                const roleKind = b.roleKind?.value || 'Actor';
                const isDir = roleKind === 'Director';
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
                    : avatarFallback(b.itemLabel.value),
                  rating: 8.2,
                  popularity: isDir ? 20 : 10,
                  voteCount: 500,
                };
              });
          }
        } catch (err: any) {
          console.warn('SPARQL filmography query timed out or failed:', err.message);
        }
      }

      const fallbackResult = {
        personId: isNumericId ? personIdParam : undefined,
        name: actorName,
        photoUrl: photoUrl || avatarFallback(actorName),
        biography: actorBio,
        placeOfBirth: 'World Cinema Archive',
        birthday: '',
        knownFor: 'Acting',
        roles,
      };

      actorCache.set(cacheKey, fallbackResult);
      return fallbackResult;
    })();

    actorInFlight.set(cacheKey, fetchPromise);
    try {
      const result = await fetchPromise;
      return res.json(result);
    } finally {
      actorInFlight.delete(cacheKey);
    }
  } catch (error: any) {
    console.error('Error looking up actor:', error.message);
    res.status(500).json({ error: 'Failed to lookup actor' });
  }
});

// Pulse+ Membership Checkout Session (Stripe REST API or Lemon Squeezy link)
app.post('/api/create-checkout-session', async (req: Request, res: Response) => {
  try {
    const rawPlan = String(req.body?.plan || 'yearly').toLowerCase();
    const plan: 'monthly' | 'yearly' = rawPlan === 'monthly' ? 'monthly' : 'yearly';
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.slice(0, 128) : '';
    const userEmail = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 200) : '';

    // Validate return origin cleanly to prevent open redirects
    let returnBase = process.env.APP_URL || '';
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (!returnBase && /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(reqOrigin)) {
      returnBase = reqOrigin;
    }
    if (!/^https?:\/\//.test(returnBase)) {
      returnBase = `http://localhost:${port}`;
    }
    returnBase = returnBase.replace(/\/+$/, '');

    // Option A: Stripe Checkout Session via REST API
    const stripeKey = (process.env.STRIPE_SECRET_KEY || '').trim();
    const stripePriceId = (
      plan === 'monthly'
        ? process.env.STRIPE_PRICE_ID_MONTHLY || ''
        : process.env.STRIPE_PRICE_ID_YEARLY || ''
    ).trim();

    if (stripeKey && stripePriceId) {
      const form = new URLSearchParams();
      form.set('mode', 'subscription');
      form.set('line_items[0][price]', stripePriceId);
      form.set('line_items[0][quantity]', '1');
      form.set('success_url', `${returnBase}/?checkout=success&plan=${plan}`);
      form.set('cancel_url', `${returnBase}/?checkout=cancelled`);
      if (userId) form.set('client_reference_id', userId);
      if (userEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmail)) {
        form.set('customer_email', userEmail);
      }

      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });

      const stripeData = await stripeRes.json();
      if (!stripeRes.ok || !stripeData?.url) {
        return res.status(502).json({
          configured: true,
          error: stripeData?.error?.message || 'Unable to start checkout session.',
        });
      }

      return res.json({
        configured: true,
        provider: 'stripe',
        url: stripeData.url,
        plan,
      });
    }

    // Option B: Lemon Squeezy hosted checkout URL
    const lsUrl = (
      plan === 'monthly'
        ? process.env.LEMON_SQUEEZY_CHECKOUT_URL_MONTHLY || ''
        : process.env.LEMON_SQUEEZY_CHECKOUT_URL_YEARLY || ''
    ).trim();

    if (lsUrl && /^https:\/\/[a-zA-Z0-9.-]+\/checkout/.test(lsUrl)) {
      const checkoutUrl = new URL(lsUrl);
      if (userEmail) checkoutUrl.searchParams.set('checkout[email]', userEmail);
      if (userId) checkoutUrl.searchParams.set('checkout[custom][user_id]', userId);
      return res.json({
        configured: true,
        provider: 'lemonsqueezy',
        url: checkoutUrl.toString(),
        plan,
      });
    }

    // Dev fallback — never silently unlock Pulse+ for free
    return res.status(200).json({
      configured: false,
      message: 'Checkout not configured yet',
      plan,
    });
  } catch (err: any) {
    console.error('Checkout session error:', err?.message || err);
    return res.status(500).json({
      configured: false,
      error: 'Unable to initialize checkout right now.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(port, () => {
    console.log(`Pulse server running at http://localhost:${port}`);
  });
}

startServer();
