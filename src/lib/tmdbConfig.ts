// Central TMDB configuration constants & image URL builders.
// The secret API key is configured server-side via process.env.TMDB_API_KEY
// and proxied safely through /api/media/* routes.

export const TMDB_CONFIG = {
  apiBaseUrl: 'https://api.themoviedb.org/3',
  imageBaseUrl: 'https://image.tmdb.org/t/p',
  profileSize: 'w185',
  stillSize: 'w300',
  posterSize: 'w500',
  backdropSize: 'original',
} as const;

export function buildTmdbProfileUrl(profilePath?: string | null, fallbackName?: string): string {
  if (profilePath) {
    if (profilePath.startsWith('http')) return profilePath;
    return `${TMDB_CONFIG.imageBaseUrl}/${TMDB_CONFIG.profileSize}${profilePath}`;
  }
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(
    fallbackName || 'Actor'
  )}&background=18181b&color=F5C518&size=185&bold=true`;
}

export function buildTmdbStillUrl(stillPath?: string | null): string {
  if (!stillPath) return '';
  if (stillPath.startsWith('http')) return stillPath;
  return `${TMDB_CONFIG.imageBaseUrl}/${TMDB_CONFIG.stillSize}${stillPath}`;
}
