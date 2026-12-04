import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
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
} from '../lib/tmdbClient';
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
  parseThemeGradient,
  serializeThemeGradient,
} from '../constants/themes';
import { getCached, setCached } from '../lib/mediaCache';

export type NavView = 'discover' | 'search' | 'diary' | 'watchlist' | 'lists' | 'profile';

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

  // Universal Media Catalog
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

  // Watchlist
  watchlist: string[]; // media IDs
  toggleWatchlist: (mediaId: string) => Promise<void>;
  isInWatchlist: (mediaId: string) => boolean;
  isWatched: (mediaId: string) => boolean;

  // Custom Lists (Ranked & Unranked)
  customLists: CustomList[];
  createCustomList: (title: string, description: string, isRanked: boolean) => Promise<CustomList>;
  deleteCustomList: (listId: string) => Promise<void>;
  addMediaToList: (listId: string, mediaId: string) => Promise<void>;
  removeMediaFromList: (listId: string, mediaId: string) => Promise<void>;
  moveMediaInList: (listId: string, mediaId: string, direction: 'up' | 'down') => Promise<void>;

  // Community Reviews
  communityReviews: CommunityReview[];
  getReviewsForMedia: (mediaId: string) => CommunityReview[];
  submitReview: (mediaId: string, rating: number, content: string, hasSpoilers: boolean, seasonNumber?: number) => Promise<void>;
  likeReview: (reviewId: string) => void;

  // Social, Friendships & Member Discovery
  friends: UserProfile[];
  friendships: Friendship[];
  acceptedFriends: PublicMemberSummary[];
  incomingFriendRequests: Friendship[];
  outgoingFriendRequests: Friendship[];
  communityMembers: PublicMemberSummary[];
  searchCommunityMembers: (queryStr: string) => Promise<PublicMemberSummary[]>;
  getFriendshipWithUser: (otherUid: string) => Friendship | undefined;
  sendFriendRequest: (target: PublicMemberSummary) => Promise<void>;
  respondToFriendRequest: (friendshipId: string, status: 'accepted' | 'declined') => Promise<void>;
  removeFriend: (friendshipId: string) => Promise<void>;
  friendActivities: FriendActivity[];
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
    try {
      const saved = localStorage.getItem('cinepulse_reviews');
      if (saved) {
        const parsed: CommunityReview[] = JSON.parse(saved);
        const ids = new Set(parsed.map((r) => r.id));
        return [...parsed, ...SEED_COMMUNITY_REVIEWS.filter((s) => !ids.has(s.id))];
      }
    } catch {
      // ignore
    }
    return SEED_COMMUNITY_REVIEWS;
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
  const [communityMembers, setCommunityMembers] = useState<PublicMemberSummary[]>([]);
  const [friendActivities, setFriendActivities] = useState<FriendActivity[]>(FRIEND_ACTIVITIES);

  // Always derive exact live stats from watchHistory
  const computedStats = useMemo(
    () => computeUserStats(watchHistory, mediaList),
    [watchHistory, mediaList]
  );

  const currentUser: UserProfile = useMemo(
    () => ({
      ...rawUser,
      customPosters,
      stats: computedStats,
    }),
    [rawUser, customPosters, computedStats]
  );

  // Sync Atmosphere Theme CSS variables globally
  useEffect(() => {
    const grad = rawUser.themeGradient;
    const root = document.documentElement;
    root.style.setProperty('--bg-from', grad?.from || '#172554');
    root.style.setProperty('--bg-via', grad?.via || grad?.from || '#312e81');
    root.style.setProperty('--bg-to', grad?.to || '#000000');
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
          const userSnap = await getDoc(userRef);
          if (userSnap.exists()) {
            const data = userSnap.data();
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

            setRawUser((prev) => ({
              ...prev,
              id: user.uid,
              name: resolvedName,
              handle: resolvedHandle,
              email: user.email || prev.email,
              avatarUrl: data.photoURL || user.photoURL || prev.avatarUrl,
              bannerUrl: data.bannerUrl || prev.bannerUrl,
              bio: data.bio !== undefined ? data.bio : prev.bio,
              favoriteFourIds: data.favoriteIds || [],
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
              bio: 'Film enthusiast & TV series tracker on CinePulse.',
              themeGradient: 'Obsidian Noir',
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
              themeGradient: { name: 'Obsidian Noir', from: '#000000', to: '#0a0a0c' },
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

    const reviewsQuery = query(collection(db, 'reviews'), limit(100));
    const unsubReviews = onSnapshot(
      reviewsQuery,
      (snapshot) => {
        const cloudReviews: CommunityReview[] = [];
        snapshot.forEach((d) => {
          const data = d.data();
          cloudReviews.push({
            id: d.id,
            mediaId: data.mediaId,
            userId: data.userId,
            authorName: data.authorName,
            authorHandle: data.authorHandle,
            authorAvatar:
              data.authorAvatar ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(data.authorName || 'User')}&background=18181b&color=F5C518`,
            rating: typeof data.rating === 'number' ? data.rating : 8,
            content: data.content,
            hasSpoilers: Boolean(data.hasSpoilers),
            seasonNumber: data.seasonNumber ?? undefined,
            createdAt: data.createdAt || new Date().toISOString().split('T')[0],
            likes: typeof data.likes === 'number' ? data.likes : 0,
          });
        });
        setCommunityReviews(() => {
          const ids = new Set(cloudReviews.map((r) => r.id));
          return [...cloudReviews, ...SEED_COMMUNITY_REVIEWS.filter((s) => !ids.has(s.id))];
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
            requesterName: data.requesterName || 'CinePulse Member',
            requesterHandle: data.requesterHandle || '@member',
            requesterAvatar: data.requesterAvatar || '',
            recipientName: data.recipientName || 'CinePulse Member',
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

    return () => {
      unsubHistory();
      unsubWatchlist();
      unsubLists();
      unsubReviews();
      unsubFriendships();
      unsubContinue();
    };
  }, [firebaseUser]);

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
      setFriendActivities([]);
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
    if (media) setSelectedMedia(media);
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
      runtimeMinutes: seedMedia?.runtimeMinutes || (cleanType === 'tv' ? 45 : 120),
      genres: seedMedia?.genres || [cleanType === 'tv' ? 'Series' : 'Cinema'],
      director: seedMedia?.director || '',
      overview: seedMedia?.overview || 'Loading full synopsis, cast, and metadata...',
      posterUrl:
        seedMedia?.posterUrl ||
        'https://images.tmdb.org/t/p/w342/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
      backdropUrl: seedMedia?.backdropUrl || seedMedia?.posterUrl || '',
      logoUrl: seedMedia?.logoUrl,
      rating: seedMedia?.rating || 8.0,
      voteCount: seedMedia?.voteCount || 500,
      imdbRating: seedMedia?.imdbRating || seedMedia?.rating || 8.0,
      rottenTomatoes: seedMedia?.rottenTomatoes,
      trailerYoutubeId: seedMedia?.trailerYoutubeId || '',
      streamingPlatforms: seedMedia?.streamingPlatforms || ['Netflix', 'Max', 'Prime Video'],
      cast: seedMedia?.cast || [],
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
    seasonNumber?: number
  ) => {
    const rawId = `rev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');

    const newReview: CommunityReview = {
      id: safeId,
      mediaId,
      userId: firebaseUser?.uid || currentUser.id,
      authorName: currentUser.name,
      authorHandle: currentUser.handle,
      authorAvatar: currentUser.avatarUrl,
      rating,
      content: content.trim(),
      hasSpoilers,
      seasonNumber,
      createdAt: new Date().toISOString().split('T')[0],
      likes: 0,
    };

    setCommunityReviews((prev) => [newReview, ...prev]);

    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'reviews', safeId), {
          id: safeId,
          mediaId,
          userId: firebaseUser.uid,
          authorName: currentUser.name,
          authorHandle: currentUser.handle,
          authorAvatar: currentUser.avatarUrl,
          rating,
          content: content.trim(),
          hasSpoilers,
          seasonNumber: seasonNumber ?? null,
          createdAt: newReview.createdAt,
          likes: 0,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reviews/${safeId}`);
      }
    }
  };

  const getReviewsForMedia = (mediaId: string) =>
    communityReviews.filter((r) => r.mediaId === mediaId);

  const likeReview = (reviewId: string) => {
    setCommunityReviews((prev) =>
      prev.map((r) => (r.id === reviewId ? { ...r, likes: r.likes + 1 } : r))
    );
  };

  const logWatchEntry = async (entry: Omit<WatchHistoryEntry, 'id'>) => {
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
    setWatchHistory((prev) => prev.filter((item) => item.id !== id));
    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'history', id));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/history/${id}`);
      }
    }
  };

  // Custom Lists CRUD
  const createCustomList = async (
    title: string,
    description: string,
    isRanked: boolean
  ): Promise<CustomList> => {
    const rawId = `list_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const newList: CustomList = {
      id: safeId,
      userId: firebaseUser?.uid || currentUser.id,
      title: title.trim(),
      description: description.trim(),
      isRanked,
      mediaIds: [],
      createdAt: new Date().toISOString().split('T')[0],
      updatedAt: new Date().toISOString(),
    };

    setCustomLists((prev) => [newList, ...prev]);

    if (firebaseUser) {
      try {
        await setDoc(doc(db, 'users', firebaseUser.uid, 'lists', safeId), {
          id: safeId,
          userId: firebaseUser.uid,
          title: newList.title,
          description: newList.description,
          isRanked: newList.isRanked,
          mediaIds: [],
          createdAt: newList.createdAt,
          updatedAt: newList.updatedAt,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/lists/${safeId}`);
      }
    }

    return newList;
  };

  const deleteCustomList = async (listId: string) => {
    setCustomLists((prev) => prev.filter((l) => l.id !== listId));
    if (firebaseUser) {
      try {
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'lists', listId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/lists/${listId}`);
      }
    }
  };

  const persistListUpdate = async (updatedList: CustomList) => {
    if (!firebaseUser) return;
    try {
      await setDoc(
        doc(db, 'users', firebaseUser.uid, 'lists', updatedList.id),
        {
          id: updatedList.id,
          userId: firebaseUser.uid,
          title: updatedList.title,
          description: updatedList.description,
          isRanked: updatedList.isRanked,
          mediaIds: updatedList.mediaIds,
          createdAt: updatedList.createdAt,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/lists/${updatedList.id}`);
    }
  };

  const addMediaToList = async (listId: string, mediaId: string) => {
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
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(50)));
      const allUsers: PublicMemberSummary[] = [];
      snap.forEach((d) => {
        if (d.id === firebaseUser.uid) return;
        const data = d.data();
        const displayName = String(data.displayName || 'Film Explorer');
        const handle = String(data.handle || '@member');
        const displayLower = String(data.displayNameLower || displayName).toLowerCase();
        const handleLower = String(data.handleLower || handle.replace(/^@/, '')).toLowerCase();
        if (
          !term ||
          displayLower.includes(term) ||
          handleLower.includes(term) ||
          displayName.toLowerCase().includes(term) ||
          handle.toLowerCase().includes(term)
        ) {
          allUsers.push({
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
          });
        }
      });
      setCommunityMembers(allUsers);
      return allUsers;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
      return [];
    }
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

  const saveFavoriteFour = async (favoriteIds: string[]) => {
    const cleanIds = Array.from(new Set(favoriteIds)).slice(0, 4);
    setRawUser((prev) => ({ ...prev, favoriteFourIds: cleanIds }));

    if (firebaseUser) {
      try {
        await setDoc(
          doc(db, 'users', firebaseUser.uid),
          { favoriteIds: cleanIds, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
  };

  const toggleFavoriteFour = async (mediaId: string) => {
    const current = rawUser.favoriteFourIds || [];
    let nextFavorites: string[];
    if (current.includes(mediaId)) {
      nextFavorites = current.filter((id) => id !== mediaId);
    } else if (current.length >= 4) {
      nextFavorites = [...current.slice(1), mediaId];
    } else {
      nextFavorites = [...current, mediaId];
    }

    setRawUser((prev) => ({ ...prev, favoriteFourIds: nextFavorites }));

    if (firebaseUser) {
      try {
        await setDoc(
          doc(db, 'users', firebaseUser.uid),
          { favoriteIds: nextFavorites, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    }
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
        mediaList,
        upsertMediaItems,
        getMediaById,
        fetchAndOpenMediaById,
        fetchSeasonEpisodes,
        searchUniversalCatalog,
        isSearchingLive,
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
        watchlist,
        toggleWatchlist,
        isInWatchlist,
        isWatched,
        customLists,
        createCustomList,
        deleteCustomList,
        addMediaToList,
        removeMediaFromList,
        moveMediaInList,
        communityReviews,
        getReviewsForMedia,
        submitReview,
        likeReview,
        friends: MOCK_FRIENDS,
        friendships,
        acceptedFriends,
        incomingFriendRequests,
        outgoingFriendRequests,
        communityMembers,
        searchCommunityMembers,
        getFriendshipWithUser,
        sendFriendRequest,
        respondToFriendRequest,
        removeFriend,
        friendActivities,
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
