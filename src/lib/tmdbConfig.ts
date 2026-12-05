// Central TMDB configuration constants & direct client-side URL builders.
// Reads import.meta.env.VITE_TMDB_API_KEY first, with build-time fallback if unset.

export const TMDB_CONFIG = {
  apiBaseUrl: 'https://api.themoviedb.org/3',
  imageBaseUrl: 'https://image.tmdb.org/t/p',
  profileSize: 'w185',
  stillSize: 'w300',
  posterSize: 'w500',
  posterThumbSize: 'w342',
  backdropSize: 'w780',
} as const;

export function getTmdbApiKey(): string {
  const viteKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_TMDB_API_KEY
      ? String(import.meta.env.VITE_TMDB_API_KEY).trim()
      : '';
  const fallbackKey =
    typeof __TMDB_ENV_FALLBACK__ !== 'undefined' ? String(__TMDB_ENV_FALLBACK__).trim() : '';

  const resolved =
    viteKey && viteKey !== 'YOUR_TMDB_API_KEY'
      ? viteKey
      : fallbackKey && fallbackKey !== 'YOUR_TMDB_API_KEY'
      ? fallbackKey
      : '';

  return resolved;
}

export function getOmdbApiKey(): string {
  const viteKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_OMDB_API_KEY
      ? String(import.meta.env.VITE_OMDB_API_KEY).trim()
      : '';
  const fallbackKey =
    typeof __OMDB_ENV_FALLBACK__ !== 'undefined' ? String(__OMDB_ENV_FALLBACK__).trim() : '';

  const resolved =
    viteKey && viteKey !== 'YOUR_OMDB_API_KEY'
      ? viteKey
      : fallbackKey && fallbackKey !== 'YOUR_OMDB_API_KEY'
      ? fallbackKey
      : '';

  return resolved;
}

export function isTmdbClientConfigured(): boolean {
  return Boolean(getTmdbApiKey());
}

export function buildAvatarFallback(name: string, size: number = 185): string {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(
    name || 'CinePulse'
  )}&background=18181b&color=F5C518&size=${size}&bold=true`;
}

export function buildTmdbProfileUrl(profilePath?: string | null, fallbackName?: string): string {
  if (profilePath) {
    if (profilePath.startsWith('http')) return profilePath;
    return `${TMDB_CONFIG.imageBaseUrl}/${TMDB_CONFIG.profileSize}${profilePath}`;
  }
  return buildAvatarFallback(fallbackName || 'Actor', 185);
}

export function buildTmdbStillUrl(stillPath?: string | null): string {
  if (!stillPath) return '';
  if (stillPath.startsWith('http')) return stillPath;
  return `${TMDB_CONFIG.imageBaseUrl}/${TMDB_CONFIG.stillSize}${stillPath}`;
}

export function buildTmdbPosterUrl(
  posterPath?: string | null,
  size: 'w342' | 'w500' | 'original' = 'w342'
): string {
  if (!posterPath) return '';
  if (posterPath.startsWith('http')) return posterPath;
  return `${TMDB_CONFIG.imageBaseUrl}/${size}${posterPath}`;
}

export function buildTmdbProviderLogoUrl(logoPath?: string | null): string {
  if (!logoPath) return '';
  if (logoPath.startsWith('http')) return logoPath;
  return `${TMDB_CONFIG.imageBaseUrl}/original${logoPath}`;
}
