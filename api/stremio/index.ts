const PROJECT_ID = 'gen-lang-client-0039667724';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

function toFirestoreValue(val: unknown): Record<string, unknown> {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreDoc(obj: Record<string, unknown>) {
  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return { fields };
}

async function fetchTmdbMetadata(imdbId: string, type: 'movie' | 'series', season?: number, episode?: number) {
  const apiKey = process.env.VITE_TMDB_API_KEY || process.env.TMDB_API_KEY;
  if (!apiKey) return null;

  const isBearer = apiKey.startsWith('eyJ');
  const headers: Record<string, string> = isBearer ? { Authorization: `Bearer ${apiKey}` } : {};
  const authQuery = isBearer ? '' : `&api_key=${apiKey}`;

  const findRes = await fetch(
    `https://api.themoviedb.org/3/find/${encodeURIComponent(imdbId)}?external_source=imdb_id${authQuery}`,
    { headers }
  );
  if (!findRes.ok) return null;
  const findData = await findRes.json();

  const hit = type === 'series' ? findData.tv_results?.[0] : findData.movie_results?.[0];
  if (!hit) return null;

  const tmdbType = type === 'series' ? 'tv' : 'movie';
  const detailRes = await fetch(
    `https://api.themoviedb.org/3/${tmdbType}/${hit.id}?language=en-US${authQuery}`,
    { headers }
  );
  const detail = detailRes.ok ? await detailRes.json() : hit;

  let runtime =
    type === 'movie'
      ? detail.runtime || 110
      : (Array.isArray(detail.episode_run_time) && detail.episode_run_time[0]) ||
        detail.last_episode_to_air?.runtime ||
        45;
  let episodeTitle = '';

  if (type === 'series' && season && episode) {
    const epRes = await fetch(
      `https://api.themoviedb.org/3/tv/${hit.id}/season/${season}/episode/${episode}?language=en-US${authQuery}`,
      { headers }
    );
    if (epRes.ok) {
      const epData = await epRes.json();
      if (epData.runtime) runtime = epData.runtime;
      if (epData.name) episodeTitle = epData.name;
    }
  }

  return {
    tmdbId: hit.id,
    imdbId,
    mediaType: type === 'series' ? 'tv' : 'movie',
    title: detail.title || detail.name || hit.title || hit.name || imdbId,
    posterUrl: detail.poster_path ? `https://image.tmdb.org/t/p/w500${detail.poster_path}` : '',
    backdropUrl: detail.backdrop_path ? `https://image.tmdb.org/t/p/w1280${detail.backdrop_path}` : '',
    releaseYear: Number(((detail.release_date || detail.first_air_date || '').slice(0, 4))) || new Date().getFullYear(),
    totalMinutes: runtime,
    episodeTitle,
  };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const url = new URL(req.url || '/', `https://${req.headers?.host || 'localhost'}`);
    const match = url.pathname.match(/\/api\/stremio\/([^/]+)\/(.+)$/);
    const userId = match?.[1] || (req.query?.userId as string);
    const subPath = match?.[2] || '';

    if (!userId) {
      return res.status(400).json({ error: 'Missing userId in Stremio path' });
    }

    // 1. Stremio Addon Manifest
    if (subPath === 'manifest.json' || subPath === '') {
      return res.status(200).json({
        id: 'com.cinepulse.scrobbler',
        version: '1.0.0',
        name: 'CinePulse Scrobbler',
        description: 'Automatically syncs your Stremio watch progress & diary with CinePulse.',
        resources: ['subtitles'],
        types: ['movie', 'series'],
        idPrefixes: ['tt'],
        catalogs: [],
        behaviorHints: { configurable: false, configurationRequired: false },
      });
    }

    // 2. Stremio Playback Trigger (subtitles resource pinged when video starts)
    const subMatch = subPath.match(/^subtitles\/(movie|series)\/([^/.]+)(?:\/[^.]+)?\.json$/);
    if (subMatch) {
      const type = subMatch[1] as 'movie' | 'series';
      const rawId = decodeURIComponent(subMatch[2]); // e.g. tt1375666 or tt0903747:1:3
      const [imdbId, sStr, eStr] = rawId.split(':');
      const seasonNumber = sStr ? Number(sStr) : undefined;
      const episodeNumber = eStr ? Number(eStr) : undefined;

      const meta = await fetchTmdbMetadata(imdbId, type, seasonNumber, episodeNumber);
      if (meta) {
        const mediaKey =
          type === 'series' && seasonNumber && episodeNumber
            ? `tv_${meta.tmdbId}_s${seasonNumber}e${episodeNumber}`
            : `${meta.mediaType}_${meta.tmdbId}`;

        const now = new Date().toISOString();
        const docPayload = toFirestoreDoc({
          id: mediaKey,
          mediaKey,
          tmdbId: meta.tmdbId,
          imdbId: meta.imdbId,
          mediaType: meta.mediaType,
          title: meta.title,
          posterUrl: meta.posterUrl,
          backdropUrl: meta.backdropUrl,
          releaseYear: meta.releaseYear,
          seasonNumber: seasonNumber ?? null,
          episodeNumber: episodeNumber ?? null,
          episodeTitle: meta.episodeTitle || null,
          elapsedMinutes: 1,
          totalMinutes: meta.totalMinutes,
          remainingMinutes: Math.max(meta.totalMinutes - 1, 1),
          progressPercent: Math.min(Math.round((1 / Math.max(meta.totalMinutes, 1)) * 100), 99),
          source: 'stremio',
          updatedAt: now,
        });

        await fetch(`${FIRESTORE_BASE}/users/${encodeURIComponent(userId)}/continueWatching/${encodeURIComponent(mediaKey)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(docPayload),
        });
      }

      return res.status(200).json({ subtitles: [] });
    }

    return res.status(200).json({ ok: true, subtitles: [] });
  } catch (err: any) {
    console.error('Stremio handler error:', err);
    return res.status(200).json({ subtitles: [], warning: err?.message || 'Handled error' });
  }
}
