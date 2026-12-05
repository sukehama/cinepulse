import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaType, MemberFullProfile, TopFourItem } from '../types';
import { TasteMatchModal } from './TasteMatchModal';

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
    firebaseUser,
    fetchAndOpenMediaById,
    resolvePosterUrl,
    getMediaById,
  } = useApp();

  const [profile, setProfile] = useState<MemberFullProfile | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isLiking, setIsLiking] = useState(false);
  const [isTasteMatchOpen, setIsTasteMatchOpen] = useState(false);

  useEffect(() => {
    if (!selectedMemberUid) {
      setProfile(null);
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

  if (!selectedMemberUid) return null;

  const displayProfile: MemberFullProfile = profile || {
    uid: selectedMemberUid,
    displayName: selectedMemberSeed?.displayName || 'CinePulse Member',
    handle: selectedMemberSeed?.handle || '@cinephile',
    photoURL:
      selectedMemberSeed?.photoURL ||
      `https://ui-avatars.com/api/?name=Member&background=18181b&color=F5C518`,
    bio: selectedMemberSeed?.bio || '',
    favoriteIds: selectedMemberSeed?.favoriteIds || [],
    topFour: selectedMemberSeed?.topFour || [],
    recentHistory: [],
    allHistory: [],
    watchlistIds: [],
    likesCount: 0,
    viewerLiked: false,
    stats: { totalFilms: 0, totalShows: 0, totalHours: 0, averageRating: 0 },
  };

  const fs = getFriendshipWithUser(displayProfile.uid);
  const isSelf = firebaseUser?.uid === displayProfile.uid;

  const handleToggleLike = async () => {
    if (!firebaseUser || isLiking) return;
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
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-150">
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#09090B] border border-white/[0.14] rounded-2xl shadow-2xl overflow-hidden">
        {/* Sticky Top Header */}
        <div className="shrink-0 h-14 px-5 flex items-center justify-between gap-3 bg-black/80 border-b border-white/[0.08]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-black text-white truncate">
              {displayProfile.displayName}
            </span>
            <span className="text-xs font-mono text-[#F5C518] truncate">
              {displayProfile.handle}
            </span>
          </div>

          <button
            type="button"
            onClick={closeUserProfile}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Close member profile"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Internally Scrollable Body */}
        <div className="flex-1 overflow-y-auto no-scrollbar">
          {/* Banner + Avatar Header */}
          <div className="relative">
            <div className="h-32 sm:h-40 w-full bg-black overflow-hidden">
              <img
                src={
                  displayProfile.bannerUrl ||
                  'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=1200&q=80'
                }
                alt={`${displayProfile.displayName} banner`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-60"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/40 to-transparent" />
            </div>

            <div className="relative px-5 sm:px-7 -mt-12 pb-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex items-end gap-4 min-w-0">
                <img
                  src={displayProfile.photoURL}
                  alt={displayProfile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-24 h-24 rounded-full object-cover object-[50%_18%] border-4 border-[#09090B] bg-black shadow-2xl shrink-0"
                />
                <div className="min-w-0 pb-1">
                  <h2 className="text-xl sm:text-2xl font-black text-white truncate">
                    {displayProfile.displayName}
                  </h2>
                  <span className="text-xs font-mono text-[#F5C518] block truncate">
                    {displayProfile.handle}
                  </span>
                </div>
              </div>

              {/* Action Buttons: Profile Like + Taste Match + Friend Status */}
              {!isSelf && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleLike}
                    disabled={!firebaseUser || isLiking}
                    className={`h-10 px-3.5 rounded-full border text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 ${
                      displayProfile.viewerLiked
                        ? 'bg-rose-600 border-rose-500 text-white shadow-lg shadow-rose-500/20'
                        : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.14] text-white'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${displayProfile.viewerLiked ? 'fill-current' : ''}`} />
                    <span className="font-mono tabular-nums">{displayProfile.likesCount}</span>
                  </button>

                  {profile && (
                    <button
                      type="button"
                      onClick={() => setIsTasteMatchOpen(true)}
                      className="h-10 px-4 rounded-full bg-[#F5C518]/15 hover:bg-[#F5C518] text-[#F5C518] hover:text-black border border-[#F5C518]/45 text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-all active:scale-95"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Taste Match</span>
                    </button>
                  )}

                  {!fs ? (
                    <button
                      type="button"
                      onClick={() =>
                        sendFriendRequest({
                          uid: displayProfile.uid,
                          displayName: displayProfile.displayName,
                          handle: displayProfile.handle,
                          photoURL: displayProfile.photoURL,
                          bio: displayProfile.bio,
                          favoriteIds: displayProfile.favoriteIds,
                          topFour: displayProfile.topFour,
                        })
                      }
                      className="h-10 px-4 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-all"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add Friend</span>
                    </button>
                  ) : fs.status === 'accepted' ? (
                    <button
                      type="button"
                      onClick={() => removeFriend(fs.id)}
                      title="Click to unfriend"
                      className="h-10 px-3.5 rounded-full bg-emerald-500/15 hover:bg-rose-950/60 border border-emerald-500/35 hover:border-rose-500/40 text-emerald-300 hover:text-rose-200 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Friends</span>
                    </button>
                  ) : fs.status === 'pending' && firebaseUser?.uid === fs.recipientId ? (
                    <button
                      type="button"
                      onClick={() => respondToFriendRequest(fs.id, 'accepted')}
                      className="h-10 px-4 rounded-full bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Accept Request</span>
                    </button>
                  ) : (
                    <span className="h-10 px-3.5 rounded-full bg-white/[0.06] border border-white/[0.15] text-[#9BA1A6] text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#F5C518]" />
                      <span>Pending</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="p-5 sm:p-7 space-y-6">
            {displayProfile.bio && (
              <p className="text-xs sm:text-sm text-[#cbd5e1] leading-relaxed">
                {displayProfile.bio}
              </p>
            )}

            {isLoading && !profile ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#9BA1A6]">
                <Loader2 className="w-5 h-5 text-[#F5C518] animate-spin" />
                <span>Loading cinema profile...</span>
              </div>
            ) : (
              <>
                {/* Stats Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-xl bg-black/70 border border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6]">
                      <Film className="w-3.5 h-3.5 text-[#F5C518]" />
                      <span>Films</span>
                    </div>
                    <span className="text-xl font-black font-mono text-white tabular-nums mt-1 block">
                      {displayProfile.stats.totalFilms}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-black/70 border border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6]">
                      <Tv className="w-3.5 h-3.5 text-amber-200" />
                      <span>Series</span>
                    </div>
                    <span className="text-xl font-black font-mono text-white tabular-nums mt-1 block">
                      {displayProfile.stats.totalShows}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-black/70 border border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6]">
                      <Clock className="w-3.5 h-3.5 text-[#F5C518]" />
                      <span>Hours</span>
                    </div>
                    <span className="text-xl font-black font-mono text-white tabular-nums mt-1 block">
                      {displayProfile.stats.totalHours}h
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-black/70 border border-white/[0.08]">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9BA1A6]">
                      <Star className="w-3.5 h-3.5 text-[#F5C518] fill-current" />
                      <span>Avg Rating</span>
                    </div>
                    <span className="text-xl font-black font-mono text-white tabular-nums mt-1 block">
                      {displayProfile.stats.averageRating
                        ? displayProfile.stats.averageRating.toFixed(1)
                        : '—'}
                    </span>
                  </div>
                </div>

                {/* Top 4 Showcase */}
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Heart className="w-4 h-4 text-[#F5C518] fill-current" />
                    <h3 className="text-xs font-black uppercase tracking-widest text-white">
                      Top 4 Showcase
                    </h3>
                  </div>

                  {resolvedTopFour.length === 0 ? (
                    <div className="p-6 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-[#9BA1A6]">
                      No Top 4 Showcase curated yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {resolvedTopFour.slice(0, 4).map((item, idx) => (
                        <button
                          key={`mem_top4_${item.id}_${idx}`}
                          type="button"
                          onClick={() => handleOpenMedia(item.id, item.mediaType, item)}
                          className="group relative aspect-[2/3] rounded-xl bg-black border border-white/[0.08] hover:border-[#F5C518] overflow-hidden text-left transition-all"
                        >
                          <img
                            src={resolvePosterUrl(item.id, item.posterUrl, item)}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/80 border border-white/15 text-[10px] font-mono font-black text-[#F5C518]">
                            #{idx + 1}
                          </span>
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent p-2.5 flex flex-col justify-end">
                            <span className="text-xs font-bold text-white truncate group-hover:text-[#F5C518]">
                              {item.title}
                            </span>
                            {item.releaseYear > 0 && (
                              <span className="text-[10px] font-mono text-[#9BA1A6]">
                                {item.releaseYear}
                              </span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* Recent Diary */}
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#F5C518]" />
                    <h3 className="text-xs font-black uppercase tracking-widest text-white">
                      Recent Diary ({displayProfile.recentHistory.length})
                    </h3>
                  </div>

                  {displayProfile.recentHistory.length === 0 ? (
                    <div className="p-6 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-[#9BA1A6]">
                      No recent watch logs shared yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {displayProfile.recentHistory.slice(0, 8).map((entry) => (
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
                          className="group p-2.5 rounded-xl bg-black/70 hover:bg-black border border-white/[0.08] hover:border-[#F5C518] flex items-center justify-between gap-3 text-left transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={resolvePosterUrl(entry.mediaId, entry.posterUrl)}
                              alt={entry.mediaTitle}
                              referrerPolicy="no-referrer"
                              className="w-10 aspect-[2/3] object-cover rounded border border-white/10 shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-white block truncate group-hover:text-[#F5C518]">
                                {entry.mediaTitle}
                              </span>
                              <span className="text-[10px] font-mono text-[#9BA1A6] block mt-0.5">
                                {entry.watchedAt}
                              </span>
                            </div>
                          </div>
                          {entry.userRating > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-[#F5C518]/15 border border-[#F5C518]/35 text-[#F5C518] text-[11px] font-mono font-black shrink-0">
                              ★ {(entry.userRating > 5 ? entry.userRating / 2 : entry.userRating).toFixed(1)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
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
