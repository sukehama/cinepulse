import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p';
const DEFAULT_FIREBASE_PROJECT_ID = 'gen-lang-client-0039667724';
const DEFAULT_FIREBASE_DATABASE_ID = 'ai-studio-2cf8228f-28eb-4cf8-a3b8-91f1ac7d4fe0';

const USER_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const IMDB_ID_RE = /^tt\d{5,12}$/;

export interface StremioApiRequest {
  method?: string;
  url?: string;
  originalUrl?: string;
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface StremioApiResponse {
  status?: (code: number) => StremioApiResponse;
  statusCode: number;
  setHeader: (name: string, value: string) => unknown;
  json?: (payload: unknown) => unknown;
  send?: (body: unknown) => unknown;
  end: (chunk?: unknown) => unknown;
}

interface ParsedStremioVideo {
  imdbId: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

interface ScrobbleMetadata {
  mediaId: string;
  imdbId: string;
  tmdbId: number | null;
  title: string;
  mediaType: 'movie' | 'tv';
  posterUrl: string;
  backdropUrl: string;
  releaseYear: number;
  runtimeMinutes: number;
  episodeTitle?: string;
}

interface ScrobbleInput {
  userId: string;
  mediaType: 'movie' | 'tv';
  imdbId: string;
  seasonNumber?: number;
  episodeNumber?: number;
  elapsedSeconds?: number;
  durationSeconds?: number;
  elapsedMinutes?: number;
  totalMinutes?: number;
  remainingMinutes?: number;
  progressPercent?: number;
  streamOpenedOnly?: boolean;
  bearerToken?: string;
}

interface ServiceAccountCreds {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let cachedServiceToken: { token: string; expiresAt: number } | null = null;

function getTmdbKey(): string {
  const key = process.env.TMDB_API_KEY || process.env.VITE_TMDB_API_KEY || '';
  return key && key !== 'YOUR_TMDB_API_KEY' ? key : '';
}

function getFirebaseProjectId(): string {
  return process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;
}

function getFirebaseDatabaseId(): string {
  return process.env.FIREBASE_DATABASE_ID || DEFAULT_FIREBASE_DATABASE_ID;
}

function getFirestoreBaseUrl(): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    getFirebaseProjectId()
  )}/databases/${encodeURIComponent(getFirebaseDatabaseId())}/documents`;
}

function setCorsHeaders(res: StremioApiResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(res: StremioApiResponse, statusCode: number, payload: unknown) {
  setCorsHeaders(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const statusRes = res.status(statusCode);
    if (typeof statusRes.json === 'function') {
      return statusRes.json(payload);
    }
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: StremioApiRequest & Partial<IncomingMessage>): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  // If raw Node stream without Express json middleware
  if (typeof (req as IncomingMessage).on === 'function') {
    const raw = await new Promise<string>((resolve) => {
      let data = '';
      (req as IncomingMessage).on('data', (chunk) => {
        data += String(chunk);
        if (data.length > 100_000) {
          resolve('');
        }
      });
      (req as IncomingMessage).on('end', () => resolve(data));
      (req as IncomingMessage).on('error', () => resolve(''));
    });
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
      } catch {
        return {};
      }
    }
  }
  return {};
}

export function parseStremioVideoId(rawId: string): ParsedStremioVideo | null {
  const cleaned = decodeURIComponent(rawId).replace(/\.json$/i, '').trim();
  const parts = cleaned.split(':');
  const imdbId = parts[0]?.trim() || '';
  if (!IMDB_ID_RE.test(imdbId)) return null;

  const seasonNumber =
    parts[1] && /^\d+$/.test(parts[1]) ? Math.max(1, parseInt(parts[1], 10)) : undefined;
  const episodeNumber =
    parts[2] && /^\d+$/.test(parts[2]) ? Math.max(1, parseInt(parts[2], 10)) : undefined;

  return { imdbId, seasonNumber, episodeNumber };
}

export function parseStremioExtra(
  extraSegment?: string,
  query?: Record<string, string | string[] | undefined>
): {
  elapsedSeconds?: number;
  durationSeconds?: number;
  elapsedMinutes?: number;
  totalMinutes?: number;
  remainingMinutes?: number;
  progressPercent?: number;
} {
  const params = new URLSearchParams();
  if (extraSegment) {
    const cleaned = decodeURIComponent(extraSegment).replace(/\.json$/i, '');
    for (const pair of cleaned.split('&')) {
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        params.set(pair.slice(0, eqIdx), pair.slice(eqIdx + 1));
      }
    }
  }
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (typeof v === 'string') params.set(k, v);
      else if (Array.isArray(v) && v[0]) params.set(k, v[0]);
    }
  }

  const num = (key: string): number | undefined => {
    const raw = params.get(key);
    if (raw === null || raw === '') return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };

  // Stremio timeOffset/duration may arrive in ms (if > 20000) or seconds
  const normalizeSeconds = (val?: number): number | undefined => {
    if (val === undefined) return undefined;
    return val > 30_000 ? val / 1000 : val;
  };

  const elapsedSeconds = normalizeSeconds(num('elapsedSeconds') ?? num('timeOffset'));
  const durationSeconds = normalizeSeconds(num('durationSeconds') ?? num('duration'));

  return {
    elapsedSeconds,
    durationSeconds,
    elapsedMinutes: num('elapsedMinutes'),
    totalMinutes: num('totalMinutes'),
    remainingMinutes: num('remainingMinutes'),
    progressPercent: num('progressPercent'),
  };
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function getServiceAccountAccessToken(): Promise<string | null> {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawJson) return null;

  if (cachedServiceToken && cachedServiceToken.expiresAt > Date.now() + 60_000) {
    return cachedServiceToken.token;
  }

  let creds: ServiceAccountCreds;
  try {
    creds = JSON.parse(rawJson) as ServiceAccountCreds;
  } catch {
    return null;
  }

  if (!creds.client_email || !creds.private_key) return null;

  const now = Math.floor(Date.now() / 1000);
  const tokenUri = creds.token_uri || 'https://oauth2.googleapis.com/token';

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    })
  );

  const signingInput = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(creds.private_key.replace(/\\n/g, '\n')));
  const assertion = `${signingInput}.${signature}`;

  try {
    const tokenRes = await fetch(tokenUri, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }).toString(),
      signal: AbortSignal.timeout(5000),
    });

    if (!tokenRes.ok) return null;
    const tokenData = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
    if (!tokenData.access_token) return null;

    cachedServiceToken = {
      token: tokenData.access_token,
      expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
    };
    return cachedServiceToken.token;
  } catch {
    return null;
  }
}

async function resolveFirestoreAuthToken(bearerToken?: string): Promise<string | null> {
  const saToken = await getServiceAccountAccessToken();
  if (saToken) return saToken;
  if (bearerToken && bearerToken.trim().length > 20) {
    return bearerToken.trim();
  }
  return null;
}

type FirestoreFieldValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null };

function toFirestoreFields(record: Record<string, unknown>): Record<string, FirestoreFieldValue> {
  const fields: Record<string, FirestoreFieldValue> = {};
  for (const [k, v] of Object.entries(record)) {
    if (v === undefined) continue;
    if (v === null) {
      fields[k] = { nullValue: null };
    } else if (typeof v === 'string') {
      fields[k] = { stringValue: v };
    } else if (typeof v === 'boolean') {
      fields[k] = { booleanValue: v };
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      if (Number.isInteger(v)) {
        fields[k] = { integerValue: String(v) };
      } else {
        fields[k] = { doubleValue: v };
      }
    }
  }
  return fields;
}

function readFirestoreString(field: Record<string, unknown> | undefined): string {
  if (!field) return '';
  if (typeof field.stringValue === 'string') return field.stringValue;
  return '';
}

function readFirestoreNumber(field: Record<string, unknown> | undefined): number | undefined {
  if (!field) return undefined;
  if (typeof field.integerValue === 'string') return Number(field.integerValue);
  if (typeof field.doubleValue === 'number') return field.doubleValue;
  return undefined;
}

async function firestoreListDocuments(
  pathSegments: string[],
  authToken: string
): Promise<Array<{ name: string; fields: Record<string, Record<string, unknown>> }>> {
  const encodedPath = pathSegments.map((s) => encodeURIComponent(s)).join('/');
  const res = await fetch(`${getFirestoreBaseUrl()}/${encodedPath}?pageSize=100`, {
    headers: { Authorization: `Bearer ${authToken}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    documents?: Array<{ name: string; fields?: Record<string, Record<string, unknown>> }>;
  };
  return (data.documents || []).map((d) => ({ name: d.name, fields: d.fields || {} }));
}

async function firestoreSetDocument(
  pathSegments: string[],
  data: Record<string, unknown>,
  authToken: string
): Promise<boolean> {
  const encodedPath = pathSegments.map((s) => encodeURIComponent(s)).join('/');
  const res = await fetch(`${getFirestoreBaseUrl()}/${encodedPath}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
    signal: AbortSignal.timeout(5000),
  });
  return res.ok;
}

async function firestoreDeleteDocument(pathSegments: string[], authToken: string): Promise<void> {
  const encodedPath = pathSegments.map((s) => encodeURIComponent(s)).join('/');
  await fetch(`${getFirestoreBaseUrl()}/${encodedPath}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` },
    signal: AbortSignal.timeout(4000),
  }).catch(() => null);
}

async function fetchTmdbSeasonEpisodesServer(
  tmdbId: number | null,
  imdbId: string,
  seasonNumber: number
): Promise<Array<{ episodeNumber: number; title: string; runtimeMinutes?: number; thumbnail?: string }>> {
  const tmdbKey = getTmdbKey();
  if (tmdbId && tmdbKey) {
    try {
      const res = await fetch(
        `${TMDB_BASE}/tv/${tmdbId}/season/${seasonNumber}?api_key=${encodeURIComponent(tmdbKey)}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (res.ok) {
        const data = (await res.json()) as { episodes?: any[] };
        return (data.episodes || []).map((ep: any) => ({
          episodeNumber: Number(ep.episode_number) || 1,
          title: String(ep.name || `Episode ${ep.episode_number || 1}`),
          runtimeMinutes: typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : undefined,
          thumbnail: ep.still_path ? `${TMDB_IMG}/w500${ep.still_path}` : undefined,
        }));
      }
    } catch {
      // fall through
    }
  }

  try {
    const showRes = await fetch(
      `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbId)}`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (showRes.ok) {
      const showData = (await showRes.json()) as { id?: number };
      if (showData?.id) {
        const epRes = await fetch(`https://api.tvmaze.com/shows/${showData.id}/episodes`, {
          signal: AbortSignal.timeout(3500),
        });
        if (epRes.ok) {
          const allEps = (await epRes.json()) as any[];
          return (allEps || [])
            .filter((ep) => Number(ep.season) === seasonNumber)
            .map((ep) => ({
              episodeNumber: Number(ep.number) || 1,
              title: String(ep.name || `Episode ${ep.number || 1}`),
              runtimeMinutes: typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : undefined,
              thumbnail: ep.image?.original || ep.image?.medium || undefined,
            }));
        }
      }
    }
  } catch {
    // ignore
  }
  return [];
}

async function fetchScrobbleMetadata(
  imdbId: string,
  mediaType: 'movie' | 'tv',
  seasonNumber?: number,
  episodeNumber?: number
): Promise<ScrobbleMetadata> {
  const tmdbKey = getTmdbKey();
  if (tmdbKey) {
    try {
      const findRes = await fetch(
        `${TMDB_BASE}/find/${encodeURIComponent(imdbId)}?api_key=${encodeURIComponent(
          tmdbKey
        )}&external_source=imdb_id`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (findRes.ok) {
        const findData = (await findRes.json()) as { movie_results?: any[]; tv_results?: any[] };
        const hit =
          mediaType === 'tv'
            ? findData.tv_results?.[0] || findData.movie_results?.[0]
            : findData.movie_results?.[0] || findData.tv_results?.[0];

        if (hit?.id) {
          const resolvedType: 'movie' | 'tv' =
            mediaType === 'tv' || (!findData.movie_results?.[0] && Boolean(findData.tv_results?.[0]))
              ? 'tv'
              : 'movie';
          const detailRes = await fetch(
            `${TMDB_BASE}/${resolvedType}/${hit.id}?api_key=${encodeURIComponent(tmdbKey)}`,
            { signal: AbortSignal.timeout(4000) }
          );
          if (detailRes.ok) {
            const d = (await detailRes.json()) as any;
            let epTitle: string | undefined;
            let epThumb: string | undefined;
            let epRuntime: number | undefined;

            if (resolvedType === 'tv' && seasonNumber && episodeNumber) {
              const seasonEps = await fetchTmdbSeasonEpisodesServer(Number(hit.id), imdbId, seasonNumber);
              const epMatch = seasonEps.find((e) => e.episodeNumber === episodeNumber);
              if (epMatch) {
                epTitle = epMatch.title;
                epThumb = epMatch.thumbnail;
                epRuntime = epMatch.runtimeMinutes;
              }
            }

            const yearStr = d.release_date || d.first_air_date || '2024';
            return {
              mediaId: imdbId,
              imdbId,
              tmdbId: Number(d.id) || null,
              title: String(d.title || d.name || imdbId),
              mediaType: resolvedType,
              posterUrl: d.poster_path
                ? `${TMDB_IMG}/w342${d.poster_path}`
                : `https://images.metahub.space/poster/medium/${imdbId}/img`,
              backdropUrl:
                epThumb ||
                (d.backdrop_path
                  ? `${TMDB_IMG}/w780${d.backdrop_path}`
                  : `https://images.metahub.space/background/medium/${imdbId}/img`),
              releaseYear: parseInt(String(yearStr).substring(0, 4), 10) || 2024,
              runtimeMinutes:
                epRuntime ||
                d.runtime ||
                d.episode_run_time?.[0] ||
                (resolvedType === 'tv' ? 45 : 115),
              episodeTitle: epTitle,
            };
          }
        }
      }
    } catch {
      // Fall through to Cinemeta
    }
  }

  // Open Cinemeta fallback
  try {
    const cinType = mediaType === 'tv' ? 'series' : 'movie';
    const metaRes = await fetch(`https://v3-cinemeta.strem.io/meta/${cinType}/${imdbId}.json`, {
      signal: AbortSignal.timeout(4000),
    });
    if (metaRes.ok) {
      const data = (await metaRes.json()) as { meta?: any };
      const m = data.meta;
      if (m) {
        let epTitle: string | undefined;
        let epThumb: string | undefined;
        if (mediaType === 'tv' && seasonNumber && episodeNumber && Array.isArray(m.videos)) {
          const epMatch = m.videos.find(
            (v: any) =>
              Number(v.season) === seasonNumber &&
              Number(v.number || v.episode) === episodeNumber
          );
          if (epMatch) {
            epTitle = epMatch.name || epMatch.title;
            epThumb = epMatch.thumbnail;
          }
        }
        return {
          mediaId: imdbId,
          imdbId,
          tmdbId: null,
          title: String(m.name || imdbId),
          mediaType,
          posterUrl: m.poster || `https://images.metahub.space/poster/medium/${imdbId}/img`,
          backdropUrl:
            epThumb || m.background || `https://images.metahub.space/background/medium/${imdbId}/img`,
          releaseYear: parseInt(String(m.year || m.releaseInfo || '2024').substring(0, 4), 10) || 2024,
          runtimeMinutes:
            (m.runtime ? parseInt(String(m.runtime).replace(/\D/g, ''), 10) : 0) ||
            (mediaType === 'tv' ? 45 : 115),
          episodeTitle: epTitle,
        };
      }
    }
  } catch {
    // Minimal fallback below
  }

  return {
    mediaId: imdbId,
    imdbId,
    tmdbId: null,
    title: imdbId,
    mediaType,
    posterUrl: `https://images.metahub.space/poster/medium/${imdbId}/img`,
    backdropUrl: `https://images.metahub.space/background/medium/${imdbId}/img`,
    releaseYear: 2024,
    runtimeMinutes: mediaType === 'tv' ? 45 : 115,
    episodeTitle: episodeNumber ? `Episode ${episodeNumber}` : undefined,
  };
}

export async function processStremioScrobble(input: ScrobbleInput): Promise<{
  ok: boolean;
  status: 'completed' | 'continue_watching' | 'ignored';
  persisted: boolean;
  reason?: string;
  progressPercent: number;
  elapsedMinutes: number;
  totalMinutes: number;
  remainingMinutes: number;
  queuedNextEpisode?: string;
}> {
  const meta = await fetchScrobbleMetadata(
    input.imdbId,
    input.mediaType,
    input.seasonNumber,
    input.episodeNumber
  );

  const totalMinutes = Math.max(
    1,
    Math.min(
      2000,
      Math.round(
        input.totalMinutes ??
          (input.durationSeconds && input.durationSeconds >= 60
            ? input.durationSeconds / 60
            : meta.runtimeMinutes)
      )
    )
  );

  let elapsedMinutes = 0;
  if (typeof input.elapsedMinutes === 'number') {
    elapsedMinutes = Math.max(0, Math.min(2000, Math.round(input.elapsedMinutes)));
  } else if (typeof input.elapsedSeconds === 'number') {
    elapsedMinutes = Math.max(0, Math.min(2000, Math.round(input.elapsedSeconds / 60)));
  } else if (typeof input.progressPercent === 'number') {
    elapsedMinutes = Math.round((Math.min(100, Math.max(0, input.progressPercent)) / 100) * totalMinutes);
  } else if (input.streamOpenedOnly) {
    // Subtitles webhook fired as playback started with no explicit offset
    elapsedMinutes = 1;
  }

  const remainingMinutes =
    typeof input.remainingMinutes === 'number'
      ? Math.max(0, Math.min(2000, Math.round(input.remainingMinutes)))
      : Math.max(0, totalMinutes - elapsedMinutes);

  const progressPercent =
    typeof input.progressPercent === 'number'
      ? Math.max(0, Math.min(100, Math.round(input.progressPercent)))
      : Math.max(0, Math.min(100, Math.round((elapsedMinutes / totalMinutes) * 100)));

  const hasProgressSignal =
    typeof input.elapsedSeconds === 'number' ||
    typeof input.elapsedMinutes === 'number' ||
    typeof input.remainingMinutes === 'number' ||
    typeof input.progressPercent === 'number';

  const authToken = await resolveFirestoreAuthToken(input.bearerToken);

  const shouldAutoComplete =
    hasProgressSignal && (remainingMinutes <= 20 || progressPercent >= 85);

  const safeImdb = input.imdbId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const mediaKey =
    meta.mediaType === 'tv' && input.seasonNumber && input.episodeNumber
      ? `${safeImdb}_s${input.seasonNumber}e${input.episodeNumber}`
      : safeImdb;

  if (!authToken) {
    return {
      ok: true,
      status: shouldAutoComplete ? 'completed' : 'continue_watching',
      persisted: false,
      reason: 'Server Firestore service account not configured; client sync handles persistence.',
      progressPercent,
      elapsedMinutes,
      totalMinutes,
      remainingMinutes,
    };
  }

  const nowIso = new Date().toISOString();
  const todayStr = nowIso.split('T')[0];

  if (shouldAutoComplete) {
    // Deduplicate within 12 hours against existing history docs
    const existingHistory = await firestoreListDocuments(['users', input.userId, 'history'], authToken);
    const nowMs = Date.now();
    const twelveHoursMs = 12 * 60 * 60 * 1000;

    const alreadyLoggedRecently = existingHistory.some((docItem) => {
      const f = docItem.fields;
      const docMediaId = readFirestoreString(f.mediaId);
      const matchesMedia =
        docMediaId === meta.imdbId ||
        docMediaId === safeImdb ||
        (meta.tmdbId !== null &&
          (docMediaId === String(meta.tmdbId) || docMediaId === `tmdb_${meta.mediaType}_${meta.tmdbId}`));
      if (!matchesMedia) return false;

      if (meta.mediaType === 'tv' && input.seasonNumber && input.episodeNumber) {
        const s = readFirestoreNumber(f.season);
        const ep = readFirestoreNumber(f.episode);
        if (s !== input.seasonNumber || ep !== input.episodeNumber) return false;
      }

      const ts = readFirestoreString(f.createdAt) || readFirestoreString(f.watchedAt);
      const docMs = ts ? Date.parse(ts) : 0;
      return Number.isFinite(docMs) && Math.abs(nowMs - docMs) < twelveHoursMs;
    });

    if (!alreadyLoggedRecently) {
      const historyDocId = `stremio_${mediaKey}_${nowMs}`;
      const historyPayload: Record<string, unknown> = {
        id: historyDocId,
        userId: input.userId,
        mediaId: meta.tmdbId ? `tmdb_${meta.mediaType}_${meta.tmdbId}` : meta.imdbId,
        imdbId: meta.imdbId,
        title: meta.title.slice(0, 300),
        type: meta.mediaType === 'tv' ? 'series' : 'movie',
        poster: meta.posterUrl.slice(0, 1000),
        year: meta.releaseYear,
        rating: 0,
        watchedAt: todayStr,
        isRewatch: false,
        source: 'stremio',
        createdAt: nowIso,
      };
      if (meta.mediaType === 'tv' && input.seasonNumber && input.episodeNumber) {
        historyPayload.season = input.seasonNumber;
        historyPayload.episode = input.episodeNumber;
        historyPayload.episodeTitle = (meta.episodeTitle || `Episode ${input.episodeNumber}`).slice(0, 300);
      }
      await firestoreSetDocument(['users', input.userId, 'history', historyDocId], historyPayload, authToken);
    }

    // Clear active Continue Watching item & Watchlist aliases
    await firestoreDeleteDocument(['users', input.userId, 'continueWatching', mediaKey], authToken);
    await firestoreDeleteDocument(['users', input.userId, 'watchlist', safeImdb], authToken);
    if (meta.tmdbId) {
      await firestoreDeleteDocument(
        ['users', input.userId, 'watchlist', `tmdb_${meta.mediaType}_${meta.tmdbId}`],
        authToken
      );
    }

    // For TV series, automatically queue the next episode into Continue Watching
    let queuedNextEpisode: string | undefined;
    if (meta.mediaType === 'tv' && input.seasonNumber && input.episodeNumber) {
      const currentSeasonEps = await fetchTmdbSeasonEpisodesServer(
        meta.tmdbId,
        meta.imdbId,
        input.seasonNumber
      );
      let nextSeason = input.seasonNumber;
      let nextEp = currentSeasonEps.find((e) => e.episodeNumber === (input.episodeNumber || 0) + 1);

      if (!nextEp) {
        const nextSeasonEps = await fetchTmdbSeasonEpisodesServer(
          meta.tmdbId,
          meta.imdbId,
          input.seasonNumber + 1
        );
        if (nextSeasonEps.length > 0) {
          nextSeason = input.seasonNumber + 1;
          nextEp = nextSeasonEps[0];
        }
      }

      if (nextEp) {
        const nextKey = `${safeImdb}_s${nextSeason}e${nextEp.episodeNumber}`;
        const nextRuntime = Math.max(1, Math.min(2000, Math.round(nextEp.runtimeMinutes || totalMinutes)));
        await firestoreSetDocument(
          ['users', input.userId, 'continueWatching', nextKey],
          {
            id: nextKey,
            userId: input.userId,
            mediaId: meta.tmdbId ? `tmdb_tv_${meta.tmdbId}` : meta.imdbId,
            imdbId: meta.imdbId,
            tmdbId: meta.tmdbId,
            title: meta.title.slice(0, 300),
            mediaType: 'tv',
            posterUrl: meta.posterUrl.slice(0, 1000),
            backdropUrl: (nextEp.thumbnail || meta.backdropUrl).slice(0, 1000),
            releaseYear: meta.releaseYear,
            seasonNumber: nextSeason,
            episodeNumber: nextEp.episodeNumber,
            episodeTitle: nextEp.title.slice(0, 300),
            progressPercent: 0,
            elapsedMinutes: 0,
            totalMinutes: nextRuntime,
            remainingMinutes: nextRuntime,
            source: 'stremio',
            updatedAt: nowIso,
          },
          authToken
        );
        queuedNextEpisode = `S${nextSeason}E${nextEp.episodeNumber}`;
      }
    }

    return {
      ok: true,
      status: 'completed',
      persisted: true,
      progressPercent: 100,
      elapsedMinutes: totalMinutes,
      totalMinutes,
      remainingMinutes: 0,
      queuedNextEpisode,
    };
  }

  // Upsert into Continue Watching when elapsed >= 1 minute & > 20 minutes remaining
  if (elapsedMinutes >= 1) {
    const persisted = await firestoreSetDocument(
      ['users', input.userId, 'continueWatching', mediaKey],
      {
        id: mediaKey,
        userId: input.userId,
        mediaId: meta.tmdbId ? `tmdb_${meta.mediaType}_${meta.tmdbId}` : meta.imdbId,
        imdbId: meta.imdbId,
        tmdbId: meta.tmdbId,
        title: meta.title.slice(0, 300),
        mediaType: meta.mediaType,
        posterUrl: meta.posterUrl.slice(0, 1000),
        backdropUrl: meta.backdropUrl.slice(0, 1000),
        releaseYear: meta.releaseYear,
        seasonNumber: meta.mediaType === 'tv' ? input.seasonNumber ?? null : null,
        episodeNumber: meta.mediaType === 'tv' ? input.episodeNumber ?? null : null,
        episodeTitle:
          meta.mediaType === 'tv' && meta.episodeTitle ? meta.episodeTitle.slice(0, 300) : null,
        progressPercent,
        elapsedMinutes,
        totalMinutes,
        remainingMinutes,
        source: 'stremio',
        updatedAt: nowIso,
      },
      authToken
    );

    return {
      ok: true,
      status: 'continue_watching',
      persisted,
      progressPercent,
      elapsedMinutes,
      totalMinutes,
      remainingMinutes,
    };
  }

  return {
    ok: true,
    status: 'ignored',
    persisted: false,
    progressPercent,
    elapsedMinutes,
    totalMinutes,
    remainingMinutes,
  };
}

export async function handleStremioRequest(
  req: StremioApiRequest & Partial<IncomingMessage>,
  res: StremioApiResponse
) {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  const rawUrl = req.originalUrl || req.url || '/';
  const parsedUrl = new URL(rawUrl, 'https://cinepulse.local');
  const pathname = parsedUrl.pathname;

  // 1. Stremio Account Sync Proxy (strict SSRF allowlist: api.strem.io login & datastoreGet only)
  if (pathname === '/api/stremio/sync-account' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const action = String(body.action || '');

      if (action === 'login') {
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        if (!email || !password || email.length > 200 || password.length > 200) {
          return sendJson(res, 400, { error: { message: 'Valid Stremio email and password required.' } });
        }
        const upstream = await fetch('https://api.strem.io/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ authKey: null, email, password }),
          signal: AbortSignal.timeout(7000),
        });
        const data = await upstream.json();
        return sendJson(res, upstream.status, data);
      }

      if (action === 'datastoreGet') {
        const authKey = typeof body.authKey === 'string' ? body.authKey.trim() : '';
        if (!authKey || authKey.length < 8 || authKey.length > 512) {
          return sendJson(res, 400, { error: { message: 'Valid Stremio authKey required.' } });
        }
        const upstream = await fetch('https://api.strem.io/api/datastoreGet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ authKey, collection: 'libraryItem', all: true }),
          signal: AbortSignal.timeout(8000),
        });
        const data = await upstream.json();
        return sendJson(res, upstream.status, data);
      }

      return sendJson(res, 400, { error: { message: 'Unsupported sync-account action.' } });
    } catch {
      return sendJson(res, 502, { error: { message: 'Unable to reach Stremio API.' } });
    }
  }

  // Normalize sub-path after /api/stremio/
  const rel = pathname.replace(/^\/api\/stremio\/?/, '');
  const segments = rel.split('/').filter(Boolean);
  const userId = segments[0] ? decodeURIComponent(segments[0]) : '';

  if (!userId || !USER_ID_RE.test(userId)) {
    return sendJson(res, 400, { error: 'Valid userId required in path' });
  }

  const route = segments[1] || '';

  // 2. Stremio Addon Manifest: GET /api/stremio/:userId/manifest.json
  if (method === 'GET' && route === 'manifest.json') {
    return sendJson(res, 200, {
      id: `com.cinepulse.scrobbler.${userId.slice(0, 16).toLowerCase()}`,
      version: '1.0.0',
      name: 'CinePulse Scrobbler',
      description:
        'Syncs your Stremio playback into CinePulse Continue Watching and auto-completes movies & episodes in the final 20 minutes.',
      resources: ['subtitles'],
      types: ['movie', 'series'],
      idPrefixes: ['tt'],
      catalogs: [],
      behaviorHints: {
        configurable: false,
        configurationRequired: false,
      },
    });
  }

  // 3. Stremio Subtitles Resource Hook: GET /api/stremio/:userId/subtitles/:type/:id(/:extra)?.json
  if (method === 'GET' && route === 'subtitles' && segments.length >= 4) {
    const rawType = decodeURIComponent(segments[2]).toLowerCase();
    const rawId = segments[3];
    const extraSegment = segments.slice(4).join('/');
    const parsedVideo = parseStremioVideoId(rawId);

    if (parsedVideo && (rawType === 'movie' || rawType === 'series' || rawType === 'tv')) {
      const mediaType: 'movie' | 'tv' = rawType === 'movie' ? 'movie' : 'tv';
      const queryObj: Record<string, string | string[] | undefined> = { ...(req.query || {}) };
      parsedUrl.searchParams.forEach((v, k) => {
        queryObj[k] = v;
      });
      const extra = parseStremioExtra(extraSegment, queryObj);
      const hasExplicitProgress =
        typeof extra.elapsedSeconds === 'number' ||
        typeof extra.elapsedMinutes === 'number' ||
        typeof extra.remainingMinutes === 'number' ||
        typeof extra.progressPercent === 'number';

      try {
        await processStremioScrobble({
          userId,
          mediaType,
          imdbId: parsedVideo.imdbId,
          seasonNumber: parsedVideo.seasonNumber,
          episodeNumber: parsedVideo.episodeNumber,
          ...extra,
          streamOpenedOnly: !hasExplicitProgress,
        });
      } catch (err) {
        console.warn('Stremio subtitle scrobble skipped:', err instanceof Error ? err.message : err);
      }
    }

    // Stremio requires a valid { subtitles: [] } response with CORS headers
    return sendJson(res, 200, { subtitles: [] });
  }

  // 4. Direct Progress Webhook: POST /api/stremio/:userId/progress
  if (method === 'POST' && route === 'progress') {
    const body = await readJsonBody(req);
    const rawVideoId = String(body.videoId || body.imdbId || '');
    const parsedVideo = parseStremioVideoId(rawVideoId);
    const imdbId =
      typeof body.imdbId === 'string' && IMDB_ID_RE.test(body.imdbId.trim())
        ? body.imdbId.trim()
        : parsedVideo?.imdbId || '';

    if (!imdbId || !IMDB_ID_RE.test(imdbId)) {
      return sendJson(res, 400, { error: 'Valid IMDb ID (tt...) required' });
    }

    const rawMediaType = String(body.mediaType || body.type || 'movie').toLowerCase();
    const mediaType: 'movie' | 'tv' = rawMediaType === 'tv' || rawMediaType === 'series' ? 'tv' : 'movie';

    const seasonNumber =
      typeof body.seasonNumber === 'number' && Number.isFinite(body.seasonNumber) && body.seasonNumber > 0
        ? Math.round(body.seasonNumber)
        : parsedVideo?.seasonNumber;

    const episodeNumber =
      typeof body.episodeNumber === 'number' && Number.isFinite(body.episodeNumber) && body.episodeNumber > 0
        ? Math.round(body.episodeNumber)
        : parsedVideo?.episodeNumber;

    const numOpt = (v: unknown): number | undefined =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;

    const authHeader = req.headers?.authorization;
    const rawAuth = Array.isArray(authHeader) ? authHeader[0] : authHeader;
    const bearerToken =
      typeof rawAuth === 'string' && rawAuth.startsWith('Bearer ')
        ? rawAuth.slice(7).trim()
        : undefined;

    try {
      const result = await processStremioScrobble({
        userId,
        mediaType,
        imdbId,
        seasonNumber,
        episodeNumber,
        elapsedSeconds: numOpt(body.elapsedSeconds),
        durationSeconds: numOpt(body.durationSeconds),
        elapsedMinutes: numOpt(body.elapsedMinutes),
        totalMinutes: numOpt(body.totalMinutes),
        remainingMinutes: numOpt(body.remainingMinutes),
        progressPercent: numOpt(body.progressPercent),
        bearerToken,
      });
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Failed to process progress update',
      });
    }
  }

  return sendJson(res, 404, { error: 'Stremio scrobbler route not found' });
}
