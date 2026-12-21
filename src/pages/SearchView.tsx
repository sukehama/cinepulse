import React, { useState, useEffect, useMemo } from 'react';
import {
  Search as SearchIcon,
  Film,
  Tv,
  User,
  Users,
  X,
  Loader2,
  UserPlus,
  UserCheck,
  Clock,
  Check,
  LogIn,
  Globe,
  Heart,
  Copy,
  Sparkles,
  ListOrdered,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaCard } from '../components/MediaCard';
import { ACTORS_DATA } from '../data/actorsData';
import { CustomList, MediaItem, PublicMemberSummary } from '../types';
import { getCached, setCached } from '../lib/mediaCache';
import { searchMultiClient } from '../lib/tmdbClient';

interface SearchPersonItem {
  id: string;
  name: string;
  photoUrl: string;
  knownFor?: string;
  hasPhoto?: boolean;
  popularity?: number;
}

interface CachedSearchPayload {
  movies: MediaItem[];
  series: MediaItem[];
  actors: SearchPersonItem[];
}

type SearchTab = 'all' | 'movie' | 'tv' | 'actors' | 'members' | 'lists';

const TRENDING_CHIPS = [
  'Dune',
  'Severance',
  'Sci-Fi',
  'Christopher Nolan',
  'Breaking Bad',
  'Oppenheimer',
  'Thriller',
  'Denis Villeneuve',
];

export const SearchView: React.FC = () => {
  const {
    mediaList,
    upsertMediaItems,
    openActorProfile,
    firebaseUser,
    setAuthModalOpen,
    searchCommunityMembers,
    getFriendshipWithUser,
    sendFriendRequest,
    respondToFriendRequest,
    openUserProfile,
    isFollowing,
    toggleFollow,
    publicLists,
    likedPublicListIds,
    toggleLikePublicList,
    clonePublicList,
    getMediaById,
    resolvePosterUrl,
    setCurrentView,
  } = useApp();

  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('all');
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchingMembers, setIsSearchingMembers] = useState(false);
  const [memberResults, setMemberResults] = useState<PublicMemberSummary[]>([]);

  const [searchResults, setSearchResults] = useState<CachedSearchPayload>({
    movies: [],
    series: [],
    actors: [],
  });

  // Search Members via Firestore strictly when query has >= 2 characters
  useEffect(() => {
    if (activeTab !== 'members' && !query.trim()) return;
    const trimmed = query.trim();
    if (!firebaseUser || trimmed.length < 2) {
      setMemberResults([]);
      setIsSearchingMembers(false);
      return;
    }

    let cancelled = false;
    setIsSearchingMembers(true);
    const timer = setTimeout(() => {
      searchCommunityMembers(trimmed)
        .then((res) => {
          if (!cancelled) setMemberResults(res);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingMembers(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, activeTab, firebaseUser]);

  // Keystroke debounced instant worldwide catalog query (300ms)
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults({ movies: [], series: [], actors: [] });
      setIsSearching(false);
      return;
    }

    const qLower = trimmed.toLowerCase();
    const cacheKey = `search_multi_v4_${qLower}`;
    const cached = getCached<CachedSearchPayload>(cacheKey);
    if (cached) {
      upsertMediaItems([...cached.movies, ...cached.series]);
      setSearchResults(cached);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    let cancelled = false;

    const timer = setTimeout(async () => {
      const localMatches = mediaList.filter(
        (m) =>
          m.title.toLowerCase().includes(qLower) ||
          m.genres.some((g) => g.toLowerCase().includes(qLower)) ||
          m.cast.some((c) => c.name.toLowerCase().includes(qLower))
      );

      const localActorMatches: SearchPersonItem[] = Object.values(ACTORS_DATA)
        .filter((a) => a.name.toLowerCase().includes(qLower))
        .map((a) => ({
          id: a.id,
          name: a.name,
          photoUrl: a.photoUrl,
          knownFor: a.knownFor,
          hasPhoto: true,
          popularity: 20,
        }));

      try {
        const data = await searchMultiClient(trimmed);
        if (!cancelled) {
          const mergeById = (primary: MediaItem[], fallback: MediaItem[]) => {
            const seen = new Set(primary.map((i) => i.id));
            return [...primary, ...fallback.filter((f) => !seen.has(f.id))];
          };

          const movies = mergeById(
            data.movies || [],
            localMatches.filter((m) => m.mediaType === 'movie')
          );
          const series = mergeById(
            data.series || [],
            localMatches.filter((m) => m.mediaType === 'tv')
          );

          const apiActorMatches: SearchPersonItem[] = (data.actors || []).map((a) => ({
            id: a.id,
            name: a.name,
            photoUrl: a.photoUrl,
            knownFor: a.knownFor || 'Actor / Creator',
            hasPhoto: a.hasPhoto !== false,
            popularity: typeof a.popularity === 'number' ? a.popularity : 0,
          }));

          const seenActors = new Set<string>();
          const combinedActors = [...localActorMatches, ...apiActorMatches].filter((a) => {
            if (seenActors.has(a.name.toLowerCase())) return false;
            seenActors.add(a.name.toLowerCase());
            return true;
          });

          const payload: CachedSearchPayload = { movies, series, actors: combinedActors };
          setCached(cacheKey, payload, 1000 * 60 * 10);
          upsertMediaItems([...movies, ...series]);
          setSearchResults(payload);
        }
      } catch {
        if (!cancelled) {
          setSearchResults({
            movies: localMatches.filter((m) => m.mediaType === 'movie'),
            series: localMatches.filter((m) => m.mediaType === 'tv'),
            actors: localActorMatches,
          });
        }
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const trimmedQuery = query.trim();
  const qLower = trimmedQuery.toLowerCase();
  const hasQuery = trimmedQuery.length > 0;
  const hasValidMemberQuery = trimmedQuery.length >= 2;

  const actorsForAllTab = searchResults.actors.filter(
    (a) => a.hasPhoto !== false && (a.popularity === undefined || a.popularity >= 1.0)
  );
  const visibleActors = activeTab === 'all' ? actorsForAllTab : searchResults.actors;

  const matchingPublicLists = useMemo(() => {
    if (!hasQuery) return publicLists;
    return publicLists.filter(
      (l) =>
        l.title.toLowerCase().includes(qLower) ||
        (l.description || '').toLowerCase().includes(qLower) ||
        (l.ownerName || '').toLowerCase().includes(qLower) ||
        (l.ownerHandle || '').toLowerCase().includes(qLower)
    );
  }, [publicLists, hasQuery, qLower]);

  const totalMatches =
    searchResults.movies.length +
    searchResults.series.length +
    actorsForAllTab.length +
    matchingPublicLists.length;

  const displayedMembers = hasValidMemberQuery ? memberResults : [];

  const getCollagePosters = (list: CustomList): string[] => {
    if (list.coverPosters && list.coverPosters.length > 0) {
      return list.coverPosters.slice(0, 4);
    }
    return list.mediaIds
      .slice(0, 4)
      .map((id) => {
        const m = getMediaById(id);
        return m ? resolvePosterUrl(m.id, m.posterUrl, m) : '';
      })
      .filter(Boolean);
  };

  const renderMemberActionButtons = (member: PublicMemberSummary) => {
    const followed = isFollowing(member.uid);
    const fs = getFriendshipWithUser(member.uid);
    const isSelf = Boolean(firebaseUser && member.uid === firebaseUser.uid);

    if (isSelf) {
      return (
        <span className="h-8 px-3 rounded-full bg-white/[0.06] border border-white/[0.12] text-[#9BA1A6] text-[11px] font-bold inline-flex items-center shrink-0">
          You
        </span>
      );
    }

    return (
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void toggleFollow({
              uid: member.uid,
              displayName: member.displayName,
              handle: member.handle,
              photoURL: member.photoURL,
            });
          }}
          className={`h-8 px-3 rounded-full text-[11px] font-bold flex items-center gap-1 transition-all active:scale-95 ${
            followed
              ? 'bg-white/[0.08] border border-white/[0.14] text-white hover:border-rose-400/50 hover:text-rose-300'
              : 'bg-[var(--accent)] hover:brightness-110 text-black font-black'
          }`}
        >
          {followed ? (
            <>
              <UserCheck className="w-3 h-3" />
              <span>Following</span>
            </>
          ) : (
            <span>+ Follow</span>
          )}
        </button>

        {!fs ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              sendFriendRequest(member);
            }}
            title="Add Friend"
            className="h-8 w-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] text-white flex items-center justify-center transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
          </button>
        ) : fs.status === 'accepted' ? (
          <span
            title="Friends"
            className="h-8 px-2.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1"
          >
            <Check className="w-3 h-3" />
            <span className="hidden sm:inline">Friend</span>
          </span>
        ) : fs.status === 'pending' && firebaseUser && fs.recipientId === firebaseUser.uid ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              respondToFriendRequest(fs.id, 'accepted');
            }}
            className="h-8 px-2.5 rounded-full bg-emerald-500 text-black text-[10px] font-black uppercase"
          >
            Accept
          </button>
        ) : fs.status === 'pending' ? (
          <span
            title="Friend request pending"
            className="h-8 w-8 rounded-full bg-white/[0.05] border border-white/[0.1] text-[var(--accent)] flex items-center justify-center"
          >
            <Clock className="w-3.5 h-3.5" />
          </span>
        ) : null}
      </div>
    );
  };

  const renderPublicListCard = (list: CustomList) => {
    const collage = getCollagePosters(list);
    const isLiked = likedPublicListIds.has(list.id);
    const isOwner = Boolean(firebaseUser && list.userId === firebaseUser.uid);

    return (
      <div
        key={`plist_${list.id}`}
        onClick={() => setCurrentView('lists')}
        className="group cursor-pointer rounded-2xl overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 transition-all flex flex-col"
      >
        <div className="h-32 bg-neutral-950 grid grid-cols-4 gap-px overflow-hidden">
          {collage.length > 0 ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <img
                key={idx}
                src={collage[idx % collage.length]}
                alt=""
                referrerPolicy="no-referrer"
                loading="lazy"
                className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
              />
            ))
          ) : (
            <div className="col-span-4 flex items-center justify-center text-white/20">
              <ListOrdered className="w-8 h-8" />
            </div>
          )}
        </div>
        <div className="p-3.5 flex-1 flex flex-col gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
              <Globe className="w-3 h-3" />
              <span>{list.isRanked ? 'Ranked' : 'Collection'}</span>
              <span className="text-[#9BA1A6] font-mono">· {list.mediaIds.length} titles</span>
            </div>
            <h4 className="text-sm font-bold text-white truncate mt-0.5 group-hover:text-[var(--accent)] transition-colors">
              {list.title}
            </h4>
            {list.description && (
              <p className="text-[11px] text-[#9BA1A6] line-clamp-1 mt-0.5">{list.description}</p>
            )}
          </div>
          <div className="mt-auto pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (list.userId) {
                  openUserProfile(list.userId, {
                    uid: list.userId,
                    displayName: list.ownerName || 'Pulse Member',
                    handle: list.ownerHandle || '@member',
                    photoURL:
                      list.ownerAvatar ||
                      `https://ui-avatars.com/api/?name=${encodeURIComponent(
                        list.ownerName || 'Pulse'
                      )}&background=18181b&color=F5C518`,
                    bio: '',
                    favoriteIds: [],
                  });
                }
              }}
              className="flex items-center gap-1.5 min-w-0 hover:opacity-80"
            >
              <img
                src={
                  list.ownerAvatar ||
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(
                    list.ownerName || 'Pulse'
                  )}&background=18181b&color=F5C518`
                }
                alt={list.ownerName || 'Member'}
                referrerPolicy="no-referrer"
                className="w-5 h-5 rounded-full object-cover border border-white/15 shrink-0"
              />
              <span className="text-[11px] font-medium text-[#9BA1A6] truncate">
                {list.ownerName || 'Pulse Member'}
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleLikePublicList(list.id);
                }}
                className={`px-2 py-1 rounded-full text-[11px] font-mono flex items-center gap-1 border transition-colors ${
                  isLiked
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                    : 'bg-white/[0.04] border-white/[0.08] text-[#9BA1A6] hover:text-white'
                }`}
              >
                <Heart className={`w-3 h-3 ${isLiked ? 'fill-current' : ''}`} />
                <span className="tabular-nums">{list.likesCount || 0}</span>
              </button>
              {!isOwner && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void clonePublicList(list);
                  }}
                  title="Clone to My Lists"
                  className="p-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[#9BA1A6] hover:text-[var(--accent)] hover:border-[var(--accent)]/40 transition-colors"
                >
                  <Copy className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Spotlight Search Header */}
      <div className="rounded-3xl bg-gradient-to-b from-white/[0.05] to-[var(--bg-card)]/90 border border-white/[0.08] p-5 sm:p-7 space-y-4 shadow-2xl">
        <div className="text-center max-w-xl mx-auto space-y-1">
          <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
            Search Pulse
          </h2>
          <p className="text-xs sm:text-sm text-[#9BA1A6]">
            Discover films, series, actors, directors, members, and public lists worldwide.
          </p>
        </div>

        {/* Elevated Spotlight Input */}
        <div className="relative max-w-2xl mx-auto">
          <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--accent)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              activeTab === 'members'
                ? 'Search members by @username or display name...'
                : activeTab === 'lists'
                ? 'Filter public community lists...'
                : 'Search movies, TV shows, people, @members, or lists...'
            }
            className="w-full pl-12 pr-12 py-3.5 rounded-2xl bg-black/75 border border-white/[0.14] text-white placeholder:text-[#9BA1A6] text-sm sm:text-base focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 shadow-xl transition-all"
            autoFocus
          />
          <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-2">
            {(isSearching || isSearchingMembers) && (
              <Loader2 className="w-4 h-4 text-[var(--accent)] animate-spin" />
            )}
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-[#9BA1A6] hover:text-white transition-colors"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Quick-Filter Category Chips */}
        <div className="flex items-center justify-start sm:justify-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { id: 'all', label: `All${hasQuery ? ` (${totalMatches})` : ''}`, icon: Sparkles },
              {
                id: 'movie',
                label: `Movies${hasQuery ? ` (${searchResults.movies.length})` : ''}`,
                icon: Film,
              },
              {
                id: 'tv',
                label: `Series${hasQuery ? ` (${searchResults.series.length})` : ''}`,
                icon: Tv,
              },
              {
                id: 'actors',
                label: `People${hasQuery ? ` (${searchResults.actors.length})` : ''}`,
                icon: User,
              },
              {
                id: 'members',
                label: `Members${firebaseUser && displayedMembers.length > 0 ? ` (${displayedMembers.length})` : ''}`,
                icon: Users,
              },
              {
                id: 'lists',
                label: `Public Lists${matchingPublicLists.length > 0 ? ` (${matchingPublicLists.length})` : ''}`,
                icon: Globe,
              },
            ] as const
          ).map((chip) => {
            const Icon = chip.icon;
            const active = activeTab === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveTab(chip.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95 border ${
                  active
                    ? 'bg-[var(--accent)] text-black border-[var(--accent)] shadow-md shadow-amber-500/15'
                    : 'bg-white/[0.04] text-[#9BA1A6] border-white/[0.08] hover:text-white hover:border-white/[0.2]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>

        {/* Instant Trending Chips when query is empty */}
        {!hasQuery && activeTab !== 'members' && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
            <span className="text-[11px] font-semibold text-[#9BA1A6] mr-1">Try:</span>
            {TRENDING_CHIPS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setQuery(term);
                  if (activeTab === 'lists') setActiveTab('all');
                }}
                className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-[11px] font-medium text-zinc-200 hover:text-[var(--accent)] transition-colors"
              >
                {term}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* PUBLIC LISTS TAB */}
      {activeTab === 'lists' ? (
        matchingPublicLists.length === 0 ? (
          <div className="p-12 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl text-center space-y-2">
            <Globe className="w-8 h-8 text-white/25 mx-auto" />
            <p className="text-sm font-bold text-white">
              {hasQuery ? `No public lists matching "${trimmedQuery}"` : 'No public lists yet'}
            </p>
            <p className="text-xs text-[#9BA1A6]">
              Publish a list from the Lists tab to share it with the Pulse community.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {matchingPublicLists.map(renderPublicListCard)}
          </div>
        )
      ) : activeTab === 'members' ? (
        /* MEMBERS TAB VIEW */
        !firebaseUser ? (
          <div className="p-10 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl text-center space-y-3">
            <Users className="w-8 h-8 text-[var(--accent)] mx-auto" />
            <h3 className="text-base font-bold text-white">Sign in to discover Pulse members</h3>
            <p className="text-xs text-[#9BA1A6] max-w-md mx-auto">
              Search people by @username or display name, follow their logs, and add friends.
            </p>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="mt-2 px-5 py-2.5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 transition-transform active:scale-95"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In or Create Account</span>
            </button>
          </div>
        ) : !hasValidMemberQuery ? (
          <div className="p-12 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl text-center space-y-2">
            <Users className="w-7 h-7 text-[var(--accent)] mx-auto opacity-80" />
            <p className="text-sm font-semibold text-white">Find Pulse Members</p>
            <p className="text-xs text-[#9BA1A6] max-w-md mx-auto">
              Type at least 2 characters to search members by @username or display name.
            </p>
          </div>
        ) : isSearchingMembers && displayedMembers.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={`mem_skel_${idx}`}
                className="p-4 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl flex items-center gap-3 animate-pulse"
              >
                <div className="w-12 h-12 rounded-full bg-white/[0.08] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 bg-white/[0.08] rounded" />
                  <div className="h-3 w-24 bg-white/[0.05] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : displayedMembers.length === 0 ? (
          <div className="p-12 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl text-center space-y-1.5">
            <Users className="w-7 h-7 text-white/25 mx-auto" />
            <p className="text-sm font-semibold text-white">
              No members matching &ldquo;{trimmedQuery}&rdquo;
            </p>
            <p className="text-xs text-[#9BA1A6]">
              Double check the @username handle or invite them to join Pulse.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {displayedMembers.map((member) => (
              <div
                key={member.uid}
                onClick={() => openUserProfile(member.uid, member)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openUserProfile(member.uid, member);
                  }
                }}
                className="p-4 bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 rounded-2xl flex items-center justify-between gap-3 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={member.photoURL}
                    alt={member.displayName}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                        member.displayName
                      )}&background=18181b&color=F5C518`;
                    }}
                    className={`w-12 h-12 rounded-full object-cover object-[50%_18%] shrink-0 ${
                      member.isPro
                        ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-black'
                        : 'border border-white/[0.15]'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-sm font-bold text-white truncate hover:text-[var(--accent)] transition-colors">
                        {member.displayName}
                      </h4>
                      {member.isPro && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--accent)]/20 border border-[var(--accent)]/40 text-[var(--accent)] text-[9px] font-black uppercase tracking-wider shrink-0">
                          +
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-mono text-[var(--accent)] block truncate">
                      {member.handle}
                    </span>
                    {member.bio && (
                      <p className="text-[11px] text-[#9BA1A6] truncate mt-0.5">{member.bio}</p>
                    )}
                  </div>
                </div>
                {renderMemberActionButtons(member)}
              </div>
            ))}
          </div>
        )
      ) : hasQuery ? (
        isSearching && totalMatches === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 md:gap-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={`search_skel_${idx}`}
                className="rounded-xl overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] animate-pulse"
              >
                <div className="w-full aspect-[2/3] bg-white/[0.05]" />
                <div className="p-3 space-y-2">
                  <div className="h-3.5 bg-white/[0.08] w-3/4 rounded" />
                  <div className="h-3 bg-white/[0.05] w-1/3 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Inline Member Matches inside All tab when logged in */}
            {activeTab === 'all' && firebaseUser && displayedMembers.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[var(--accent)]" />
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                      Members ({displayedMembers.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('members')}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {displayedMembers.slice(0, 4).map((member) => (
                    <div
                      key={`all_mem_${member.uid}`}
                      onClick={() => openUserProfile(member.uid, member)}
                      className="p-3.5 bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={member.photoURL}
                          alt={member.displayName}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
                        />
                        <div className="min-w-0">
                          <h4 className="text-sm font-bold text-white truncate">
                            {member.displayName}
                          </h4>
                          <span className="text-xs font-mono text-[var(--accent)] block truncate">
                            {member.handle}
                          </span>
                        </div>
                      </div>
                      {renderMemberActionButtons(member)}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Films */}
            {(activeTab === 'all' || activeTab === 'movie') && searchResults.movies.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-2">
                  <Film className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Movies ({searchResults.movies.length})
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 md:gap-5">
                  {searchResults.movies.map((media) => (
                    <MediaCard key={`movie_${media.id}`} media={media} />
                  ))}
                </div>
              </section>
            )}

            {/* TV Series */}
            {(activeTab === 'all' || activeTab === 'tv') && searchResults.series.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-2">
                  <Tv className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    TV Series ({searchResults.series.length})
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 md:gap-5">
                  {searchResults.series.map((media) => (
                    <MediaCard key={`series_${media.id}`} media={media} />
                  ))}
                </div>
              </section>
            )}

            {/* People */}
            {(activeTab === 'all' || activeTab === 'actors') && visibleActors.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-2">
                  <User className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    People ({visibleActors.length})
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {visibleActors.map((actor) => (
                    <button
                      key={actor.id}
                      type="button"
                      onClick={() =>
                        openActorProfile(actor.name, {
                          personId: actor.id,
                          photoUrl: actor.photoUrl,
                          knownFor: actor.knownFor,
                        })
                      }
                      className="group flex items-center gap-3 p-3 bg-[var(--bg-card)] hover:bg-[var(--bg-elevated)] border border-[var(--border-color)] hover:border-[var(--accent)] rounded-2xl text-left transition-all active:scale-[0.99]"
                    >
                      <img
                        src={actor.photoUrl}
                        alt={actor.name}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                            actor.name
                          )}&background=18181b&color=F5C518&size=185&bold=true`;
                        }}
                        className="w-12 h-12 rounded-full object-cover object-[50%_18%] border border-white/[0.15] shrink-0 group-hover:border-[var(--accent)] transition-colors"
                      />
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-white block truncate group-hover:text-[var(--accent)] transition-colors">
                          {actor.name}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)] block mt-0.5 opacity-90">
                          {actor.knownFor === 'Directing' ? 'Director' : actor.knownFor || 'Actor'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Matching Public Lists in All tab */}
            {activeTab === 'all' && matchingPublicLists.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-2">
                  <Globe className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Public Lists ({matchingPublicLists.length})
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {matchingPublicLists.slice(0, 6).map(renderPublicListCard)}
                </div>
              </section>
            )}

            {/* Empty search state */}
            {!isSearching &&
              ((activeTab === 'all' && totalMatches === 0 && displayedMembers.length === 0) ||
                (activeTab === 'movie' && searchResults.movies.length === 0) ||
                (activeTab === 'tv' && searchResults.series.length === 0) ||
                (activeTab === 'actors' && visibleActors.length === 0)) && (
                <div className="p-16 bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl text-center">
                  <p className="text-sm text-white font-semibold">
                    No results found for &ldquo;{query}&rdquo;
                  </p>
                  <p className="text-xs text-[#9BA1A6] mt-1">
                    Try searching by original title, director, actor, or switch category chips.
                  </p>
                </div>
              )}
          </div>
        )
      ) : (
        /* Default View when no query is typed */
        <div className="space-y-8">
          {publicLists.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[var(--accent)]" />
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Featured Public Lists
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('lists')}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  Browse all
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {publicLists.slice(0, 3).map(renderPublicListCard)}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Popular in Catalog
              </h3>
              <span className="text-[11px] text-[#9BA1A6] font-mono tabular-nums">
                {mediaList.length} indexed titles
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
              {mediaList.slice(0, 15).map((media) => (
                <MediaCard key={media.id} media={media} />
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
