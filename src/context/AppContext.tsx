import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  getCountFromServer,
  writeBatch,
  onSnapshot,
  query,
  where,
  limit,
} from 'firebase/firestore';
import {
  fetchMediaDetailsClient,
  fetchSeasonEpisodesClient,
  searchMultiClient,
  lookupPersonClient,
  fetchDiscoverCatalogClient,
  hydrateTraktImportItem,
  fetchTmdbRecommendationsClient,
  resolveTmdbIdClient,
} from '../lib/tmdbClient';
import { isUnreleased } from '../lib/mediaStatus';
import {
  MediaItem,
  MediaType,
  ActorProfile,
  WatchHistoryEntry,
  ContinueWatchingItem,
  UserProfile,
  FriendActivity,
  CustomList,
  CommunityReview,
  PublicMemberSummary,
  Friendship,
  TopFourItem,
  MemberFullProfile,
  AppGlobalConfig,
  PersonalizedRecommendation,
  FollowUserSummary,
  SubscriptionInfo,
} from '../types';
import { MEDIA_DATA } from '../data/mediaData';
import { ACTORS_DATA } from '../data/actorsData';
import {
  CURRENT_USER,
  MOCK_FRIENDS,
  INITIAL_WATCH_HISTORY,
  FRIEND_ACTIVITIES,
  SAMPLE_IMPORTS,
  SEED_COMMUNITY_REVIEWS,
} from '../data/mockUsers';
import {
  auth,
  db,
  signInWithGoogle as firebaseSignIn,
  signInWithEmail as firebaseSignInWithEmail,
  registerWithEmail as firebaseRegisterWithEmail,
  signOutUser as firebaseSignOut,
  formatFirebaseAuthError,
  onAuthStateChanged,
  FirebaseUser,
  OperationType,
  handleFirestoreError,
} from '../lib/firebase';
import {
  buildCssGradient,
  DEFAULT_THEME_GRADIENT,
  parseThemeGradient,
  serializeThemeGradient,
} from '../constants/themes';
import { getCached, setCached } from '../lib/mediaCache';

export type NavView = 'discover' | 'search' | 'diary' | 'watchlist' | 'lists' | 'profile';

function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDateStrDaysAgo(daysAgo: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return getLocalDateStr(d);
}

function computePulseStreak(history: WatchHistoryEntry[], maxShields: number) {
  const loggedDates = new Set<string>();
  let lastLoggedDate: string | undefined;

  for (const entry of history) {
    if (entry.undated || !entry.watchedAt) continue;
    const match = String(entry.watchedAt).match(/^(\d{4}-\d{2}-\d{2})/);
    if (!match) continue;
    const dateStr = match[1];
    loggedDates.add(dateStr);
    if (!lastLoggedDate || dateStr > lastLoggedDate) {
      lastLoggedDate = dateStr;
    }
  }

  if (loggedDates.size === 0) {
    return {
      streakDays: 0,
      lastLoggedDate: undefined,
      streakActiveToday: false,
      shieldsUsed: 0,
      shieldsRemaining: maxShields,
      shieldsTotal: maxShields,
    };
  }

  const todayStr = getLocalDateStr();
  const streakActiveToday = loggedDates.has(todayStr);

  // Find the most recent logged day within the allowed shield window from today.
  // Offset 0 = today, Offset 1 = yesterday (0 shields used yet since today isn't over),
  // Offset 2 = 2 days ago (1 shield consumed for yesterday), etc.
  let anchorOffset = -1;
  for (let offset = 0; offset <= maxShields + 1; offset++) {
    if (loggedDates.has(getDateStrDaysAgo(offset))) {
      anchorOffset = offset;
      break;
    }
  }

  if (anchorOffset === -1) {
    return {
      streakDays: 0,
      lastLoggedDate,
      streakActiveToday,
      shieldsUsed: 0,
      shieldsRemaining: maxShields,
      shieldsTotal: maxShields,
    };
  }

  let shieldsUsed = Math.max(0, anchorOffset - 1);
  if (shieldsUsed > maxShields) {
    return {
      streakDays: 0,
      lastLoggedDate,
      streakActiveToday,
      shieldsUsed: 0,
      shieldsRemaining: maxShields,
      shieldsTotal: maxShields,
    };
  }

  let streakDays = 0;
  let cursorOffset = anchorOffset;
  let pendingGap = 0;

  // Walk backward through calendar history, counting logged days and bridging gaps up to maxShields
  for (let step = 0; step < 3650; step++) {
    const checkDate = getDateStrDaysAgo(cursorOffset);
    if (loggedDates.has(checkDate)) {
      shieldsUsed += pendingGap;
      pendingGap = 0;
      streakDays += 1;
      cursorOffset += 1;
    } else {
      if (shieldsUsed + pendingGap + 1 <= maxShields) {
        pendingGap += 1;
        cursorOffset += 1;
      } else {
        break;
      }
    }
  }

  return {
    streakDays,
    lastLoggedDate,
    streakActiveToday,
    shieldsUsed,
    shieldsRemaining: Math.max(0, maxShields - shieldsUsed),
    shieldsTotal: maxShields,
  };
}

function computeUserStats(history: WatchHistoryEntry[], mediaList: MediaItem[]) {
  const movieLogs = history.filter((h) => h.mediaType === 'movie');
  const tvMediaIds = new Set(history.filter((h) => h.mediaType === 'tv').map((h) => h.mediaId));

  let totalMinutes = 0;
  let ratingSum = 0;
  let ratingCount = 0;

  for (const entry of history) {
    const media = mediaList.find(
      (m) =>
        m.id === entry.mediaId ||
        m.imdbId === entry.mediaId ||
        (m.tmdbId && String(m.tmdbId) === entry.mediaId)
    );
    if (entry.mediaType === 'movie') {
      totalMinutes += media?.runtimeMinutes || 120;
    } else if (entry.isSeasonReview) {
      const seasonEps =
        media?.seasons?.find((s) => s.seasonNumber === entry.seasonNumber)?.episodeCount || 10;
      const epMin =
        media?.runtimeMinutes && media.runtimeMinutes < 90 ? media.runtimeMinutes : 45;
      totalMinutes += seasonEps * epMin;
    } else if (entry.episodeNumber) {
      totalMinutes += media?.runtimeMinutes && media.runtimeMinutes < 90 ? media.runtimeMinutes : 45;
    } else {
      totalMinutes += 60;
    }

    if (entry.userRating > 0) {
      const normalized = entry.userRating > 5 ? Math.round(entry.userRating) / 2 : entry.userRating;
      ratingSum += normalized;
      ratingCount += 1;
    }
  }

  return {
    totalFilms: movieLogs.length,
    totalShows: tvMediaIds.size,
    totalHours: Math.round(totalMinutes / 60),
    averageRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0,
  };
}

function sanitizeLegacyLocalStorage() {
  if (localStorage.getItem('cinepulse_clean_v2')) return;
  try {
    const savedUser = localStorage.getItem('cinepulse_user');
    if (savedUser) {
      const parsed = JSON.parse(savedUser);
      if (parsed?.id === 'alex-vance' || parsed?.name === 'Alex Vance') {
        localStorage.removeItem('cinepulse_user');
        localStorage.removeItem('cinepulse_history');
        localStorage.removeItem('cinepulse_watchlist');
      }
    }
    const savedHist = localStorage.getItem('cinepulse_history');
    if (savedHist) {
      const parsedHist = JSON.parse(savedHist);
      if (
        Array.isArray(parsedHist) &&
        parsedHist.some((e: any) => ['wh_1', 'wh_2', 'wh_3', 'wh_4'].includes(e?.id))
      ) {
        localStorage.removeItem('cinepulse_history');
      }
    }
  } catch {
    localStorage.removeItem('cinepulse_user');
    localStorage.removeItem('cinepulse_history');
  }
  localStorage.setItem('cinepulse_clean_v2', 'true');
}

interface AppContextType {
  // Navigation & Modals
  currentView: NavView;
  setCurrentView: (view: NavView) => void;
  selectedMedia: MediaItem | null;
  openMediaDetail: (media: MediaItem) => void;
  closeMediaDetail: () => void;
  selectedActor: ActorProfile | null;
  openActorProfile: (
    actorIdOrName: string,
    options?: { personId?: string; photoUrl?: string; knownFor?: string }
  ) => void;
  closeActorProfile: () => void;

  // Modals state
  isLogModalOpen: boolean;
  openLogModal: (
    media?: MediaItem,
    prefill?: {
      seasonNumber?: number;
      episodeNumber?: number;
      episodeTitle?: string;
      isSeasonReview?: boolean;
      editEntry?: WatchHistoryEntry;
    }
  ) => void;
  closeLogModal: () => void;
  logModalPrefill: {
    seasonNumber?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    isSeasonReview?: boolean;
    editEntry?: WatchHistoryEntry;
  } | null;
  isSettingsModalOpen: boolean;
  setSettingsModalOpen: (open: boolean) => void;
  isShowcaseModalOpen: boolean;
  setShowcaseModalOpen: (open: boolean) => void;
  isThemeModalOpen: boolean;
  setThemeModalOpen: (open: boolean) => void;
  isPulsePlusModalOpen: boolean;
  setPulsePlusModalOpen: (open: boolean) => void;
  activatePulsePlus: () => Promise<void>;
  startPulsePlusCheckout: (
    plan: 'monthly' | 'yearly'
  ) => Promise<{ configured: boolean; url?: string; provider?: string; message?: string; error?: string }>;
  requireAuth: () => boolean;
  isAdminModalOpen: boolean;
  setAdminModalOpen: (open: boolean) => void;
  isWrappedModalOpen: boolean;
  setWrappedModalOpen: (open: boolean) => void;

  // Admin & Sitewide Global Config
  isAdmin: boolean;
  appConfig: AppGlobalConfig;
  updateAppConfig: (partial: Partial<AppGlobalConfig>) => Promise<void>;
  deleteReviewAdmin: (reviewId: string) => Promise<void>;
  fetchPlatformMetrics: () => Promise<{ totalUsers: number; totalReviews: number; totalFriendships: number }>;

  // Universal Media Catalog & Recommendations
  mediaList: MediaItem[];
  upsertMediaItems: (items: MediaItem[]) => void;
  getMediaById: (id: string, preferredType?: MediaType) => MediaItem | undefined;
  fetchAndOpenMediaById: (
    id: string,
    type?: string,
    seedMedia?: Partial<MediaItem>
  ) => Promise<void>;
  fetchSeasonEpisodes: (media: MediaItem, seasonNumber: number) => Promise<MediaItem['episodes']>;
  searchUniversalCatalog: (query: string) => Promise<MediaItem[]>;
  isSearchingLive: boolean;
  getCommunityUserScore: (media: {
    id: string;
    imdbId?: string;
    tmdbId?: number;
    rating?: number;
    imdbRating?: number;
    voteCount?: number;
    releaseDate?: string;
    releaseYear?: number;
    status?: string;
  }) => number | undefined;
  personalizedRecommendations: PersonalizedRecommendation[];
  showCriticBadgesOnCards: boolean;
  setShowCriticBadgesOnCards: (show: boolean) => void;

  // Continue Watching & Stremio Scrobble Sync
  continueWatching: ContinueWatchingItem[];
  upsertContinueWatching: (item: ContinueWatchingItem) => Promise<void>;
  markContinueWatchingWatched: (item: ContinueWatchingItem) => Promise<void>;
  dismissContinueWatching: (mediaKey: string) => Promise<void>;
  syncStremioAccountProgress: (options: {
    email?: string;
    password?: string;
    authKey?: string;
  }) => Promise<{ syncedContinue: number; autoCompleted: number; historyImported: number; authKey?: string }>;

  // Firebase Auth & Cloud Account
  firebaseUser: FirebaseUser | null;
  isAuthLoading: boolean;
  isAuthModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmailPassword: (email: string, password: string) => Promise<void>;
  registerWithEmailPassword: (
    displayName: string,
    handle: string,
    email: string,
    password: string
  ) => Promise<void>;
  signOutUser: () => Promise<void>;

  // User Profile
  currentUser: UserProfile;
  availableUsers: UserProfile[];
  switchUser: (userId: string) => void;
  updateProfile: (updated: Partial<UserProfile>) => Promise<void>;
  updateThemeGradient: (gradient: UserProfile['themeGradient']) => Promise<void>;
  toggleFavoriteFour: (mediaId: string) => Promise<void>;
  saveFavoriteFour: (favoriteIds: string[]) => Promise<void>;
  updateTopFourSlot: (slotIndex: number, media: MediaItem | null) => Promise<void>;
  saveTopFourSlots: (items: MediaItem[]) => Promise<void>;
  customPosters: Record<string, string>;
  setCustomPoster: (mediaId: string, posterUrl: string | null, mediaHint?: Partial<MediaItem>) => Promise<void>;
  resolvePosterUrl: (mediaId: string, fallbackUrl: string, mediaHint?: Partial<MediaItem>) => string;

  // Watch History & Diary
  watchHistory: WatchHistoryEntry[];
  logWatchEntry: (entry: Omit<WatchHistoryEntry, 'id'>) => Promise<void>;
  updateWatchEntry: (id: string, updates: Partial<WatchHistoryEntry>) => Promise<void>;
  logEpisodeWatched: (media: MediaItem, seasonNumber: number, episodeNumber: number, episodeTitle: string) => Promise<void>;
  unlogEpisode: (media: MediaItem, seasonNumber: number, episodeNumber: number) => Promise<void>;
  toggleEpisodeWatched: (media: MediaItem, seasonNumber: number, episodeNumber: number, episodeTitle: string) => Promise<void>;
  markSeasonWatched: (media: MediaItem, seasonNumber: number) => Promise<void>;
  isEpisodeWatched: (mediaId: string, seasonNumber: number, episodeNumber: number) => boolean;
  getEpisodeWatchEntry: (mediaId: string, seasonNumber: number, episodeNumber: number) => WatchHistoryEntry | undefined;
  getSeriesCalculatedRating: (mediaId: string) => { average: number | null; ratedCount: number };
  deleteWatchEntry: (id: string) => Promise<void>;
  importHistorySource: (source: 'stremio' | 'trakt' | 'letterboxd' | 'netflix', customEntries?: WatchHistoryEntry[]) => Promise<number>;
  importTraktJsonFiles: (
    files: File[],
    onProgress?: (pct: number, label: string) => void
  ) => Promise<{ moviesAdded: number; episodesAdded: number; ratingsUpdated: number; watchlistAdded: number }>;

  // Watchlist
  watchlist: string[]; // media IDs
  toggleWatchlist: (mediaId: string) => Promise<void>;
  isInWatchlist: (mediaId: string) => boolean;
  isWatched: (mediaId: string) => boolean;

  // Custom Lists & Public Lists
  customLists: CustomList[];
  publicLists: CustomList[];
  likedPublicListIds: Set<string>;
  createCustomList: (
    title: string,
    description: string,
    isRanked: boolean,
    isPublic?: boolean
  ) => Promise<CustomList | null>;
  deleteCustomList: (listId: string) => Promise<void>;
  toggleListVisibility: (listId: string, isPublic: boolean) => Promise<void>;
  toggleLikePublicList: (listId: string) => Promise<void>;
  clonePublicList: (list: CustomList) => Promise<CustomList | null>;
  addMediaToList: (listId: string, mediaId: string) => Promise<void>;
  removeMediaFromList: (listId: string, mediaId: string) => Promise<void>;
  moveMediaInList: (listId: string, mediaId: string, direction: 'up' | 'down') => Promise<void>;

  // Community & Episode Reviews
  communityReviews: CommunityReview[];
  getReviewsForMedia: (mediaId: string) => CommunityReview[];
  getEpisodeReviews: (mediaId: string, seasonNumber: number, episodeNumber: number) => CommunityReview[];
  submitReview: (
    mediaId: string,
    rating: number,
    content: string,
    hasSpoilers: boolean,
    seasonNumber?: number,
    episodeNumber?: number,
    episodeTitle?: string,
    mediaHint?: { title?: string; mediaType?: MediaType; posterUrl?: string }
  ) => Promise<void>;
  submitEpisodeReview: (
    media: MediaItem,
    seasonNumber: number,
    episodeNumber: number,
    episodeTitle: string,
    rating: number,
    content: string,
    hasSpoilers: boolean
  ) => Promise<void>;
  updateReview: (
    reviewId: string,
    updates: { content?: string; rating?: number; hasSpoilers?: boolean }
  ) => Promise<void>;
  deleteOwnReview: (reviewId: string) => Promise<void>;
  likeReview: (reviewId: string) => void;

  // Social, Following, Friendships, Member Profiles & Watch Party
  friends: UserProfile[];
  friendships: Friendship[];
  acceptedFriends: PublicMemberSummary[];
  incomingFriendRequests: Friendship[];
  outgoingFriendRequests: Friendship[];
  followingUids: Set<string>;
  followingList: FollowUserSummary[];
  isFollowing: (uid: string) => boolean;
  toggleFollow: (target: {
    uid: string;
    displayName: string;
    handle: string;
    photoURL: string;
  }) => Promise<void>;
  communityMembers: PublicMemberSummary[];
  searchCommunityMembers: (queryStr: string) => Promise<PublicMemberSummary[]>;
  getFriendshipWithUser: (otherUid: string) => Friendship | undefined;
  sendFriendRequest: (target: PublicMemberSummary) => Promise<void>;
  respondToFriendRequest: (friendshipId: string, status: 'accepted' | 'declined') => Promise<void>;
  removeFriend: (friendshipId: string) => Promise<void>;
  selectedMemberUid: string | null;
  selectedMemberSeed: PublicMemberSummary | null;
  openUserProfile: (uid: string, seedSummary?: PublicMemberSummary) => void;
  closeUserProfile: () => void;
  watchPartyPreselectedUids: string[];
  openWatchPartyWithFriend: (friendUid: string) => void;
  clearWatchPartyPreselection: () => void;
  fetchUserFullProfile: (uid: string) => Promise<MemberFullProfile | null>;
  toggleProfileLike: (targetUid: string) => Promise<{ liked: boolean; likesCount: number }>;
  fetchFriendWatchData: (friendUids: string[]) => Promise<Record<string, {
    watchedIds: Set<string>;
    watchlistItems: { mediaId: string; title: string; mediaType: MediaType; posterUrl: string; releaseYear: number }[];
  }>>;
  friendActivities: FriendActivity[];
  communityActivities: FriendActivity[];
  likeActivity: (id: string) => void;
  addFriendActivity: (entry: WatchHistoryEntry) => Promise<void>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const actorClientCache = new Map<string, ActorProfile>();
const actorRequestInFlight = new Map<string, Promise<ActorProfile | null>>();
const mediaHydrateInFlight = new Map<string, Promise<MediaItem | null>>();

function getSessionCachedActor(key: string): ActorProfile | null {
  if (actorClientCache.has(key)) return actorClientCache.get(key)!;
  try {
    const raw = sessionStorage.getItem(`cp_actor_${key}`);
    if (raw) {
      const parsed: ActorProfile = JSON.parse(raw);
      actorClientCache.set(key, parsed);
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function setSessionCachedActor(keys: string[], profile: ActorProfile) {
  keys.filter(Boolean).forEach((k) => {
    actorClientCache.set(k, profile);
    try {
      sessionStorage.setItem(`cp_actor_${k}`, JSON.stringify(profile));
    } catch {
      // ignore quota errors
    }
  });
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  sanitizeLegacyLocalStorage();

  const [currentView, setCurrentView] = useState<NavView>('discover');
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [selectedActor, setSelectedActor] = useState<ActorProfile | null>(null);

  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [logModalPrefill, setLogModalPrefill] = useState<{
    seasonNumber?: number;
    episodeNumber?: number;
    episodeTitle?: string;
    isSeasonReview?: boolean;
    editEntry?: WatchHistoryEntry;
  } | null>(null);
  const [isSettingsModalOpen, setSettingsModalOpen] = useState(false);
  const [isShowcaseModalOpen, setShowcaseModalOpen] = useState(false);
  const [isThemeModalOpen, setThemeModalOpen] = useState(false);
  const [isPulsePlusModalOpen, setPulsePlusModalOpen] = useState(false);
  const [isAdminModalOpen, setAdminModalOpen] = useState(false);
  const [isWrappedModalOpen, setWrappedModalOpen] = useState(false);
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(null);
  const [selectedMemberSeed, setSelectedMemberSeed] = useState<PublicMemberSummary | null>(null);
  const [watchPartyPreselectedUids, setWatchPartyPreselectedUids] = useState<string[]>([]);

  const initialDeletedSeedIds = (() => {
    try {
      const saved = localStorage.getItem('cinepulse_deleted_seed_reviews');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.map(String);
      }
    } catch {
      // ignore storage errors
    }
    return [] as string[];
  })();

  const deletedSeedIdsRef = useRef<Set<string>>(new Set(initialDeletedSeedIds));

  const [appConfig, setAppConfig] = useState<AppGlobalConfig>({
    wrapped2026Enabled: false,
    announcementBanner: '',
    announcementActive: false,
    deletedSeedReviewIds: initialDeletedSeedIds,
  });

  const activeModalRequestIdRef = useRef(0);

  const [mediaList, setMediaList] = useState<MediaItem[]>(() => {
    try {
      const saved = localStorage.getItem('cinepulse_known_media_v2');
      if (saved) {
        const extra: MediaItem[] = JSON.parse(saved);
        if (Array.isArray(extra) && extra.length > 0) {
          const map = new Map<string, MediaItem>(MEDIA_DATA.map((m) => [m.id, m]));
          extra.forEach((item) => {
            if (!item || !item.id || map.has(item.id)) return;
            // Reject stale corrupted entries matching known seed IMDb IDs with wrong TMDB IDs
            const seedConflict = MEDIA_DATA.find(
              (s) => s.imdbId && item.imdbId && s.imdbId === item.imdbId && s.tmdbId !== item.tmdbId
            );
            if (!seedConflict) {
              map.set(item.id, item);
            }
          });
          return Array.from(map.values());
        }
      }
    } catch {
      // ignore storage errors
    }
    return MEDIA_DATA;
  });
  const [isSearchingLive, setIsSearchingLive] = useState(false);

  const upsertMediaItems = (items: MediaItem[]) => {
    if (!items || items.length === 0) return;
    setMediaList((prev) => {
      const map = new Map(prev.map((m) => [m.id, m]));
      let changed = false;
      for (const item of items) {
        if (!item?.id) continue;
        const existing = map.get(item.id);
        if (!existing) {
          map.set(item.id, item);
          changed = true;
        } else {
          // Strict identity guard: never overwrite an item with a different mediaType, IMDb ID, or TMDB ID
          const typeConflict = existing.mediaType !== item.mediaType;
          const imdbConflict =
            Boolean(existing.imdbId && item.imdbId && existing.imdbId !== item.imdbId);
          const tmdbConflict =
            Boolean(existing.tmdbId > 0 && item.tmdbId > 0 && existing.tmdbId !== item.tmdbId);
          if (typeConflict || imdbConflict || tmdbConflict) {
            continue;
          }
          if (!existing.hydrated && item.hydrated) {
            map.set(item.id, { ...existing, ...item });
            changed = true;
          }
        }
      }
      if (!changed) return prev;
      const merged = Array.from(map.values());
      try {
        const baseIds = new Set(MEDIA_DATA.map((m) => m.id));
        const extraToPersist = merged
          .filter((m) => !baseIds.has(m.id))
          .slice(0, 60)
          .map((m) => ({
            ...m,
            cast: (m.cast || []).slice(0, 8),
            episodes: undefined,
          }));
        localStorage.setItem('cinepulse_known_media_v2', JSON.stringify(extraToPersist));
      } catch {
        // ignore quota errors
      }
      return merged;
    });
  };

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isAuthModalOpen, setAuthModalOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const pendingSignupMetaRef = useRef<{ displayName: string; handle: string } | null>(null);

  const [rawUser, setRawUser] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem('cinepulse_user');
      return saved ? JSON.parse(saved) : CURRENT_USER;
    } catch {
      return CURRENT_USER;
    }
  });

  const availableUsers = [CURRENT_USER, ...MOCK_FRIENDS];

  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntry[]>(() => {
    try {
      const saved = localStorage.getItem('cinepulse_history');
      return saved ? JSON.parse(saved) : INITIAL_WATCH_HISTORY;
    } catch {
      return INITIAL_WATCH_HISTORY;
    }
  });

  const [watchlist, setWatchlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('cinepulse_watchlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [customLists, setCustomLists] = useState<CustomList[]>(() => {
    try {
      const saved = localStorage.getItem('cinepulse_lists');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [communityReviews, setCommunityReviews] = useState<CommunityReview[]>(() => {
    const deletedSet = deletedSeedIdsRef.current;
    try {
      const saved = localStorage.getItem('cinepulse_reviews');
      if (saved) {
        const parsed: CommunityReview[] = JSON.parse(saved).filter(
          (r: CommunityReview) => r && !deletedSet.has(r.id)
        );
        const ids = new Set(parsed.map((r) => r.id));
        return [
          ...parsed,
          ...SEED_COMMUNITY_REVIEWS.filter((s) => !ids.has(s.id) && !deletedSet.has(s.id)),
        ];
      }
    } catch {
      // ignore
    }
    return SEED_COMMUNITY_REVIEWS.filter((s) => !deletedSet.has(s.id));
  });

  const [customPosters, setCustomPosters] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('cinepulse_custom_posters');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });

  const [continueWatching, setContinueWatching] = useState<ContinueWatchingItem[]>(() => {
    try {
      const saved = localStorage.getItem('cinepulse_continue_watching');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [followingList, setFollowingList] = useState<FollowUserSummary[]>([]);
  const [publicLists, setPublicLists] = useState<CustomList[]>([]);
  const [likedPublicListIds, setLikedPublicListIds] = useState<Set<string>>(new Set());
  const [communityMembers, setCommunityMembers] = useState<PublicMemberSummary[]>([]);
  const [friendActivities, setFriendActivities] = useState<FriendActivity[]>([]);
  const [communityActivities, setCommunityActivities] = useState<FriendActivity[]>(FRIEND_ACTIVITIES);
  const [tmdbSeedBuckets, setTmdbSeedBuckets] = useState<
    Array<{ seed: MediaItem; items: MediaItem[] }>
  >([]);
  const recSeedCacheRef = useRef<Record<string, MediaItem[]>>({});
  const [showCriticBadgesOnCards, setShowCriticBadgesOnCardsState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cinepulse_show_card_critic_badges') === 'true';
    } catch {
      return false;
    }
  });

  const setShowCriticBadgesOnCards = (show: boolean) => {
    setShowCriticBadgesOnCardsState(show);
    try {
      localStorage.setItem('cinepulse_show_card_critic_badges', show ? 'true' : 'false');
    } catch {
      // ignore storage errors
    }
  };

  // Always derive exact live stats & calendar streak from watchHistory
  const computedStats = useMemo(
    () => computeUserStats(watchHistory, mediaList),
    [watchHistory, mediaList]
  );

  const isProMember = useMemo(() => {
    const isRog =
      rawUser.email === 'rogerstold@gmail.com' ||
      firebaseUser?.email === 'rogerstold@gmail.com';
    const subActive = rawUser.subscription?.status === 'active';
    return isRog || subActive || Boolean(rawUser.isPro) || rawUser.tier === 'plus';
  }, [rawUser.email, rawUser.isPro, rawUser.tier, rawUser.subscription, firebaseUser?.email]);

  const pulseStreak = useMemo(
    () => computePulseStreak(watchHistory, isProMember ? 3 : 1),
    [watchHistory, isProMember]
  );

  const currentUser: UserProfile = useMemo(() => {
    return {
      ...rawUser,
      isPro: isProMember,
      tier: isProMember ? 'plus' : 'free',
      streakDays: pulseStreak.streakDays,
      lastLoggedDate: pulseStreak.lastLoggedDate,
      streakShields: pulseStreak.shieldsRemaining,
      shieldsTotal: pulseStreak.shieldsTotal,
      streakActiveToday: pulseStreak.streakActiveToday,
      customPosters,
      stats: computedStats,
    };
  }, [rawUser, isProMember, pulseStreak, customPosters, computedStats]);

  const isAdmin = firebaseUser?.email === 'rogerstold@gmail.com' || currentUser.email === 'rogerstold@gmail.com';

  const requireAuth = (): boolean => {
    if (!firebaseUser) {
      setAuthModalOpen(true);
      return false;
    }
    return true;
  };

  // Listen to global appConfig (sitewide Wrapped 2026 toggle, announcement banner & deleted seed reviews)
  useEffect(() => {
    const configRef = doc(db, 'appConfig', 'global');
    const unsubConfig = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const remoteDeleted = Array.isArray(data.deletedSeedReviewIds)
            ? data.deletedSeedReviewIds.map(String)
            : [];
          const mergedDeletedSet = new Set<string>([
            ...Array.from(deletedSeedIdsRef.current),
            ...remoteDeleted,
          ]);
          const mergedDeleted = Array.from(mergedDeletedSet);
          deletedSeedIdsRef.current = mergedDeletedSet;
          try {
            localStorage.setItem('cinepulse_deleted_seed_reviews', JSON.stringify(mergedDeleted));
          } catch {
            // ignore storage errors
          }

          setAppConfig({
            wrapped2026Enabled: Boolean(data.wrapped2026Enabled),
            announcementBanner: String(data.announcementBanner || ''),
            announcementActive: Boolean(data.announcementActive),
            deletedSeedReviewIds: mergedDeleted,
            updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
          });

          if (mergedDeletedSet.size > 0) {
            setCommunityReviews((prev) => prev.filter((r) => !mergedDeletedSet.has(r.id)));
          }
        }
      },
      () => {
        // Ignore read errors gracefully when offline
      }
    );
    return () => unsubConfig();
  }, []);

  // Preload live TMDB / Cinemeta discover catalog on boot so search & recommendations are rich
  useEffect(() => {
    let active = true;
    fetchDiscoverCatalogClient()
      .then((catalog) => {
        if (!active || !catalog) return;
        upsertMediaItems([...catalog.trending, ...catalog.topMovies, ...catalog.topSeries]);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Sync Atmosphere Theme CSS variables globally
  useEffect(() => {
    const grad = rawUser.themeGradient || DEFAULT_THEME_GRADIENT;
    const root = document.documentElement;
    root.style.setProperty('--bg-from', grad.from || DEFAULT_THEME_GRADIENT.from);
    root.style.setProperty('--bg-via', grad.via || grad.from || DEFAULT_THEME_GRADIENT.via || '#312e81');
    root.style.setProperty('--bg-to', grad.to || '#000000');
    root.style.setProperty('--bg-canvas', grad.bgPrimary || '#09090b');
    root.style.setProperty('--bg-surface', grad.bgCard || '#0e0e12');
    root.style.setProperty('--bg-card', grad.bgCard || '#121216');
    root.style.setProperty('--bg-elevated', grad.bgElevated || '#18181c');
    root.style.setProperty('--border-color', grad.borderSubtle || 'rgba(255, 255, 255, 0.1)');
    root.style.setProperty('--accent', grad.accentPrimary || '#FACC15');
    root.style.setProperty('--accent-glow', grad.accentGlow || 'rgba(250, 204, 21, 0.22)');
    root.style.setProperty('--card-blur', grad.cardBlur || '16px');
    root.style.setProperty('--bg-gradient', buildCssGradient(grad));
  }, [rawUser.themeGradient]);

  // Local fallback persistence
  useEffect(() => {
    try {
      localStorage.setItem('cinepulse_custom_posters', JSON.stringify(customPosters));
    } catch {
      // ignore storage quota
    }
    if (!firebaseUser) {
      localStorage.setItem('cinepulse_user', JSON.stringify({ ...rawUser, customPosters }));
      localStorage.setItem('cinepulse_history', JSON.stringify(watchHistory));
      localStorage.setItem('cinepulse_watchlist', JSON.stringify(watchlist));
      localStorage.setItem('cinepulse_lists', JSON.stringify(customLists));
      localStorage.setItem('cinepulse_continue_watching', JSON.stringify(continueWatching));
    }
    localStorage.setItem('cinepulse_reviews', JSON.stringify(communityReviews));
  }, [
    rawUser,
    customPosters,
    watchHistory,
    watchlist,
    customLists,
    continueWatching,
    communityReviews,
    firebaseUser,
  ]);

  // ==============================================================
  // FIREBASE AUTH & REAL-TIME FIRESTORE SYNC
  // ==============================================================
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setIsAuthLoading(false);

      if (user) {
        const userRef = doc(db, 'users', user.uid);
        try {
          const [userSnap, profileMainSnap] = await Promise.all([
            getDoc(userRef),
            getDoc(doc(db, 'users', user.uid, 'profile', 'main')).catch(() => null),
          ]);
          if (userSnap.exists()) {
            const data = userSnap.data();
            const mainData = profileMainSnap?.exists() ? profileMainSnap.data() : null;
            const resolvedName = data.displayName || user.displayName || 'Film Explorer';
            const resolvedHandle = data.handle || `@${(user.email || 'user').split('@')[0]}`;
            const normalizedHandleLower = resolvedHandle.replace(/^@/, '').toLowerCase();
            if (!data.displayNameLower || !data.handleLower) {
              setDoc(
                userRef,
                {
                  displayNameLower: resolvedName.toLowerCase(),
                  handleLower: normalizedHandleLower,
                },
                { merge: true }
              ).catch(() => {});
            }

            const rawTopFour: TopFourItem[] = Array.isArray(mainData?.topFour) && mainData.topFour.length > 0
              ? mainData.topFour
              : Array.isArray(data.topFour)
              ? data.topFour
              : [];
            const resolvedFavIds: string[] =
              Array.isArray(mainData?.favoriteIds) && mainData.favoriteIds.length > 0
                ? mainData.favoriteIds
                : Array.isArray(data.favoriteIds) && data.favoriteIds.length > 0
                ? data.favoriteIds
                : rawTopFour.map((t) => t.id);

            if (rawTopFour.length > 0) {
              const shellItems: MediaItem[] = rawTopFour.map((tf) => ({
                id: tf.id,
                tmdbId: tf.tmdbId || 0,
                imdbId: tf.imdbId,
                title: tf.title,
                mediaType: tf.mediaType === 'tv' ? 'tv' : 'movie',
                releaseYear: tf.releaseYear || 2024,
                runtimeMinutes: tf.mediaType === 'tv' ? 50 : 120,
                genres: [tf.mediaType === 'tv' ? 'Series' : 'Cinema'],
                director: '',
                overview: 'Saved in your Top 4 Showcase.',
                posterUrl: tf.posterUrl,
                backdropUrl: '',
                rating: 0,
                voteCount: 0,
                trailerYoutubeId: '',
                streamingPlatforms: [],
                cast: [],
                hydrated: false,
              }));
              upsertMediaItems(shellItems);
            }

            const subData: SubscriptionInfo | undefined =
              data.subscription && typeof data.subscription === 'object'
                ? {
                    status:
                      data.subscription.status === 'active' || data.subscription.status === 'past_due'
                        ? data.subscription.status
                        : 'free',
                    plan:
                      data.subscription.plan === 'monthly' || data.subscription.plan === 'yearly'
                        ? data.subscription.plan
                        : undefined,
                    currentPeriodEnd: data.subscription.currentPeriodEnd || undefined,
                    provider: data.subscription.provider || undefined,
                  }
                : undefined;

            const isSubPro =
              subData?.status === 'active' ||
              Boolean(mainData?.isPro) ||
              mainData?.tier === 'plus';

            setRawUser((prev) => ({
              ...prev,
              id: user.uid,
              name: resolvedName,
              handle: resolvedHandle,
              email: user.email || prev.email,
              avatarUrl: data.photoURL || user.photoURL || prev.avatarUrl,
              bannerUrl: data.bannerUrl || prev.bannerUrl,
              bio: data.bio !== undefined ? data.bio : prev.bio,
              isPro: isSubPro,
              tier: isSubPro ? 'plus' : 'free',
              subscription: subData,
              favoriteFourIds: resolvedFavIds,
              topFour: rawTopFour,
              themeGradient: data.themeGradient
                ? parseThemeGradient(data.themeGradient)
                : prev.themeGradient,
            }));

            setCustomPosters(
              data.customPosters && typeof data.customPosters === 'object' ? data.customPosters : {}
            );
          } else {
            const pendingMeta = pendingSignupMetaRef.current;
            pendingSignupMetaRef.current = null;
            const resolvedName =
              pendingMeta?.displayName?.trim() || user.displayName || 'Film Explorer';
            const cleanRawHandle = (
              pendingMeta?.handle ||
              (user.email || 'user').split('@')[0]
            )
              .replace(/^@+/, '')
              .replace(/[^a-zA-Z0-9._-]/g, '')
              .slice(0, 40) || 'explorer';
            const resolvedHandle = `@${cleanRawHandle}`;

            const initialProfile = {
              uid: user.uid,
              displayName: resolvedName,
              displayNameLower: resolvedName.toLowerCase(),
              handle: resolvedHandle,
              handleLower: cleanRawHandle.toLowerCase(),
              photoURL:
                user.photoURL ||
                `https://ui-avatars.com/api/?name=${encodeURIComponent(
                  resolvedName
                )}&background=18181b&color=F5C518&size=256&bold=true`,
              bannerUrl:
                'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80',
              bio: 'Film enthusiast & TV series tracker on Pulse.',
              themeGradient: DEFAULT_THEME_GRADIENT.name,
              bannerGradient: 'black',
              favoriteIds: [],
              customPosters: {},
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            await setDoc(userRef, initialProfile);
            setCustomPosters({});

            await setDoc(doc(db, 'users', user.uid, 'private', 'account'), {
              email: user.email || '',
              updatedAt: new Date().toISOString(),
            });

            setRawUser({
              id: user.uid,
              name: initialProfile.displayName,
              handle: initialProfile.handle,
              email: user.email || '',
              avatarUrl: initialProfile.photoURL,
              bannerUrl: initialProfile.bannerUrl,
              bio: initialProfile.bio,
              themeGradient: DEFAULT_THEME_GRADIENT,
              favoriteFourIds: [],
              customLists: [],
              stats: {
                totalFilms: 0,
                totalShows: 0,
                totalHours: 0,
                averageRating: 0,
              },
            });
            setWatchHistory([]);
            setWatchlist([]);
            setCustomLists([]);
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
      } else {
        setFriendships([]);
        setFriendActivities([]);
      }
    });

    return () => unsubscribeAuth();
  }, []);

  // Listen to User's Firestore History, Watchlist, Custom Lists & Reviews when signed in
  useEffect(() => {
    if (!firebaseUser) return;

    const historyCol = collection(db, 'users', firebaseUser.uid, 'history');
    const unsubHistory = onSnapshot(
      historyCol,
      (snapshot) => {
        const list: WatchHistoryEntry[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          const cleanType = data.type === 'series' || data.type === 'tv' ? 'tv' : 'movie';
          list.push({
            id: d.id,
            mediaId: data.mediaId,
            mediaTitle: data.title,
            mediaType: cleanType,
            posterUrl:
              data.poster ||
              'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&w=600&q=80',
            releaseYear: data.year || 2024,
            watchedAt: data.watchedAt || '',
            undated: Boolean(data.undated),
            userRating: typeof data.rating === 'number' ? data.rating : 0,
            review: data.review || '',
            hasSpoilers: Boolean(data.hasSpoilers),
            isRewatch: Boolean(data.isRewatch),
            isSeasonReview: Boolean(data.isSeasonReview),
            source: data.source || 'manual',
            seasonNumber: data.seasonNumber ?? undefined,
            episodeNumber: data.episodeNumber ?? undefined,
            episodeTitle: data.episodeTitle ?? undefined,
          });
        });
        setWatchHistory(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${firebaseUser.uid}/history`);
      }
    );

    const watchlistCol = collection(db, 'users', firebaseUser.uid, 'watchlist');
    const unsubWatchlist = onSnapshot(
      watchlistCol,
      (snapshot) => {
        const ids: string[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          ids.push(data.mediaId || d.id);
        });
        setWatchlist(ids);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${firebaseUser.uid}/watchlist`);
      }
    );

    const listsCol = collection(db, 'users', firebaseUser.uid, 'lists');
    const unsubLists = onSnapshot(
      listsCol,
      (snapshot) => {
        const lists: CustomList[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          lists.push({
            id: d.id,
            userId: data.userId,
            title: data.title,
            description: data.description || '',
            isRanked: Boolean(data.isRanked),
            isPublic: Boolean(data.isPublic),
            ownerName: data.ownerName || currentUser.name,
            ownerHandle: data.ownerHandle || currentUser.handle,
            ownerAvatar: data.ownerAvatar || currentUser.avatarUrl,
            likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
            coverPosters: Array.isArray(data.coverPosters) ? data.coverPosters : [],
            mediaIds: Array.isArray(data.mediaIds) ? data.mediaIds : [],
            createdAt: data.createdAt || new Date().toISOString().split('T')[0],
            updatedAt: data.updatedAt,
          });
        });
        setCustomLists(lists);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${firebaseUser.uid}/lists`);
      }
    );

    const reviewsQuery = query(collection(db, 'reviews'), limit(150));
    const unsubReviews = onSnapshot(
      reviewsQuery,
      (snapshot) => {
        const cloudReviews: CommunityReview[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          cloudReviews.push({
            id: d.id,
            mediaId: data.mediaId,
            mediaTitle: data.mediaTitle || undefined,
            mediaType: data.mediaType === 'tv' ? 'tv' : data.mediaType === 'movie' ? 'movie' : undefined,
            mediaPoster: data.mediaPoster || undefined,
            userId: data.userId,
            authorName: data.authorName,
            authorHandle: data.authorHandle,
            authorAvatar:
              data.authorAvatar ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(data.authorName || 'User')}&background=18181b&color=F5C518`,
            isPro: Boolean(data.isPro),
            rating: typeof data.rating === 'number' ? data.rating : 0,
            content: data.content,
            hasSpoilers: Boolean(data.hasSpoilers),
            seasonNumber: data.seasonNumber ?? undefined,
            episodeNumber: data.episodeNumber ?? undefined,
            episodeTitle: data.episodeTitle ?? undefined,
            isPinned: Boolean(data.isPinned),
            createdAt: data.createdAt || new Date().toISOString().split('T')[0],
            updatedAt: data.updatedAt || undefined,
            likes: typeof data.likes === 'number' ? data.likes : 0,
          });
        });
        setCommunityReviews(() => {
          const deletedSet = deletedSeedIdsRef.current;
          const activeCloud = cloudReviews.filter((r) => !deletedSet.has(r.id));
          const ids = new Set(activeCloud.map((r) => r.id));
          return [
            ...activeCloud,
            ...SEED_COMMUNITY_REVIEWS.filter((s) => !ids.has(s.id) && !deletedSet.has(s.id)),
          ];
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'reviews');
      }
    );

    const friendshipsQuery = query(
      collection(db, 'friendships'),
      where('users', 'array-contains', firebaseUser.uid)
    );
    const unsubFriendships = onSnapshot(
      friendshipsQuery,
      (snapshot) => {
        const list: Friendship[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            id: d.id,
            users: Array.isArray(data.users) ? data.users : [],
            requesterId: data.requesterId,
            recipientId: data.recipientId,
            requesterName: data.requesterName || 'Pulse Member',
            requesterHandle: data.requesterHandle || '@member',
            requesterAvatar: data.requesterAvatar || '',
            recipientName: data.recipientName || 'Pulse Member',
            recipientHandle: data.recipientHandle || '@member',
            recipientAvatar: data.recipientAvatar || '',
            status: data.status || 'pending',
            createdAt: data.createdAt || '',
            updatedAt: data.updatedAt || '',
          });
        });
        setFriendships(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'friendships');
      }
    );

    const continueCol = collection(db, 'users', firebaseUser.uid, 'continueWatching');
    const unsubContinue = onSnapshot(
      continueCol,
      (snapshot) => {
        const items: ContinueWatchingItem[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          items.push({
            id: d.id,
            userId: data.userId,
            mediaId: data.mediaId || d.id,
            imdbId: data.imdbId ?? undefined,
            tmdbId: typeof data.tmdbId === 'number' ? data.tmdbId : undefined,
            title: data.title || 'Untitled',
            mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
            posterUrl: data.posterUrl || '',
            backdropUrl: data.backdropUrl || '',
            releaseYear: typeof data.releaseYear === 'number' ? data.releaseYear : 2024,
            seasonNumber: typeof data.seasonNumber === 'number' ? data.seasonNumber : undefined,
            episodeNumber: typeof data.episodeNumber === 'number' ? data.episodeNumber : undefined,
            episodeTitle: data.episodeTitle ?? undefined,
            progressPercent: typeof data.progressPercent === 'number' ? data.progressPercent : 0,
            elapsedMinutes: typeof data.elapsedMinutes === 'number' ? data.elapsedMinutes : 0,
            totalMinutes: typeof data.totalMinutes === 'number' ? data.totalMinutes : 0,
            remainingMinutes: typeof data.remainingMinutes === 'number' ? data.remainingMinutes : 0,
            source: data.source || 'stremio',
            updatedAt: data.updatedAt || '',
          });
        });
        items.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        setContinueWatching(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${firebaseUser.uid}/continueWatching`);
      }
    );

    // Real-time subscription listener on users/{uid}.subscription
    const unsubUserSub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (!snap.exists()) return;
        const sub = snap.data()?.subscription;
        if (sub && typeof sub === 'object') {
          const status =
            sub.status === 'active' || sub.status === 'past_due' ? sub.status : 'free';
          setRawUser((prev) => ({
            ...prev,
            isPro: status === 'active' || prev.email === 'rogerstold@gmail.com',
            tier: status === 'active' || prev.email === 'rogerstold@gmail.com' ? 'plus' : 'free',
            subscription: {
              status,
              plan: sub.plan === 'monthly' || sub.plan === 'yearly' ? sub.plan : undefined,
              currentPeriodEnd: sub.currentPeriodEnd || undefined,
              provider: sub.provider || undefined,
            },
          }));
        }
      },
      () => {}
    );

    const followingCol = collection(db, 'users', firebaseUser.uid, 'following');
    const unsubFollowing = onSnapshot(
      followingCol,
      (snapshot) => {
        const list: FollowUserSummary[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          list.push({
            targetUid: data.targetUid || d.id,
            displayName: data.displayName || 'Pulse Member',
            handle: data.handle || '@member',
            photoURL:
              data.photoURL ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(data.displayName || 'M')}&background=18181b&color=F5C518`,
            createdAt: data.createdAt || '',
          });
        });
        setFollowingList(list);
      },
      () => {}
    );

    return () => {
      unsubHistory();
      unsubWatchlist();
      unsubLists();
      unsubReviews();
      unsubFriendships();
      unsubContinue();
      unsubUserSub();
      unsubFollowing();
    };
  }, [firebaseUser]);

  // Listen to Public Lists (where isPublic == true so Firestore security rules prove compliance)
  useEffect(() => {
    const publicListsQuery = query(
      collection(db, 'publicLists'),
      where('isPublic', '==', true),
      limit(40)
    );
    const unsubPublicLists = onSnapshot(
      publicListsQuery,
      (snapshot) => {
        const lists: CustomList[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          lists.push({
            id: d.id,
            userId: data.userId,
            title: data.title || 'Untitled List',
            description: data.description || '',
            isRanked: Boolean(data.isRanked),
            isPublic: true,
            ownerName: data.ownerName || 'Pulse Member',
            ownerHandle: data.ownerHandle || '@member',
            ownerAvatar: data.ownerAvatar || '',
            likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
            coverPosters: Array.isArray(data.coverPosters) ? data.coverPosters : [],
            mediaIds: Array.isArray(data.mediaIds) ? data.mediaIds : [],
            createdAt: data.createdAt || '',
            updatedAt: data.updatedAt || '',
          });
        });
        lists.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
        setPublicLists(lists);
      },
      () => {}
    );
    return () => unsubPublicLists();
  }, []);

  // Listen to global recent Community Activities for Discover feed (when signed in)
  useEffect(() => {
    if (!firebaseUser) {
      setCommunityActivities(FRIEND_ACTIVITIES);
      return;
    }
    const qAll = query(collection(db, 'activities'), limit(40));
    const unsubAll = onSnapshot(
      qAll,
      (snapshot) => {
        const items: (FriendActivity & { _sortKey: string })[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          const created = data.createdAt || '';
          items.push({
            id: d.id,
            friendId: data.userId,
            friendName: data.userDisplayName || 'Pulse Member',
            friendHandle: data.userHandle || '',
            friendAvatar:
              data.userPhoto ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                data.userDisplayName || 'P'
              )}&background=18181b&color=F5C518`,
            mediaId: data.mediaId,
            mediaTitle: data.mediaTitle,
            mediaType: data.mediaType === 'series' || data.mediaType === 'tv' ? 'tv' : 'movie',
            posterUrl: data.mediaPoster || '',
            releaseYear: data.releaseYear || 2024,
            rating: typeof data.rating === 'number' ? data.rating : 0,
            review: data.review || '',
            watchedAt: created ? created.substring(0, 10) : 'Recently',
            likes: 0,
            commentsCount: 0,
            _sortKey: created,
          });
        });
        items.sort((a, b) => b._sortKey.localeCompare(a._sortKey));
        setCommunityActivities(items.map(({ _sortKey: _ignored, ...rest }) => rest));
      },
      () => {}
    );
    return () => unsubAll();
  }, [firebaseUser]);

  const followingUids = useMemo(
    () => new Set(followingList.map((f) => f.targetUid)),
    [followingList]
  );

  const isFollowing = (uid: string) => followingUids.has(uid);

  const toggleFollow = async (target: {
    uid: string;
    displayName: string;
    handle: string;
    photoURL: string;
  }) => {
    if (!requireAuth() || !firebaseUser) return;
    if (!target.uid || target.uid === firebaseUser.uid) return;
    const safeTarget = target.uid.replace(/[^a-zA-Z0-9_.\-:]/g, '_');
    const ref = doc(db, 'users', firebaseUser.uid, 'following', safeTarget);
    const already = followingUids.has(target.uid);
    if (already) {
      setFollowingList((prev) => prev.filter((f) => f.targetUid !== target.uid));
      try {
        await deleteDoc(ref);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/following/${safeTarget}`);
      }
    } else {
      const entry: FollowUserSummary = {
        targetUid: target.uid,
        displayName: target.displayName || 'Pulse Member',
        handle: target.handle || '@member',
        photoURL: target.photoURL || '',
        createdAt: new Date().toISOString(),
      };
      setFollowingList((prev) => [entry, ...prev]);
      try {
        await setDoc(ref, entry);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/following/${safeTarget}`);
      }
    }
  };

  const acceptedFriendships = useMemo(
    () => friendships.filter((f) => f.status === 'accepted'),
    [friendships]
  );

  const acceptedFriendIds = useMemo(() => {
    if (!firebaseUser) return [];
    return acceptedFriendships
      .map((f) => (f.requesterId === firebaseUser.uid ? f.recipientId : f.requesterId))
      .filter(Boolean);
  }, [acceptedFriendships, firebaseUser]);

  const acceptedFriends: PublicMemberSummary[] = useMemo(() => {
    if (!firebaseUser) return [];
    return acceptedFriendships.map((f) => {
      const isRequester = f.requesterId === firebaseUser.uid;
      return {
        uid: isRequester ? f.recipientId : f.requesterId,
        displayName: isRequester ? f.recipientName : f.requesterName,
        handle: isRequester ? f.recipientHandle : f.requesterHandle,
        photoURL: isRequester ? f.recipientAvatar : f.requesterAvatar,
        bio: '',
        favoriteIds: [],
      };
    });
  }, [acceptedFriendships, firebaseUser]);

  const incomingFriendRequests = useMemo(() => {
    if (!firebaseUser) return [];
    return friendships.filter(
      (f) => f.status === 'pending' && f.recipientId === firebaseUser.uid
    );
  }, [friendships, firebaseUser]);

  const outgoingFriendRequests = useMemo(() => {
    if (!firebaseUser) return [];
    return friendships.filter(
      (f) => f.status === 'pending' && f.requesterId === firebaseUser.uid
    );
  }, [friendships, firebaseUser]);

  // Listen to Friends Activity Feed in Firestore ONLY when signed in & having accepted friends
  useEffect(() => {
    if (!firebaseUser) {
      setFriendActivities([]);
      return;
    }
    if (acceptedFriendIds.length === 0) {
      setFriendActivities([]);
      return;
    }

    const friendSlice = acceptedFriendIds.slice(0, 10);
    const activitiesQuery = query(
      collection(db, 'activities'),
      where('userId', 'in', friendSlice),
      limit(24)
    );

    const unsubActivities = onSnapshot(
      activitiesQuery,
      (snapshot) => {
        const items: (FriendActivity & { _sortKey: string })[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          const created = data.createdAt || '';
          items.push({
            id: d.id,
            friendId: data.userId,
            friendName: data.userDisplayName || 'Friend',
            friendHandle: data.userHandle || '',
            friendAvatar:
              data.userPhoto ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                data.userDisplayName || 'F'
              )}&background=18181b&color=F5C518`,
            mediaId: data.mediaId,
            mediaTitle: data.mediaTitle,
            mediaType: data.mediaType === 'series' || data.mediaType === 'tv' ? 'tv' : 'movie',
            posterUrl: data.mediaPoster || '',
            releaseYear: data.releaseYear || 2024,
            rating: typeof data.rating === 'number' ? data.rating : 0,
            review: data.review || '',
            watchedAt: created ? created.substring(0, 10) : 'Recently',
            likes: 0,
            commentsCount: 0,
            _sortKey: created,
          });
        });
        items.sort((a, b) => b._sortKey.localeCompare(a._sortKey));
        setFriendActivities(items.map(({ _sortKey: _ignored, ...rest }) => rest));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'activities');
      }
    );

    return () => unsubActivities();
  }, [firebaseUser, acceptedFriendIds.join(',')]);

  const clearAuthError = () => setAuthError(null);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await firebaseSignIn();
      setAuthModalOpen(false);
    } catch (error) {
      const msg = formatFirebaseAuthError(error);
      setAuthError(msg);
      setAuthModalOpen(true);
      console.error('Google Sign-In failed:', error);
    }
  };

  const signInWithEmailPassword = async (email: string, password: string) => {
    setAuthError(null);
    try {
      await firebaseSignInWithEmail(email, password);
      setAuthModalOpen(false);
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error));
    }
  };

  const registerWithEmailPassword = async (
    displayName: string,
    handle: string,
    email: string,
    password: string
  ) => {
    setAuthError(null);
    pendingSignupMetaRef.current = {
      displayName: displayName.trim() || 'Film Explorer',
      handle: handle.trim(),
    };
    try {
      await firebaseRegisterWithEmail(displayName, email, password);
      setAuthModalOpen(false);
    } catch (error) {
      pendingSignupMetaRef.current = null;
      setAuthError(formatFirebaseAuthError(error));
    }
  };

  const signOutUser = async () => {
    try {
      await firebaseSignOut();
      setFirebaseUser(null);
      setRawUser(CURRENT_USER);
      setCustomPosters({});
      setWatchHistory([]);
      setWatchlist([]);
      setCustomLists([]);
      setContinueWatching([]);
      setFriendships([]);
      setFollowingList([]);
      setFriendActivities([]);
      setCommunityActivities(FRIEND_ACTIVITIES);
      setCommunityMembers([]);
    } catch (error) {
      console.error('Sign-Out failed:', error);
    }
  };

  const isResolvedMediaMatching = (
    resolved: MediaItem,
    expectedType: MediaType,
    existing?: MediaItem
  ): boolean => {
    if (resolved.mediaType !== expectedType) return false;
    if (!existing) return true;
    if (existing.imdbId && resolved.imdbId) {
      return existing.imdbId === resolved.imdbId;
    }
    if (existing.tmdbId > 0 && resolved.tmdbId > 0) {
      return existing.tmdbId === resolved.tmdbId;
    }
    return true;
  };

  const hydrateMedia = async (
    id: string,
    type: string = 'movie',
    existing?: MediaItem,
    requestId?: number
  ) => {
    const cleanType: MediaType = type === 'tv' || type === 'series' ? 'tv' : 'movie';
    const lookupKey = existing?.imdbId || (existing?.tmdbId ? `tmdb_${cleanType}_${existing.tmdbId}` : id);
    const cacheKey = `media_detail_v2_${cleanType}_${lookupKey}`;

    const commitHydratedResult = (fullMedia: MediaItem) => {
      if (!isResolvedMediaMatching(fullMedia, cleanType, existing)) {
        if (existing && (requestId === undefined || requestId === activeModalRequestIdRef.current)) {
          setSelectedMedia((curr) =>
            curr && curr.id === existing.id && curr.mediaType === existing.mediaType
              ? { ...curr, hydrated: true }
              : curr
          );
        }
        return;
      }

      const merged: MediaItem = existing
        ? {
            ...existing,
            ...fullMedia,
            id: existing.id,
            mediaType: cleanType,
            posterUrl: fullMedia.posterUrl || existing.posterUrl,
            backdropUrl: fullMedia.backdropUrl || existing.backdropUrl,
            logoUrl: fullMedia.logoUrl || existing.logoUrl,
            trailerYoutubeId: fullMedia.trailerYoutubeId || existing.trailerYoutubeId,
            imdbRating: existing.imdbRating || fullMedia.imdbRating,
            rottenTomatoes: existing.rottenTomatoes || fullMedia.rottenTomatoes,
            cast: fullMedia.cast?.length > 0 ? fullMedia.cast : existing.cast,
            episodes:
              fullMedia.episodes && fullMedia.episodes.length > 0
                ? fullMedia.episodes
                : existing.episodes,
            seasons:
              fullMedia.seasons && fullMedia.seasons.length > 0
                ? fullMedia.seasons
                : existing.seasons,
            alternatePosters:
              fullMedia.alternatePosters && fullMedia.alternatePosters.length > 0
                ? fullMedia.alternatePosters
                : existing.alternatePosters,
            hydrated: true,
          }
        : { ...fullMedia, mediaType: cleanType, hydrated: true };

      upsertMediaItems([merged]);

      if (requestId !== undefined && requestId !== activeModalRequestIdRef.current) {
        return;
      }

      setSelectedMedia((curr) => {
        if (!curr) return curr;
        if (curr.mediaType !== merged.mediaType) return curr;
        const strictMatch =
          curr.id === merged.id ||
          (Boolean(merged.imdbId) && curr.imdbId === merged.imdbId) ||
          (merged.tmdbId > 0 && curr.tmdbId === merged.tmdbId);
        return strictMatch ? merged : curr;
      });
    };

    const cached = getCached<MediaItem>(cacheKey);
    if (cached && isResolvedMediaMatching(cached, cleanType, existing)) {
      commitHydratedResult(cached);
      return;
    }

    try {
      let reqPromise = mediaHydrateInFlight.get(cacheKey);
      if (!reqPromise) {
        reqPromise = (async () => {
          const fullMedia = await fetchMediaDetailsClient(
            id,
            cleanType,
            existing?.tmdbId,
            existing?.imdbId,
            existing?.title
          );
          if (!fullMedia) return null;
          setCached(cacheKey, fullMedia, 1000 * 60 * 30);
          return fullMedia;
        })();
        mediaHydrateInFlight.set(cacheKey, reqPromise);
      }

      const fullMedia = await reqPromise;
      mediaHydrateInFlight.delete(cacheKey);

      if (fullMedia) {
        commitHydratedResult(fullMedia);
      } else if (existing && (requestId === undefined || requestId === activeModalRequestIdRef.current)) {
        setSelectedMedia((curr) =>
          curr && curr.id === existing.id && curr.mediaType === existing.mediaType
            ? { ...curr, hydrated: true }
            : curr
        );
      }
    } catch {
      mediaHydrateInFlight.delete(cacheKey);
      if (existing && (requestId === undefined || requestId === activeModalRequestIdRef.current)) {
        setSelectedMedia((curr) =>
          curr && curr.id === existing.id && curr.mediaType === existing.mediaType
            ? { ...curr, hydrated: true }
            : curr
        );
      }
    }
  };

  const openMediaDetail = (media: MediaItem) => {
    activeModalRequestIdRef.current += 1;
    const reqId = activeModalRequestIdRef.current;
    upsertMediaItems([media]);
    setSelectedMedia(media);
    if (!media.hydrated) {
      hydrateMedia(media.id, media.mediaType, media, reqId);
    }
  };

  const closeMediaDetail = () => {
    activeModalRequestIdRef.current += 1;
    setSelectedMedia(null);
  };

  const openActorProfile = async (
    actorIdOrName: string,
    options?: { personId?: string; photoUrl?: string; knownFor?: string }
  ) => {
    const normalizedKey = actorIdOrName.toLowerCase().replace(/[\s_]+/g, '-');
    const numericPersonId =
      options?.personId && /^\d+$/.test(options.personId) ? options.personId : undefined;
    const primaryCacheKey = numericPersonId ? `id_${numericPersonId}` : `name_${normalizedKey}`;

    const cached =
      getSessionCachedActor(primaryCacheKey) ||
      getSessionCachedActor(`name_${normalizedKey}`);

    if (cached) {
      setSelectedActor({ ...cached, isLoading: false });
      return;
    }

    const staticActor =
      ACTORS_DATA[normalizedKey] ||
      Object.values(ACTORS_DATA).find(
        (a) => a.name.toLowerCase() === actorIdOrName.toLowerCase()
      );

    // Synchronously transition immediately (<50ms) with lightweight skeleton state
    setSelectedActor({
      id: normalizedKey,
      personId: numericPersonId,
      name: staticActor?.name || actorIdOrName,
      photoUrl:
        options?.photoUrl ||
        staticActor?.photoUrl ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(actorIdOrName)}&background=18181b&color=F5C518&size=185&bold=true`,
      biography: staticActor?.biography || '',
      birthday: staticActor?.birthday || '',
      placeOfBirth: staticActor?.placeOfBirth || '',
      knownFor: options?.knownFor || staticActor?.knownFor || 'Acting',
      isLoading: true,
      roles: staticActor?.roles || [],
    });

    try {
      let fetchPromise = actorRequestInFlight.get(primaryCacheKey);
      if (!fetchPromise) {
        fetchPromise = (async () => {
          const data = await lookupPersonClient(actorIdOrName, numericPersonId);
          if (!data || !data.name) return null;

          const mergedProfile: ActorProfile = {
            id: data.personId || normalizedKey,
            personId: data.personId || numericPersonId,
            name: data.name || staticActor?.name || actorIdOrName,
            photoUrl:
              data.photoUrl ||
              options?.photoUrl ||
              staticActor?.photoUrl ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(actorIdOrName)}&background=18181b&color=F5C518&size=185&bold=true`,
            biography:
              data.biography ||
              staticActor?.biography ||
              `${actorIdOrName} is an acclaimed performer recognized across world cinema and television.`,
            placeOfBirth: data.placeOfBirth || staticActor?.placeOfBirth || 'World Cinema Archive',
            birthday: data.birthday || staticActor?.birthday || '',
            knownFor: data.knownFor || options?.knownFor || staticActor?.knownFor || 'Acting',
            primaryCraft: data.primaryCraft || staticActor?.primaryCraft,
            isLoading: false,
            roles:
              data.roles && data.roles.length > 0
                ? data.roles
                : staticActor?.roles || [],
          };

          const keysToStore = [primaryCacheKey, `name_${normalizedKey}`];
          if (mergedProfile.personId) keysToStore.push(`id_${mergedProfile.personId}`);
          setSessionCachedActor(keysToStore, mergedProfile);
          return mergedProfile;
        })();
        actorRequestInFlight.set(primaryCacheKey, fetchPromise);
      }

      const resolvedProfile = await fetchPromise;
      actorRequestInFlight.delete(primaryCacheKey);

      setSelectedActor((prev) => {
        if (!prev || prev.name.toLowerCase() !== actorIdOrName.toLowerCase()) return prev;
        if (resolvedProfile) return resolvedProfile;
        return { ...prev, isLoading: false };
      });
    } catch {
      actorRequestInFlight.delete(primaryCacheKey);
      setSelectedActor((prev) => {
        if (!prev || prev.name.toLowerCase() !== actorIdOrName.toLowerCase()) return prev;
        return { ...prev, isLoading: false };
      });
    }
  };

  const closeActorProfile = () => {
    setSelectedActor(null);
  };

  const isTargetUnreleased = (
    mediaId: string,
    preferredType?: MediaType,
    seed?: { releaseDate?: string; releaseYear?: number; status?: string; voteCount?: number }
  ): boolean => {
    const found = findMediaMatch(mediaId, preferredType);
    if (!found && !seed) return false;
    return isUnreleased({
      releaseDate: found?.releaseDate || seed?.releaseDate,
      releaseYear: found?.releaseYear || seed?.releaseYear,
      status: found?.status || seed?.status,
      voteCount: found?.voteCount ?? seed?.voteCount,
    });
  };

  const openLogModal = (
    media?: MediaItem,
    prefill?: {
      seasonNumber?: number;
      episodeNumber?: number;
      episodeTitle?: string;
      isSeasonReview?: boolean;
      editEntry?: WatchHistoryEntry;
    }
  ) => {
    if (!requireAuth()) return;
    if (media && isUnreleased(media)) return;
    if (prefill?.editEntry && isTargetUnreleased(prefill.editEntry.mediaId, prefill.editEntry.mediaType)) {
      return;
    }
    setSelectedMedia(media || null);
    setLogModalPrefill(prefill || null);
    setIsLogModalOpen(true);
  };

  const closeLogModal = () => {
    setIsLogModalOpen(false);
    setLogModalPrefill(null);
  };

  const findMediaMatch = (id: string, preferredType?: MediaType): MediaItem | undefined => {
    const typeOk = (m: MediaItem) => !preferredType || m.mediaType === preferredType;
    return (
      mediaList.find((m) => typeOk(m) && m.id === id) ||
      mediaList.find((m) => m.id === id) ||
      mediaList.find((m) => typeOk(m) && Boolean(m.imdbId) && m.imdbId === id) ||
      mediaList.find(
        (m) =>
          typeOk(m) &&
          Boolean(m.tmdbId) &&
          (String(m.tmdbId) === id || `tmdb_${m.mediaType}_${m.tmdbId}` === id)
      )
    );
  };

  const resolvePosterUrl = (
    mediaId: string,
    fallbackUrl: string,
    mediaHint?: Partial<MediaItem>
  ): string => {
    if (customPosters[mediaId]) return customPosters[mediaId];
    if (mediaHint?.imdbId && customPosters[mediaHint.imdbId]) {
      return customPosters[mediaHint.imdbId];
    }
    if (mediaHint?.tmdbId) {
      const scopedKey = `tmdb_${mediaHint.mediaType || 'movie'}_${mediaHint.tmdbId}`;
      if (customPosters[scopedKey]) return customPosters[scopedKey];
      if (customPosters[String(mediaHint.tmdbId)]) {
        return customPosters[String(mediaHint.tmdbId)];
      }
    }
    const found = findMediaMatch(mediaId, mediaHint?.mediaType);
    if (found) {
      if (customPosters[found.id]) return customPosters[found.id];
      if (found.imdbId && customPosters[found.imdbId]) return customPosters[found.imdbId];
      if (found.tmdbId) {
        const scopedKey = `tmdb_${found.mediaType}_${found.tmdbId}`;
        if (customPosters[scopedKey]) return customPosters[scopedKey];
        if (customPosters[String(found.tmdbId)]) {
          return customPosters[String(found.tmdbId)];
        }
      }
    }
    return fallbackUrl;
  };

  const getMediaById = (id: string, preferredType?: MediaType) => {
    const found = findMediaMatch(id, preferredType);
    if (!found) return undefined;
    const resolvedPoster = resolvePosterUrl(found.id, found.posterUrl, found);
    return resolvedPoster !== found.posterUrl
      ? { ...found, posterUrl: resolvedPoster }
      : found;
  };

  const getMediaAliases = (mediaId: string, preferredType?: MediaType): Set<string> => {
    const aliases = new Set<string>([mediaId]);
    const found = findMediaMatch(mediaId, preferredType);
    if (found) {
      aliases.add(found.id);
      if (found.imdbId) aliases.add(found.imdbId);
      if (found.tmdbId) {
        aliases.add(`tmdb_${found.mediaType}_${found.tmdbId}`);
        aliases.add(String(found.tmdbId));
      }
    }
    return aliases;
  };

  const fetchAndOpenMediaById = async (
    id: string,
    type: string = 'movie',
    seedMedia?: Partial<MediaItem>
  ) => {
    activeModalRequestIdRef.current += 1;
    const reqId = activeModalRequestIdRef.current;

    const cleanType: MediaType = type === 'tv' || type === 'series' ? 'tv' : 'movie';
    const existing = getMediaById(id, cleanType);
    if (existing && (!seedMedia?.imdbId || !existing.imdbId || seedMedia.imdbId === existing.imdbId)) {
      setSelectedMedia(existing);
      if (existing.hydrated) return;
      await hydrateMedia(existing.id, cleanType, existing, reqId);
      return;
    }

    const numericId =
      seedMedia?.tmdbId && Number(seedMedia.tmdbId) > 0
        ? Number(seedMedia.tmdbId)
        : /^\d+$/.test(String(id))
        ? Number(id)
        : /^tmdb_(movie|tv)_(\d+)$/.test(String(id))
        ? Number(String(id).split('_')[2])
        : 0;

    const canonicalId =
      id.startsWith('tt') || id.startsWith('tmdb_')
        ? id
        : numericId > 0
        ? `tmdb_${cleanType}_${numericId}`
        : id;

    const optimisticSeed: MediaItem = {
      id: canonicalId,
      tmdbId: numericId,
      imdbId: seedMedia?.imdbId || (String(id).startsWith('tt') ? id : undefined),
      title: seedMedia?.title || 'Loading title...',
      mediaType: cleanType,
      releaseYear: seedMedia?.releaseYear || new Date().getFullYear(),
      releaseDate: seedMedia?.releaseDate,
      runtimeMinutes: seedMedia?.runtimeMinutes || (cleanType === 'tv' ? 45 : 120),
      genres: seedMedia?.genres || [cleanType === 'tv' ? 'Series' : 'Cinema'],
      director: seedMedia?.director || '',
      overview: seedMedia?.overview || 'Loading full synopsis, cast, and metadata...',
      posterUrl:
        seedMedia?.posterUrl ||
        'https://images.tmdb.org/t/p/w342/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
      backdropUrl: seedMedia?.backdropUrl || seedMedia?.posterUrl || '',
      logoUrl: seedMedia?.logoUrl,
      rating: seedMedia?.rating || 0,
      voteCount: seedMedia?.voteCount || 0,
      imdbRating: seedMedia?.imdbRating,
      rottenTomatoes: seedMedia?.rottenTomatoes,
      trailerYoutubeId: seedMedia?.trailerYoutubeId || '',
      streamingPlatforms: seedMedia?.streamingPlatforms || [],
      cast: seedMedia?.cast || [],
      status: seedMedia?.status,
      hydrated: false,
    };

    upsertMediaItems([optimisticSeed]);
    setSelectedMedia(optimisticSeed);
    await hydrateMedia(canonicalId, cleanType, optimisticSeed, reqId);
  };

  const fetchSeasonEpisodes = async (
    media: MediaItem,
    seasonNumber: number
  ): Promise<MediaItem['episodes']> => {
    const seasonCacheKey = `season_${media.tmdbId || media.imdbId || media.id}_${seasonNumber}`;
    const applySeasonEps = (fetchedEps: NonNullable<MediaItem['episodes']>) => {
      const mergeEpisodes = (existingEps: MediaItem['episodes'] = []) => {
        const others = existingEps.filter((e) => e.season !== seasonNumber);
        return [...others, ...fetchedEps].sort((a, b) =>
          a.season !== b.season ? a.season - b.season : a.episodeNumber - b.episodeNumber
        );
      };
      setMediaList((prev) =>
        prev.map((m) =>
          m.id === media.id ? { ...m, episodes: mergeEpisodes(m.episodes) } : m
        )
      );
      setSelectedMedia((curr) =>
        curr && curr.id === media.id
          ? { ...curr, episodes: mergeEpisodes(curr.episodes) }
          : curr
      );
    };

    const cachedEps = getCached<MediaItem['episodes']>(seasonCacheKey);
    if (cachedEps && cachedEps.length > 0) {
      applySeasonEps(cachedEps);
      return cachedEps;
    }

    try {
      const fetchedEps = await fetchSeasonEpisodesClient(
        media.imdbId || media.id,
        seasonNumber,
        media.tmdbId,
        media.imdbId,
        media.title
      );
      if (!fetchedEps || fetchedEps.length === 0) return [];

      setCached(seasonCacheKey, fetchedEps, 1000 * 60 * 30);
      applySeasonEps(fetchedEps);
      return fetchedEps;
    } catch {
      return [];
    }
  };

  const searchUniversalCatalog = async (queryStr: string): Promise<MediaItem[]> => {
    const trimmed = queryStr.trim();
    if (!trimmed) return mediaList;

    const cacheKey = `search_u_${trimmed.toLowerCase()}`;
    const cached = getCached<MediaItem[]>(cacheKey);
    if (cached) {
      upsertMediaItems(cached);
      return cached;
    }

    setIsSearchingLive(true);
    try {
      const result = await searchMultiClient(trimmed);
      setIsSearchingLive(false);

      const liveItems: MediaItem[] = [...result.movies, ...result.series];
      if (liveItems.length > 0) {
        setCached(cacheKey, liveItems, 1000 * 60 * 10);
        upsertMediaItems(liveItems);
      }
      return liveItems;
    } catch {
      setIsSearchingLive(false);
      return [];
    }
  };

  const toggleWatchlist = async (mediaId: string) => {
    if (!requireAuth()) return;
    const currentlyIn = watchlist.includes(mediaId);
    const updated = currentlyIn ? watchlist.filter((id) => id !== mediaId) : [...watchlist, mediaId];
    setWatchlist(updated);

    if (firebaseUser) {
      const safeId = mediaId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const targetDoc = doc(db, 'users', firebaseUser.uid, 'watchlist', safeId);
      try {
        if (currentlyIn) {
          await deleteDoc(targetDoc);
        } else {
          const media = getMediaById(mediaId);
          await setDoc(targetDoc, {
            mediaId,
            userId: firebaseUser.uid,
            title: media?.title || mediaId,
            type: media?.mediaType === 'tv' ? 'series' : 'movie',
            poster: media?.posterUrl || '',
            year: media?.releaseYear || 2024,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/watchlist/${safeId}`);
      }
    }
  };

  const isInWatchlist = (mediaId: string) => watchlist.includes(mediaId);

  const isWatched = (mediaId: string) => {
    const aliases = getMediaAliases(mediaId);
    return watchHistory.some((entry) => aliases.has(entry.mediaId));
  };

  const isEpisodeWatched = (mediaId: string, seasonNumber: number, episodeNumber: number) => {
    const aliases = getMediaAliases(mediaId);
    return watchHistory.some(
      (entry) =>
        aliases.has(entry.mediaId) &&
        ((entry.seasonNumber === seasonNumber && entry.episodeNumber === episodeNumber) ||
          (Boolean(entry.isSeasonReview) && entry.seasonNumber === seasonNumber))
    );
  };

  const getEpisodeWatchEntry = (mediaId: string, seasonNumber: number, episodeNumber: number) => {
    const aliases = getMediaAliases(mediaId);
    return (
      watchHistory.find(
        (entry) =>
          aliases.has(entry.mediaId) &&
          entry.seasonNumber === seasonNumber &&
          entry.episodeNumber === episodeNumber
      ) ||
      watchHistory.find(
        (entry) =>
          aliases.has(entry.mediaId) &&
          Boolean(entry.isSeasonReview) &&
          entry.seasonNumber === seasonNumber
      )
    );
  };

  const getSeriesCalculatedRating = (mediaId: string) => {
    const aliases = getMediaAliases(mediaId);
    const ratedByEpisode = new Map<string, number>();

    // Keep latest rating per distinct episode (avoids double-counting rewatches)
    for (const entry of watchHistory) {
      if (!aliases.has(entry.mediaId)) continue;
      if (!entry.episodeNumber || entry.isSeasonReview) continue;
      if (!(entry.userRating > 0)) continue;
      const epKey = `s${entry.seasonNumber || 1}e${entry.episodeNumber}`;
      if (!ratedByEpisode.has(epKey)) {
        const normalized = entry.userRating > 5 ? Math.round(entry.userRating) / 2 : entry.userRating;
        ratedByEpisode.set(epKey, normalized);
      }
    }

    const values = Array.from(ratedByEpisode.values());
    if (values.length === 0) {
      return { average: null, ratedCount: 0 };
    }
    const sum = values.reduce((acc, v) => acc + v, 0);
    return {
      average: Math.round((sum / values.length) * 10) / 10,
      ratedCount: values.length,
    };
  };

  const persistSingleHistoryDoc = async (newEntry: WatchHistoryEntry) => {
    if (!firebaseUser) return;
    try {
      const historyDocRef = doc(db, 'users', firebaseUser.uid, 'history', newEntry.id);
      await setDoc(historyDocRef, {
        id: newEntry.id,
        userId: firebaseUser.uid,
        mediaId: newEntry.mediaId,
        title: newEntry.mediaTitle,
        type: newEntry.mediaType === 'tv' ? 'series' : 'movie',
        poster: newEntry.posterUrl || '',
        year: newEntry.releaseYear || 2024,
        rating: typeof newEntry.userRating === 'number' ? newEntry.userRating : 0,
        watchedAt: newEntry.watchedAt,
        undated: Boolean(newEntry.undated),
        review: newEntry.review || '',
        hasSpoilers: Boolean(newEntry.hasSpoilers),
        isRewatch: Boolean(newEntry.isRewatch),
        isSeasonReview: Boolean(newEntry.isSeasonReview),
        source: newEntry.source || 'manual',
        seasonNumber: newEntry.seasonNumber ?? null,
        episodeNumber: newEntry.episodeNumber ?? null,
        episodeTitle: newEntry.episodeTitle ?? null,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/history/${newEntry.id}`);
    }
  };

  const logEpisodeWatched = async (
    media: MediaItem,
    seasonNumber: number,
    episodeNumber: number,
    episodeTitle: string
  ) => {
    if (!requireAuth()) return;
    if (isUnreleased(media)) return;
    await logWatchEntry({
      mediaId: media.id,
      mediaTitle: media.title,
      mediaType: 'tv',
      posterUrl: media.posterUrl,
      releaseYear: media.releaseYear,
      watchedAt: new Date().toISOString().split('T')[0],
      userRating: 0,
      isRewatch: false,
      source: 'manual',
      seasonNumber,
      episodeNumber,
      episodeTitle,
    });
  };

  const unlogEpisode = async (
    media: MediaItem,
    seasonNumber: number,
    episodeNumber: number
  ) => {
    if (!requireAuth()) return;
    const aliases = getMediaAliases(media.id);
    const individualMatches = watchHistory.filter(
      (entry) =>
        aliases.has(entry.mediaId) &&
        entry.seasonNumber === seasonNumber &&
        entry.episodeNumber === episodeNumber
    );

    if (individualMatches.length > 0) {
      const idsToDelete = new Set(individualMatches.map((m) => m.id));
      setWatchHistory((prev) => prev.filter((item) => !idsToDelete.has(item.id)));
      if (firebaseUser) {
        await Promise.all(
          individualMatches.map((m) =>
            deleteDoc(doc(db, 'users', firebaseUser.uid, 'history', m.id)).catch((err) =>
              handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/history/${m.id}`)
            )
          )
        );
      }
      return;
    }

    // If episode was covered by an older isSeasonReview record, split it into remaining episodes
    const seasonEntries = watchHistory.filter(
      (entry) =>
        aliases.has(entry.mediaId) &&
        Boolean(entry.isSeasonReview) &&
        entry.seasonNumber === seasonNumber
    );

    if (seasonEntries.length > 0) {
      const baseSeasonEntry = seasonEntries[0];
      const seasonIdsToDelete = new Set(seasonEntries.map((s) => s.id));

      let seasonEps = (media.episodes || []).filter((ep) => ep.season === seasonNumber);
      if (seasonEps.length === 0) {
        const summary = media.seasons?.find((s) => s.seasonNumber === seasonNumber);
        const count = summary?.episodeCount || Math.max(episodeNumber, 1);
        seasonEps = Array.from({ length: count }, (_, idx) => ({
          id: `${media.id}_s${seasonNumber}e${idx + 1}`,
          title: `Episode ${idx + 1}`,
          season: seasonNumber,
          episodeNumber: idx + 1,
        }));
      }

      const replacementEntries: WatchHistoryEntry[] = seasonEps
        .filter((ep) => ep.episodeNumber !== episodeNumber)
        .map((ep, idx) => ({
          id: `wh_${Date.now()}_${seasonNumber}_${ep.episodeNumber}_${idx}`,
          mediaId: media.id,
          mediaTitle: media.title,
          mediaType: 'tv',
          posterUrl: media.posterUrl,
          releaseYear: media.releaseYear,
          watchedAt: baseSeasonEntry.watchedAt || new Date().toISOString().split('T')[0],
          undated: Boolean(baseSeasonEntry.undated),
          userRating: 0,
          isRewatch: false,
          source: baseSeasonEntry.source || 'manual',
          seasonNumber,
          episodeNumber: ep.episodeNumber,
          episodeTitle: ep.title,
        }));

      setWatchHistory((prev) => [
        ...replacementEntries,
        ...prev.filter((item) => !seasonIdsToDelete.has(item.id)),
      ]);

      if (firebaseUser) {
        await Promise.all([
          ...seasonEntries.map((s) =>
            deleteDoc(doc(db, 'users', firebaseUser.uid, 'history', s.id)).catch((err) =>
              handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/history/${s.id}`)
            )
          ),
          ...replacementEntries.map((entry) => persistSingleHistoryDoc(entry)),
        ]);
      }
    }
  };

  const markSeasonWatched = async (media: MediaItem, seasonNumber: number) => {
    if (!requireAuth()) return;
    if (isUnreleased(media)) return;
    let seasonEps = (media.episodes || []).filter((ep) => ep.season === seasonNumber);
    if (seasonEps.length === 0) {
      const fetched = await fetchSeasonEpisodes(media, seasonNumber);
      if (fetched && fetched.length > 0) {
        seasonEps = fetched.filter((ep) => ep.season === seasonNumber);
      }
    }
    if (seasonEps.length === 0) {
      const summary = media.seasons?.find((s) => s.seasonNumber === seasonNumber);
      const count = summary?.episodeCount || 10;
      seasonEps = Array.from({ length: count }, (_, idx) => ({
        id: `${media.id}_s${seasonNumber}e${idx + 1}`,
        title: `Episode ${idx + 1}`,
        season: seasonNumber,
        episodeNumber: idx + 1,
      }));
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const unwatchedEps = seasonEps.filter(
      (ep) => !isEpisodeWatched(media.id, seasonNumber, ep.episodeNumber)
    );
    if (unwatchedEps.length === 0) return;

    const newEntries: WatchHistoryEntry[] = unwatchedEps.map((ep, idx) => ({
      id: `wh_${Date.now()}_${seasonNumber}_${ep.episodeNumber}_${idx}`,
      mediaId: media.id,
      mediaTitle: media.title,
      mediaType: 'tv',
      posterUrl: media.posterUrl,
      releaseYear: media.releaseYear,
      watchedAt: todayStr,
      undated: false,
      userRating: 0,
      isRewatch: false,
      source: 'manual',
      seasonNumber,
      episodeNumber: ep.episodeNumber,
      episodeTitle: ep.title,
    }));

    setWatchHistory((prev) => [...newEntries, ...prev]);

    if (watchlist.includes(media.id)) {
      setWatchlist((prev) => prev.filter((id) => id !== media.id));
    }

    if (firebaseUser) {
      await Promise.all(newEntries.map((entry) => persistSingleHistoryDoc(entry)));
    }
  };

  const toggleEpisodeWatched = async (
    media: MediaItem,
    seasonNumber: number,
    episodeNumber: number,
    episodeTitle: string
  ) => {
    if (isEpisodeWatched(media.id, seasonNumber, episodeNumber)) {
      await unlogEpisode(media, seasonNumber, episodeNumber);
    } else {
      await logEpisodeWatched(media, seasonNumber, episodeNumber, episodeTitle);
    }
  };

  const submitReview = async (
    mediaId: string,
    rating: number,
    content: string,
    hasSpoilers: boolean,
    seasonNumber?: number,
    episodeNumber?: number,
    episodeTitle?: string,
    mediaHint?: { title?: string; mediaType?: MediaType; posterUrl?: string }
  ) => {
    if (!requireAuth()) return;
    if (isTargetUnreleased(mediaId)) return;
    const rawId = `rev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const matched = getMediaById(mediaId, mediaHint?.mediaType);

    const newReview: CommunityReview = {
      id: safeId,
      mediaId,
      mediaTitle: mediaHint?.title || matched?.title,
      mediaType: mediaHint?.mediaType || matched?.mediaType,
      mediaPoster: mediaHint?.posterUrl || matched?.posterUrl,
      userId: firebaseUser?.uid || currentUser.id,
      authorName: currentUser.name,
      authorHandle: currentUser.handle,
      authorAvatar: currentUser.avatarUrl,
      isPro: Boolean(currentUser.isPro),
      rating,
      content: content.trim(),
      hasSpoilers,
      seasonNumber,
      episodeNumber,
      episodeTitle,
      isPinned: Boolean(currentUser.isPro),
      createdAt: new Date().toISOString().split('T')[0],
      likes: 0,
    };

    setCommunityReviews((prev) => [newReview, ...prev]);

    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'reviews', safeId), {
          id: safeId,
          mediaId,
          mediaTitle: newReview.mediaTitle || '',
          mediaType: newReview.mediaType || 'movie',
          mediaPoster: newReview.mediaPoster || '',
          userId: firebaseUser.uid,
          authorName: currentUser.name,
          authorHandle: currentUser.handle,
          authorAvatar: currentUser.avatarUrl,
          isPro: Boolean(currentUser.isPro),
          rating,
          content: content.trim(),
          hasSpoilers,
          seasonNumber: seasonNumber ?? null,
          episodeNumber: episodeNumber ?? null,
          episodeTitle: episodeTitle ?? null,
          isPinned: Boolean(currentUser.isPro),
          createdAt: newReview.createdAt,
          likes: 0,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reviews/${safeId}`);
      }
    }
  };

  const submitEpisodeReview = async (
    media: MediaItem,
    seasonNumber: number,
    episodeNumber: number,
    episodeTitle: string,
    rating: number,
    content: string,
    hasSpoilers: boolean
  ) => {
    await submitReview(
      media.id,
      rating,
      content,
      hasSpoilers,
      seasonNumber,
      episodeNumber,
      episodeTitle,
      { title: media.title, mediaType: 'tv', posterUrl: media.posterUrl }
    );
  };

  const updateReview = async (
    reviewId: string,
    updates: { content?: string; rating?: number; hasSpoilers?: boolean }
  ) => {
    if (!requireAuth() || !firebaseUser) return;
    const existing = communityReviews.find((r) => r.id === reviewId);
    if (!existing || existing.userId !== firebaseUser.uid) return;
    const nextUpdatedAt = new Date().toISOString();
    const merged: CommunityReview = {
      ...existing,
      ...(updates.content !== undefined ? { content: updates.content.trim() } : {}),
      ...(updates.rating !== undefined ? { rating: updates.rating } : {}),
      ...(updates.hasSpoilers !== undefined ? { hasSpoilers: updates.hasSpoilers } : {}),
      updatedAt: nextUpdatedAt,
    };
    setCommunityReviews((prev) => prev.map((r) => (r.id === reviewId ? merged : r)));
    try {
      await setDoc(
        doc(db, 'reviews', reviewId),
        {
          id: merged.id,
          mediaId: merged.mediaId,
          userId: firebaseUser.uid,
          authorName: merged.authorName,
          content: merged.content,
          hasSpoilers: merged.hasSpoilers,
          rating: merged.rating,
          updatedAt: nextUpdatedAt,
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reviews/${reviewId}`);
    }
  };

  const deleteOwnReview = async (reviewId: string) => {
    if (!requireAuth() || !firebaseUser) return;
    const existing = communityReviews.find((r) => r.id === reviewId);
    if (!existing || (existing.userId !== firebaseUser.uid && !isAdmin)) return;
    setCommunityReviews((prev) => prev.filter((r) => r.id !== reviewId));
    try {
      await deleteDoc(doc(db, 'reviews', reviewId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
    }
  };

  const getReviewsForMedia = (mediaId: string) => {
    const aliases = getMediaAliases(mediaId);
    return communityReviews.filter((r) => aliases.has(r.mediaId) && !r.episodeNumber);
  };

  const getEpisodeReviews = (
    mediaId: string,
    seasonNumber: number,
    episodeNumber: number
  ) => {
    const aliases = getMediaAliases(mediaId);
    return communityReviews.filter(
      (r) =>
        aliases.has(r.mediaId) &&
        r.seasonNumber === seasonNumber &&
        r.episodeNumber === episodeNumber
    );
  };

  const likeReview = (reviewId: string) => {
    if (!requireAuth()) return;
    setCommunityReviews((prev) =>
      prev.map((r) => (r.id === reviewId ? { ...r, likes: r.likes + 1 } : r))
    );
  };

  const logWatchEntry = async (entry: Omit<WatchHistoryEntry, 'id'>) => {
    if (!requireAuth()) return;
    if (isTargetUnreleased(entry.mediaId, entry.mediaType, { releaseYear: entry.releaseYear })) {
      return;
    }
    const rawId = `wh_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const newEntry: WatchHistoryEntry = {
      ...entry,
      id: safeId,
    };

    setWatchHistory((prev) => [newEntry, ...prev]);

    if (watchlist.includes(entry.mediaId)) {
      setWatchlist((prev) => prev.filter((id) => id !== entry.mediaId));
    }

    // If user wrote a review, also add it to Community Reviews for that title
    if (entry.review && entry.review.trim().length > 0) {
      await submitReview(
        entry.mediaId,
        entry.userRating,
        entry.review,
        Boolean(entry.hasSpoilers),
        entry.seasonNumber
      );
    }

    if (firebaseUser) {
      try {
        const historyDocRef = doc(db, 'users', firebaseUser.uid, 'history', safeId);
        await setDoc(historyDocRef, {
          id: safeId,
          userId: firebaseUser.uid,
          mediaId: entry.mediaId,
          title: entry.mediaTitle,
          type: entry.mediaType === 'tv' ? 'series' : 'movie',
          poster: entry.posterUrl || '',
          year: entry.releaseYear || 2024,
          rating: typeof entry.userRating === 'number' ? entry.userRating : 0,
          watchedAt: entry.watchedAt,
          undated: Boolean(entry.undated),
          review: entry.review || '',
          hasSpoilers: Boolean(entry.hasSpoilers),
          isRewatch: Boolean(entry.isRewatch),
          isSeasonReview: Boolean(entry.isSeasonReview),
          source: entry.source || 'manual',
          seasonNumber: entry.seasonNumber ?? null,
          episodeNumber: entry.episodeNumber ?? null,
          episodeTitle: entry.episodeTitle ?? null,
        });

        const safeWatchId = entry.mediaId.replace(/[^a-zA-Z0-9_-]/g, '_');
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'watchlist', safeWatchId)).catch(() => {});
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/history/${safeId}`);
      }
    }

    await addFriendActivity(newEntry);
  };

  const updateWatchEntry = async (id: string, updates: Partial<WatchHistoryEntry>) => {
    if (!requireAuth()) return;
    const existing = watchHistory.find((item) => item.id === id);
    if (existing && isTargetUnreleased(existing.mediaId, existing.mediaType, { releaseYear: existing.releaseYear })) {
      return;
    }
    setWatchHistory((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );

    if (firebaseUser) {
      try {
        const firestoreUpdates: Record<string, any> = {};
        if (updates.watchedAt !== undefined) firestoreUpdates.watchedAt = updates.watchedAt;
        if (updates.undated !== undefined) firestoreUpdates.undated = Boolean(updates.undated);
        if (updates.userRating !== undefined) firestoreUpdates.rating = updates.userRating;
        if (updates.review !== undefined) firestoreUpdates.review = updates.review || '';
        if (updates.hasSpoilers !== undefined) firestoreUpdates.hasSpoilers = Boolean(updates.hasSpoilers);
        if (updates.isRewatch !== undefined) firestoreUpdates.isRewatch = Boolean(updates.isRewatch);
        if (updates.seasonNumber !== undefined) firestoreUpdates.seasonNumber = updates.seasonNumber ?? null;
        if (updates.episodeNumber !== undefined) firestoreUpdates.episodeNumber = updates.episodeNumber ?? null;
        if (updates.episodeTitle !== undefined) firestoreUpdates.episodeTitle = updates.episodeTitle ?? null;
        if (updates.isSeasonReview !== undefined) firestoreUpdates.isSeasonReview = Boolean(updates.isSeasonReview);

        await setDoc(
          doc(db, 'users', firebaseUser.uid, 'history', id),
          firestoreUpdates,
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/history/${id}`);
      }
    }
  };

  const deleteWatchEntry = async (id: string) => {
    if (!requireAuth()) return;
    setWatchHistory((prev) => prev.filter((item) => item.id !== id));
    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'history', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/history/${id}`);
      }
    }
  };

  // Helper to resolve cover posters for a list
  const computeListCoverPosters = (mediaIds: string[]): string[] => {
    const out: string[] = [];
    for (const id of mediaIds) {
      const m = getMediaById(id);
      if (m?.posterUrl) out.push(m.posterUrl);
      if (out.length >= 4) break;
    }
    return out;
  };

  // Custom & Public Lists CRUD
  const createCustomList = async (
    title: string,
    description: string,
    isRanked: boolean,
    isPublic: boolean = false
  ): Promise<CustomList | null> => {
    if (!requireAuth()) return null;
    const rawId = `list_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const nowIso = new Date().toISOString();
    const newList: CustomList = {
      id: safeId,
      userId: firebaseUser?.uid || currentUser.id,
      title: title.trim(),
      description: description.trim(),
      isRanked,
      isPublic: Boolean(isPublic),
      ownerName: currentUser.name,
      ownerHandle: currentUser.handle,
      ownerAvatar: currentUser.avatarUrl,
      likesCount: 0,
      coverPosters: [],
      mediaIds: [],
      createdAt: nowIso.split('T')[0],
      updatedAt: nowIso,
    };

    setCustomLists((prev) => [newList, ...prev]);

    if (firebaseUser) {
      const payload = {
        id: safeId,
        userId: firebaseUser.uid,
        title: newList.title,
        description: newList.description,
        isRanked: newList.isRanked,
        isPublic: Boolean(isPublic),
        ownerName: currentUser.name,
        ownerHandle: currentUser.handle,
        ownerAvatar: currentUser.avatarUrl,
        likesCount: 0,
        coverPosters: [],
        mediaIds: [],
        createdAt: newList.createdAt,
        updatedAt: newList.updatedAt,
      };
      try {
        await setDoc(doc(db, 'users', firebaseUser.uid, 'lists', safeId), payload);
        if (isPublic) {
          await setDoc(doc(db, 'publicLists', safeId), payload);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/lists/${safeId}`);
      }
    }

    return newList;
  };

  const deleteCustomList = async (listId: string) => {
    if (!requireAuth()) return;
    setCustomLists((prev) => prev.filter((l) => l.id !== listId));
    setPublicLists((prev) => prev.filter((l) => l.id !== listId));
    if (firebaseUser) {
      try {
        await Promise.all([
          deleteDoc(doc(db, 'users', firebaseUser.uid, 'lists', listId)),
          deleteDoc(doc(db, 'publicLists', listId)).catch(() => {}),
        ]);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/lists/${listId}`);
      }
    }
  };

  const persistListUpdate = async (updatedList: CustomList) => {
    if (!firebaseUser) return;
    const coverPosters = computeListCoverPosters(updatedList.mediaIds);
    const payload = {
      id: updatedList.id,
      userId: firebaseUser.uid,
      title: updatedList.title,
      description: updatedList.description,
      isRanked: updatedList.isRanked,
      isPublic: Boolean(updatedList.isPublic),
      ownerName: currentUser.name,
      ownerHandle: currentUser.handle,
      ownerAvatar: currentUser.avatarUrl,
      likesCount: typeof updatedList.likesCount === 'number' ? updatedList.likesCount : 0,
      coverPosters,
      mediaIds: updatedList.mediaIds,
      createdAt: updatedList.createdAt,
      updatedAt: new Date().toISOString(),
    };
    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'lists', updatedList.id), payload, { merge: true });
      if (updatedList.isPublic) {
        await setDoc(doc(db, 'publicLists', updatedList.id), payload, { merge: true });
      } else {
        await deleteDoc(doc(db, 'publicLists', updatedList.id)).catch(() => {});
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/lists/${updatedList.id}`);
    }
  };

  const toggleListVisibility = async (listId: string, isPublic: boolean) => {
    if (!requireAuth()) return;
    let target: CustomList | undefined;
    setCustomLists((prev) =>
      prev.map((l) => {
        if (l.id !== listId) return l;
        target = { ...l, isPublic, updatedAt: new Date().toISOString() };
        return target;
      })
    );
    if (target) await persistListUpdate(target);
  };

  const toggleLikePublicList = async (listId: string) => {
    if (!requireAuth() || !firebaseUser) return;
    const alreadyLiked = likedPublicListIds.has(listId);
    setLikedPublicListIds((prev) => {
      const next = new Set(prev);
      if (alreadyLiked) next.delete(listId);
      else next.add(listId);
      return next;
    });
    setPublicLists((prev) =>
      prev.map((l) =>
        l.id === listId
          ? { ...l, likesCount: Math.max(0, (l.likesCount || 0) + (alreadyLiked ? -1 : 1)) }
          : l
      )
    );
    const likeRef = doc(db, 'publicLists', listId, 'likes', firebaseUser.uid);
    try {
      if (alreadyLiked) {
        await deleteDoc(likeRef);
      } else {
        await setDoc(likeRef, { userId: firebaseUser.uid, createdAt: new Date().toISOString() });
      }
    } catch {
      // ignore optimistic sync failure gracefully
    }
  };

  const clonePublicList = async (list: CustomList): Promise<CustomList | null> => {
    if (!requireAuth() || !firebaseUser) return null;
    const rawId = `list_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const nowIso = new Date().toISOString();
    const cloned: CustomList = {
      id: safeId,
      userId: firebaseUser.uid,
      title: `${list.title} (Copy)`.slice(0, 180),
      description: list.description || `Curated originally by ${list.ownerName || 'a Pulse member'}.`,
      isRanked: list.isRanked,
      isPublic: false,
      ownerName: currentUser.name,
      ownerHandle: currentUser.handle,
      ownerAvatar: currentUser.avatarUrl,
      likesCount: 0,
      coverPosters: list.coverPosters || computeListCoverPosters(list.mediaIds),
      mediaIds: [...list.mediaIds],
      createdAt: nowIso.split('T')[0],
      updatedAt: nowIso,
    };
    setCustomLists((prev) => [cloned, ...prev]);
    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'lists', safeId), cloned);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/lists/${safeId}`);
    }
    return cloned;
  };

  const addMediaToList = async (listId: string, mediaId: string) => {
    if (!requireAuth()) return;
    let target: CustomList | undefined;
    setCustomLists((prev) =>
      prev.map((l) => {
        if (l.id !== listId) return l;
        if (l.mediaIds.includes(mediaId)) {
          target = l;
          return l;
        }
        target = { ...l, mediaIds: [...l.mediaIds, mediaId], updatedAt: new Date().toISOString() };
        return target;
      })
    );
    if (target) await persistListUpdate(target);
  };

  const removeMediaFromList = async (listId: string, mediaId: string) => {
    if (!requireAuth()) return;
    let target: CustomList | undefined;
    setCustomLists((prev) =>
      prev.map((l) => {
        if (l.id !== listId) return l;
        target = {
          ...l,
          mediaIds: l.mediaIds.filter((id) => id !== mediaId),
          updatedAt: new Date().toISOString(),
        };
        return target;
      })
    );
    if (target) await persistListUpdate(target);
  };

  const moveMediaInList = async (listId: string, mediaId: string, direction: 'up' | 'down') => {
    if (!requireAuth()) return;
    let target: CustomList | undefined;
    setCustomLists((prev) =>
      prev.map((l) => {
        if (l.id !== listId) return l;
        const idx = l.mediaIds.indexOf(mediaId);
        if (idx === -1) return l;
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= l.mediaIds.length) return l;
        const nextIds = [...l.mediaIds];
        [nextIds[idx], nextIds[swapIdx]] = [nextIds[swapIdx], nextIds[idx]];
        target = { ...l, mediaIds: nextIds, updatedAt: new Date().toISOString() };
        return target;
      })
    );
    if (target) await persistListUpdate(target);
  };

  const addFriendActivity = async (entry: WatchHistoryEntry) => {
    const actRawId = `act_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const actSafeId = actRawId.replace(/[^a-zA-Z0-9_-]/g, '_');

    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'activities', actSafeId), {
          id: actSafeId,
          userId: firebaseUser.uid,
          userDisplayName: currentUser.name,
          userHandle: currentUser.handle,
          userPhoto: currentUser.avatarUrl,
          mediaId: entry.mediaId,
          mediaTitle: entry.mediaTitle,
          mediaType: entry.mediaType === 'tv' ? 'series' : 'movie',
          releaseYear: entry.releaseYear || 2024,
          mediaPoster: entry.posterUrl,
          action: 'watched',
          rating: entry.userRating,
          review: entry.review || '',
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `activities/${actSafeId}`);
      }
    }
  };

  const searchCommunityMembers = async (queryStr: string): Promise<PublicMemberSummary[]> => {
    if (!firebaseUser) return [];
    const term = queryStr.trim().replace(/^@/, '').toLowerCase();
    // Privacy lockdown: never expose or query members when query is < 2 characters
    if (term.length < 2) {
      setCommunityMembers([]);
      return [];
    }
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(50)));
      const matches: PublicMemberSummary[] = [];
      snap.forEach((d) => {
        if (d.id === firebaseUser.uid) return;
        const data = d.data();
        const displayName = String(data.displayName || 'Film Explorer');
        const handle = String(data.handle || '@member');
        const displayLower = String(data.displayNameLower || displayName).toLowerCase();
        const handleLower = String(data.handleLower || handle.replace(/^@/, '')).toLowerCase();
        if (
          displayLower.includes(term) ||
          handleLower.includes(term) ||
          displayName.toLowerCase().includes(term) ||
          handle.toLowerCase().includes(term)
        ) {
          matches.push({
            uid: data.uid || d.id,
            displayName,
            handle,
            photoURL:
              data.photoURL ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                displayName
              )}&background=18181b&color=F5C518`,
            bio: data.bio || '',
            favoriteIds: Array.isArray(data.favoriteIds) ? data.favoriteIds : [],
            topFour: Array.isArray(data.topFour) ? data.topFour : [],
          });
        }
      });
      setCommunityMembers(matches);
      return matches;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
      return [];
    }
  };

  const openUserProfile = (uid: string, seedSummary?: PublicMemberSummary) => {
    setSelectedMemberUid(uid);
    setSelectedMemberSeed(seedSummary || null);
  };

  const closeUserProfile = () => {
    setSelectedMemberUid(null);
    setSelectedMemberSeed(null);
  };

  const openWatchPartyWithFriend = (friendUid: string) => {
    if (!friendUid) return;
    setWatchPartyPreselectedUids([friendUid]);
    closeUserProfile();
    setCurrentView('discover');
  };

  const clearWatchPartyPreselection = () => {
    setWatchPartyPreselectedUids([]);
  };

  const fetchUserFullProfile = async (uid: string): Promise<MemberFullProfile | null> => {
    if (!uid) return null;
    try {
      const [
        userSnap,
        profileMainSnap,
        historySnap,
        watchlistSnap,
        likesSnap,
        followingSnap,
        pubListsSnap,
        reviewsSnap,
      ] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDoc(doc(db, 'users', uid, 'profile', 'main')).catch(() => null),
        getDocs(query(collection(db, 'users', uid, 'history'), limit(250))).catch(() => null),
        getDocs(query(collection(db, 'users', uid, 'watchlist'), limit(150))).catch(() => null),
        getDocs(query(collection(db, 'users', uid, 'likes'), limit(200))).catch(() => null),
        getCountFromServer(collection(db, 'users', uid, 'following')).catch(() => null),
        getDocs(
          query(
            collection(db, 'publicLists'),
            where('isPublic', '==', true),
            where('userId', '==', uid),
            limit(20)
          )
        ).catch(() => null),
        getDocs(query(collection(db, 'reviews'), where('userId', '==', uid), limit(30))).catch(
          () => null
        ),
      ]);

      const uData = userSnap.exists() ? userSnap.data() : {};
      const mData = profileMainSnap?.exists() ? profileMainSnap.data() : {};

      const displayName = String(uData.displayName || 'Pulse Member');
      const handle = String(uData.handle || '@member');
      const photoURL =
        uData.photoURL ||
        `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=18181b&color=F5C518`;

      const rawTopFour: TopFourItem[] =
        Array.isArray(mData?.topFour) && mData.topFour.length > 0
          ? mData.topFour
          : Array.isArray(uData.topFour)
          ? uData.topFour
          : [];

      const favIds: string[] =
        Array.isArray(mData?.favoriteIds) && mData.favoriteIds.length > 0
          ? mData.favoriteIds
          : Array.isArray(uData.favoriteIds) && uData.favoriteIds.length > 0
          ? uData.favoriteIds
          : rawTopFour.map((t) => t.id);

      const resolvedTopFour: TopFourItem[] =
        rawTopFour.length > 0
          ? rawTopFour
          : favIds.slice(0, 4).map((fid) => {
              const found = getMediaById(fid);
              return {
                id: fid,
                imdbId: found?.imdbId,
                tmdbId: found?.tmdbId,
                title: found?.title || fid,
                mediaType: found?.mediaType || 'movie',
                posterUrl: found?.posterUrl || '',
                releaseYear: found?.releaseYear || 2024,
              };
            });

      const allHistory: WatchHistoryEntry[] = [];
      historySnap?.forEach((d) => {
        const data = d.data();
        const cleanType = data.type === 'series' || data.type === 'tv' ? 'tv' : 'movie';
        allHistory.push({
          id: d.id,
          mediaId: data.mediaId,
          mediaTitle: data.title,
          mediaType: cleanType,
          posterUrl: data.poster || '',
          releaseYear: data.year || 2024,
          watchedAt: data.watchedAt || '',
          undated: Boolean(data.undated),
          userRating: typeof data.rating === 'number' ? data.rating : 0,
          review: data.review || '',
          hasSpoilers: Boolean(data.hasSpoilers),
          isRewatch: Boolean(data.isRewatch),
          isSeasonReview: Boolean(data.isSeasonReview),
          source: data.source || 'manual',
          seasonNumber: data.seasonNumber ?? undefined,
          episodeNumber: data.episodeNumber ?? undefined,
          episodeTitle: data.episodeTitle ?? undefined,
        });
      });
      allHistory.sort((a, b) => (b.watchedAt || '').localeCompare(a.watchedAt || ''));

      const watchlistIds: string[] = [];
      const watchlistItems: TopFourItem[] = [];
      watchlistSnap?.forEach((d) => {
        const data = d.data();
        const mId = String(data.mediaId || d.id || '');
        if (!mId) return;
        watchlistIds.push(mId);
        const found = getMediaById(mId);
        const cleanType: MediaType =
          data.type === 'series' || data.type === 'tv'
            ? 'tv'
            : found?.mediaType || 'movie';
        watchlistItems.push({
          id: mId,
          ...(found?.imdbId ? { imdbId: found.imdbId } : {}),
          ...(found?.tmdbId ? { tmdbId: found.tmdbId } : {}),
          title: String(data.title || found?.title || mId),
          mediaType: cleanType,
          posterUrl: String(data.poster || found?.posterUrl || ''),
          releaseYear: Number(data.year) || found?.releaseYear || 2024,
        });
      });

      const memberPublicLists: CustomList[] = [];
      pubListsSnap?.forEach((d) => {
        const data = d.data();
        memberPublicLists.push({
          id: d.id,
          userId: data.userId,
          title: data.title || 'Untitled List',
          description: data.description || '',
          isRanked: Boolean(data.isRanked),
          isPublic: true,
          ownerName: data.ownerName || displayName,
          ownerHandle: data.ownerHandle || handle,
          ownerAvatar: data.ownerAvatar || photoURL,
          likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
          coverPosters: Array.isArray(data.coverPosters) ? data.coverPosters : [],
          mediaIds: Array.isArray(data.mediaIds) ? data.mediaIds : [],
          createdAt: data.createdAt || '',
          updatedAt: data.updatedAt || '',
        });
      });

      const memberReviews: CommunityReview[] = [];
      reviewsSnap?.forEach((d) => {
        const data = d.data();
        memberReviews.push({
          id: d.id,
          mediaId: data.mediaId,
          mediaTitle: data.mediaTitle || undefined,
          mediaType: data.mediaType === 'tv' ? 'tv' : 'movie',
          mediaPoster: data.mediaPoster || undefined,
          userId: data.userId,
          authorName: data.authorName || displayName,
          authorHandle: data.authorHandle || handle,
          authorAvatar: data.authorAvatar || photoURL,
          isPro: Boolean(data.isPro),
          rating: typeof data.rating === 'number' ? data.rating : 0,
          content: data.content || '',
          hasSpoilers: Boolean(data.hasSpoilers),
          seasonNumber: data.seasonNumber ?? undefined,
          episodeNumber: data.episodeNumber ?? undefined,
          episodeTitle: data.episodeTitle ?? undefined,
          createdAt: data.createdAt || '',
          likes: typeof data.likes === 'number' ? data.likes : 0,
        });
      });
      memberReviews.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

      let likesCount = 0;
      let viewerLiked = false;
      likesSnap?.forEach((d) => {
        likesCount += 1;
        if (firebaseUser && d.id === firebaseUser.uid) viewerLiked = true;
      });

      const cleanedBio = String(uData.bio || 'Pulse member').replace(/on CinePulse/gi, 'on Pulse');
      const isMemberPro =
        Boolean(mData?.isPro) ||
        mData?.tier === 'plus' ||
        uData.subscription?.status === 'active';

      return {
        uid,
        displayName,
        handle,
        photoURL,
        bannerUrl: uData.bannerUrl || undefined,
        bio: cleanedBio,
        isPro: isMemberPro,
        favoriteIds: favIds,
        topFour: resolvedTopFour,
        recentHistory: allHistory.slice(0, 12),
        allHistory,
        watchlistIds,
        watchlistItems,
        publicLists: memberPublicLists,
        reviews: memberReviews,
        followingCount: followingSnap?.data().count || 0,
        followersCount: likesCount,
        likesCount,
        viewerLiked,
        stats: computeUserStats(allHistory, mediaList),
      };
    } catch {
      return null;
    }
  };

  const toggleProfileLike = async (
    targetUid: string
  ): Promise<{ liked: boolean; likesCount: number }> => {
    if (!firebaseUser) {
      setAuthModalOpen(true);
      return { liked: false, likesCount: 0 };
    }
    const likeRef = doc(db, 'users', targetUid, 'likes', firebaseUser.uid);
    const existing = await getDoc(likeRef);
    let liked = false;
    if (existing.exists()) {
      await deleteDoc(likeRef);
      liked = false;
    } else {
      await setDoc(likeRef, {
        userId: firebaseUser.uid,
        createdAt: new Date().toISOString(),
      });
      liked = true;
    }
    const snap = await getDocs(collection(db, 'users', targetUid, 'likes'));
    return { liked, likesCount: snap.size };
  };

  const fetchFriendWatchData = async (friendUids: string[]) => {
    const out: Record<
      string,
      {
        watchedIds: Set<string>;
        watchlistItems: {
          mediaId: string;
          title: string;
          mediaType: MediaType;
          posterUrl: string;
          releaseYear: number;
        }[];
      }
    > = {};

    await Promise.all(
      friendUids.map(async (fUid) => {
        const watchedIds = new Set<string>();
        const watchlistItems: {
          mediaId: string;
          title: string;
          mediaType: MediaType;
          posterUrl: string;
          releaseYear: number;
        }[] = [];
        try {
          const [hSnap, wSnap] = await Promise.all([
            getDocs(query(collection(db, 'users', fUid, 'history'), limit(250))),
            getDocs(query(collection(db, 'users', fUid, 'watchlist'), limit(150))),
          ]);
          hSnap.forEach((d) => {
            const mId = d.data()?.mediaId;
            if (mId) watchedIds.add(String(mId));
          });
          wSnap.forEach((d) => {
            const data = d.data();
            const mId = String(data.mediaId || d.id);
            watchlistItems.push({
              mediaId: mId,
              title: String(data.title || mId),
              mediaType: data.type === 'series' || data.type === 'tv' ? 'tv' : 'movie',
              posterUrl: String(data.poster || ''),
              releaseYear: Number(data.year) || 2024,
            });
          });
        } catch {
          // ignore individual read failures
        }
        out[fUid] = { watchedIds, watchlistItems };
      })
    );

    return out;
  };

  const getFriendshipWithUser = (otherUid: string): Friendship | undefined => {
    return friendships.find((f) => f.users.includes(otherUid));
  };

  const sendFriendRequest = async (target: PublicMemberSummary) => {
    if (!firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    if (!target.uid || target.uid === firebaseUser.uid) return;

    const sortedUids = [firebaseUser.uid, target.uid].sort();
    const pairId = sortedUids.join('__').replace(/[^a-zA-Z0-9_-]/g, '_');
    const existing = friendships.find((f) => f.id === pairId || f.users.includes(target.uid));
    const nowIso = new Date().toISOString();

    try {
      if (existing && existing.status === 'declined' && existing.requesterId === firebaseUser.uid) {
        await setDoc(
          doc(db, 'friendships', existing.id),
          { status: 'pending', updatedAt: nowIso },
          { merge: true }
        );
      } else if (!existing) {
        await setDoc(doc(db, 'friendships', pairId), {
          id: pairId,
          users: sortedUids,
          requesterId: firebaseUser.uid,
          recipientId: target.uid,
          requesterName: currentUser.name,
          requesterHandle: currentUser.handle,
          requesterAvatar: currentUser.avatarUrl,
          recipientName: target.displayName,
          recipientHandle: target.handle,
          recipientAvatar: target.photoURL,
          status: 'pending',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `friendships/${pairId}`);
    }
  };

  const respondToFriendRequest = async (
    friendshipId: string,
    status: 'accepted' | 'declined'
  ) => {
    if (!firebaseUser) return;
    try {
      await setDoc(
        doc(db, 'friendships', friendshipId),
        { status, updatedAt: new Date().toISOString() },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friendships/${friendshipId}`);
    }
  };

  const removeFriend = async (friendshipId: string) => {
    if (!firebaseUser) return;
    try {
      await deleteDoc(doc(db, 'friendships', friendshipId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `friendships/${friendshipId}`);
    }
  };

  const likeActivity = (id: string) => {
    setFriendActivities((prev) =>
      prev.map((act) => (act.id === id ? { ...act, likes: act.likes + 1 } : act))
    );
  };

  const importHistorySource = async (
    source: 'stremio' | 'trakt' | 'letterboxd' | 'netflix',
    customEntries?: WatchHistoryEntry[]
  ) => {
    const entriesToAdd =
      customEntries ||
      (SAMPLE_IMPORTS[source as keyof typeof SAMPLE_IMPORTS] || []).map((sample) => ({
        ...sample,
        id: `import_${source}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      }));

    if (entriesToAdd.length === 0) return 0;

    setWatchHistory((prev) => {
      const existingKeys = new Set(prev.map((e) => `${e.mediaId}_${e.watchedAt}`));
      const filtered = entriesToAdd.filter((e) => !existingKeys.has(`${e.mediaId}_${e.watchedAt}`));
      return [...filtered, ...prev];
    });

    if (firebaseUser) {
      for (const item of entriesToAdd.slice(0, 10)) {
        const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '_');
        try {
          await setDoc(doc(db, 'users', firebaseUser.uid, 'history', safeId), {
            id: safeId,
            userId: firebaseUser.uid,
            mediaId: item.mediaId.replace(/[^a-zA-Z0-9_-]/g, '_'),
            title: item.mediaTitle,
            type: item.mediaType === 'tv' ? 'series' : 'movie',
            poster: item.posterUrl || '',
            year: item.releaseYear || 2024,
            rating: item.userRating || 8,
            watchedAt: item.watchedAt,
            review: item.review || '',
            source,
          });
        } catch {
          // Continue gracefully
        }
      }
    }

    return entriesToAdd.length;
  };

  const switchUser = (userId: string) => {
    const target = availableUsers.find((u) => u.id === userId);
    if (target) {
      setRawUser(target);
    }
  };

  const updateProfile = async (updated: Partial<UserProfile>) => {
    setRawUser((prev) => ({ ...prev, ...updated }));
    if (firebaseUser) {
      const nextName = updated.name || currentUser.name;
      const nextHandle = updated.handle || currentUser.handle;
      try {
        await setDoc(
          doc(db, 'users', firebaseUser.uid),
          {
            displayName: nextName,
            displayNameLower: nextName.toLowerCase(),
            handle: nextHandle,
            handleLower: nextHandle.replace(/^@/, '').toLowerCase(),
            bio: updated.bio !== undefined ? updated.bio : currentUser.bio,
            photoURL: updated.avatarUrl || currentUser.avatarUrl,
            bannerUrl: updated.bannerUrl || currentUser.bannerUrl,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
  };

  const updateThemeGradient = async (gradient: UserProfile['themeGradient']) => {
    setRawUser((prev) => ({ ...prev, themeGradient: gradient }));
    if (firebaseUser) {
      try {
        await setDoc(
          doc(db, 'users', firebaseUser.uid),
          {
            themeGradient: serializeThemeGradient(gradient),
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
  };

  const startPulsePlusCheckout = async (
    plan: 'monthly' | 'yearly'
  ): Promise<{ configured: boolean; url?: string; provider?: string; message?: string; error?: string }> => {
    if (!requireAuth() || !firebaseUser) {
      return { configured: false, error: 'Please sign in first to upgrade.' };
    }
    try {
      const res = await fetch('/api/create-checkout-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan,
          userId: firebaseUser.uid,
          email: firebaseUser.email || '',
        }),
      });
      const data = await res.json();
      return data;
    } catch {
      return {
        configured: false,
        message: 'Checkout not configured yet',
      };
    }
  };

  // Strict server-gated: free instant-unlock removed for non-admin accounts
  const activatePulsePlus = async () => {
    if (!requireAuth() || !firebaseUser) return;
    if (firebaseUser.email !== 'rogerstold@gmail.com') {
      return;
    }
    setRawUser((prev) => ({
      ...prev,
      isPro: true,
      tier: 'plus',
      streakShields: 3,
      subscription: { status: 'active', plan: 'yearly', provider: 'admin' },
    }));
  };

  const toTopFourItem = (media: MediaItem): TopFourItem => ({
    id: media.id,
    ...(media.imdbId ? { imdbId: media.imdbId } : {}),
    ...(media.tmdbId ? { tmdbId: media.tmdbId } : {}),
    title: media.title,
    mediaType: media.mediaType,
    posterUrl: media.posterUrl || '',
    releaseYear: media.releaseYear || 2024,
  });

  const buildTopFourPayload = (ids: string[], extraMedia: MediaItem[] = []): TopFourItem[] => {
    return ids.slice(0, 4).map((id) => {
      const media = extraMedia.find((m) => m.id === id) || getMediaById(id);
      const existingTf = rawUser.topFour?.find((t) => t.id === id);
      return {
        id,
        ...(media?.imdbId || existingTf?.imdbId ? { imdbId: media?.imdbId || existingTf?.imdbId } : {}),
        ...(media?.tmdbId || existingTf?.tmdbId ? { tmdbId: media?.tmdbId || existingTf?.tmdbId } : {}),
        title: media?.title || existingTf?.title || id,
        mediaType: media?.mediaType || existingTf?.mediaType || 'movie',
        posterUrl: media?.posterUrl || existingTf?.posterUrl || '',
        releaseYear: media?.releaseYear || existingTf?.releaseYear || 2024,
      };
    });
  };

  const persistFavoriteFourDual = async (cleanIds: string[], topFour: TopFourItem[]) => {
    if (!firebaseUser) return;
    const nowIso = new Date().toISOString();
    const sanitizedTopFour = topFour.map((item) => ({
      id: item.id,
      ...(item.imdbId ? { imdbId: item.imdbId } : {}),
      ...(typeof item.tmdbId === 'number' && item.tmdbId > 0 ? { tmdbId: item.tmdbId } : {}),
      title: item.title,
      mediaType: item.mediaType,
      posterUrl: item.posterUrl || '',
      releaseYear: item.releaseYear || 2024,
    }));
    try {
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'users', firebaseUser.uid),
        { favoriteIds: cleanIds, topFour: sanitizedTopFour, updatedAt: nowIso },
        { merge: true }
      );
      batch.set(
        doc(db, 'users', firebaseUser.uid, 'profile', 'main'),
        { uid: firebaseUser.uid, favoriteIds: cleanIds, topFour: sanitizedTopFour, updatedAt: nowIso },
        { merge: true }
      );
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    }
  };

  const saveFavoriteFour = async (favoriteIds: string[]) => {
    if (!requireAuth()) return;
    const cleanIds = Array.from(new Set(favoriteIds)).slice(0, 4);
    const topFour = buildTopFourPayload(cleanIds);
    setRawUser((prev) => ({ ...prev, favoriteFourIds: cleanIds, topFour }));
    await persistFavoriteFourDual(cleanIds, topFour);
  };

  const saveTopFourSlots = async (items: MediaItem[]) => {
    if (!requireAuth()) return;
    const deduped: MediaItem[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      deduped.push(item);
      if (deduped.length >= 4) break;
    }
    upsertMediaItems(deduped);
    const cleanIds = deduped.map((m) => m.id);
    const topFour = deduped.map(toTopFourItem);
    setRawUser((prev) => ({ ...prev, favoriteFourIds: cleanIds, topFour }));
    await persistFavoriteFourDual(cleanIds, topFour);
  };

  const updateTopFourSlot = async (slotIndex: number, media: MediaItem | null) => {
    if (!requireAuth()) return;
    const currentTopFour: TopFourItem[] =
      rawUser.topFour && rawUser.topFour.length > 0
        ? [...rawUser.topFour]
        : buildTopFourPayload(rawUser.favoriteFourIds || []);

    if (media === null) {
      const nextTopFour = currentTopFour.filter((_, idx) => idx !== slotIndex).slice(0, 4);
      const nextIds = nextTopFour.map((t) => t.id);
      setRawUser((prev) => ({ ...prev, favoriteFourIds: nextIds, topFour: nextTopFour }));
      await persistFavoriteFourDual(nextIds, nextTopFour);
      return;
    }

    upsertMediaItems([media]);
    const nextEntry = toTopFourItem(media);
    // Remove duplicate if same media is already in another slot, keeping slot ordering intact
    const nextList = [...currentTopFour];
    const existingDuplicateIdx = nextList.findIndex(
      (item, idx) => idx !== slotIndex && item.id === media.id
    );
    if (slotIndex >= 0 && slotIndex < nextList.length) {
      nextList[slotIndex] = nextEntry;
    } else {
      nextList.push(nextEntry);
    }
    const finalTopFour = (
      existingDuplicateIdx !== -1
        ? nextList.filter((_, idx) => idx !== existingDuplicateIdx)
        : nextList
    ).slice(0, 4);
    const finalIds = finalTopFour.map((t) => t.id);

    setRawUser((prev) => ({ ...prev, favoriteFourIds: finalIds, topFour: finalTopFour }));
    await persistFavoriteFourDual(finalIds, finalTopFour);
  };

  const toggleFavoriteFour = async (mediaId: string) => {
    if (!requireAuth()) return;
    const current = rawUser.favoriteFourIds || [];
    let nextFavorites: string[];
    if (current.includes(mediaId)) {
      nextFavorites = current.filter((id) => id !== mediaId);
    } else if (current.length >= 4) {
      nextFavorites = [...current.slice(1), mediaId];
    } else {
      nextFavorites = [...current, mediaId];
    }

    const topFour = buildTopFourPayload(nextFavorites);
    setRawUser((prev) => ({ ...prev, favoriteFourIds: nextFavorites, topFour }));
    await persistFavoriteFourDual(nextFavorites, topFour);
  };

  const setCustomPoster = async (
    mediaId: string,
    posterUrl: string | null,
    mediaHint?: Partial<MediaItem>
  ) => {
    const aliases = Array.from(getMediaAliases(mediaId));
    if (mediaHint?.imdbId && !aliases.includes(mediaHint.imdbId)) aliases.push(mediaHint.imdbId);
    if (mediaHint?.tmdbId && !aliases.includes(String(mediaHint.tmdbId))) {
      aliases.push(String(mediaHint.tmdbId));
    }

    let nextMap: Record<string, string> = { ...customPosters };
    // Remove any existing alias keys first so there are no stale overrides
    for (const k of aliases) {
      delete nextMap[k];
    }

    if (posterUrl && posterUrl.trim()) {
      nextMap[mediaId] = posterUrl.trim();
      // Keep bounded <= 200 entries matching firestore.rules
      const entries = Object.entries(nextMap);
      if (entries.length > 200) {
        nextMap = Object.fromEntries(entries.slice(entries.length - 200));
      }
    }

    setCustomPosters(nextMap);
    try {
      localStorage.setItem('cinepulse_custom_posters', JSON.stringify(nextMap));
    } catch {
      // ignore quota errors
    }

    if (firebaseUser) {
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          customPosters: nextMap,
          updatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
  };

  const upsertContinueWatching = async (item: ContinueWatchingItem) => {
    const safeKey = item.id.replace(/[^a-zA-Z0-9_.\-:]/g, '_').slice(0, 128);
    const normalized: ContinueWatchingItem = {
      ...item,
      id: safeKey,
      userId: firebaseUser?.uid || item.userId || currentUser.id,
      updatedAt: item.updatedAt || new Date().toISOString(),
    };

    setContinueWatching((prev) => {
      const filtered = prev.filter((c) => c.id !== safeKey);
      return [normalized, ...filtered];
    });

    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'users', firebaseUser.uid, 'continueWatching', safeKey), {
          id: safeKey,
          userId: firebaseUser.uid,
          mediaId: normalized.mediaId.slice(0, 128),
          imdbId: normalized.imdbId ? normalized.imdbId.slice(0, 40) : null,
          tmdbId: typeof normalized.tmdbId === 'number' ? normalized.tmdbId : null,
          title: normalized.title.slice(0, 300),
          mediaType: normalized.mediaType,
          posterUrl: (normalized.posterUrl || '').slice(0, 1000),
          backdropUrl: (normalized.backdropUrl || '').slice(0, 1000),
          releaseYear: normalized.releaseYear || 2024,
          seasonNumber: normalized.seasonNumber ?? null,
          episodeNumber: normalized.episodeNumber ?? null,
          episodeTitle: normalized.episodeTitle ? normalized.episodeTitle.slice(0, 300) : null,
          progressPercent: Math.max(0, Math.min(100, Math.round(normalized.progressPercent))),
          elapsedMinutes: Math.max(0, Math.min(2000, Math.round(normalized.elapsedMinutes))),
          totalMinutes: Math.max(0, Math.min(2000, Math.round(normalized.totalMinutes))),
          remainingMinutes: Math.max(0, Math.min(2000, Math.round(normalized.remainingMinutes))),
          source: (normalized.source || 'stremio').slice(0, 40),
          updatedAt: normalized.updatedAt.slice(0, 100),
        });
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `users/${firebaseUser.uid}/continueWatching/${safeKey}`
        );
      }
    }
  };

  const dismissContinueWatching = async (mediaKey: string) => {
    setContinueWatching((prev) => prev.filter((c) => c.id !== mediaKey));
    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'continueWatching', mediaKey));
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `users/${firebaseUser.uid}/continueWatching/${mediaKey}`
        );
      }
    }
  };

  const markContinueWatchingWatched = async (item: ContinueWatchingItem) => {
    const todayStr = new Date().toISOString().split('T')[0];
    const resolvedMedia = getMediaById(item.imdbId || item.mediaId, item.mediaType);
    const canonicalMediaId = resolvedMedia?.id || item.mediaId;

    await logWatchEntry({
      mediaId: canonicalMediaId,
      mediaTitle: item.title,
      mediaType: item.mediaType,
      posterUrl: item.posterUrl || resolvedMedia?.posterUrl || '',
      releaseYear: item.releaseYear || resolvedMedia?.releaseYear || 2024,
      watchedAt: todayStr,
      userRating: 0,
      isRewatch: false,
      source: item.source || 'stremio',
      seasonNumber: item.mediaType === 'tv' ? item.seasonNumber : undefined,
      episodeNumber: item.mediaType === 'tv' ? item.episodeNumber : undefined,
      episodeTitle: item.mediaType === 'tv' ? item.episodeTitle : undefined,
    });

    await dismissContinueWatching(item.id);

    // For TV series, automatically queue the next episode if available
    if (item.mediaType === 'tv' && item.seasonNumber && item.episodeNumber) {
      try {
        const sNum = item.seasonNumber;
        const nextEpNum = item.episodeNumber + 1;
        const eps = await fetchSeasonEpisodesClient(
          canonicalMediaId,
          sNum,
          item.tmdbId || resolvedMedia?.tmdbId,
          item.imdbId || resolvedMedia?.imdbId,
          item.title
        );
        const nextInSeason = eps.find((e) => e.episodeNumber === nextEpNum);
        let nextEp = nextInSeason;
        let nextSeason = sNum;

        if (!nextEp) {
          const nextSeasonEps = await fetchSeasonEpisodesClient(
            canonicalMediaId,
            sNum + 1,
            item.tmdbId || resolvedMedia?.tmdbId,
            item.imdbId || resolvedMedia?.imdbId,
            item.title
          );
          if (nextSeasonEps.length > 0) {
            nextSeason = sNum + 1;
            nextEp = nextSeasonEps[0];
          }
        }

        if (nextEp) {
          const totalMin = nextEp.runtimeMinutes || item.totalMinutes || 45;
          const nextKey = `${(item.imdbId || canonicalMediaId).replace(/[^a-zA-Z0-9_-]/g, '_')}_s${nextSeason}e${nextEp.episodeNumber}`;
          await upsertContinueWatching({
            id: nextKey,
            mediaId: canonicalMediaId,
            imdbId: item.imdbId || resolvedMedia?.imdbId,
            tmdbId: item.tmdbId || resolvedMedia?.tmdbId,
            title: item.title,
            mediaType: 'tv',
            posterUrl: item.posterUrl || resolvedMedia?.posterUrl || '',
            backdropUrl: nextEp.thumbnail || item.backdropUrl || resolvedMedia?.backdropUrl || '',
            releaseYear: item.releaseYear || resolvedMedia?.releaseYear || 2024,
            seasonNumber: nextSeason,
            episodeNumber: nextEp.episodeNumber,
            episodeTitle: nextEp.title,
            progressPercent: 0,
            elapsedMinutes: 0,
            totalMinutes: totalMin,
            remainingMinutes: totalMin,
            source: 'stremio',
            updatedAt: new Date().toISOString(),
          });
        }
      } catch {
        // Ignore next episode auto-queue error gracefully
      }
    }
  };

  const syncStremioAccountProgress = async (options: {
    email?: string;
    password?: string;
    authKey?: string;
  }) => {
    let activeAuthKey = (options.authKey || '').trim();

    if (!activeAuthKey && options.email && options.password) {
      const loginPayload = {
        authKey: null,
        email: options.email.trim(),
        password: options.password,
      };
      let loginData: any = null;
      try {
        const res = await fetch('https://api.strem.io/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(loginPayload),
        });
        if (res.ok) loginData = await res.json();
      } catch {
        // fallback via same-origin proxy
      }
      if (!loginData) {
        const proxyRes = await fetch('/api/stremio/sync-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'login', email: loginPayload.email, password: loginPayload.password }),
        });
        if (proxyRes.ok) loginData = await proxyRes.json();
      }
      if (loginData?.error) {
        throw new Error(loginData.error.message || 'Stremio login failed');
      }
      activeAuthKey = loginData?.result?.authKey || '';
    }

    if (!activeAuthKey) {
      throw new Error('Provide your Stremio AuthKey or Stremio email & password.');
    }

    let datastoreData: any = null;
    try {
      const res = await fetch('https://api.strem.io/api/datastoreGet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ authKey: activeAuthKey, collection: 'libraryItem', all: true }),
      });
      if (res.ok) datastoreData = await res.json();
    } catch {
      // fallback via same-origin proxy
    }

    if (!datastoreData) {
      const proxyRes = await fetch('/api/stremio/sync-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'datastoreGet', authKey: activeAuthKey }),
      });
      if (proxyRes.ok) datastoreData = await proxyRes.json();
    }

    if (datastoreData?.error) {
      throw new Error(datastoreData.error.message || 'Failed to read Stremio library');
    }

    const libraryItems: any[] = Array.isArray(datastoreData?.result) ? datastoreData.result : [];
    const activeItems = libraryItems
      .filter((it) => !it?.removed && typeof it?._id === 'string' && it._id.startsWith('tt'))
      .sort((a, b) =>
        String(b?.state?.lastWatched || '').localeCompare(String(a?.state?.lastWatched || ''))
      )
      .slice(0, 30);

    let syncedContinue = 0;
    let autoCompleted = 0;
    let historyImported = 0;
    const nowMs = Date.now();
    const twelveHoursMs = 12 * 60 * 60 * 1000;

    for (const item of activeItems) {
      const state = item.state || {};
      const stremioType: MediaType = item.type === 'series' || item.type === 'tv' ? 'tv' : 'movie';
      const videoId = String(state.video_id || item._id);
      const vidParts = videoId.split(':');
      const imdbId = vidParts[0]?.startsWith('tt') ? vidParts[0] : item._id;
      const seasonNumber =
        stremioType === 'tv' && vidParts[1] && /^\d+$/.test(vidParts[1])
          ? parseInt(vidParts[1], 10)
          : undefined;
      const episodeNumber =
        stremioType === 'tv' && vidParts[2] && /^\d+$/.test(vidParts[2])
          ? parseInt(vidParts[2], 10)
          : undefined;

      const durationMs = Number(state.duration) || 0;
      const timeOffsetMs = Number(state.timeOffset) || 0;
      const timesWatched = Number(state.timesWatched) || 0;

      // Resolve cached/TMDB metadata for clean posters, backdrops & runtimes
      let details = getMediaById(imdbId, stremioType);
      if (!details) {
        const fetched = await fetchMediaDetailsClient(imdbId, stremioType, undefined, imdbId, item.name);
        if (fetched) {
          upsertMediaItems([fetched]);
          details = fetched;
        }
      }

      const defaultMin = details?.runtimeMinutes || (stremioType === 'tv' ? 45 : 115);
      const totalMinutes = durationMs > 60000 ? Math.round(durationMs / 60000) : defaultMin;
      const elapsedMinutes = timeOffsetMs > 0 ? Math.round(timeOffsetMs / 60000) : 0;
      const remainingMinutes = Math.max(0, totalMinutes - elapsedMinutes);
      const progressPercent =
        durationMs > 0
          ? Math.min(100, Math.max(0, Math.round((timeOffsetMs / durationMs) * 100)))
          : 0;

      let epTitle: string | undefined;
      if (stremioType === 'tv' && seasonNumber && episodeNumber) {
        const epMatch = details?.episodes?.find(
          (e) => e.season === seasonNumber && e.episodeNumber === episodeNumber
        );
        epTitle = epMatch?.title || `Episode ${episodeNumber}`;
      }

      const watchedAtIso =
        typeof state.lastWatched === 'string' && state.lastWatched.length >= 10
          ? state.lastWatched.slice(0, 10)
          : new Date().toISOString().split('T')[0];

      const lastWatchedMs = state.lastWatched ? Date.parse(state.lastWatched) : nowMs;
      const aliases = getMediaAliases(details?.id || imdbId, stremioType);
      const isDuplicateRecent = watchHistory.some((h) => {
        if (!aliases.has(h.mediaId)) return false;
        if (stremioType === 'tv' && seasonNumber && episodeNumber) {
          if (h.seasonNumber !== seasonNumber || h.episodeNumber !== episodeNumber) return false;
        }
        const entryMs = h.watchedAt ? Date.parse(h.watchedAt) : 0;
        return Math.abs((Number.isFinite(lastWatchedMs) ? lastWatchedMs : nowMs) - entryMs) < twelveHoursMs;
      });

      const isFinal20Complete =
        timeOffsetMs > 0 && durationMs > 0 && (remainingMinutes <= 20 || progressPercent >= 85);

      const mediaKey =
        stremioType === 'tv' && seasonNumber && episodeNumber
          ? `${imdbId}_s${seasonNumber}e${episodeNumber}`
          : imdbId;

      if (isFinal20Complete || (timesWatched > 0 && elapsedMinutes === 0)) {
        if (!isDuplicateRecent) {
          await logWatchEntry({
            mediaId: details?.id || imdbId,
            mediaTitle: details?.title || item.name || imdbId,
            mediaType: stremioType,
            posterUrl:
              details?.posterUrl ||
              item.poster ||
              `https://images.metahub.space/poster/medium/${imdbId}/img`,
            releaseYear: details?.releaseYear || parseInt(String(item.year || 2024), 10) || 2024,
            watchedAt: watchedAtIso,
            userRating: 0,
            isRewatch: false,
            source: 'stremio',
            seasonNumber,
            episodeNumber,
            episodeTitle: epTitle,
          });
          if (isFinal20Complete) autoCompleted += 1;
          else historyImported += 1;
        }
        if (continueWatching.some((c) => c.id === mediaKey)) {
          await dismissContinueWatching(mediaKey);
        }
      } else if (elapsedMinutes >= 1 && remainingMinutes > 20 && progressPercent < 85) {
        await upsertContinueWatching({
          id: mediaKey,
          mediaId: details?.id || imdbId,
          imdbId,
          tmdbId: details?.tmdbId,
          title: details?.title || item.name || imdbId,
          mediaType: stremioType,
          posterUrl:
            details?.posterUrl ||
            item.poster ||
            `https://images.metahub.space/poster/medium/${imdbId}/img`,
          backdropUrl:
            details?.backdropUrl ||
            `https://images.metahub.space/background/medium/${imdbId}/img`,
          releaseYear: details?.releaseYear || parseInt(String(item.year || 2024), 10) || 2024,
          seasonNumber,
          episodeNumber,
          episodeTitle: epTitle,
          progressPercent,
          elapsedMinutes,
          totalMinutes,
          remainingMinutes,
          source: 'stremio',
          updatedAt: state.lastWatched || new Date().toISOString(),
        });
        syncedContinue += 1;
      }
    }

    return { syncedContinue, autoCompleted, historyImported, authKey: activeAuthKey };
  };

  const importTraktJsonFiles = async (
    files: File[],
    onProgress?: (pct: number, label: string) => void
  ): Promise<{ moviesAdded: number; episodesAdded: number; ratingsUpdated: number; watchlistAdded: number }> => {
    if (!files || files.length === 0) {
      return { moviesAdded: 0, episodesAdded: 0, ratingsUpdated: 0, watchlistAdded: 0 };
    }

    onProgress?.(5, 'Reading Trakt JSON files...');

    type PendingLog = Omit<WatchHistoryEntry, 'id'> & { dedupKey: string };
    const ratingMap = new Map<string, number>();
    const pendingLogs: PendingLog[] = [];
    const pendingWatchlist: { imdbId?: string; tmdbId?: number; type: MediaType; title: string; year: number }[] = [];

    const resolveTraktIds = (obj: any, type: MediaType) => {
      const imdbId = obj?.ids?.imdb && String(obj.ids.imdb).startsWith('tt') ? String(obj.ids.imdb) : undefined;
      const tmdbId = obj?.ids?.tmdb ? Number(obj.ids.tmdb) : undefined;
      const key = imdbId || (tmdbId ? `tmdb_${type}_${tmdbId}` : `${type}_${(obj?.title || '').toLowerCase()}`);
      return { imdbId, tmdbId, key, title: String(obj?.title || 'Untitled'), year: Number(obj?.year) || 2024 };
    };

    for (const file of files) {
      try {
        const rawText = await file.text();
        const parsed = JSON.parse(rawText);
        const rows: any[] = Array.isArray(parsed) ? parsed : [];
        const fname = file.name.toLowerCase();

        for (const row of rows) {
          if (fname.includes('rating') || typeof row.rating === 'number') {
            if (row.movie) {
              const info = resolveTraktIds(row.movie, 'movie');
              const stars = Math.round((Number(row.rating) / 2) * 2) / 2;
              if (stars > 0) ratingMap.set(info.key, stars);
            } else if (row.show && !row.episode) {
              const info = resolveTraktIds(row.show, 'tv');
              const stars = Math.round((Number(row.rating) / 2) * 2) / 2;
              if (stars > 0) ratingMap.set(info.key, stars);
            } else if (row.show && row.episode) {
              const info = resolveTraktIds(row.show, 'tv');
              const stars = Math.round((Number(row.rating) / 2) * 2) / 2;
              const sNum = Number(row.episode.season) || 1;
              const eNum = Number(row.episode.number) || 1;
              if (stars > 0) ratingMap.set(`${info.key}_s${sNum}e${eNum}`, stars);
            }
          }

          if (fname.includes('watchlist') || row.rank !== undefined || (row.listed_at && (row.movie || row.show))) {
            if (row.movie) {
              const info = resolveTraktIds(row.movie, 'movie');
              pendingWatchlist.push({ ...info, type: 'movie' });
            } else if (row.show) {
              const info = resolveTraktIds(row.show, 'tv');
              pendingWatchlist.push({ ...info, type: 'tv' });
            }
            continue;
          }

          if (row.movie && (row.plays || row.last_watched_at || fname.includes('watched'))) {
            const info = resolveTraktIds(row.movie, 'movie');
            const watchedAt =
              typeof row.last_watched_at === 'string'
                ? row.last_watched_at.slice(0, 10)
                : new Date().toISOString().split('T')[0];
            pendingLogs.push({
              dedupKey: `movie_${info.key}_${watchedAt}`,
              mediaId: info.imdbId || info.key,
              mediaTitle: info.title,
              mediaType: 'movie',
              posterUrl: '',
              releaseYear: info.year,
              watchedAt,
              userRating: ratingMap.get(info.key) || 0,
              isRewatch: (Number(row.plays) || 1) > 1,
              source: 'trakt',
              _imdbId: info.imdbId,
              _tmdbId: info.tmdbId,
            } as any);
          } else if (row.show && Array.isArray(row.seasons)) {
            const info = resolveTraktIds(row.show, 'tv');
            for (const s of row.seasons) {
              const sNum = Number(s?.number) || 1;
              for (const ep of s?.episodes || []) {
                const eNum = Number(ep?.number) || 1;
                const watchedAt =
                  typeof ep.last_watched_at === 'string'
                    ? ep.last_watched_at.slice(0, 10)
                    : typeof row.last_watched_at === 'string'
                    ? row.last_watched_at.slice(0, 10)
                    : new Date().toISOString().split('T')[0];
                const epRateKey = `${info.key}_s${sNum}e${eNum}`;
                pendingLogs.push({
                  dedupKey: `tv_${info.key}_s${sNum}e${eNum}`,
                  mediaId: info.imdbId || info.key,
                  mediaTitle: info.title,
                  mediaType: 'tv',
                  posterUrl: '',
                  releaseYear: info.year,
                  watchedAt,
                  userRating: ratingMap.get(epRateKey) || 0,
                  isRewatch: (Number(ep.plays) || 1) > 1,
                  source: 'trakt',
                  seasonNumber: sNum,
                  episodeNumber: eNum,
                  episodeTitle: `Episode ${eNum}`,
                  _imdbId: info.imdbId,
                  _tmdbId: info.tmdbId,
                } as any);
              }
            }
          }
        }
      } catch {
        // Skip invalid JSON file safely
      }
    }

    // Apply ratingMap pass over logs & update existing watchHistory ratings if present
    let ratingsUpdated = 0;
    const existingKeys = new Set(
      watchHistory.map((h) =>
        h.mediaType === 'tv' && h.episodeNumber
          ? `tv_${h.mediaId}_s${h.seasonNumber || 1}e${h.episodeNumber}`
          : `movie_${h.mediaId}_${h.watchedAt}`
      )
    );

    const uniqueLogs: (Omit<WatchHistoryEntry, 'id'> & { _imdbId?: string; _tmdbId?: number })[] = [];
    const seenBatchKeys = new Set<string>();
    for (const log of pendingLogs) {
      if (existingKeys.has(log.dedupKey) || seenBatchKeys.has(log.dedupKey)) continue;
      seenBatchKeys.add(log.dedupKey);
      const { dedupKey: _d, ...rest } = log;
      uniqueLogs.push(rest);
    }

    // Group hydration by distinct title so shows with 50 episodes only lookup once!
    const distinctTargets = new Map<string, { imdbId?: string; tmdbId?: number; type: MediaType; title: string; year: number }>();
    for (const l of uniqueLogs) {
      const k = `${l.mediaType}_${l._imdbId || l._tmdbId || l.mediaTitle}`;
      if (!distinctTargets.has(k)) {
        distinctTargets.set(k, {
          imdbId: l._imdbId,
          tmdbId: l._tmdbId,
          type: l.mediaType,
          title: l.mediaTitle,
          year: l.releaseYear,
        });
      }
    }
    for (const w of pendingWatchlist) {
      const k = `${w.type}_${w.imdbId || w.tmdbId || w.title}`;
      if (!distinctTargets.has(k)) {
        distinctTargets.set(k, w);
      }
    }

    const hydratedCache = new Map<string, Awaited<ReturnType<typeof hydrateTraktImportItem>>>();
    const targetEntries = Array.from(distinctTargets.entries());
    const hydratedMediaItems: MediaItem[] = [];

    for (let i = 0; i < targetEntries.length; i++) {
      const [key, params] = targetEntries[i];
      const pct = 15 + Math.round(((i + 1) / Math.max(1, targetEntries.length)) * 55);
      onProgress?.(pct, `Hydrating ${params.title} (${i + 1}/${targetEntries.length})...`);
      const res = await hydrateTraktImportItem(params);
      hydratedCache.set(key, res);
      if (res.mediaItem) hydratedMediaItems.push(res.mediaItem);
    }

    if (hydratedMediaItems.length > 0) {
      upsertMediaItems(hydratedMediaItems);
    }

    const finalHistoryEntries: WatchHistoryEntry[] = [];
    let moviesAdded = 0;
    let episodesAdded = 0;

    for (let idx = 0; idx < uniqueLogs.length; idx++) {
      const l = uniqueLogs[idx];
      const k = `${l.mediaType}_${l._imdbId || l._tmdbId || l.mediaTitle}`;
      const hyd = hydratedCache.get(k);
      const resolvedMediaId = hyd?.mediaId || l.mediaId;
      const rateLookup =
        l.mediaType === 'tv' && l.episodeNumber
          ? ratingMap.get(`${resolvedMediaId}_s${l.seasonNumber || 1}e${l.episodeNumber}`) ||
            ratingMap.get(`${l.mediaId}_s${l.seasonNumber || 1}e${l.episodeNumber}`)
          : ratingMap.get(resolvedMediaId) || ratingMap.get(l.mediaId);

      const finalRating = l.userRating || rateLookup || 0;
      if (finalRating > 0) ratingsUpdated += 1;
      if (l.mediaType === 'movie') moviesAdded += 1;
      else episodesAdded += 1;

      finalHistoryEntries.push({
        id: `trakt_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
        mediaId: resolvedMediaId,
        mediaTitle: hyd?.title || l.mediaTitle,
        mediaType: l.mediaType,
        posterUrl: hyd?.posterUrl || l.posterUrl || '',
        releaseYear: hyd?.releaseYear || l.releaseYear,
        watchedAt: l.watchedAt,
        userRating: finalRating,
        isRewatch: l.isRewatch,
        source: 'trakt',
        seasonNumber: l.seasonNumber,
        episodeNumber: l.episodeNumber,
        episodeTitle: l.episodeTitle,
      });
    }

    // Apply standalone ratings to already-logged watchHistory items
    const ratingPatchEntries: WatchHistoryEntry[] = [];
    if (ratingMap.size > 0) {
      setWatchHistory((prev) =>
        prev.map((h) => {
          const rKey =
            h.mediaType === 'tv' && h.episodeNumber
              ? `${h.mediaId}_s${h.seasonNumber || 1}e${h.episodeNumber}`
              : h.mediaId;
          const newStar = ratingMap.get(rKey);
          if (newStar && newStar > 0 && h.userRating !== newStar) {
            ratingsUpdated += 1;
            const patched = { ...h, userRating: newStar };
            ratingPatchEntries.push(patched);
            return patched;
          }
          return h;
        })
      );
    }

    if (finalHistoryEntries.length > 0) {
      setWatchHistory((prev) => [...finalHistoryEntries, ...prev]);
    }

    // Watchlist deduplication
    const currentWatchSet = new Set(watchlist);
    const newWatchItems: { mediaId: string; title: string; type: MediaType; poster: string; year: number }[] = [];
    for (const w of pendingWatchlist) {
      const k = `${w.type}_${w.imdbId || w.tmdbId || w.title}`;
      const hyd = hydratedCache.get(k);
      const mId = hyd?.mediaId || w.imdbId || `tmdb_${w.type}_${w.tmdbId || w.title}`;
      if (!currentWatchSet.has(mId)) {
        currentWatchSet.add(mId);
        newWatchItems.push({
          mediaId: mId,
          title: hyd?.title || w.title,
          type: w.type,
          poster: hyd?.posterUrl || '',
          year: hyd?.releaseYear || w.year,
        });
      }
    }
    if (newWatchItems.length > 0) {
      setWatchlist((prev) => Array.from(new Set([...prev, ...newWatchItems.map((n) => n.mediaId)])));
    }

    // Batch write to Firestore in safe chunks of 350
    if (firebaseUser) {
      onProgress?.(78, 'Saving imported entries to Firestore...');
      const writeOps: (() => { ref: ReturnType<typeof doc>; data: Record<string, any> })[] = [];

      for (const item of finalHistoryEntries) {
        const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '_');
        writeOps.push(() => ({
          ref: doc(db, 'users', firebaseUser.uid, 'history', safeId),
          data: {
            id: safeId,
            userId: firebaseUser.uid,
            mediaId: item.mediaId.slice(0, 128),
            title: item.mediaTitle.slice(0, 300),
            type: item.mediaType === 'tv' ? 'series' : 'movie',
            poster: (item.posterUrl || '').slice(0, 1000),
            year: item.releaseYear || 2024,
            rating: item.userRating || 0,
            watchedAt: item.watchedAt,
            isRewatch: Boolean(item.isRewatch),
            source: 'trakt',
            seasonNumber: item.seasonNumber ?? null,
            episodeNumber: item.episodeNumber ?? null,
            episodeTitle: item.episodeTitle ?? null,
          },
        }));
      }

      for (const patch of ratingPatchEntries) {
        const safeId = patch.id.replace(/[^a-zA-Z0-9_-]/g, '_');
        writeOps.push(() => ({
          ref: doc(db, 'users', firebaseUser.uid, 'history', safeId),
          data: {
            id: safeId,
            userId: firebaseUser.uid,
            mediaId: patch.mediaId.slice(0, 128),
            title: patch.mediaTitle.slice(0, 300),
            type: patch.mediaType === 'tv' ? 'series' : 'movie',
            rating: patch.userRating,
          },
        }));
      }

      for (const wl of newWatchItems) {
        const safeWlId = wl.mediaId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
        writeOps.push(() => ({
          ref: doc(db, 'users', firebaseUser.uid, 'watchlist', safeWlId),
          data: {
            mediaId: wl.mediaId.slice(0, 128),
            userId: firebaseUser.uid,
            title: wl.title.slice(0, 300),
            type: wl.type === 'tv' ? 'series' : 'movie',
            poster: wl.poster.slice(0, 1000),
            year: wl.year,
          },
        }));
      }

      for (let i = 0; i < writeOps.length; i += 350) {
        const chunk = writeOps.slice(i, i + 350);
        const batch = writeBatch(db);
        for (const makeOp of chunk) {
          const { ref, data } = makeOp();
          batch.set(ref, data, { merge: true });
        }
        await batch.commit();
        const pct = 80 + Math.round(((i + chunk.length) / Math.max(1, writeOps.length)) * 20);
        onProgress?.(pct, `Synced ${i + chunk.length}/${writeOps.length} items to cloud...`);
      }
    }

    onProgress?.(100, 'Trakt import complete!');
    return {
      moviesAdded,
      episodesAdded,
      ratingsUpdated,
      watchlistAdded: newWatchItems.length,
    };
  };

  const updateAppConfig = async (partial: Partial<AppGlobalConfig>) => {
    if (!isAdmin) return;
    const nextConfig: AppGlobalConfig = {
      ...appConfig,
      ...partial,
      updatedAt: new Date().toISOString(),
    };
    setAppConfig(nextConfig);
    try {
      await setDoc(doc(db, 'appConfig', 'global'), nextConfig, { merge: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appConfig/global');
    }
  };

  const deleteReviewAdmin = async (reviewId: string) => {
    if (!isAdmin) return;
    deletedSeedIdsRef.current.add(reviewId);
    const nextDeleted = Array.from(deletedSeedIdsRef.current);
    try {
      localStorage.setItem('cinepulse_deleted_seed_reviews', JSON.stringify(nextDeleted));
    } catch {
      // ignore storage errors
    }

    setCommunityReviews((prev) => {
      const next = prev.filter((r) => r.id !== reviewId);
      try {
        localStorage.setItem('cinepulse_reviews', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });

    setAppConfig((prev) => ({
      ...prev,
      deletedSeedReviewIds: nextDeleted,
      updatedAt: new Date().toISOString(),
    }));

    try {
      await Promise.all([
        setDoc(
          doc(db, 'appConfig', 'global'),
          {
            deletedSeedReviewIds: nextDeleted,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        ),
        deleteDoc(doc(db, 'reviews', reviewId)).catch(() => null),
      ]);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reviews/${reviewId}`);
    }
  };

  const fetchPlatformMetrics = async () => {
    if (!isAdmin) return { totalUsers: 0, totalReviews: 0, totalFriendships: 0 };
    try {
      const [uCount, rCount, fCount] = await Promise.all([
        getCountFromServer(collection(db, 'users')).catch(() => null),
        getCountFromServer(collection(db, 'reviews')).catch(() => null),
        getCountFromServer(collection(db, 'friendships')).catch(() => null),
      ]);
      const cloudReviewsCount = rCount?.data().count ?? 0;
      const visibleReviewsCount = communityReviews.filter(
        (r) => !deletedSeedIdsRef.current.has(r.id)
      ).length;
      return {
        totalUsers: uCount?.data().count || 0,
        totalReviews: Math.max(cloudReviewsCount, visibleReviewsCount),
        totalFriendships: fCount?.data().count || 0,
      };
    } catch {
      return {
        totalUsers: 0,
        totalReviews: communityReviews.length,
        totalFriendships: friendships.length,
      };
    }
  };

  const getCommunityUserScore = (media: {
    id: string;
    imdbId?: string;
    tmdbId?: number;
    rating?: number;
    imdbRating?: number;
    voteCount?: number;
    releaseDate?: string;
    releaseYear?: number;
    status?: string;
  }): number | undefined => {
    if (isUnreleased(media)) return undefined;

    const aliases = getMediaAliases(media.id);
    if (media.imdbId) aliases.add(media.imdbId);
    if (media.tmdbId) aliases.add(String(media.tmdbId));

    const ratings: number[] = [];
    for (const r of communityReviews) {
      if (aliases.has(r.mediaId) && r.rating > 0) {
        ratings.push(r.rating > 5 ? r.rating / 2 : r.rating);
      }
    }
    for (const h of watchHistory) {
      if (aliases.has(h.mediaId) && h.userRating > 0) {
        ratings.push(h.userRating > 5 ? h.userRating / 2 : h.userRating);
      }
    }
    if (ratings.length > 0) {
      const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
      return Math.round(avg * 10) / 10;
    }
    return undefined;
  };

  // Pick up to 3 top user seeds (Top 4 Showcase + highest-rated history) for live TMDB recommendations
  const topSeedMedia = useMemo(() => {
    const seeds: MediaItem[] = [];
    const seenSeedKeys = new Set<string>();

    const pushSeed = (m?: MediaItem) => {
      if (!m) return;
      const keys = [
        m.id,
        m.imdbId,
        m.tmdbId ? `tmdb_${m.mediaType}_${m.tmdbId}` : undefined,
        m.title.trim().toLowerCase(),
      ].filter(Boolean) as string[];
      if (keys.some((k) => seenSeedKeys.has(k))) return;
      keys.forEach((k) => seenSeedKeys.add(k));
      seeds.push(m);
    };

    // 1. Prioritize Top 4 Favorites
    for (const fid of rawUser.favoriteFourIds || []) {
      const found = findMediaMatch(fid);
      if (found) pushSeed(found);
      if (seeds.length >= 3) break;
    }

    // 2. Also check Top 4 hydrated summaries if not yet in mediaList
    for (const tf of rawUser.topFour || []) {
      if (seeds.length >= 3) break;
      const found = findMediaMatch(tf.id, tf.mediaType);
      if (found) {
        pushSeed(found);
      } else {
        pushSeed({
          id: tf.id,
          tmdbId: tf.tmdbId || 0,
          imdbId: tf.imdbId,
          title: tf.title,
          mediaType: tf.mediaType,
          releaseYear: tf.releaseYear || 2024,
          runtimeMinutes: tf.mediaType === 'tv' ? 45 : 120,
          genres: [],
          director: '',
          overview: '',
          posterUrl: tf.posterUrl,
          backdropUrl: '',
          rating: 0,
          voteCount: 0,
          trailerYoutubeId: '',
          streamingPlatforms: [],
          cast: [],
        });
      }
    }

    // 3. Fill remaining seed slots with highest-rated watchHistory titles (>= 4 stars)
    if (seeds.length < 3) {
      const rankedHistory = [...watchHistory]
        .filter((h) => (h.userRating > 5 ? h.userRating / 2 : h.userRating) >= 4)
        .sort((a, b) => {
          const ra = a.userRating > 5 ? a.userRating / 2 : a.userRating;
          const rb = b.userRating > 5 ? b.userRating / 2 : b.userRating;
          if (rb !== ra) return rb - ra;
          return (b.watchedAt || '').localeCompare(a.watchedAt || '');
        });

      for (const h of rankedHistory) {
        const found = findMediaMatch(h.mediaId, h.mediaType);
        if (found) {
          pushSeed(found);
        } else {
          pushSeed({
            id: h.mediaId,
            tmdbId: /^\d+$/.test(h.mediaId) ? Number(h.mediaId) : 0,
            imdbId: h.mediaId.startsWith('tt') ? h.mediaId : undefined,
            title: h.mediaTitle,
            mediaType: h.mediaType,
            releaseYear: h.releaseYear || 2024,
            runtimeMinutes: h.mediaType === 'tv' ? 45 : 120,
            genres: [],
            director: '',
            overview: '',
            posterUrl: h.posterUrl,
            backdropUrl: '',
            rating: 0,
            voteCount: 0,
            trailerYoutubeId: '',
            streamingPlatforms: [],
            cast: [],
          });
        }
        if (seeds.length >= 3) break;
      }
    }

    return seeds.slice(0, 3);
  }, [rawUser.favoriteFourIds, rawUser.topFour, watchHistory, mediaList]);

  const topSeedKey = useMemo(
    () => topSeedMedia.map((s) => `${s.id}:${s.tmdbId || 0}:${s.imdbId || ''}`).join('|'),
    [topSeedMedia]
  );

  useEffect(() => {
    if (topSeedMedia.length === 0) {
      setTmdbSeedBuckets([]);
      return;
    }

    let cancelled = false;

    const loadRecommendations = async () => {
      const allUpserts: MediaItem[] = [];
      const buckets: Array<{ seed: MediaItem; items: MediaItem[] }> = [];

      await Promise.all(
        topSeedMedia.map(async (seed) => {
          const cacheKey = `${seed.mediaType}_${seed.imdbId || seed.tmdbId || seed.id}`;
          let items = recSeedCacheRef.current[cacheKey];
          if (!items) {
            const tmdbId =
              seed.tmdbId && seed.tmdbId > 0
                ? seed.tmdbId
                : await resolveTmdbIdClient(
                    seed.id,
                    seed.mediaType,
                    seed.tmdbId,
                    seed.imdbId,
                    seed.title
                  );
            if (!tmdbId) return;
            items = await fetchTmdbRecommendationsClient(tmdbId, seed.mediaType);
            recSeedCacheRef.current[cacheKey] = items;
          }
          if (items && items.length > 0) {
            buckets.push({ seed, items });
            allUpserts.push(...items);
          }
        })
      );

      if (cancelled) return;
      if (allUpserts.length > 0) {
        upsertMediaItems(allUpserts);
      }
      // Preserve seed order from topSeedMedia
      const orderedBuckets = topSeedMedia
        .map((s) => buckets.find((b) => b.seed.id === s.id))
        .filter((b): b is { seed: MediaItem; items: MediaItem[] } => Boolean(b));
      setTmdbSeedBuckets(orderedBuckets);
    };

    loadRecommendations().catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [topSeedKey]);

  const personalizedRecommendations: PersonalizedRecommendation[] = useMemo(() => {
    const excludedIds = new Set<string>();
    const excludedTitles = new Set<string>();
    const favEntries: { media: MediaItem; weight: number }[] = [];

    const addExclusionAliases = (
      rawId?: string,
      type?: MediaType,
      title?: string,
      imdbId?: string,
      tmdbId?: number
    ) => {
      if (rawId) excludedIds.add(rawId);
      if (imdbId) excludedIds.add(imdbId);
      if (tmdbId && tmdbId > 0) {
        excludedIds.add(String(tmdbId));
        if (type) excludedIds.add(`tmdb_${type}_${tmdbId}`);
        excludedIds.add(`tmdb_movie_${tmdbId}`);
        excludedIds.add(`tmdb_tv_${tmdbId}`);
      }
      if (title) excludedTitles.add(title.trim().toLowerCase());
      if (rawId) {
        const matched = findMediaMatch(rawId, type);
        if (matched) {
          excludedIds.add(matched.id);
          if (matched.imdbId) excludedIds.add(matched.imdbId);
          if (matched.tmdbId > 0) {
            excludedIds.add(String(matched.tmdbId));
            excludedIds.add(`tmdb_${matched.mediaType}_${matched.tmdbId}`);
          }
          excludedTitles.add(matched.title.trim().toLowerCase());
        }
      }
    };

    for (const h of watchHistory) {
      addExclusionAliases(h.mediaId, h.mediaType, h.mediaTitle);
      const found = findMediaMatch(h.mediaId, h.mediaType);
      const stars = h.userRating > 5 ? h.userRating / 2 : h.userRating;
      if (found && stars >= 3.5) {
        favEntries.push({ media: found, weight: stars >= 4.5 ? 3 : 2 });
      }
    }

    for (const fid of rawUser.favoriteFourIds || []) {
      addExclusionAliases(fid);
      const found = findMediaMatch(fid);
      if (found) favEntries.push({ media: found, weight: 3.5 });
    }

    for (const tf of rawUser.topFour || []) {
      addExclusionAliases(tf.id, tf.mediaType, tf.title, tf.imdbId, tf.tmdbId);
    }

    const isItemExcluded = (m: MediaItem): boolean => {
      if (excludedIds.has(m.id)) return true;
      if (m.imdbId && excludedIds.has(m.imdbId)) return true;
      if (m.tmdbId > 0) {
        if (excludedIds.has(String(m.tmdbId)) || excludedIds.has(`tmdb_${m.mediaType}_${m.tmdbId}`)) {
          return true;
        }
      }
      if (excludedTitles.has(m.title.trim().toLowerCase())) return true;
      return false;
    };

    const genreWeights = new Map<string, number>();
    const directorWeights = new Map<string, number>();
    const castWeights = new Map<string, number>();
    const eraWeights = new Map<number, number>();

    for (const { media, weight } of favEntries) {
      for (const g of media.genres || []) {
        if (g === 'Cinema' || g === 'Series') continue;
        genreWeights.set(g.toLowerCase(), (genreWeights.get(g.toLowerCase()) || 0) + weight);
      }
      if (media.director) {
        for (const d of media.director.split(',').map((s) => s.trim()).filter(Boolean)) {
          directorWeights.set(d.toLowerCase(), (directorWeights.get(d.toLowerCase()) || 0) + weight);
        }
      }
      for (const actor of (media.cast || []).slice(0, 5)) {
        if (actor.name) {
          castWeights.set(actor.name.toLowerCase(), (castWeights.get(actor.name.toLowerCase()) || 0) + weight);
        }
      }
      if (media.releaseYear) {
        const decade = Math.floor(media.releaseYear / 10) * 10;
        eraWeights.set(decade, (eraWeights.get(decade) || 0) + weight * 0.5);
      }
    }

    // Deterministic variance (-2..+2) so real recommendations naturally span 76%–97%
    const computeJitter = (key: string) => {
      let hash = 0;
      for (let i = 0; i < key.length; i++) {
        hash = (hash * 31 + key.charCodeAt(i)) | 0;
      }
      return (Math.abs(hash) % 5) - 2;
    };

    // 1. Primary path: genuine TMDB /recommendations from the user's top 3 seeds
    if (tmdbSeedBuckets.some((b) => b.items.length > 0)) {
      const deduped = new Map<string, PersonalizedRecommendation>();

      for (const { seed, items } of tmdbSeedBuckets) {
        const seedGenres = new Set(
          (seed.genres || [])
            .map((g) => g.toLowerCase())
            .filter((g) => g !== 'cinema' && g !== 'series')
        );
        const seedDirectors = new Set(
          (seed.director || '')
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean)
        );
        const seedCast = new Set(
          (seed.cast || []).slice(0, 6).map((c) => c.name.toLowerCase()).filter(Boolean)
        );

        items.forEach((rawItem, idx) => {
          const item = findMediaMatch(rawItem.id, rawItem.mediaType) || rawItem;
          if (!item.posterUrl) return;
          if (isUnreleased(item) || isItemExcluded(item)) return;

          const candGenres = (item.genres || []).map((g) => g.toLowerCase());
          let sharedGenreScore = 0;
          for (const g of candGenres) {
            if (seedGenres.has(g)) sharedGenreScore += 1;
            if ((genreWeights.get(g) || 0) > 0) sharedGenreScore += 0.5;
          }
          const genreFactor = Math.min(1, sharedGenreScore / 3);

          let personBonus = 0;
          const itemDirectors = (item.director || '')
            .split(',')
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean);
          if (itemDirectors.some((d) => seedDirectors.has(d) || (directorWeights.get(d) || 0) > 0)) {
            personBonus += 3;
          }
          const itemCast = (item.cast || []).slice(0, 6).map((c) => c.name.toLowerCase());
          if (itemCast.some((c) => seedCast.has(c) || (castWeights.get(c) || 0) > 0)) {
            personBonus += 2;
          }

          const tmdbQuality = Math.max(
            0,
            Math.min(1, ((item.imdbRating || item.rating || 6.6) - 5.5) / 3.5)
          );
          const rankFactor = Math.max(0, 1 - idx * 0.068);
          const jitter = computeJitter(String(item.tmdbId || item.id));

          const matchPercent = Math.min(
            97,
            Math.max(
              76,
              Math.round(76 + rankFactor * 9 + genreFactor * 6 + tmdbQuality * 4 + personBonus + jitter)
            )
          );

          const dedupeKey = `${item.mediaType}_${item.tmdbId || item.imdbId || item.id}`;
          const prev = deduped.get(dedupeKey);
          if (!prev || matchPercent > prev.matchPercent) {
            deduped.set(dedupeKey, {
              media: item,
              matchPercent,
              reason: `Because you loved ${seed.title}`,
            });
          }
        });
      }

      const tmdbResults = Array.from(deduped.values())
        .sort((a, b) => b.matchPercent - a.matchPercent)
        .slice(0, 16);

      if (tmdbResults.length > 0) {
        return tmdbResults;
      }
    }

    // 2. Offline / Demo Fallback: never slap fake "Because you loved X" onto static catalog items
    const candidates = mediaList.filter((m) => {
      if (!m.posterUrl || isItemExcluded(m)) return false;
      if (isUnreleased(m)) return false;
      return true;
    });

    const scored: PersonalizedRecommendation[] = candidates.map((m, idx) => {
      if (favEntries.length === 0) {
        const quality = m.imdbRating || m.rating || 7.2;
        const pct = Math.min(95, Math.max(76, Math.round(70 + quality * 2.7 + computeJitter(m.id))));
        return {
          media: m,
          matchPercent: pct,
          reason: `Critically acclaimed ${m.genres[0] || (m.mediaType === 'tv' ? 'Series' : 'Cinema')}`,
        };
      }

      let score = 0;
      let topReason = '';
      const matchedGenres: string[] = [];

      for (const g of m.genres || []) {
        const w = genreWeights.get(g.toLowerCase()) || 0;
        if (w > 0) {
          score += w * 3.5;
          matchedGenres.push(g);
        }
      }

      for (const d of (m.director || '').split(',').map((s) => s.trim()).filter(Boolean)) {
        const dw = directorWeights.get(d.toLowerCase()) || 0;
        if (dw > 0) {
          score += dw * 7;
          topReason = `Directed by ${d}`;
        }
      }

      const decade = Math.floor((m.releaseYear || 2020) / 10) * 10;
      score += (eraWeights.get(decade) || 0) * 1.4;
      score += Math.max(0, ((m.imdbRating || m.rating || 7.0) - 6.0) * 2.5);

      if (!topReason) {
        if (matchedGenres.length > 0) {
          topReason = `Matches your ${matchedGenres[0]} taste`;
        } else {
          topReason = `Critically acclaimed ${m.genres[0] || (m.mediaType === 'tv' ? 'Series' : 'Cinema')}`;
        }
      }

      const jitter = computeJitter(`${m.id}_${idx}`);
      const matchPercent = Math.min(96, Math.max(76, Math.round(76 + Math.min(18, score * 0.65) + jitter)));
      return { media: m, matchPercent, reason: topReason };
    });

    scored.sort((a, b) => b.matchPercent - a.matchPercent);
    return scored.slice(0, 16);
  }, [tmdbSeedBuckets, watchHistory, rawUser.favoriteFourIds, rawUser.topFour, mediaList]);

  return (
    <AppContext.Provider
      value={{
        currentView,
        setCurrentView,
        selectedMedia,
        openMediaDetail,
        closeMediaDetail,
        selectedActor,
        openActorProfile,
        closeActorProfile,
        isLogModalOpen,
        openLogModal,
        closeLogModal,
        logModalPrefill,
        isSettingsModalOpen,
        setSettingsModalOpen,
        isShowcaseModalOpen,
        setShowcaseModalOpen,
        isThemeModalOpen,
        setThemeModalOpen,
        isPulsePlusModalOpen,
        setPulsePlusModalOpen,
        activatePulsePlus,
        startPulsePlusCheckout,
        requireAuth,
        isAdminModalOpen,
        setAdminModalOpen,
        isWrappedModalOpen,
        setWrappedModalOpen,
        isAdmin,
        appConfig,
        updateAppConfig,
        deleteReviewAdmin,
        fetchPlatformMetrics,
        mediaList,
        upsertMediaItems,
        getMediaById,
        fetchAndOpenMediaById,
        fetchSeasonEpisodes,
        searchUniversalCatalog,
        isSearchingLive,
        getCommunityUserScore,
        personalizedRecommendations,
        showCriticBadgesOnCards,
        setShowCriticBadgesOnCards,
        continueWatching,
        upsertContinueWatching,
        markContinueWatchingWatched,
        dismissContinueWatching,
        syncStremioAccountProgress,
        firebaseUser,
        isAuthLoading,
        isAuthModalOpen,
        setAuthModalOpen,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithEmailPassword,
        registerWithEmailPassword,
        signOutUser,
        currentUser,
        availableUsers,
        switchUser,
        updateProfile,
        updateThemeGradient,
        toggleFavoriteFour,
        saveFavoriteFour,
        updateTopFourSlot,
        saveTopFourSlots,
        customPosters,
        setCustomPoster,
        resolvePosterUrl,
        watchHistory,
        logWatchEntry,
        updateWatchEntry,
        logEpisodeWatched,
        unlogEpisode,
        toggleEpisodeWatched,
        markSeasonWatched,
        isEpisodeWatched,
        getEpisodeWatchEntry,
        getSeriesCalculatedRating,
        deleteWatchEntry,
        importHistorySource,
        importTraktJsonFiles,
        watchlist,
        toggleWatchlist,
        isInWatchlist,
        isWatched,
        customLists,
        publicLists,
        likedPublicListIds,
        createCustomList,
        deleteCustomList,
        toggleListVisibility,
        toggleLikePublicList,
        clonePublicList,
        addMediaToList,
        removeMediaFromList,
        moveMediaInList,
        communityReviews,
        getReviewsForMedia,
        getEpisodeReviews,
        submitReview,
        submitEpisodeReview,
        updateReview,
        deleteOwnReview,
        likeReview,
        friends: MOCK_FRIENDS,
        friendships,
        acceptedFriends,
        incomingFriendRequests,
        outgoingFriendRequests,
        followingUids,
        followingList,
        isFollowing,
        toggleFollow,
        communityMembers,
        searchCommunityMembers,
        getFriendshipWithUser,
        sendFriendRequest,
        respondToFriendRequest,
        removeFriend,
        selectedMemberUid,
        selectedMemberSeed,
        openUserProfile,
        closeUserProfile,
        watchPartyPreselectedUids,
        openWatchPartyWithFriend,
        clearWatchPartyPreselection,
        fetchUserFullProfile,
        toggleProfileLike,
        fetchFriendWatchData,
        friendActivities,
        communityActivities,
        likeActivity,
        addFriendActivity,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
