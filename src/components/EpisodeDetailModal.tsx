import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Star,
  Check,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Clock,
  Minus,
  Plus,
  Users,
  MessageSquare,
  Heart,
  Pencil,
  Trash2,
  AlertTriangle,
  Eye,
  Send,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useFlyingAction } from '../context/FlyingActionContext';
import { Episode, MediaItem } from '../types';

interface EpisodeDetailModalProps {
  media: MediaItem;
  episode: Episode;
  seasonNumber: number;
  onClose: () => void;
  onSelectEpisode?: (ep: Episode, seasonNum: number) => void;
}

export const EpisodeDetailModal: React.FC<EpisodeDetailModalProps> = ({
  media,
  episode,
  seasonNumber,
  onClose,
  onSelectEpisode,
}) => {
  const {
    logWatchEntry,
    updateWatchEntry,
    unlogEpisode,
    getEpisodeWatchEntry,
    openActorProfile,
    getEpisodeReviews,
    submitEpisodeReview,
    updateReview,
    deleteOwnReview,
    likeReview,
    firebaseUser,
    requireAuth,
    openUserProfile,
  } = useApp();
  const { triggerFlyTo } = useFlyingAction();

  const episodesList = [...(media.episodes || [])].sort((a, b) =>
    a.season !== b.season ? a.season - b.season : a.episodeNumber - b.episodeNumber
  );
  const currentIdx = episodesList.findIndex(
    (e) => e.season === seasonNumber && e.episodeNumber === episode.episodeNumber
  );

  const prevEpisode = currentIdx > 0 ? episodesList[currentIdx - 1] : null;
  const nextEpisode =
    currentIdx >= 0 && currentIdx < episodesList.length - 1
      ? episodesList[currentIdx + 1]
      : null;

  const existingEntry = getEpisodeWatchEntry(media.id, seasonNumber, episode.episodeNumber);
  const isWatched = Boolean(existingEntry && !existingEntry.isSeasonReview);

  const normalizedExistingRating = existingEntry?.userRating
    ? existingEntry.userRating > 5
      ? existingEntry.userRating / 2
      : existingEntry.userRating
    : 0;

  const [userRating, setUserRating] = useState<number>(normalizedExistingRating);
  const [hoverRating, setHoverRating] = useState<number>(0);

  // Episode Reviews state
  const [reviewText, setReviewText] = useState('');
  const [reviewRating, setReviewRating] = useState(normalizedExistingRating || 4);
  const [reviewSpoilers, setReviewSpoilers] = useState(false);
  const [showReviewComposer, setShowReviewComposer] = useState(false);
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editingRating, setEditingRating] = useState(4);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setUserRating(normalizedExistingRating);
    setHoverRating(0);
    setReviewRating(normalizedExistingRating || 4);
    setShowReviewComposer(false);
    setEditingReviewId(null);
    setReviewText('');
    setReviewSpoilers(false);
  }, [episode.id, seasonNumber, episode.episodeNumber, normalizedExistingRating]);

  const episodeReviews = getEpisodeReviews(media.id, seasonNumber, episode.episodeNumber);
  const episodePulseAvg = (() => {
    const scores = episodeReviews
      .map((r) => (r.rating > 5 ? r.rating / 2 : r.rating))
      .filter((n) => n > 0);
    if (userRating > 0 && scores.length === 0) return userRating;
    if (scores.length === 0) return null;
    return Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
  })();

  const handleToggleWatched = async (sourceEl?: HTMLElement | null) => {
    if (!requireAuth()) return;
    if (isWatched) {
      await unlogEpisode(media, seasonNumber, episode.episodeNumber);
      setUserRating(0);
    } else {
      triggerFlyTo('diary', sourceEl);
      await logWatchEntry({
        mediaId: media.id,
        mediaTitle: media.title,
        mediaType: 'tv',
        posterUrl: media.posterUrl,
        releaseYear: media.releaseYear,
        watchedAt: new Date().toISOString().split('T')[0],
        userRating: userRating > 0 ? userRating : 0,
        isRewatch: false,
        source: 'manual',
        seasonNumber,
        episodeNumber: episode.episodeNumber,
        episodeTitle: episode.title,
      });
    }
  };

  const handleRate = async (stars: number) => {
    if (!requireAuth()) return;
    const clamped = Math.max(0, Math.min(5, Math.round(stars * 2) / 2));
    setUserRating(clamped);
    setReviewRating(clamped > 0 ? clamped : 4);
    if (existingEntry && !existingEntry.isSeasonReview) {
      await updateWatchEntry(existingEntry.id, { userRating: clamped });
    } else if (clamped > 0) {
      await logWatchEntry({
        mediaId: media.id,
        mediaTitle: media.title,
        mediaType: 'tv',
        posterUrl: media.posterUrl,
        releaseYear: media.releaseYear,
        watchedAt: new Date().toISOString().split('T')[0],
        userRating: clamped,
        isRewatch: false,
        source: 'manual',
        seasonNumber,
        episodeNumber: episode.episodeNumber,
        episodeTitle: episode.title,
      });
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireAuth()) return;
    if (!reviewText.trim()) return;
    await submitEpisodeReview(
      media,
      seasonNumber,
      episode.episodeNumber,
      episode.title,
      reviewRating,
      reviewText,
      reviewSpoilers
    );
    setReviewText('');
    setReviewSpoilers(false);
    setShowReviewComposer(false);
  };

  const handleSaveEdit = async (reviewId: string) => {
    if (!editingText.trim()) return;
    await updateReview(reviewId, { content: editingText, rating: editingRating });
    setEditingReviewId(null);
  };

  const displayRating = hoverRating || userRating;
  const stillUrl = episode.thumbnail || media.backdropUrl || media.posterUrl;
  const guestStars = episode.guestStars || [];
  const epCode = `S${String(seasonNumber).padStart(2, '0')}E${String(episode.episodeNumber).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center sm:p-4 bg-black/85 backdrop-blur-2xl"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 390, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-2xl max-h-[92vh] flex flex-col bg-[var(--bg-elevated)]/98 border-t sm:border border-white/[0.12] rounded-t-3xl sm:rounded-3xl shadow-[0_32px_90px_-20px_rgba(0,0,0,0.92)] overflow-hidden"
      >
        {/* Full-Bleed 16:9 Still Header */}
        <div className="relative w-full aspect-video max-h-[290px] bg-neutral-950 shrink-0">
          <img
            src={stillUrl}
            alt={episode.title}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to top, var(--bg-elevated) 0%, rgba(9,9,11,0.55) 45%, rgba(9,9,11,0.4) 100%)',
            }}
          />

          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 backdrop-blur-md text-white flex items-center justify-center transition-all active:scale-95"
            aria-label="Close episode modal"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="absolute bottom-4 left-5 right-5 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent)]/20 border border-[var(--accent)]/50 text-[var(--accent)] text-[10px] font-mono font-black uppercase tracking-wider backdrop-blur-md">
                {epCode} • {media.title}
              </span>
              {episodePulseAvg !== null && (
                <span className="px-2 py-0.5 rounded-full bg-black/60 border border-white/15 text-[var(--accent)] text-[10px] font-mono font-bold inline-flex items-center gap-1 tabular-nums backdrop-blur-md">
                  <Star className="w-3 h-3 fill-current" />
                  <span>{episodePulseAvg.toFixed(1)}</span>
                </span>
              )}
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white leading-tight drop-shadow-md">
              {episode.title}
            </h3>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 no-scrollbar">
          {/* Meta + Mark Watched Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#9BA1A6] font-medium">
              {episode.released && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>{episode.released}</span>
                </span>
              )}
              {episode.runtimeMinutes && episode.runtimeMinutes > 0 && (
                <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <Clock className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>{episode.runtimeMinutes}m</span>
                </span>
              )}
              {episodePulseAvg === null && (
                <span className="text-[#9BA1A6]/80">No Pulse ratings yet</span>
              )}
            </div>

            <button
              type="button"
              onClick={(e) => void handleToggleWatched(e.currentTarget)}
              className={`h-10 px-5 rounded-full border text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-[0.96] shrink-0 ${
                isWatched
                  ? 'bg-emerald-500/20 hover:bg-rose-500/20 border-emerald-500/60 hover:border-rose-400/60 text-emerald-300 hover:text-rose-200'
                  : 'bg-[var(--accent)] hover:brightness-110 border-[var(--accent)] text-black shadow-lg'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              <span>{isWatched ? 'Watched' : 'Mark Watched'}</span>
            </button>
          </div>

          {/* Synopsis */}
          <div className="space-y-1.5">
            <h4 className="text-[11px] font-black uppercase tracking-widest text-[#9BA1A6]">
              Synopsis
            </h4>
            <p className="text-sm text-[#CBD5E1] leading-relaxed">
              {episode.overview || media.overview || 'No synopsis available for this episode.'}
            </p>
          </div>

          {/* Inline 5-Star / Half-Star Rating Picker */}
          <div className="p-4 rounded-2xl bg-[var(--bg-canvas)]/80 border border-white/[0.08] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                Your Episode Rating
              </span>
              <span className="text-xs font-mono font-black text-[var(--accent)] tabular-nums">
                {displayRating > 0 ? `${displayRating.toFixed(1)} / 5.0 ★` : 'Tap to rate'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => handleRate(Math.max(0, userRating - 0.5))}
                disabled={userRating <= 0}
                aria-label="Decrease rating by half star"
                className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-white/[0.1] text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Minus className="w-4 h-4" />
              </button>

              <div className="flex items-center justify-center gap-1">
                {[1, 2, 3, 4, 5].map((starVal) => {
                  const isFull = displayRating >= starVal;
                  const isHalf = !isFull && displayRating >= starVal - 0.5;
                  return (
                    <button
                      key={starVal}
                      type="button"
                      onMouseEnter={() => setHoverRating(starVal)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => handleRate(starVal)}
                      className="relative p-1.5 hover:scale-110 transition-transform"
                      aria-label={`Rate ${starVal} stars`}
                    >
                      <Star className="w-6 h-6 text-zinc-700" />
                      {(isFull || isHalf) && (
                        <div
                          className="absolute inset-1.5 pointer-events-none"
                          style={isHalf ? { clipPath: 'inset(0 50% 0 0)' } : undefined}
                        >
                          <Star className="w-6 h-6 fill-[var(--accent)] text-[var(--accent)]" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => handleRate(Math.min(5, (userRating || 0) + 0.5))}
                disabled={userRating >= 5}
                aria-label="Increase rating by half star"
                className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-white/[0.1] text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Guest Stars */}
          {guestStars.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--accent)]" />
                <h4 className="text-[11px] font-black uppercase tracking-widest text-[#9BA1A6]">
                  Guest Stars ({guestStars.length})
                </h4>
              </div>
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                {guestStars.map((gs) => (
                  <button
                    key={`${gs.id || gs.name}_${gs.character}`}
                    type="button"
                    onClick={() =>
                      openActorProfile(gs.name, { personId: gs.id, photoUrl: gs.photoUrl })
                    }
                    className="group w-24 shrink-0 text-left bg-[var(--bg-canvas)] border border-white/[0.08] hover:border-[var(--accent)] rounded-xl overflow-hidden transition-all active:scale-95"
                  >
                    <div className="w-full aspect-[3/4] bg-neutral-900 overflow-hidden">
                      <img
                        src={gs.photoUrl}
                        alt={gs.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                            gs.name
                          )}&background=18181b&color=F5C518&size=185&bold=true`;
                        }}
                        className="w-full h-full object-cover object-[50%_18%] group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <div className="p-1.5">
                      <span className="text-[11px] font-bold text-white block truncate group-hover:text-[var(--accent)]">
                        {gs.name}
                      </span>
                      <span className="text-[10px] text-[#9BA1A6] block truncate">
                        {gs.character}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* FULL EPISODE REVIEWS SECTION */}
          <div className="space-y-3.5 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[var(--accent)]" />
                <h4 className="text-xs font-black uppercase tracking-widest text-white">
                  Episode Reviews ({episodeReviews.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!requireAuth()) return;
                  setShowReviewComposer((prev) => !prev);
                }}
                className="px-3.5 py-1.5 rounded-full bg-[var(--accent)]/15 hover:bg-[var(--accent)] text-[var(--accent)] hover:text-black border border-[var(--accent)]/40 text-[11px] font-bold transition-colors"
              >
                {showReviewComposer ? 'Cancel' : 'Write Review'}
              </button>
            </div>

            {showReviewComposer && (
              <form
                onSubmit={handleSubmitReview}
                className="p-4 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--accent)]/30 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-300">
                    Reviewing {epCode}
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setReviewRating(s)}
                        className="p-0.5"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            reviewRating >= s
                              ? 'text-[var(--accent)] fill-[var(--accent)]'
                              : 'text-zinc-600'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder={`Share your thoughts on ${episode.title}...`}
                  rows={3}
                  maxLength={1800}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-white/[0.12] text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--accent)] resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-[#9BA1A6] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={reviewSpoilers}
                      onChange={(e) => setReviewSpoilers(e.target.checked)}
                      className="rounded border-white/20 bg-black text-[var(--accent)]"
                    />
                    <span>Contains spoilers</span>
                  </label>
                  <button
                    type="submit"
                    disabled={!reviewText.trim()}
                    className="h-9 px-4 rounded-full bg-[var(--accent)] hover:brightness-110 disabled:opacity-40 text-black text-xs font-black inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Post Review</span>
                  </button>
                </div>
              </form>
            )}

            {episodeReviews.length === 0 ? (
              <div className="p-5 rounded-2xl bg-[var(--bg-canvas)]/50 border border-white/[0.06] text-center">
                <p className="text-xs text-[#9BA1A6]">
                  No reviews for {epCode} yet. Be the first to share a reaction!
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {episodeReviews.map((rev) => {
                  const isOwn = firebaseUser?.uid === rev.userId;
                  const isEditing = editingReviewId === rev.id;
                  const spoilerHidden = rev.hasSpoilers && !revealedSpoilers[rev.id];
                  const isLiked = Boolean(likedIds[rev.id]);
                  const normScore = rev.rating > 5 ? rev.rating / 2 : rev.rating;

                  return (
                    <div
                      key={rev.id}
                      className="p-4 rounded-2xl bg-[var(--bg-canvas)]/70 border border-white/[0.08] space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openUserProfile(rev.userId, {
                              uid: rev.userId,
                              displayName: rev.authorName,
                              handle: rev.authorHandle || '@member',
                              photoURL: rev.authorAvatar,
                              bio: '',
                              favoriteIds: [],
                            })
                          }
                          className="flex items-center gap-2.5 min-w-0 text-left group"
                        >
                          <img
                            src={rev.authorAvatar}
                            alt={rev.authorName}
                            referrerPolicy="no-referrer"
                            className={`w-8 h-8 rounded-full object-cover object-[50%_18%] border ${
                              rev.isPro ? 'border-[#FACC15]' : 'border-white/15'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white group-hover:text-[var(--accent)] truncate">
                                {rev.authorName}
                              </span>
                              {rev.isPro && (
                                <span className="px-1.5 py-0.5 rounded bg-[#FACC15] text-black text-[8px] font-black uppercase">
                                  PULSE+
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-[#9BA1A6]">
                              {rev.createdAt}
                            </span>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {normScore > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] text-[11px] font-mono font-bold inline-flex items-center gap-1 tabular-nums">
                              <Star className="w-3 h-3 fill-current" />
                              <span>{normScore.toFixed(1)}</span>
                            </span>
                          )}
                          {isOwn && !isEditing && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReviewId(rev.id);
                                  setEditingText(rev.content);
                                  setEditingRating(normScore || 4);
                                }}
                                aria-label="Edit review"
                                className="p-1.5 rounded-lg text-[#9BA1A6] hover:text-white hover:bg-white/[0.08]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteOwnReview(rev.id)}
                                aria-label="Delete review"
                                className="p-1.5 rounded-lg text-[#9BA1A6] hover:text-rose-400 hover:bg-rose-500/10"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <button
                                key={s}
                                type="button"
                                onClick={() => setEditingRating(s)}
                              >
                                <Star
                                  className={`w-4 h-4 ${
                                    editingRating >= s
                                      ? 'text-[var(--accent)] fill-[var(--accent)]'
                                      : 'text-zinc-600'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>
                          <textarea
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            rows={2}
                            className="w-full px-3 py-2 rounded-xl bg-black border border-white/[0.15] text-xs text-white focus:outline-none focus:border-[var(--accent)] resize-none"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingReviewId(null)}
                              className="px-3 py-1.5 rounded-lg bg-white/[0.06] text-xs text-zinc-300"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSaveEdit(rev.id)}
                              className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-black text-xs font-bold"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : spoilerHidden ? (
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedSpoilers((prev) => ({ ...prev, [rev.id]: true }))
                          }
                          className="w-full p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-amber-500/15 transition-colors"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Spoiler warning — tap to reveal</span>
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
                          {rev.content}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (!requireAuth()) return;
                            if (!isLiked) {
                              setLikedIds((prev) => ({ ...prev, [rev.id]: true }));
                              likeReview(rev.id);
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold transition-colors ${
                            isLiked ? 'text-rose-400' : 'text-[#9BA1A6] hover:text-white'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${isLiked ? 'fill-current' : ''}`} />
                          <span className="tabular-nums">{rev.likes}</span>
                        </button>
                        {rev.updatedAt && (
                          <span className="text-[10px] text-zinc-500">Edited</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Navigation (← Previous Episode / Next Episode →) */}
        <div className="shrink-0 px-5 py-3.5 border-t border-white/[0.08] bg-[var(--bg-canvas)]/90 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={!prevEpisode}
            onClick={() =>
              prevEpisode && onSelectEpisode && onSelectEpisode(prevEpisode, prevEpisode.season)
            }
            className="h-10 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-white/[0.12] text-xs font-semibold text-white flex items-center gap-1.5 transition-all active:scale-95 min-w-0"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {prevEpisode ? `Prev: E${prevEpisode.episodeNumber}` : 'Previous Episode'}
            </span>
          </button>

          <button
            type="button"
            disabled={!nextEpisode}
            onClick={() =>
              nextEpisode && onSelectEpisode && onSelectEpisode(nextEpisode, nextEpisode.season)
            }
            className="h-10 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-30 border border-white/[0.12] text-xs font-semibold text-white flex items-center gap-1.5 transition-all active:scale-95 min-w-0"
          >
            <span className="truncate">
              {nextEpisode ? `Next: E${nextEpisode.episodeNumber}` : 'Next Episode'}
            </span>
            <ChevronRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </motion.div>
    </div>
  );
};
