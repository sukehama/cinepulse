/**
 * Maps streaming provider display names to direct search/catalog URLs on each service
 * so "Where to Watch" chips open the actual platform instead of TMDB intermediary pages.
 */

const PROVIDER_URL_BUILDERS: Array<{ match: RegExp; build: (encodedTitle: string) => string }> = [
  {
    match: /netflix/i,
    build: (q) => `https://www.netflix.com/search?q=${q}`,
  },
  {
    match: /prime\s*video|amazon\s*(video|prime)/i,
    build: (q) => `https://www.primevideo.com/search?phrase=${q}`,
  },
  {
    match: /apple\s*tv/i,
    build: (q) => `https://tv.apple.com/search?term=${q}`,
  },
  {
    match: /\bmax\b|hbo\s*max|hbo/i,
    build: (q) => `https://play.max.com/search?q=${q}`,
  },
  {
    match: /paramount/i,
    build: (q) => `https://www.paramountplus.com/search/?q=${q}`,
  },
  {
    match: /disney/i,
    build: (q) => `https://www.disneyplus.com/search?q=${q}`,
  },
  {
    match: /hulu/i,
    build: (q) => `https://www.hulu.com/search?q=${q}`,
  },
  {
    match: /peacock/i,
    build: (q) => `https://www.peacocktv.com/watch/search?q=${q}`,
  },
  {
    match: /crunchyroll/i,
    build: (q) => `https://www.crunchyroll.com/search?q=${q}`,
  },
  {
    match: /tubi/i,
    build: (q) => `https://tubitv.com/search/${q}`,
  },
  {
    match: /pluto/i,
    build: (q) => `https://pluto.tv/search/details/${q}`,
  },
  {
    match: /mubi/i,
    build: (q) => `https://mubi.com/en/search/films?query=${q}`,
  },
  {
    match: /criterion/i,
    build: (q) => `https://www.criterionchannel.com/search?q=${q}`,
  },
  {
    match: /shudder/i,
    build: (q) => `https://www.shudder.com/search?q=${q}`,
  },
  {
    match: /showtime/i,
    build: (q) => `https://www.paramountplus.com/search/?q=${q}`,
  },
  {
    match: /starz/i,
    build: (q) => `https://www.starz.com/us/en/search?q=${q}`,
  },
  {
    match: /youtube|google\s*play/i,
    build: (q) => `https://www.youtube.com/results?search_query=${q}+full+movie`,
  },
  {
    match: /fandango|vudu/i,
    build: (q) => `https://www.vudu.com/content/movies/search?searchString=${q}`,
  },
  {
    match: /plex/i,
    build: (q) => `https://watch.plex.tv/search?query=${q}`,
  },
  {
    match: /kanopy/i,
    build: (q) => `https://www.kanopy.com/en/search?query=${q}`,
  },
  {
    match: /bbc\s*iplayer/i,
    build: (q) => `https://www.bbc.co.uk/iplayer/search?q=${q}`,
  },
  {
    match: /amc\+|\bamc\s*plus/i,
    build: (q) => `https://www.amcplus.com/search?q=${q}`,
  },
  {
    match: /roku/i,
    build: (q) => `https://therokuchannel.roku.com/search/${q}`,
  },
  {
    match: /mgm\+|\bmgm\s*plus/i,
    build: (q) => `https://www.mgmplus.com/search?q=${q}`,
  },
  {
    match: /crave/i,
    build: (q) => `https://www.crave.ca/en/search?q=${q}`,
  },
  {
    match: /stan/i,
    build: (q) => `https://www.stan.com.au/search?q=${q}`,
  },
  {
    match: /sky|now\s*tv/i,
    build: (q) => `https://www.nowtv.com/watch/search?q=${q}`,
  },
];

export function getProviderDirectUrl(providerName: string, title: string): string {
  const cleanTitle = (title || '').trim();
  const encodedTitle = encodeURIComponent(cleanTitle);
  const cleanProvider = (providerName || '').trim();

  for (const entry of PROVIDER_URL_BUILDERS) {
    if (entry.match.test(cleanProvider)) {
      return entry.build(encodedTitle);
    }
  }

  // Fallback to a direct Google "watch" search instead of TMDB's wp.link landing page
  return `https://www.google.com/search?q=${encodeURIComponent(
    `${cleanTitle} ${cleanProvider} watch`
  )}`;
}
