import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaCard } from '../components/MediaCard';
import { ACTORS_DATA } from '../data/actorsData';
import { MediaItem, PublicMemberSummary } from '../types';
import { getCached, setCached } from '../lib/mediaCache';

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

export const SearchView: React.FC = () => {
  const {
    mediaList,
    upsertMediaItems,
    openActorProfile,
    firebaseUser,
    setAuthModalOpen,
    communityMembers,
    searchCommunityMembers,
    getFriendshipWithUser,
    sendFriendRequest,
    respondToFriendRequest,
  } = useApp();

  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'movie' | 'tv' | 'actors' | 'members'>('all');
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchingMembers, setIsSearchingMembers] = useState(false);
  const [memberResults, setMemberResults] = useState<PublicMemberSummary[]>([]);

  const [searchResults, setSearchResults] = useState<CachedSearchPayload>({
    movies: [],
    series: [],
    actors: [],
  });

  // Search Members via Firestore when on Members tab or when query changes while signed in
  useEffect(() => {
    if (activeTab !== 'members' && !query.trim()) return;
    if (!firebaseUser) {
      setMemberResults([]);
      return;
    }

    let cancelled = false;
    setIsSearchingMembers(true);
    const timer = setTimeout(() => {
      searchCommunityMembers(query)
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
    const cacheKey = `search_multi_v2_${qLower}`;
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
      const formatItems = (list: any[], type: 'movie' | 'tv'): MediaItem[] =>
        (list || []).map((m: any) => {
          const imdbScore = m.imdbRating || m.rating || 8.0;
          const rtScore = Math.min(99, Math.max(68, Math.round(imdbScore * 10.2 - 2)));
          const idKey = String(m.imdbId || m.id);
          const rawNum = Number(m.tmdbId || m.id);
          const tmdbId = Number.isFinite(rawNum) && rawNum > 0 ? rawNum : 0;
          const hasValidImdb = Boolean(m.imdbId && String(m.imdbId).startsWith('tt'));

          return {
            id: idKey,
            tmdbId,
            imdbId: hasValidImdb ? String(m.imdbId) : undefined,
            title: m.title,
            mediaType: type,
            releaseYear: m.releaseYear || 2024,
            runtimeMinutes: m.runtimeMinutes || (type === 'tv' ? 45 : 120),
            genres: m.genres || [type === 'movie' ? 'Cinema' : 'Series'],
            director: m.director || '',
            overview: m.overview || 'Synopsis from global archive.',
            posterUrl:
              m.posterUrl ||
              (hasValidImdb
                ? `https://images.metahub.space/poster/medium/${m.imdbId}/img`
                : 'https://images.tmdb.org/t/p/w342/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg'),
            backdropUrl:
              m.backdropUrl ||
              (hasValidImdb ? `https://images.metahub.space/background/medium/${m.imdbId}/img` : ''),
            logoUrl: hasValidImdb ? `https://images.metahub.space/logo/medium/${m.imdbId}/img` : undefined,
            rating: imdbScore,
            voteCount: m.voteCount || 1000,
            imdbRating: imdbScore,
            rottenTomatoes: rtScore,
            trailerYoutubeId: '',
            streamingPlatforms: ['Netflix', 'Max', 'Apple TV+', 'Prime Video'].slice(0, 3),
            cast: [],
          };
        });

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
        const res = await fetch(`/api/media/search?query=${encodeURIComponent(trimmed)}`);
        if (!cancelled && res.ok) {
          const data = await res.json();

          const apiMovies = formatItems(
            data.movies || (data.results || []).filter((r: any) => r.type === 'movie'),
            'movie'
          );
          const apiSeries = formatItems(
            data.series || (data.results || []).filter((r: any) => r.type === 'tv'),
            'tv'
          );

          const mergeById = (primary: MediaItem[], fallback: MediaItem[]) => {
            const seen = new Set(primary.map((i) => i.id));
            return [...primary, ...fallback.filter((f) => !seen.has(f.id))];
          };

          const movies = mergeById(
            apiMovies,
            localMatches.filter((m) => m.mediaType === 'movie')
          );
          const series = mergeById(
            apiSeries,
            localMatches.filter((m) => m.mediaType === 'tv')
          );

          const apiActorMatches: SearchPersonItem[] = (data.actors || []).map((a: any) => ({
            id: String(a.id || a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')),
            name: a.name,
            photoUrl:
              a.photoUrl ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(a.name)}&background=18181b&color=F5C518&size=185&bold=true`,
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
        } else if (!cancelled) {
          setSearchResults({
            movies: localMatches.filter((m) => m.mediaType === 'movie'),
            series: localMatches.filter((m) => m.mediaType === 'tv'),
            actors: localActorMatches,
          });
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

  const hasQuery = query.trim().length > 0;
  // In 'all', exclude photoless/low-popularity people unless on explicit 'actors' tab
  const actorsForAllTab = searchResults.actors.filter(
    (a) => a.hasPhoto !== false && (a.popularity === undefined || a.popularity >= 1.0)
  );
  const visibleActors = activeTab === 'all' ? actorsForAllTab : searchResults.actors;

  const totalMatches =
    searchResults.movies.length + searchResults.series.length + actorsForAllTab.length;
  const displayedMembers = hasQuery ? memberResults : memberResults.length > 0 ? memberResults : communityMembers;

  const renderMemberActionButton = (member: PublicMemberSummary) => {
    const fs = getFriendshipWithUser(member.uid);
    if (!fs) {
      return (
        <button
          type="button"
          onClick={() => sendFriendRequest(member)}
          className="h-9 px-3.5 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Add Friend</span>
        </button>
      );
    }

    if (fs.status === 'accepted') {
      return (
        <span className="h-9 px-3 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 shrink-0">
          <UserCheck className="w-3.5 h-3.5" />
          <span>Friends</span>
        </span>
      );
    }

    if (fs.status === 'pending' && firebaseUser && fs.recipientId === firebaseUser.uid) {
      return (
        <button
          type="button"
          onClick={() => respondToFriendRequest(fs.id, 'accepted')}
          className="h-9 px-3.5 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 shrink-0"
        >
          <Check className="w-3.5 h-3.5 stroke-[3]" />
          <span>Accept</span>
        </button>
      );
    }

    if (fs.status === 'pending') {
      return (
        <span className="h-9 px-3 rounded-full bg-white/[0.06] border border-white/[0.15] text-[#9BA1A6] text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 shrink-0">
          <Clock className="w-3.5 h-3.5 text-[#F5C518]" />
          <span>Pending</span>
        </span>
      );
    }

    return (
      <button
        type="button"
        onClick={() => sendFriendRequest(member)}
        className="h-9 px-3.5 rounded-full bg-white/[0.08] hover:bg-[#F5C518] hover:text-black text-white text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all shrink-0"
      >
        <UserPlus className="w-3.5 h-3.5" />
        <span>Add Friend</span>
      </button>
    );
  };

  return (
    <div className="-mt-4 space-y-3.5 animate-in fade-in duration-300">
      {/* Universal Search Header */}
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
        <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight uppercase">
          Universal Search
        </h2>
        <p className="text-xs text-[#9BA1A6]">
          Search worldwide movies, TV series, creators, and CinePulse members
        </p>
      </div>

      {/* Dynamic Keystroke Search Bar */}
      <div className="relative">
        <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA1A6]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            activeTab === 'members'
              ? 'Search CinePulse members by @username or name...'
              : 'Search movies, shows, actors, or @members...'
          }
          className="w-full pl-10 pr-10 py-2.5 bg-[#0a0a0c] border border-white/[0.15] text-white placeholder:text-[#9BA1A6] text-sm focus:outline-none focus:border-[#F5C518] shadow-xl transition-colors"
          autoFocus
        />
        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-2">
          {(isSearching || isSearchingMembers) && (
            <Loader2 className="w-4 h-4 text-[#F5C518] animate-spin" />
          )}
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[#9BA1A6] hover:text-white"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#0a0a0c] border border-white/[0.08] w-full sm:w-fit overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('all')}
          className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'all'
              ? 'bg-[#F5C518] text-black font-black'
              : 'text-[#9BA1A6] hover:text-white'
          }`}
        >
          All {hasQuery && `(${totalMatches})`}
        </button>
        <button
          onClick={() => setActiveTab('movie')}
          className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'movie'
              ? 'bg-[#F5C518] text-black font-black'
              : 'text-[#9BA1A6] hover:text-white'
          }`}
        >
          Movies {hasQuery && `(${searchResults.movies.length})`}
        </button>
        <button
          onClick={() => setActiveTab('tv')}
          className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'tv'
              ? 'bg-[#F5C518] text-black font-black'
              : 'text-[#9BA1A6] hover:text-white'
          }`}
        >
          TV Series {hasQuery && `(${searchResults.series.length})`}
        </button>
        <button
          onClick={() => setActiveTab('actors')}
          className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
            activeTab === 'actors'
              ? 'bg-[#F5C518] text-black font-black'
              : 'text-[#9BA1A6] hover:text-white'
          }`}
        >
          People {hasQuery && `(${searchResults.actors.length})`}
        </button>
        <button
          onClick={() => setActiveTab('members')}
          className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            activeTab === 'members'
              ? 'bg-[#F5C518] text-black font-black'
              : 'text-[#9BA1A6] hover:text-white'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Members {firebaseUser && displayedMembers.length > 0 ? `(${displayedMembers.length})` : ''}</span>
        </button>
      </div>

      {/* MEMBERS TAB VIEW */}
      {activeTab === 'members' ? (
        !firebaseUser ? (
          <div className="p-10 bg-[#0a0a0c] border border-white/[0.1] rounded-2xl text-center space-y-3">
            <Users className="w-8 h-8 text-[#F5C518] mx-auto" />
            <h3 className="text-base font-bold text-white">Sign in to discover CinePulse members</h3>
            <p className="text-xs text-[#9BA1A6] max-w-md mx-auto">
              Search friends by @username or display name, send friend requests, and follow their film &amp; TV activity feed.
            </p>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="mt-2 px-5 py-2.5 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 transition-transform active:scale-95"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In or Create Account</span>
            </button>
          </div>
        ) : isSearchingMembers && displayedMembers.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={`mem_skel_${idx}`}
                className="p-4 bg-[#0a0a0c] border border-white/[0.08] rounded-xl flex items-center gap-3 animate-pulse"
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
          <div className="p-12 bg-[#0a0a0c] border border-white/[0.08] rounded-2xl text-center space-y-1.5">
            <Users className="w-7 h-7 text-white/25 mx-auto" />
            <p className="text-sm font-semibold text-white">
              {hasQuery ? `No members matching "${query}"` : 'No other registered members found yet'}
            </p>
            <p className="text-xs text-[#9BA1A6]">
              Invite a friend to sign up on CinePulse and they will appear right here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {displayedMembers.map((member) => (
              <div
                key={member.uid}
                className="p-4 bg-[#0a0a0c] border border-white/[0.08] hover:border-white/[0.2] rounded-xl flex items-center justify-between gap-3 transition-colors"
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
                    className="w-12 h-12 rounded-full object-cover border border-white/[0.15] shrink-0"
                  />
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-white truncate">{member.displayName}</h4>
                    <span className="text-xs font-mono text-[#F5C518] block truncate">
                      {member.handle}
                    </span>
                    {member.bio && (
                      <p className="text-[11px] text-[#9BA1A6] truncate mt-0.5">{member.bio}</p>
                    )}
                  </div>
                </div>
                {renderMemberActionButton(member)}
              </div>
            ))}
          </div>
        )
      ) : hasQuery ? (
        /* MULTI-CATEGORY MEDIA SEARCH: FILMS & SERIES FIRST, THEN FILTERED PEOPLE */
        isSearching && totalMatches === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 md:gap-5">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={`search_skel_${idx}`}
                className="bg-[#0a0a0c] border border-white/[0.08] animate-pulse"
              >
                <div className="w-full aspect-[2/3] bg-white/[0.05]" />
                <div className="p-3 space-y-2">
                  <div className="h-3.5 bg-white/[0.08] w-3/4" />
                  <div className="h-3 bg-white/[0.05] w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-8">
            {/* 1. Films Category (Prioritized First) */}
            {(activeTab === 'all' || activeTab === 'movie') && searchResults.movies.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 border-b border-white/[0.08] pb-2">
                  <Film className="w-4 h-4 text-[#F5C518]" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Films ({searchResults.movies.length})
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 md:gap-5">
                  {searchResults.movies.map((media) => (
                    <MediaCard key={`movie_${media.id}`} media={media} />
                  ))}
                </div>
              </section>
            )}

            {/* 2. TV Series Category */}
            {(activeTab === 'all' || activeTab === 'tv') && searchResults.series.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 border-b border-white/[0.08] pb-2">
                  <Tv className="w-4 h-4 text-[#F5C518]" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    TV Series &amp; Shows ({searchResults.series.length})
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4 md:gap-5">
                  {searchResults.series.map((media) => (
                    <MediaCard key={`series_${media.id}`} media={media} />
                  ))}
                </div>
              </section>
            )}

            {/* 3. Actors & Directors (Below Movies/TV in All tab; excludes photoless obscure results in All) */}
            {(activeTab === 'all' || activeTab === 'actors') && visibleActors.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 border-b border-white/[0.08] pb-2">
                  <User className="w-4 h-4 text-[#F5C518]" />
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                    Actors &amp; Directors ({visibleActors.length})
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
                      className="group flex items-center gap-3 p-3 bg-[#0a0a0c] hover:bg-black border border-white/[0.08] hover:border-[#F5C518] rounded-xl text-left transition-all active:scale-[0.99]"
                    >
                      <img
                        src={actor.photoUrl}
                        alt={actor.name}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          const target = e.target as HTMLImageElement;
                          target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(actor.name)}&background=18181b&color=F5C518&size=185&bold=true`;
                        }}
                        className="w-12 h-12 rounded-full object-cover object-top border border-white/[0.15] shrink-0 group-hover:border-[#F5C518] transition-colors"
                      />
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-white block truncate group-hover:text-[#F5C518] transition-colors">
                          {actor.name}
                        </span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F5C518]/85 block mt-0.5">
                          {actor.knownFor === 'Directing' ? 'Director' : actor.knownFor || 'Actor'}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Empty search state */}
            {!isSearching &&
              ((activeTab === 'all' && totalMatches === 0) ||
                (activeTab === 'movie' && searchResults.movies.length === 0) ||
                (activeTab === 'tv' && searchResults.series.length === 0) ||
                (activeTab === 'actors' && visibleActors.length === 0)) && (
                <div className="p-16 bg-[#0a0a0c] border border-white/[0.08] text-center">
                  <p className="text-sm text-white font-semibold">
                    No worldwide records found for &ldquo;{query}&rdquo;
                  </p>
                  <p className="text-xs text-[#9BA1A6] mt-1">
                    Try searching by original title, director, character, or switch tabs.
                  </p>
                </div>
              )}
          </div>
        )
      ) : (
        /* Default Discovery Catalog when no query is typed */
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              Popular in Global Archive
            </h3>
            <span className="text-[11px] text-[#9BA1A6] font-mono">{mediaList.length} indexed titles</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
            {mediaList.slice(0, 15).map((media) => (
              <MediaCard key={media.id} media={media} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
