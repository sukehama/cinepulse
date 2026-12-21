import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Heart,
  Sparkles,
  UserPlus,
  UserCheck,
  Clock,
  Check,
  Film,
  Tv,
  Star,
  Calendar,
  Loader2,
  Globe,
  MessageSquare,
  Crown,
  ListOrdered,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaType, MemberFullProfile, TopFourItem } from '../types';
import { TasteMatchModal } from './TasteMatchModal';

type MemberTab = 'top4' | 'activity' | 'lists' | 'reviews';

export const UserProfileModal: React.FC = () => {
  const {
    selectedMemberUid,
    selectedMemberSeed,
    closeUserProfile,
    fetchUserFullProfile,
    toggleProfileLike,
    getFriendshipWithUser,
    sendFriendRequest,
    respondToFriendRequest,
    removeFriend,
    isFollowing,
    toggleFollow,
    firebaseUser,
    setAuthModalOpen,
    fetchAndOpenMediaById,
    resolvePosterUrl,
    getMediaById,
    watchHistory,
    setCurrentView,
  } = useApp();

  const [profile, setProfile] = useState<MemberFullProfile | null>(null);
  const [activeTab, setActiveTab] = useState<MemberTab>('top4');
  const [isLoading, setIsLoading] = useState(false);
  const [isLiking, setIsLiking] = useState(false);
  const [isTasteMatchOpen, setIsTasteMatchOpen] = useState(false);

  useEffect(() => {
    if (!selectedMemberUid) {
      setProfile(null);
      setActiveTab('top4');
      setIsTasteMatchOpen(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    fetchUserFullProfile(selectedMemberUid)
      .then((res) => {
        if (!cancelled) setProfile(res);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedMemberUid]);

  // Quick live Taste Match % badge
  const quickMatchPct = useMemo(() => {
    if (!profile || watchHistory.length === 0 || (profile.allHistory || []).length === 0) {
      return null;
    }
    const myIds = new Set(watchHistory.map((h) => h.mediaId));
    const theirIds = new Set((profile.allHistory || []).map((h) => h.mediaId));
    let shared = 0;
    theirIds.forEach((id) => {
      if (myIds.has(id)) shared++;
    });
    const union = Math.max(1, Math.min(myIds.size, theirIds.size));
    const ratio = shared / union;
    return Math.max(24, Math.min(98, Math.round(42 + ratio * 56)));
  }, [profile, watchHistory]);

  if (!selectedMemberUid) return null;

  const rawBio = profile?.bio ?? selectedMemberSeed?.bio ?? '';
  const cleanBio = rawBio.replace(/on CinePulse/gi, 'on Pulse');

  const displayProfile: MemberFullProfile = profile || {
    uid: selectedMemberUid,
    displayName: selectedMemberSeed?.displayName || 'Pulse Member',
    handle: selectedMemberSeed?.handle || '@member',
    photoURL:
      selectedMemberSeed?.photoURL ||
      `https://ui-avatars.com/api/?name=Member&background=18181b&color=F5C518`,
    bio: cleanBio,
    favoriteIds: selectedMemberSeed?.favoriteIds || [],
    topFour: selectedMemberSeed?.topFour || [],
    isPro: selectedMemberSeed?.isPro,
    recentHistory: [],
    allHistory: [],
    watchlistIds: [],
    publicLists: [],
    reviews: [],
    followersCount: 0,
    followingCount: 0,
    likesCount: 0,
    viewerLiked: false,
    stats: { totalFilms: 0, totalShows: 0, totalHours: 0, averageRating: 0 },
  };

  const fs = getFriendshipWithUser(displayProfile.uid);
  const followed = isFollowing(displayProfile.uid);
  const isSelf = firebaseUser?.uid === displayProfile.uid;
  const memberLists = displayProfile.publicLists || [];
  const memberReviews = displayProfile.reviews || [];

  const handleToggleLike = async () => {
    if (!firebaseUser) {
      setAuthModalOpen(true);
      return;
    }
    if (isLiking) return;
    setIsLiking(true);
    try {
      const res = await toggleProfileLike(displayProfile.uid);
      setProfile((prev) =>
        prev ? { ...prev, viewerLiked: res.liked, likesCount: res.likesCount } : prev
      );
    } finally {
      setIsLiking(false);
    }
  };

  const handleOpenMedia = (id: string, mediaType: MediaType, seed?: Partial<TopFourItem>) => {
    setIsTasteMatchOpen(false);
    closeUserProfile();
    fetchAndOpenMediaById(id, mediaType, seed);
  };

  const resolvedTopFour: TopFourItem[] =
    displayProfile.topFour.length > 0
      ? displayProfile.topFour
      : displayProfile.favoriteIds
          .map((fid): TopFourItem | null => {
            const m = getMediaById(fid);
            if (!m) return null;
            return {
              id: m.id,
              ...(m.imdbId ? { imdbId: m.imdbId } : {}),
              tmdbId: m.tmdbId,
              title: m.title,
              mediaType: m.mediaType,
              posterUrl: m.posterUrl,
              releaseYear: m.releaseYear,
            };
          })
          .filter((x): x is TopFourItem => x !== null);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-150"
      onClick={closeUserProfile}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#09090B] border border-white/[0.14] rounded-3xl shadow-2xl overflow-hidden"
      >
        {/* Floating Frosted Close Button (No duplicate sticky bar) */}
        <button
          type="button"
          onClick={closeUserProfile}
          className="absolute top-4 right-4 z-30 w-9 h-9 rounded-full bg-black/55 backdrop-blur-md hover:bg-[var(--accent)] hover:text-black border border-white/[0.18] text-white flex items-center justify-center transition-colors shadow-xl"
          aria-label="Close member profile"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Internally Scrollable Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar pb-8">
          {/* Edge-to-Edge Banner */}
          <div className="relative h-36 sm:h-44 w-full bg-black overflow-hidden">
            <img
              src={
                displayProfile.bannerUrl ||
                'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80'
              }
              alt={`${displayProfile.displayName} banner`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/45 to-black/25" />
          </div>

          {/* Identity Lockup */}
          <div className="relative px-5 sm:px-7 -mt-14 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex items-end gap-4 min-w-0">
                <div
                  className={`p-0.5 rounded-full shrink-0 ${
                    displayProfile.isPro
                      ? 'bg-gradient-to-tr from-[#F5C518] via-amber-200 to-[#FACC15] shadow-[0_0_24px_rgba(250,204,21,0.4)]'
                      : ''
                  }`}
                >
                  <img
                    src={displayProfile.photoURL}
                    alt={displayProfile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 rounded-full object-cover object-[50%_18%] border-4 border-[#09090B] bg-black shadow-2xl"
                  />
                </div>
                <div className="min-w-0 pb-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl sm:text-2xl font-black text-white truncate">
                      {displayProfile.displayName}
                    </h2>
                    {displayProfile.isPro && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--accent)]/20 border border-[var(--accent)]/50 text-[var(--accent)] text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1">
                        <Crown className="w-2.5 h-2.5" />
                        <span>Pulse+</span>
                      </span>
                    )}
                    {quickMatchPct !== null && !isSelf && (
                      <button
                        type="button"
                        onClick={() => setIsTasteMatchOpen(true)}
                        className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold inline-flex items-center gap-1 hover:bg-emerald-500/25 transition-colors tabular-nums"
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        <span>{quickMatchPct}% Match</span>
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs font-mono">
                    <span className="text-[var(--accent)] truncate">{displayProfile.handle}</span>
                    {typeof displayProfile.followingCount === 'number' &&
                      displayProfile.followingCount > 0 && (
                        <span className="text-[#9BA1A6] tabular-nums">
                          <span className="text-white font-bold">
                            {displayProfile.followingCount}
                          </span>{' '}
                          Following
                        </span>
                      )}
                  </div>
                </div>
              </div>

              {/* Action Controls */}
              {!isSelf && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void toggleFollow({
                        uid: displayProfile.uid,
                        displayName: displayProfile.displayName,
                        handle: displayProfile.handle,
                        photoURL: displayProfile.photoURL,
                      })
                    }
                    className={`h-9 px-4 rounded-full text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-all active:scale-95 ${
                      followed
                        ? 'bg-white/[0.08] border border-white/[0.15] text-white hover:border-rose-400/50 hover:text-rose-200'
                        : 'bg-[var(--accent)] hover:brightness-110 text-black'
                    }`}
                  >
                    {followed ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Following</span>
                      </>
                    ) : (
                      <span>+ Follow</span>
                    )}
                  </button>

                  {!fs ? (
                    <button
                      type="button"
                      onClick={() =>
                        sendFriendRequest({
                          uid: displayProfile.uid,
                          displayName: displayProfile.displayName,
                          handle: displayProfile.handle,
                          photoURL: displayProfile.photoURL,
                          bio: cleanBio,
                          favoriteIds: displayProfile.favoriteIds,
                          topFour: displayProfile.topFour,
                        })
                      }
                      className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.14] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add Friend</span>
                    </button>
                  ) : fs.status === 'accepted' ? (
                    <button
                      type="button"
                      onClick={() => removeFriend(fs.id)}
                      title="Click to unfriend"
                      className="h-9 px-3 rounded-full bg-emerald-500/15 hover:bg-rose-950/60 border border-emerald-500/35 hover:border-rose-500/40 text-emerald-300 hover:text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Friends</span>
                    </button>
                  ) : fs.status === 'pending' && firebaseUser?.uid === fs.recipientId ? (
                    <button
                      type="button"
                      onClick={() => respondToFriendRequest(fs.id, 'accepted')}
                      className="h-9 px-3.5 rounded-full bg-emerald-500 text-black text-xs font-black uppercase inline-flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Accept</span>
                    </button>
                  ) : (
                    <span className="h-9 px-3 rounded-full bg-white/[0.06] border border-white/[0.14] text-[#9BA1A6] text-xs font-bold inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Pending</span>
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={handleToggleLike}
                    disabled={isLiking}
                    title="Give profile kudos"
                    className={`h-9 px-3 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 ${
                      displayProfile.viewerLiked
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.14] text-white'
                    }`}
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${displayProfile.viewerLiked ? 'fill-current' : ''}`}
                    />
                    <span className="font-mono tabular-nums">{displayProfile.likesCount}</span>
                  </button>

                  {profile && (
                    <button
                      type="button"
                      onClick={() => setIsTasteMatchOpen(true)}
                      className="h-9 px-3 rounded-full bg-[var(--accent)]/12 hover:bg-[var(--accent)] text-[var(--accent)] hover:text-black border border-[var(--accent)]/40 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      title="Compare Cinema Taste Match"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Taste Match</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {cleanBio && (
              <p className="text-xs sm:text-sm text-[#cbd5e1] leading-relaxed">{cleanBio}</p>
            )}
          </div>

          <div className="px-5 sm:px-7 pt-5 space-y-6">
            {isLoading && !profile ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#9BA1A6]">
                <Loader2 className="w-5 h-5 text-[var(--accent)] animate-spin" />
                <span>Loading Pulse profile...</span>
              </div>
            ) : (
              <>
                {/* Stats Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-black/70 border border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6]">
                      <Film className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Films</span>
                    </div>
                    <span className="text-xl font-black font-mono text-white tabular-nums mt-1 block">
                      {displayProfile.stats.totalFilms}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/70 border border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6]">
                      <Tv className="w-3.5 h-3.5 text-amber-200" />
                      <span>Series</span>
                    </div>
                    <span className="text-xl font-black font-mono text-white tabular-nums mt-1 block">
                      {displayProfile.stats.totalShows}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/70 border border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6]">
                      <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Hours</span>
                    </div>
                    <span className="text-xl font-black font-mono text-white tabular-nums mt-1 block">
                      {displayProfile.stats.totalHours}h
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-black/70 border border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6]">
                      <Star className="w-3.5 h-3.5 text-[var(--accent)] fill-current" />
                      <span>Avg Rating</span>
                    </div>
                    <span className="text-xl font-black font-mono text-white tabular-nums mt-1 block">
                      {displayProfile.stats.averageRating
                        ? displayProfile.stats.averageRating.toFixed(1)
                        : '—'}
                    </span>
                  </div>
                </div>

                {!firebaseUser &&
                  displayProfile.stats.totalFilms === 0 &&
                  displayProfile.stats.totalShows === 0 && (
                    <div className="p-3.5 rounded-xl bg-[var(--accent)]/10 border border-[var(--accent)]/30 flex items-center justify-between gap-3">
                      <span className="text-xs text-zinc-200">
                        Sign in to view full watch stats, diary logs, and Taste Match.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          closeUserProfile();
                          setAuthModalOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-full bg-[var(--accent)] text-black text-[11px] font-black uppercase tracking-wider shrink-0"
                      >
                        Sign In
                      </button>
                    </div>
                  )}

                {/* Profile Tabs */}
                <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.08] overflow-x-auto no-scrollbar w-fit max-w-full">
                  {(
                    [
                      { id: 'top4', label: 'Top 4 Showcase', icon: Heart },
                      {
                        id: 'activity',
                        label: `Recent Activity (${displayProfile.recentHistory.length})`,
                        icon: Calendar,
                      },
                      {
                        id: 'lists',
                        label: `Public Lists (${memberLists.length})`,
                        icon: Globe,
                      },
                      {
                        id: 'reviews',
                        label: `Reviews (${memberReviews.length})`,
                        icon: MessageSquare,
                      },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? 'bg-[var(--accent)] text-black'
                            : 'text-[#9BA1A6] hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: TOP 4 SHOWCASE */}
                {activeTab === 'top4' && (
                  <section className="space-y-3 pb-2">
                    {resolvedTopFour.length === 0 ? (
                      <div className="p-8 rounded-2xl bg-black/40 border border-white/[0.08] text-xs text-[#9BA1A6] text-center">
                        No Top 4 Showcase curated yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {resolvedTopFour.slice(0, 4).map((item, idx) => (
                          <button
                            key={`mem_top4_${item.id}_${idx}`}
                            type="button"
                            onClick={() => handleOpenMedia(item.id, item.mediaType, item)}
                            className="group relative aspect-[2/3] rounded-2xl bg-black border border-white/[0.08] hover:border-[var(--accent)] overflow-hidden text-left transition-all"
                          >
                            <img
                              src={resolvePosterUrl(item.id, item.posterUrl, item)}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/80 border border-white/15 text-[10px] font-mono font-black text-[var(--accent)]">
                              #{idx + 1}
                            </span>
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent p-2.5 flex flex-col justify-end">
                              <span className="text-xs font-bold text-white truncate group-hover:text-[var(--accent)]">
                                {item.title}
                              </span>
                              {item.releaseYear > 0 && (
                                <span className="text-[10px] font-mono text-[#9BA1A6] tabular-nums">
                                  {item.releaseYear}
                                </span>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* TAB 2: RECENT ACTIVITY */}
                {activeTab === 'activity' && (
                  <section className="space-y-3 pb-2">
                    {displayProfile.recentHistory.length === 0 ? (
                      <div className="p-8 rounded-2xl bg-black/40 border border-white/[0.08] text-xs text-[#9BA1A6] text-center">
                        No recent watch logs shared yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {displayProfile.recentHistory.slice(0, 12).map((entry) => (
                          <button
                            key={`mem_hist_${entry.id}`}
                            type="button"
                            onClick={() =>
                              handleOpenMedia(entry.mediaId, entry.mediaType, {
                                id: entry.mediaId,
                                title: entry.mediaTitle,
                                mediaType: entry.mediaType,
                                posterUrl: entry.posterUrl,
                                releaseYear: entry.releaseYear,
                              })
                            }
                            className="group p-3 rounded-2xl bg-black/70 hover:bg-black border border-white/[0.08] hover:border-[var(--accent)] flex items-center justify-between gap-3 text-left transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={resolvePosterUrl(entry.mediaId, entry.posterUrl)}
                                alt={entry.mediaTitle}
                                referrerPolicy="no-referrer"
                                className="w-10 aspect-[2/3] object-cover rounded-lg border border-white/10 shrink-0"
                              />
                              <div className="min-w-0">
                                <span className="text-xs font-bold text-white block truncate group-hover:text-[var(--accent)]">
                                  {entry.mediaTitle}
                                </span>
                                <span className="text-[10px] font-mono text-[#9BA1A6] block mt-0.5 tabular-nums">
                                  {entry.watchedAt}
                                </span>
                              </div>
                            </div>
                            {entry.userRating > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--accent)]/15 border border-[var(--accent)]/35 text-[var(--accent)] text-[11px] font-mono font-black shrink-0 tabular-nums">
                                ★{' '}
                                {(entry.userRating > 5
                                  ? entry.userRating / 2
                                  : entry.userRating
                                ).toFixed(1)}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                {/* TAB 3: PUBLIC LISTS */}
                {activeTab === 'lists' && (
                  <section className="space-y-3 pb-2">
                    {memberLists.length === 0 ? (
                      <div className="p-8 rounded-2xl bg-black/40 border border-white/[0.08] text-xs text-[#9BA1A6] text-center">
                        No public lists published yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {memberLists.map((list) => {
                          const posters =
                            list.coverPosters && list.coverPosters.length > 0
                              ? list.coverPosters.slice(0, 4)
                              : list.mediaIds
                                  .slice(0, 4)
                                  .map((id) => {
                                    const m = getMediaById(id);
                                    return m ? resolvePosterUrl(m.id, m.posterUrl, m) : '';
                                  })
                                  .filter(Boolean);
                          return (
                            <div
                              key={list.id}
                              onClick={() => {
                                closeUserProfile();
                                setCurrentView('lists');
                              }}
                              className="group cursor-pointer rounded-2xl overflow-hidden bg-black/70 border border-white/[0.08] hover:border-[var(--accent)] transition-colors"
                            >
                              <div className="h-24 grid grid-cols-4 gap-px bg-neutral-950 overflow-hidden">
                                {posters.length > 0 ? (
                                  Array.from({ length: 4 }).map((_, idx) => (
                                    <img
                                      key={idx}
                                      src={posters[idx % posters.length]}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover opacity-90"
                                    />
                                  ))
                                ) : (
                                  <div className="col-span-4 flex items-center justify-center text-white/20">
                                    <ListOrdered className="w-6 h-6" />
                                  </div>
                                )}
                              </div>
                              <div className="p-3.5">
                                <div className="flex items-center justify-between text-[10px] font-mono text-[#9BA1A6] mb-1">
                                  <span className="text-emerald-300 font-bold uppercase tracking-wider">
                                    {list.isRanked ? 'Ranked' : 'Collection'}
                                  </span>
                                  <span className="tabular-nums">{list.mediaIds.length} titles</span>
                                </div>
                                <h4 className="text-sm font-bold text-white truncate group-hover:text-[var(--accent)]">
                                  {list.title}
                                </h4>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {/* TAB 4: REVIEWS */}
                {activeTab === 'reviews' && (
                  <section className="space-y-3 pb-2">
                    {memberReviews.length === 0 ? (
                      <div className="p-8 rounded-2xl bg-black/40 border border-white/[0.08] text-xs text-[#9BA1A6] text-center">
                        No public reviews posted yet.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {memberReviews.map((rev) => (
                          <div
                            key={rev.id}
                            onClick={() =>
                              handleOpenMedia(rev.mediaId, rev.mediaType || 'movie', {
                                id: rev.mediaId,
                                title: rev.mediaTitle || rev.mediaId,
                                mediaType: rev.mediaType || 'movie',
                                posterUrl: rev.mediaPoster || '',
                              })
                            }
                            className="p-3.5 rounded-2xl bg-black/70 border border-white/[0.08] hover:border-[var(--accent)]/60 cursor-pointer transition-colors space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-bold text-[var(--accent)] truncate">
                                  {rev.mediaTitle || rev.mediaId}
                                </span>
                                {rev.seasonNumber && rev.episodeNumber && (
                                  <span className="px-1.5 py-0.5 rounded bg-white/[0.08] text-[9px] font-mono font-bold text-white">
                                    S{String(rev.seasonNumber).padStart(2, '0')}E
                                    {String(rev.episodeNumber).padStart(2, '0')}
                                  </span>
                                )}
                              </div>
                              {rev.rating > 0 && (
                                <span className="text-[11px] font-mono font-bold text-[var(--accent)] tabular-nums shrink-0">
                                  ★ {rev.rating.toFixed(1)}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-200 leading-relaxed line-clamp-3">
                              {rev.content}
                            </p>
                            <span className="text-[10px] font-mono text-[#9BA1A6] block">
                              {rev.createdAt}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {profile && (
        <TasteMatchModal
          isOpen={isTasteMatchOpen}
          onClose={() => setIsTasteMatchOpen(false)}
          member={profile}
          onOpenTitle={handleOpenMedia}
        />
      )}
    </div>
  );
};
