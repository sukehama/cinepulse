import React, { useState, useEffect } from 'react';
import {
  Download,
  Edit3,
  Star,
  Film,
  Tv,
  Clock,
  Heart,
  Plus,
  ListOrdered,
  X,
  Search,
  RefreshCw,
  Trash2,
  ExternalLink,
  Check,
  Users,
  UserPlus,
  UserCheck,
  UserX,
  Clock as ClockIcon,
  LogIn,
  ShieldCheck,
  Sparkles,
  Crown,
  Shield,
  CheckCircle2,
  BarChart3,
  Globe,
  Lock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CinemaAnalyticsView } from '../components/CinemaAnalyticsView';
import { HeartbeatPulseSvg } from '../components/HeartbeatPulseSvg';
import { MediaItem, PublicMemberSummary } from '../types';

export const ProfileView: React.FC = () => {
  const {
    currentUser,
    updateProfile,
    setShowcaseModalOpen,
    setPulsePlusModalOpen,
    getMediaById,
    mediaList,
    openMediaDetail,
    fetchAndOpenMediaById,
    resolvePosterUrl,
    watchHistory,
    updateTopFourSlot,
    saveTopFourSlots,
    customLists,
    setCurrentView,
    searchUniversalCatalog,
    firebaseUser,
    setAuthModalOpen,
    acceptedFriends,
    incomingFriendRequests,
    outgoingFriendRequests,
    followingList,
    toggleFollow,
    searchCommunityMembers,
    getFriendshipWithUser,
    sendFriendRequest,
    respondToFriendRequest,
    removeFriend,
    openUserProfile,
    deleteWatchEntry,
    getCommunityUserScore,
    isAdmin,
    appConfig,
    setAdminModalOpen,
    setWrappedModalOpen,
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState<
    'overview' | 'analytics' | 'lists' | 'diary' | 'friends' | 'following'
  >('overview');
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(currentUser.name);
  const [handleInput, setHandleInput] = useState(currentUser.handle);
  const [bio, setBio] = useState(currentUser.bio);
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl);
  const [bannerUrl, setBannerUrl] = useState(currentUser.bannerUrl);

  // Friends search state
  const [friendSearchQuery, setFriendSearchQuery] = useState('');
  const [friendSearchResults, setFriendSearchResults] = useState<PublicMemberSummary[]>([]);
  const [isSearchingFriends, setIsSearchingFriends] = useState(false);

  // Top 4 Favorites interactive state
  const [isFavoritePickerOpen, setIsFavoritePickerOpen] = useState(false);
  const [favSearchQuery, setFavSearchQuery] = useState('');
  const [livePickerResults, setLivePickerResults] = useState<MediaItem[]>([]);
  const [isSearchingFavs, setIsSearchingFavs] = useState(false);
  const [draftItems, setDraftItems] = useState<MediaItem[]>([]);
  const [activeSlotTarget, setActiveSlotTarget] = useState<number | null>(null);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [pickerWarning, setPickerWarning] = useState<string | null>(null);

  useEffect(() => {
    setName(currentUser.name);
    setHandleInput(currentUser.handle);
    setBio(currentUser.bio);
    setAvatarUrl(currentUser.avatarUrl);
    setBannerUrl(currentUser.bannerUrl);
  }, [currentUser]);

  useEffect(() => {
    if (activeSubTab !== 'friends' || !firebaseUser) return;
    const trimmed = friendSearchQuery.trim();
    if (trimmed.length < 2) {
      setFriendSearchResults([]);
      setIsSearchingFriends(false);
      return;
    }
    let cancelled = false;
    setIsSearchingFriends(true);
    const t = setTimeout(() => {
      searchCommunityMembers(trimmed)
        .then((res) => {
          if (!cancelled) setFriendSearchResults(res);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingFriends(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [activeSubTab, friendSearchQuery, firebaseUser]);

  const favoriteIds = (currentUser.favoriteFourIds || []).slice(0, 4);
  const isPro = Boolean(currentUser.isPro);
  const streakDays = currentUser.streakDays ?? 0;
  const shieldsTotal = currentUser.shieldsTotal ?? (isPro ? 3 : 1);
  const streakShields = currentUser.streakShields ?? shieldsTotal;

  const resolveSlotItem = (slotIdx: number): MediaItem | undefined => {
    const tf = currentUser.topFour?.[slotIdx];
    const slotId = favoriteIds[slotIdx] || tf?.id;
    const fromCatalog = slotId ? getMediaById(slotId) : undefined;
    if (fromCatalog) return fromCatalog;
    if (tf) {
      return {
        id: tf.id,
        imdbId: tf.imdbId,
        tmdbId: tf.tmdbId ?? 0,
        title: tf.title,
        mediaType: tf.mediaType,
        posterUrl: tf.posterUrl,
        backdropUrl: tf.posterUrl,
        releaseYear: tf.releaseYear,
        runtimeMinutes: 0,
        director: '',
        genres: [],
        overview: '',
        rating: 0,
        voteCount: 0,
        imdbRating: 0,
        trailerYoutubeId: '',
        streamingPlatforms: [],
        cast: [],
      };
    }
    return undefined;
  };

  const getCurrentTopFourItems = (): MediaItem[] => {
    const items: MediaItem[] = [];
    for (let i = 0; i < 4; i++) {
      const resolved = resolveSlotItem(i);
      if (resolved) items.push(resolved);
    }
    return items;
  };

  const openFavoritePicker = (slotIdx: number | null = null) => {
    setDraftItems(getCurrentTopFourItems());
    setActiveSlotTarget(slotIdx);
    setSelectedSlotIdx(null);
    setPickerWarning(null);
    setFavSearchQuery('');
    setLivePickerResults([]);
    setIsFavoritePickerOpen(true);
  };

  const handlePickFavoriteMedia = async (media: MediaItem) => {
    setPickerWarning(null);

    // Direct instant single-slot assignment or swap -> 0ms close & immediate persist
    if (activeSlotTarget !== null) {
      await updateTopFourSlot(activeSlotTarget, media);
      setIsFavoritePickerOpen(false);
      setActiveSlotTarget(null);
      setFavSearchQuery('');
      setLivePickerResults([]);
      return;
    }

    // Batch "Edit Top 4" toggle mode
    setDraftItems((prev) => {
      if (prev.some((m) => m.id === media.id)) {
        return prev.filter((m) => m.id !== media.id);
      }
      if (prev.length >= 4) {
        setPickerWarning('All 4 slots are filled. Tap a selected title to deselect it first.');
        return prev;
      }
      return [...prev, media];
    });
  };

  const handleSaveTopFour = async () => {
    await saveTopFourSlots(draftItems);
    setIsFavoritePickerOpen(false);
    setActiveSlotTarget(null);
    setPickerWarning(null);
  };

  const handleRemoveSlot = async (slotIdx: number) => {
    await updateTopFourSlot(slotIdx, null);
    setSelectedSlotIdx(null);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedHandle = handleInput.trim().replace(/\s+/g, '');
    const formattedHandle = cleanedHandle
      ? cleanedHandle.startsWith('@')
        ? cleanedHandle
        : `@${cleanedHandle}`
      : currentUser.handle;

    updateProfile({
      name: name.trim() || currentUser.name,
      handle: formattedHandle,
      bio: bio.trim(),
      avatarUrl: avatarUrl.trim() || currentUser.avatarUrl,
      bannerUrl: bannerUrl.trim() || currentUser.bannerUrl,
    });
    setIsEditing(false);
  };

  const normalizedFavQuery = favSearchQuery.trim().toLowerCase();
  const localFavMatches = normalizedFavQuery
    ? mediaList.filter((m) => m.title.toLowerCase().includes(normalizedFavQuery))
    : mediaList.slice(0, 12);

  const pickerResults: MediaItem[] = (() => {
    if (!normalizedFavQuery) return localFavMatches;
    const merged: MediaItem[] = [];
    const seen = new Set<string>();
    for (const item of [...livePickerResults, ...localFavMatches]) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
    return merged;
  })();

  useEffect(() => {
    if (!isFavoritePickerOpen) return;
    const q = favSearchQuery.trim();
    if (q.length < 2) {
      setLivePickerResults([]);
      setIsSearchingFavs(false);
      return;
    }
    let cancelled = false;
    setIsSearchingFavs(true);
    const t = setTimeout(() => {
      searchUniversalCatalog(q)
        .then((res) => {
          if (!cancelled) setLivePickerResults(res);
        })
        .finally(() => {
          if (!cancelled) setIsSearchingFavs(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [favSearchQuery, isFavoritePickerOpen]);

  return (
    <div className="space-y-8 view-enter">
      {/* WIDE CINEMATIC BANNER HEADER */}
      <section className="relative overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] transition-colors">
        <div className="relative h-48 sm:h-64 md:h-72 w-full overflow-hidden bg-black">
          <img
            src={currentUser.bannerUrl}
            alt="Profile Banner"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-65"
            onError={(e) => {
              (e.target as HTMLImageElement).src =
                'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80';
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg-card)] via-[var(--bg-card)]/40 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-r from-[var(--bg-card)]/80 via-transparent to-[var(--bg-card)]/80" />
        </div>

        <div className="relative px-5 sm:px-8 pb-6 -mt-14 sm:-mt-16 space-y-5">
          {/* Row 1: Overlapping Avatar + Name/Handle + Social Counters */}
          <div className="flex flex-col sm:flex-row items-center sm:items-end gap-4 sm:gap-5 text-center sm:text-left">
            <div className="relative shrink-0">
              <div
                className={`p-1 rounded-full transition-all ${
                  isPro
                    ? 'bg-gradient-to-tr from-[#F5C518] via-amber-200 to-[#FACC15] shadow-[0_0_28px_rgba(250,204,21,0.42)]'
                    : 'bg-[var(--bg-card)]'
                }`}
              >
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                      currentUser.name
                    )}&background=18181b&color=F5C518&size=256&bold=true`;
                  }}
                  className="w-28 h-28 sm:w-32 sm:h-32 rounded-full object-cover object-[50%_18%] border-2 border-[var(--bg-card)] bg-black shadow-2xl"
                />
              </div>
              {isPro && (
                <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#F5C518] via-amber-300 to-[#FACC15] text-black text-[9px] font-black uppercase tracking-widest shadow-lg flex items-center gap-1 whitespace-nowrap">
                  <Crown className="w-2.5 h-2.5" />
                  <span>PULSE+</span>
                </span>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2 pb-1">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                  {currentUser.name}
                </h1>
                {isPro && (
                  <span className="px-2 py-0.5 rounded-full bg-[#F5C518]/15 border border-[#F5C518]/60 text-[#FACC15] text-[10px] font-black uppercase tracking-widest shadow-[0_0_14px_rgba(250,204,21,0.22)] inline-flex items-center gap-1">
                    <Crown className="w-3 h-3" />
                    <span>PULSE+</span>
                  </span>
                )}
                <span className="text-xs text-[#9BA1A6] font-mono">{currentUser.handle}</span>
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs font-mono">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('following')}
                  className="text-[#9BA1A6] hover:text-white transition-colors tabular-nums"
                >
                  <span className="text-white font-black">{followingList.length}</span> Following
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('friends')}
                  className="text-[#9BA1A6] hover:text-white transition-colors tabular-nums"
                >
                  <span className="text-white font-black">{acceptedFriends.length}</span> Friends
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('lists')}
                  className="text-[#9BA1A6] hover:text-white transition-colors tabular-nums"
                >
                  <span className="text-white font-black">
                    {customLists.filter((l) => l.isPublic).length}
                  </span>{' '}
                  Public Lists
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Clean Bio + Non-Overlapping Action Bar */}
          <div className="pt-4 border-t border-white/[0.07] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <p className="text-xs sm:text-sm text-[#cbd5e1] max-w-2xl leading-relaxed text-center sm:text-left">
              {currentUser.bio ? currentUser.bio.replace(/on CinePulse/gi, 'on Pulse') : 'Cinema enthusiast tracking films and series on Pulse.'}
            </p>

            <div className="flex flex-wrap items-center justify-center sm:justify-start lg:justify-end gap-2 shrink-0">
              <button
                onClick={() => setPulsePlusModalOpen(true)}
                className={`h-9 px-3.5 rounded-full font-black text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                  isPro
                    ? 'bg-gradient-to-r from-[#F5C518] via-amber-300 to-[#FACC15] text-black shadow-[0_0_18px_rgba(250,204,21,0.3)]'
                    : 'bg-[var(--accent)]/15 hover:bg-[var(--accent)] text-[var(--accent)] hover:text-black border border-[var(--accent)]/50'
                }`}
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span>{isPro ? 'Pulse+ Active' : 'Pulse+'}</span>
              </button>

              {(appConfig.wrapped2026Enabled || isAdmin) && (
                <button
                  onClick={() => setWrappedModalOpen(true)}
                  className="h-9 px-3.5 rounded-full bg-[var(--accent)]/15 hover:bg-[var(--accent)] text-[var(--accent)] hover:text-black border border-[var(--accent)]/40 font-black text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>2026 Wrapped</span>
                </button>
              )}

              {isAdmin && (
                <button
                  onClick={() => setAdminModalOpen(true)}
                  className="h-9 px-3.5 rounded-full bg-[var(--bg-canvas)] hover:bg-[var(--accent)] text-[var(--accent)] hover:text-black border border-[var(--accent)] font-black text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Admin</span>
                </button>
              )}

              <button
                onClick={() => setShowcaseModalOpen(true)}
                className="h-9 px-3.5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black font-black text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-transform active:scale-95"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
                <span>Export</span>
              </button>

              <button
                onClick={() => setIsEditing(!isEditing)}
                className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white border border-[var(--border-color)] font-semibold text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <span>{isEditing ? 'Cancel' : 'Edit Profile'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Profile Inline Editor */}
        {isEditing && (
          <form
            onSubmit={handleSaveProfile}
            className="p-6 bg-[var(--bg-canvas)] border-t border-[var(--border-color)] grid grid-cols-1 sm:grid-cols-2 gap-4 view-enter"
          >
            <div>
              <label className="text-xs text-[#9BA1A6] font-semibold block mb-1 uppercase tracking-wider">
                Display Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] px-3 py-2 text-sm text-white focus:outline-none focus:border-[var(--accent)]"
                placeholder="Your Name"
              />
            </div>

            <div>
              <label className="text-xs text-[#9BA1A6] font-semibold block mb-1 uppercase tracking-wider">
                @Username Handle
              </label>
              <input
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-[var(--accent)]"
                placeholder="@cinephile"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs text-[#9BA1A6] font-semibold block mb-1 uppercase tracking-wider">
                Avatar Image URL
              </label>
              <input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] px-3 py-2 text-sm text-white focus:outline-none focus:border-[var(--accent)]"
                placeholder="https://..."
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs text-[#9BA1A6] font-semibold block mb-1 uppercase tracking-wider">
                Banner Background URL
              </label>
              <input
                type="url"
                value={bannerUrl}
                onChange={(e) => setBannerUrl(e.target.value)}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] px-3 py-2 text-sm text-white focus:outline-none focus:border-[var(--accent)]"
                placeholder="https://images.unsplash.com/..."
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs text-[#9BA1A6] font-semibold block mb-1 uppercase tracking-wider">
                Bio / Film Manifesto
              </label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={2}
                className="w-full bg-[var(--bg-card)] border border-[var(--border-color)] px-3 py-2 text-sm text-white focus:outline-none focus:border-[var(--accent)]"
                placeholder="Share your taste in cinema..."
              />
            </div>

            <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="px-4 py-2 text-xs text-[#9BA1A6] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2 bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider"
              >
                Save Profile
              </button>
            </div>
          </form>
        )}
      </section>

      {/* ZERO-STATE INTEGRITY STATISTICAL STRIP */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-color)] transition-colors">
          <div className="flex items-center gap-2 text-xs text-[#9BA1A6] uppercase tracking-wider font-semibold">
            <Film className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Films Logged</span>
          </div>
          <span className="text-2xl sm:text-3xl font-black text-white font-mono mt-1 block tabular-nums">
            {currentUser.stats.totalFilms}
          </span>
        </div>

        <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-color)] transition-colors">
          <div className="flex items-center gap-2 text-xs text-[#9BA1A6] uppercase tracking-wider font-semibold">
            <Tv className="w-3.5 h-3.5 text-amber-200" />
            <span>TV Series</span>
          </div>
          <span className="text-2xl sm:text-3xl font-black text-white font-mono mt-1 block tabular-nums">
            {currentUser.stats.totalShows}
          </span>
        </div>

        <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-color)] transition-colors">
          <div className="flex items-center gap-2 text-xs text-[#9BA1A6] uppercase tracking-wider font-semibold">
            <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Hours Watched</span>
          </div>
          <span className="text-2xl sm:text-3xl font-black text-white font-mono mt-1 block tabular-nums">
            {currentUser.stats.totalHours}h
          </span>
        </div>

        <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-color)] transition-colors">
          <div className="flex items-center gap-2 text-xs text-[#9BA1A6] uppercase tracking-wider font-semibold">
            <Star className="w-3.5 h-3.5 text-[var(--accent)] fill-current" />
            <span>Average Rating</span>
          </div>
          <span className="text-2xl sm:text-3xl font-black text-white font-mono mt-1 block tabular-nums">
            {currentUser.stats.averageRating ? currentUser.stats.averageRating.toFixed(1) : '—'}
          </span>
        </div>
      </section>

      {/* LIVING HEARTBEAT PULSE & STREAK SHIELDS CARD */}
      <section className="p-4 sm:p-5 bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors">
        <div className="flex items-center gap-4 min-w-0">
          <div className="px-3 py-2.5 bg-[var(--bg-canvas)] border border-[var(--border-color)] rounded-xl shrink-0">
            <HeartbeatPulseSvg streak={streakDays} showBpmLabel />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-tight tabular-nums">
                {streakDays}d Daily Pulse Streak
              </h3>
              {currentUser.streakActiveToday ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Logged Today</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.05] border border-[var(--border-color)] text-[#9BA1A6] text-[10px] font-bold uppercase tracking-wider">
                  Log 1 film or episode today to pulse
                </span>
              )}
            </div>
            <p className="text-xs text-[#9BA1A6] mt-1">
              Log any film or episode manually or via Stremio once per day to keep your cinema heartbeat alive.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--border-color)]">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-color)]">
            <Shield className={`w-4 h-4 ${streakShields > 0 ? 'text-[var(--accent)]' : 'text-[#9BA1A6]'}`} />
            <div>
              <span className="text-xs font-mono font-bold text-white tabular-nums block leading-none">
                {streakShields}/{shieldsTotal} Shields
              </span>
              <span className="text-[10px] text-[#9BA1A6] uppercase tracking-wider font-semibold">
                {isPro ? 'Pulse+ Protection' : 'Free Tier'}
              </span>
            </div>
          </div>

          {!isPro && (
            <button
              type="button"
              onClick={() => setPulsePlusModalOpen(true)}
              className="px-3 py-1.5 rounded-full bg-[var(--accent)]/15 hover:bg-[var(--accent)] text-[var(--accent)] hover:text-black border border-[var(--accent)]/40 text-[10px] font-black uppercase tracking-wider transition-colors"
            >
              Get 3 Shields
            </button>
          )}
        </div>
      </section>

      {/* PROFILE SUB-TABS */}
      <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-card)] border border-[var(--border-color)] overflow-x-auto no-scrollbar max-w-full w-fit">
        {(
          [
            { id: 'overview', label: 'Top 4' },
            { id: 'analytics', label: 'Analytics', icon: BarChart3 },
            { id: 'lists', label: `Public Lists (${customLists.length})` },
            { id: 'diary', label: `Recent Diary (${watchHistory.length})` },
            { id: 'following', label: `Following (${followingList.length})` },
            {
              id: 'friends',
              label: `Friends (${acceptedFriends.length})`,
              badge: incomingFriendRequests.length,
            },
          ] as const
        ).map((tab) => {
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                active
                  ? 'bg-[var(--accent)] text-black'
                  : 'text-[#9BA1A6] hover:text-white'
              }`}
            >
              {'icon' in tab && tab.icon && <tab.icon className="w-3.5 h-3.5" />}
              <span>{tab.label}</span>
              {'badge' in tab && tab.badge && tab.badge > 0 ? (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-black ${
                    active ? 'bg-black text-[var(--accent)]' : 'bg-[var(--accent)] text-black'
                  }`}
                >
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* ANALYTICS SUB-TAB (Pulse+ Deep Cinema Analytics) */}
      {activeSubTab === 'analytics' && (
        <section className="view-enter">
          <CinemaAnalyticsView
            history={watchHistory}
            mediaList={mediaList}
            locked={!isPro}
            onUnlockClick={() => setPulsePlusModalOpen(true)}
          />
        </section>
      )}

      {/* FOLLOWING SUB-TAB */}
      {activeSubTab === 'following' && (
        <section className="space-y-4 view-enter">
          <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
            <div>
              <h3 className="text-base font-bold text-white uppercase tracking-tight">
                Following ({followingList.length})
              </h3>
              <p className="text-xs text-[#9BA1A6] mt-0.5">
                Logs, reviews, and public lists from accounts you follow are boosted in Discover.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCurrentView('search')}
              className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-black text-xs font-black uppercase tracking-wider"
            >
              Find People
            </button>
          </div>

          {followingList.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-center space-y-2">
              <Users className="w-8 h-8 text-white/25 mx-auto" />
              <p className="text-sm font-bold text-white">Not following anyone yet</p>
              <p className="text-xs text-[#9BA1A6] max-w-sm mx-auto">
                Tap + Follow on members across Discover, Search, or Public Lists to curate your feed.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {followingList.map((f) => (
                <div
                  key={f.targetUid}
                  onClick={() =>
                    openUserProfile(f.targetUid, {
                      uid: f.targetUid,
                      displayName: f.displayName,
                      handle: f.handle,
                      photoURL: f.photoURL,
                      bio: '',
                      favoriteIds: [],
                    })
                  }
                  className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={f.photoURL}
                      alt={f.displayName}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-white block truncate">
                        {f.displayName}
                      </span>
                      <span className="text-xs font-mono text-[var(--accent)] block truncate">
                        {f.handle}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleFollow({
                        uid: f.targetUid,
                        displayName: f.displayName,
                        handle: f.handle,
                        photoURL: f.photoURL,
                      });
                    }}
                    className="h-8 px-3 rounded-full bg-white/[0.06] hover:bg-rose-950/60 border border-white/[0.12] hover:border-rose-500/40 text-xs font-bold text-[#9BA1A6] hover:text-rose-200 transition-colors shrink-0"
                  >
                    Unfollow
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUB-TAB 1: TOP 4 SHOWCASE */}
      {activeSubTab === 'overview' && (
        <section className="space-y-4 view-enter">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Heart className="w-4 h-4 text-[var(--accent)] fill-current" />
                <h3 className="text-base sm:text-lg font-bold text-white tracking-tight uppercase">
                  Top 4 Showcase
                </h3>
              </div>
              <p className="text-xs text-[#9BA1A6] mt-0.5">
                Tap any slot to add, swap, remove, or inspect your signature favorites
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#9BA1A6] font-mono tabular-nums">
                {getCurrentTopFourItems().length} / 4 Selected
              </span>
              <button
                type="button"
                onClick={() => openFavoritePicker(null)}
                className="px-3 py-1.5 bg-white/[0.06] hover:bg-[var(--accent)] hover:text-black text-white border border-[var(--border-color)] text-[11px] font-bold uppercase tracking-wider transition-colors"
              >
                Edit Top 4
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {[0, 1, 2, 3].map((slotIdx) => {
              const media = resolveSlotItem(slotIdx);
              const isSlotMenuOpen = selectedSlotIdx === slotIdx;

              if (media) {
                return (
                  <div
                    key={`${media.id}_${slotIdx}`}
                    onClick={() =>
                      setSelectedSlotIdx((curr) => (curr === slotIdx ? null : slotIdx))
                    }
                    className={`group relative aspect-[2/3] bg-black border cursor-pointer overflow-hidden transition-all duration-200 ${
                      isSlotMenuOpen
                        ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                        : 'border-[var(--border-color)] hover:border-[var(--accent)]'
                    }`}
                  >
                    <img
                      src={resolvePosterUrl(media.id, media.posterUrl, media)}
                      alt={media.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />

                    {/* Slot Number Badge */}
                    <span className="absolute top-2 left-2 px-2 py-0.5 bg-black/85 backdrop-blur-md border border-white/15 text-[10px] font-mono font-black text-[var(--accent)]">
                      #{slotIdx + 1}
                    </span>

                    {/* Hover gradient metadata on desktop */}
                    {!isSlotMenuOpen && (
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity p-3 flex flex-col justify-end gap-1">
                        <span className="text-xs font-bold text-white block truncate">
                          {media.title}
                        </span>
                        {(getCommunityUserScore(media) ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[var(--accent)] tabular-nums">
                            <Star className="w-2.5 h-2.5 fill-current" />
                            <span>{(getCommunityUserScore(media) ?? 0).toFixed(1)}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Tap Action Overlay (Swap / Remove / View) */}
                    {isSlotMenuOpen && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute inset-0 bg-black/85 backdrop-blur-md p-3 flex flex-col justify-between view-enter"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-[10px] font-mono font-black text-[var(--accent)] uppercase">
                              Slot #{slotIdx + 1}
                            </span>
                            <p className="text-xs font-bold text-white line-clamp-2 leading-snug mt-0.5">
                              {media.title}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedSlotIdx(null)}
                            className="w-6 h-6 bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0"
                            aria-label="Close slot actions"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSlotIdx(null);
                              if (media.overview || media.genres.length > 0) {
                                openMediaDetail(media);
                              } else {
                                fetchAndOpenMediaById(media.id, media.mediaType);
                              }
                            }}
                            className="w-full py-2 px-2.5 bg-white/[0.08] hover:bg-white/[0.16] text-white text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <ExternalLink className="w-3 h-3 text-[var(--accent)]" />
                            <span>View Details</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openFavoritePicker(slotIdx)}
                            className="w-full py-2 px-2.5 bg-[var(--accent)] hover:brightness-110 text-black text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Swap Title</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveSlot(slotIdx)}
                            className="w-full py-2 px-2.5 bg-rose-950/60 hover:bg-rose-900/80 border border-rose-500/30 text-rose-200 text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div
                  key={`empty_fav_${slotIdx}`}
                  onClick={() => openFavoritePicker(slotIdx)}
                  className="aspect-[2/3] bg-[var(--bg-card)] border border-dashed border-[var(--border-color)] hover:border-[var(--accent)] flex flex-col items-center justify-center p-4 text-center cursor-pointer transition-colors group"
                >
                  <div className="w-10 h-10 bg-[var(--bg-canvas)] flex items-center justify-center border border-[var(--border-color)] group-hover:border-[var(--accent)] transition-colors mb-2">
                    <Plus className="w-5 h-5 text-[#9BA1A6] group-hover:text-[var(--accent)]" />
                  </div>
                  <span className="text-xs font-bold text-white">+ Add Favorite</span>
                  <span className="text-[10px] text-[#9BA1A6] mt-0.5">Slot #{slotIdx + 1}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SUB-TAB 2: PROFILE LISTS OVERVIEW */}
      {activeSubTab === 'lists' && (
        <section className="space-y-4 view-enter">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2">
              <ListOrdered className="w-4 h-4 text-[#F5C518]" />
              <h3 className="text-base font-bold text-white uppercase tracking-tight">
                Your Custom Lists
              </h3>
            </div>
            <button
              onClick={() => setCurrentView('lists')}
              className="py-1.5 px-3.5 bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider"
            >
              Manage All Lists
            </button>
          </div>

          {customLists.length === 0 ? (
            <div className="p-10 bg-[#0a0a0c] border border-white/[0.08] text-center">
              <ListOrdered className="w-8 h-8 text-[#9BA1A6]/50 mx-auto mb-2" />
              <p className="text-sm font-bold text-white">No lists created yet</p>
              <p className="text-xs text-[#9BA1A6] mt-1 mb-4">
                Create ranked countdowns or unranked film and TV collections in the Lists tab.
              </p>
              <button
                onClick={() => setCurrentView('lists')}
                className="py-2 px-5 bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider"
              >
                Create a List
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {customLists.map((list) => (
                <div
                  key={list.id}
                  onClick={() => setCurrentView('lists')}
                  className="p-4 bg-[#0a0a0c] hover:bg-black border border-white/[0.08] hover:border-[#F5C518] cursor-pointer transition-colors space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--accent)]/15 text-[var(--accent)]">
                        {list.isRanked ? 'Ranked' : 'Open'}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                          list.isPublic
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-white/[0.06] text-[#9BA1A6]'
                        }`}
                      >
                        {list.isPublic ? (
                          <Globe className="w-2.5 h-2.5" />
                        ) : (
                          <Lock className="w-2.5 h-2.5" />
                        )}
                        <span>{list.isPublic ? 'Public' : 'Private'}</span>
                      </span>
                    </div>
                    <span className="text-xs font-mono text-[#9BA1A6] tabular-nums">
                      {list.mediaIds.length} titles
                    </span>
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-white">{list.title}</h4>
                    {list.description && (
                      <p className="text-xs text-[#9BA1A6] line-clamp-1 mt-0.5">
                        {list.description}
                      </p>
                    )}
                  </div>
                  {list.mediaIds.length > 0 && (
                    <div className="flex gap-1.5 overflow-hidden pt-1">
                      {list.mediaIds.slice(0, 5).map((mid) => {
                        const m = getMediaById(mid);
                        if (!m) return null;
                        return (
                          <img
                            key={mid}
                            src={m.posterUrl}
                            alt={m.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-15 aspect-[2/3] object-cover border border-white/[0.1]"
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUB-TAB 4: FRIENDS & COMMUNITY DISCOVERY */}
      {activeSubTab === 'friends' && (
        <section className="space-y-6 view-enter">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#F5C518]" />
                <h3 className="text-base sm:text-lg font-bold text-white tracking-tight uppercase">
                  Friends &amp; Community
                </h3>
              </div>
              <p className="text-xs text-[#9BA1A6] mt-0.5">
                Find Pulse members by @username, accept requests, and share watch logs
              </p>
            </div>
          </div>

          {!firebaseUser ? (
            <div className="p-8 bg-[#0a0a0c] border border-white/[0.08] rounded-2xl text-center space-y-3">
              <Users className="w-8 h-8 text-[#F5C518] mx-auto" />
              <p className="text-sm font-bold text-white">Sign in to connect with friends</p>
              <p className="text-xs text-[#9BA1A6] max-w-md mx-auto">
                Sign in with Google or Email &amp; Password to search members, manage friend requests, and sync your social film feed.
              </p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-5 py-2.5 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider inline-flex items-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In / Create Account</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Incoming Friend Requests */}
              {incomingFriendRequests.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-widest text-[#F5C518]">
                    Incoming Requests ({incomingFriendRequests.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {incomingFriendRequests.map((req) => (
                      <div
                        key={req.id}
                        onClick={() =>
                          openUserProfile(req.requesterId, {
                            uid: req.requesterId,
                            displayName: req.requesterName,
                            handle: req.requesterHandle,
                            photoURL: req.requesterAvatar,
                            bio: '',
                            favoriteIds: [],
                          })
                        }
                        className="p-4 bg-[#0a0a0c] border border-[#F5C518]/35 hover:border-[#F5C518] rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={req.requesterAvatar}
                            alt={req.requesterName}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-full object-cover object-[50%_18%] border border-white/15 shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="text-sm font-bold text-white block truncate">
                              {req.requesterName}
                            </span>
                            <span className="text-xs font-mono text-[#F5C518] block truncate">
                              {req.requesterHandle}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              respondToFriendRequest(req.id, 'accepted');
                            }}
                            className="h-9 px-3 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-[11px] font-black uppercase tracking-wider flex items-center gap-1 transition-all"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            <span>Accept</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              respondToFriendRequest(req.id, 'declined');
                            }}
                            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-rose-950/60 border border-white/[0.12] hover:border-rose-500/40 text-[#9BA1A6] hover:text-rose-200 flex items-center justify-center transition-colors"
                            aria-label="Decline request"
                          >
                            <UserX className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search Members (Privacy-locked: requires >= 2 characters) */}
              <div className="space-y-3">
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA1A6]" />
                  <input
                    type="text"
                    value={friendSearchQuery}
                    onChange={(e) => setFriendSearchQuery(e.target.value)}
                    placeholder="Find Pulse members by @username or display name (min 2 chars)..."
                    className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-canvas)] border border-[var(--border-color)] rounded-xl text-sm text-white placeholder:text-[#9BA1A6] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {friendSearchQuery.trim().length > 0 && friendSearchQuery.trim().length < 2 ? (
                  <p className="text-xs text-[#9BA1A6] py-1">
                    Type at least 2 characters to search Pulse members.
                  </p>
                ) : isSearchingFriends && friendSearchResults.length === 0 ? (
                  <p className="text-xs text-[#9BA1A6] py-2">Searching community members...</p>
                ) : friendSearchQuery.trim().length >= 2 && friendSearchResults.length === 0 ? (
                  <p className="text-xs text-[#9BA1A6] py-1">
                    No members found matching &ldquo;{friendSearchQuery.trim()}&rdquo;.
                  </p>
                ) : friendSearchQuery.trim().length >= 2 && friendSearchResults.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {friendSearchResults.map((member) => {
                      const fs = getFriendshipWithUser(member.uid);
                      return (
                        <div
                          key={member.uid}
                          onClick={() => openUserProfile(member.uid, member)}
                          className="p-3.5 bg-[#0a0a0c] border border-white/[0.08] hover:border-[#F5C518]/60 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={member.photoURL}
                              alt={member.displayName}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-full object-cover object-[50%_18%] border border-white/15 shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="text-xs sm:text-sm font-bold text-white block truncate hover:text-[#F5C518]">
                                {member.displayName}
                              </span>
                              <span className="text-[11px] font-mono text-[#F5C518] block truncate">
                                {member.handle}
                              </span>
                            </div>
                          </div>

                          {fs?.status === 'accepted' ? (
                            <span className="h-8 px-3 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 shrink-0">
                              <UserCheck className="w-3 h-3" />
                              <span>Friends</span>
                            </span>
                          ) : fs?.status === 'pending' && fs.recipientId === firebaseUser.uid ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                respondToFriendRequest(fs.id, 'accepted');
                              }}
                              className="h-8 px-3 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-[10px] font-black uppercase tracking-wider shrink-0"
                            >
                              Accept
                            </button>
                          ) : fs?.status === 'pending' ? (
                            <span className="h-8 px-3 rounded-full bg-white/[0.06] border border-white/[0.14] text-[#9BA1A6] text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 shrink-0">
                              <ClockIcon className="w-3 h-3 text-[#F5C518]" />
                              <span>Pending</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                sendFriendRequest(member);
                              }}
                              className="h-8 px-3 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1 shrink-0"
                            >
                              <UserPlus className="w-3 h-3" />
                              <span>Add Friend</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Outgoing Pending */}
              {outgoingFriendRequests.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-black uppercase tracking-widest text-[#9BA1A6]">
                    Sent Requests ({outgoingFriendRequests.length})
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {outgoingFriendRequests.map((req) => (
                      <div
                        key={req.id}
                        className="px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.1] flex items-center gap-2 text-xs text-white"
                      >
                        <span>{req.recipientName}</span>
                        <span className="font-mono text-[#9BA1A6] text-[11px]">
                          {req.recipientHandle}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeFriend(req.id)}
                          className="text-[#9BA1A6] hover:text-rose-400"
                          title="Cancel request"
                          aria-label="Cancel friend request"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Accepted Friends Grid */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase tracking-widest text-white">
                  Your Friends ({acceptedFriends.length})
                </h4>
                {acceptedFriends.length === 0 ? (
                  <div className="p-6 bg-[#0a0a0c] border border-white/[0.08] rounded-xl text-xs text-[#9BA1A6]">
                    No friends connected yet. Search by @username above to send your first invite.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {acceptedFriends.map((fr) => {
                      const fs = getFriendshipWithUser(fr.uid);
                      return (
                        <div
                          key={fr.uid}
                          onClick={() => openUserProfile(fr.uid, fr)}
                          className="p-4 bg-[#0a0a0c] border border-white/[0.08] hover:border-[#F5C518]/60 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={fr.photoURL}
                              alt={fr.displayName}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-full object-cover object-[50%_18%] border border-[#F5C518]/40 shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="text-sm font-bold text-white block truncate hover:text-[#F5C518]">
                                {fr.displayName}
                              </span>
                              <span className="text-xs font-mono text-[#F5C518] block truncate">
                                {fr.handle}
                              </span>
                            </div>
                          </div>

                          {fs && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                removeFriend(fs.id);
                              }}
                              className="px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-rose-950/60 border border-white/[0.1] hover:border-rose-500/40 text-[11px] font-semibold text-[#9BA1A6] hover:text-rose-200 transition-colors shrink-0"
                            >
                              Unfriend
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* SUB-TAB 3: RECENT DIARY LOGS */}
      {activeSubTab === 'diary' && (
        <section className="space-y-4 view-enter">
          <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
            <h3 className="text-base font-bold text-white tracking-tight uppercase">
              Recent Diary Logs
            </h3>
            <span className="text-xs text-[#9BA1A6]">{watchHistory.length} total logged</span>
          </div>

          {watchHistory.length > 0 ? (
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
              {watchHistory.slice(0, 12).map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => fetchAndOpenMediaById(entry.mediaId, entry.mediaType)}
                  className="group relative aspect-[2/3] bg-black border border-white/[0.08] hover:border-[#F5C518] cursor-pointer overflow-hidden transition-colors"
                >
                  <img
                    src={resolvePosterUrl(entry.mediaId, entry.posterUrl)}
                    alt={entry.mediaTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteWatchEntry(entry.id);
                    }}
                    title="Delete diary entry"
                    aria-label={`Delete ${entry.mediaTitle} from diary`}
                    className="absolute top-1.5 right-1.5 z-20 w-7 h-7 rounded-full bg-black/80 hover:bg-rose-600 border border-white/20 text-white/80 hover:text-white md:opacity-0 md:group-hover:opacity-100 flex items-center justify-center transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity p-2 flex flex-col justify-end pointer-events-none">
                    <span className="text-[11px] font-bold text-white block truncate">
                      {entry.mediaTitle}
                    </span>
                    {entry.userRating > 0 && (
                      <span className="text-[10px] text-[#F5C518] font-mono tabular-nums">
                        ★{' '}
                        {(entry.userRating > 5
                          ? entry.userRating / 2
                          : entry.userRating
                        ).toFixed(1)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-8 bg-[#0a0a0c] border border-white/[0.08] text-center">
              <Film className="w-8 h-8 text-[#9BA1A6] mx-auto mb-2 opacity-50" />
              <p className="text-sm font-semibold text-white">No titles logged in your diary yet</p>
              <p className="text-xs text-[#9BA1A6] mt-1 max-w-sm mx-auto">
                Browse Discover or Search to mark movies and episodes as watched, or import your history from Trakt, Letterboxd, or Netflix.
              </p>
            </div>
          )}
        </section>
      )}

      {/* MULTI-SELECT TOP 4 FAVORITE PICKER MODAL */}
      {isFavoritePickerOpen && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/85 backdrop-blur-2xl">
          <div className="relative w-full sm:max-w-xl max-h-[85vh] flex flex-col bg-[var(--bg-elevated)]/96 border-t sm:border border-white/[0.14] rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9)]">
            {/* Sticky Header */}
            <div className="shrink-0 p-4 sm:p-5 border-b border-[var(--border-color)] bg-black/40 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-tight">
                    {activeSlotTarget !== null
                      ? `Choose Slot #${activeSlotTarget + 1}`
                      : 'Select Top 4 Favorites'}
                  </h3>
                  <p className="text-xs text-[#9BA1A6]">
                    {activeSlotTarget !== null
                      ? `Tap any film or series to instantly assign it to Slot #${activeSlotTarget + 1}`
                      : `Choose up to 4 distinct films or series (${draftItems.length}/4)`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsFavoritePickerOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-[var(--accent)] hover:text-black border border-[var(--border-color)] text-white flex items-center justify-center transition-colors shrink-0"
                  aria-label="Close favorite picker"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA1A6]" />
                <input
                  type="text"
                  value={favSearchQuery}
                  onChange={(e) => setFavSearchQuery(e.target.value)}
                  placeholder="Search any title worldwide..."
                  className="w-full pl-9 pr-3 py-2 bg-[var(--bg-canvas)] border border-[var(--border-color)] text-xs text-white focus:outline-none focus:border-[var(--accent)]"
                  autoFocus
                />
              </div>

              {pickerWarning && (
                <p className="text-[11px] font-semibold text-[var(--accent)] bg-[var(--accent)]/10 border border-[var(--accent)]/30 px-2.5 py-1.5">
                  {pickerWarning}
                </p>
              )}
            </div>

            {/* Scrollable Poster Grid */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 no-scrollbar">
              {isSearchingFavs && pickerResults.length === 0 ? (
                <p className="text-xs text-[#9BA1A6] text-center py-8">Searching titles...</p>
              ) : pickerResults.length === 0 ? (
                <p className="text-xs text-[#9BA1A6] text-center py-8">
                  No matching titles found. Try another search.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3">
                  {pickerResults.slice(0, 16).map((m) => {
                    const rankIndex =
                      activeSlotTarget !== null
                        ? favoriteIds.indexOf(m.id)
                        : draftItems.findIndex((item) => item.id === m.id);
                    const selected = rankIndex !== -1;

                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handlePickFavoriteMedia(m)}
                        className={`group relative text-left border p-1.5 transition-all active:scale-95 ${
                          selected
                            ? 'bg-[var(--accent)]/15 border-[var(--accent)] ring-1 ring-[var(--accent)]/60'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-color)] hover:border-[var(--accent)]/60'
                        }`}
                      >
                        <div className="relative aspect-[2/3] overflow-hidden bg-neutral-900 mb-1.5">
                          <img
                            src={resolvePosterUrl(m.id, m.posterUrl, m)}
                            alt={m.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />

                          {selected && (
                            <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-[var(--accent)] text-black text-[10px] font-mono font-black shadow-lg">
                              #{rankIndex + 1}
                            </div>
                          )}
                        </div>

                        <span className="text-[11px] font-bold text-white block truncate">
                          {m.title}
                        </span>
                        <span className="text-[10px] font-mono text-[#9BA1A6]">
                          {selected ? (
                            <span className="text-[var(--accent)] font-bold">Slot #{rankIndex + 1}</span>
                          ) : (
                            m.releaseYear
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sticky Footer */}
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setIsFavoritePickerOpen(false)}
                className="px-4 py-2.5 bg-white/[0.05] hover:bg-white/[0.1] border border-[var(--border-color)] text-xs font-bold uppercase tracking-wider text-[#9BA1A6] hover:text-white transition-colors"
              >
                Cancel
              </button>

              {activeSlotTarget === null && (
                <button
                  type="button"
                  onClick={handleSaveTopFour}
                  className="flex-1 py-2.5 px-5 bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Save Top 4 ({draftItems.length}/4)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
