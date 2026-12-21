export type MediaType = 'movie' | 'tv';

export type HistorySource =
  | 'theater'
  | 'netflix'
  | 'max'
  | 'prime'
  | 'apple'
  | 'disney'
  | 'physical'
  | 'other'
  | 'manual'
  | 'stremio'
  | 'trakt'
  | 'letterboxd';

export interface CastMember {
  id: string;
  name: string;
  character: string;
  photoUrl: string;
  episodeCount?: number;
}

export interface Episode {
  id: string;
  title: string;
  season: number;
  episodeNumber: number;
  overview?: string;
  thumbnail?: string;
  released?: string;
  runtimeMinutes?: number;
  voteAverage?: number;
  guestStars?: {
    id: string;
    name: string;
    character: string;
    photoUrl: string;
  }[];
}

export interface SeasonSummary {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate?: string;
  posterUrl?: string;
}

export interface PosterVariant {
  id: string;
  filePath: string;
  previewUrl: string;
  posterUrl: string;
  voteAverage: number;
  voteCount: number;
  width?: number;
  height?: number;
  language?: string | null;
}

export interface WatchProvider {
  providerId: number;
  providerName: string;
  logoUrl: string;
}

export interface WatchProvidersData {
  link?: string;
  region?: string;
  flatrate: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
}

export interface MediaItem {
  id: string;
  tmdbId: number;
  imdbId?: string;
  title: string;
  mediaType: MediaType;
  releaseYear: number;
  releaseDate?: string;
  runtimeMinutes: number;
  genres: string[];
  director: string;
  overview: string;
  posterUrl: string;
  backdropUrl: string;
  logoUrl?: string;
  rating: number; // 0-10 score
  voteCount: number;
  // Live Ratings
  imdbRating?: number; // e.g. 8.6
  imdbVotes?: string; // e.g. "540,000"
  rottenTomatoes?: number; // e.g. 92 (%)
  rottenTomatoesAudience?: number; // e.g. 95 (%)
  metacritic?: number; // e.g. 79
  userScore?: number; // Pulse 0-5 star average
  trailerYoutubeId: string;
  streamingPlatforms: string[];
  watchProviders?: WatchProvidersData;
  cast: CastMember[];
  seasonsCount?: number;
  episodesCount?: number;
  episodes?: Episode[];
  seasons?: SeasonSummary[];
  alternatePosters?: PosterVariant[];
  dataSource?: 'tmdb' | 'demo';
  status?: string;
  hydrated?: boolean;
}

export interface ActorProfile {
  id: string;
  personId?: string;
  name: string;
  photoUrl: string;
  biography: string;
  birthday: string;
  placeOfBirth: string;
  knownFor: string;
  primaryCraft?: string;
  isLoading?: boolean;
  roles: {
    mediaId: string;
    mediaTitle: string;
    mediaType: MediaType;
    character: string;
    creditType?: 'cast' | 'crew';
    job?: string;
    year: number;
    posterUrl: string;
    rating: number;
    imdbRating?: number;
    rottenTomatoes?: number;
    popularity?: number;
    voteCount?: number;
  }[];
}

export interface WatchHistoryEntry {
  id: string;
  mediaId: string;
  mediaTitle: string;
  mediaType: MediaType;
  posterUrl: string;
  releaseYear: number;
  watchedAt: string; // ISO date string YYYY-MM-DD (or empty string when undated)
  undated?: boolean;
  userRating: number; // 0 (unrated) or 0.5-5.0 stars (supports legacy up to 10)
  imdbRating?: number;
  rottenTomatoes?: number;
  review?: string;
  hasSpoilers?: boolean;
  isRewatch: boolean;
  source: HistorySource;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  isSeasonReview?: boolean;
}

export interface ContinueWatchingItem {
  id: string; // mediaKey (e.g. tt11280740 or tt11280740_s1e3)
  userId?: string;
  mediaId: string;
  imdbId?: string;
  tmdbId?: number;
  title: string;
  mediaType: MediaType;
  posterUrl: string;
  backdropUrl?: string;
  releaseYear: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  progressPercent: number; // 0-100
  elapsedMinutes: number;
  totalMinutes: number;
  remainingMinutes: number;
  source?: HistorySource;
  updatedAt: string;
}

export interface CustomList {
  id: string;
  userId?: string;
  title: string;
  description: string;
  isRanked: boolean;
  isPublic?: boolean;
  ownerName?: string;
  ownerHandle?: string;
  ownerAvatar?: string;
  likesCount?: number;
  coverPosters?: string[];
  mediaIds: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface CommunityReview {
  id: string;
  mediaId: string;
  mediaTitle?: string;
  mediaType?: MediaType;
  mediaPoster?: string;
  userId: string;
  authorName: string;
  authorHandle?: string;
  authorAvatar: string;
  isPro?: boolean;
  rating: number;
  content: string;
  hasSpoilers: boolean;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeTitle?: string;
  isPinned?: boolean;
  createdAt: string;
  updatedAt?: string;
  likes: number;
}

export interface SubscriptionInfo {
  status: 'active' | 'free' | 'past_due';
  plan?: 'monthly' | 'yearly';
  currentPeriodEnd?: string;
  provider?: 'stripe' | 'lemonsqueezy' | 'admin';
}

export interface FollowUserSummary {
  targetUid: string;
  displayName: string;
  handle: string;
  photoURL: string;
  createdAt: string;
}

export interface TopFourItem {
  id: string;
  imdbId?: string;
  tmdbId?: number;
  title: string;
  mediaType: MediaType;
  posterUrl: string;
  releaseYear: number;
}

export interface UserProfile {
  id: string;
  name: string;
  handle: string;
  email: string;
  avatarUrl: string;
  bannerUrl: string;
  bio: string;
  isPro?: boolean;
  tier?: 'free' | 'plus';
  subscription?: SubscriptionInfo;
  streakDays?: number;
  lastLoggedDate?: string;
  streakShields?: number;
  shieldsTotal?: number;
  streakActiveToday?: boolean;
  themeGradient: {
    name: string;
    from: string;
    via?: string;
    to: string;
    bgPrimary?: string;
    bgCard?: string;
    bgElevated?: string;
    accentPrimary?: string;
    accentGlow?: string;
    borderSubtle?: string;
    cardBlur?: string;
  };
  favoriteFourIds: string[]; // 4 media IDs
  topFour?: TopFourItem[];
  customPosters?: Record<string, string>;
  customLists?: CustomList[];
  stats: {
    totalFilms: number;
    totalShows: number;
    totalHours: number;
    averageRating: number;
  };
}

export interface PublicMemberSummary {
  uid: string;
  displayName: string;
  handle: string;
  photoURL: string;
  bio: string;
  favoriteIds: string[];
  topFour?: TopFourItem[];
  isPro?: boolean;
}

export interface MemberFullProfile {
  uid: string;
  displayName: string;
  handle: string;
  photoURL: string;
  bannerUrl?: string;
  bio: string;
  isPro?: boolean;
  favoriteIds: string[];
  topFour: TopFourItem[];
  recentHistory: WatchHistoryEntry[];
  allHistory: WatchHistoryEntry[];
  watchlistIds: string[];
  watchlistItems?: TopFourItem[];
  publicLists?: CustomList[];
  reviews?: CommunityReview[];
  followersCount?: number;
  followingCount?: number;
  likesCount: number;
  viewerLiked: boolean;
  stats: {
    totalFilms: number;
    totalShows: number;
    totalHours: number;
    averageRating: number;
  };
}

export interface AppGlobalConfig {
  wrapped2026Enabled: boolean;
  announcementBanner: string;
  announcementActive: boolean;
  deletedSeedReviewIds?: string[];
  updatedAt?: string;
}

export interface PersonalizedRecommendation {
  media: MediaItem;
  matchPercent: number;
  reason: string;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'declined';

export interface Friendship {
  id: string;
  users: string[];
  requesterId: string;
  recipientId: string;
  requesterName: string;
  requesterHandle: string;
  requesterAvatar: string;
  recipientName: string;
  recipientHandle: string;
  recipientAvatar: string;
  status: FriendshipStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FriendActivity {
  id: string;
  friendId: string;
  friendName: string;
  friendHandle?: string;
  friendAvatar: string;
  mediaId: string;
  mediaTitle: string;
  mediaType: MediaType;
  posterUrl: string;
  releaseYear: number;
  rating: number;
  imdbRating?: number;
  rottenTomatoes?: number;
  review?: string;
  watchedAt: string;
  likes: number;
  commentsCount: number;
}
