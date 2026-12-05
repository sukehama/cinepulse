import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  Sparkles,
  Megaphone,
  Users,
  MessageSquare,
  UserCheck,
  Trash2,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AdminPanelModal: React.FC = () => {
  const {
    isAdminModalOpen,
    setAdminModalOpen,
    isAdmin,
    appConfig,
    updateAppConfig,
    deleteReviewAdmin,
    fetchPlatformMetrics,
    communityReviews,
    setWrappedModalOpen,
  } = useApp();

  const [bannerText, setBannerText] = useState(appConfig.announcementBanner || '');
  const [bannerActive, setBannerActive] = useState(Boolean(appConfig.announcementActive));
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<{
    totalUsers: number;
    totalReviews: number;
    totalFriendships: number;
  } | null>(null);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);

  useEffect(() => {
    setBannerText(appConfig.announcementBanner || '');
    setBannerActive(Boolean(appConfig.announcementActive));
  }, [appConfig.announcementBanner, appConfig.announcementActive]);

  useEffect(() => {
    if (!isAdminModalOpen || !isAdmin) return;
    let cancelled = false;
    setIsLoadingMetrics(true);
    fetchPlatformMetrics()
      .then((m) => {
        if (!cancelled) setMetrics(m);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingMetrics(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdminModalOpen, isAdmin]);

  // Strict client guard in addition to Firestore Security Rules
  if (!isAdminModalOpen || !isAdmin) return null;

  const handleToggleWrapped = async () => {
    setIsSaving(true);
    try {
      await updateAppConfig({ wrapped2026Enabled: !appConfig.wrapped2026Enabled });
      setStatusMessage(
        !appConfig.wrapped2026Enabled
          ? '2026 CinePulse Wrapped is now enabled sitewide.'
          : '2026 CinePulse Wrapped has been disabled.'
      );
      setTimeout(() => setStatusMessage(null), 4000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateAppConfig({
        announcementBanner: bannerText.trim(),
        announcementActive: bannerActive && Boolean(bannerText.trim()),
      });
      setStatusMessage('Sitewide announcement banner updated.');
      setTimeout(() => setStatusMessage(null), 4000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    await deleteReviewAdmin(reviewId);
    setMetrics((prev) =>
      prev
        ? { ...prev, totalReviews: Math.max(0, communityReviews.length - 1, prev.totalReviews - 1) }
        : prev
    );
    setStatusMessage('Review permanently deleted.');
    setTimeout(() => setStatusMessage(null), 3000);
  };

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-150">
      <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col bg-[#09090B] border border-[#F5C518]/40 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-5 py-4 border-b border-white/[0.08] bg-black/75 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F5C518] text-black flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
                CinePulse Admin Console
              </h2>
              <p className="text-[11px] font-mono text-[#F5C518]">
                rogerstold@gmail.com · Global Controls &amp; Moderation
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAdminModalOpen(false)}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Close Admin Panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 no-scrollbar">
          {statusMessage && (
            <div className="p-3 rounded-xl bg-[#F5C518]/12 border border-[#F5C518]/35 text-[#F5C518] text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Live Platform Metrics */}
          <section className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-widest text-[#9BA1A6]">
              Live Firestore Metrics
            </h3>
            {isLoadingMetrics && !metrics ? (
              <div className="p-6 rounded-xl bg-black/50 border border-white/[0.08] flex items-center justify-center gap-2 text-xs text-[#9BA1A6]">
                <Loader2 className="w-4 h-4 text-[#F5C518] animate-spin" />
                <span>Querying Firestore counts...</span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-black border border-white/[0.1]">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#9BA1A6] font-semibold uppercase">
                    <Users className="w-3.5 h-3.5 text-[#F5C518]" />
                    <span>Users</span>
                  </div>
                  <span className="text-2xl font-black font-mono text-white tabular-nums mt-1 block">
                    {metrics?.totalUsers ?? '—'}
                  </span>
                </div>
                <div className="p-4 rounded-xl bg-black border border-white/[0.1]">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#9BA1A6] font-semibold uppercase">
                    <MessageSquare className="w-3.5 h-3.5 text-[#F5C518]" />
                    <span>Reviews</span>
                  </div>
                  <span className="text-2xl font-black font-mono text-white tabular-nums mt-1 block">
                    {metrics ? Math.max(metrics.totalReviews, communityReviews.length) : communityReviews.length}
                  </span>
                </div>
                <div className="p-4 rounded-xl bg-black border border-white/[0.1]">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#9BA1A6] font-semibold uppercase">
                    <UserCheck className="w-3.5 h-3.5 text-[#F5C518]" />
                    <span>Friendships</span>
                  </div>
                  <span className="text-2xl font-black font-mono text-white tabular-nums mt-1 block">
                    {metrics?.totalFriendships ?? '—'}
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* 2026 CinePulse Wrapped Rollout Control */}
          <section className="p-4 rounded-2xl bg-black border border-[#F5C518]/30 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[#F5C518]" />
                <div>
                  <h3 className="text-sm font-black text-white">2026 CinePulse Wrapped</h3>
                  <p className="text-xs text-[#9BA1A6]">
                    Enable sitewide Year-in-Cinema Wrapped story experience for all users.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdminModalOpen(false);
                    setWrappedModalOpen(true);
                  }}
                  className="h-9 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.14] text-xs font-bold text-white"
                >
                  Preview Wrapped
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleToggleWrapped}
                  className={`h-9 px-4 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                    appConfig.wrapped2026Enabled
                      ? 'bg-[#F5C518] text-black'
                      : 'bg-white/[0.08] text-white border border-white/[0.15] hover:border-[#F5C518]'
                  }`}
                >
                  {appConfig.wrapped2026Enabled ? 'Enabled Sitewide' : 'Enable Sitewide'}
                </button>
              </div>
            </div>
          </section>

          {/* Sitewide Announcement Banner */}
          <form
            onSubmit={handleSaveBanner}
            className="p-4 rounded-2xl bg-black border border-white/[0.1] space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#F5C518]" />
                <h3 className="text-sm font-black text-white">Sitewide Announcement Banner</h3>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={bannerActive}
                  onChange={(e) => setBannerActive(e.target.checked)}
                  className="accent-[#F5C518] w-4 h-4"
                />
                <span>Active</span>
              </label>
            </div>

            <input
              type="text"
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              placeholder="e.g. 2026 CinePulse Wrapped is live! Open your profile to view your year in cinema."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#09090B] border border-white/[0.15] text-xs sm:text-sm text-white placeholder:text-[#9BA1A6]/60 focus:outline-none focus:border-[#F5C518]"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="h-9 px-4 rounded-lg bg-[#F5C518] hover:bg-amber-400 text-black text-xs font-black uppercase tracking-wider"
              >
                Save Banner Config
              </button>
            </div>
          </form>

          {/* Community Reviews Moderation */}
          <section className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-widest text-[#9BA1A6]">
              Community Reviews Moderation ({communityReviews.length})
            </h3>
            {communityReviews.length === 0 ? (
              <div className="p-6 rounded-xl bg-black/50 border border-white/[0.08] text-xs text-[#9BA1A6]">
                No community reviews stored right now.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {communityReviews.slice(0, 30).map((rev) => (
                  <div
                    key={rev.id}
                    className="p-3 rounded-xl bg-black border border-white/[0.08] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-white">{rev.authorName}</span>
                        <span className="font-mono text-[#F5C518]">★ {rev.rating.toFixed(1)}</span>
                        <span className="text-[10px] font-mono text-[#9BA1A6]">{rev.mediaId}</span>
                      </div>
                      <p className="text-xs text-[#cbd5e1] line-clamp-2 mt-1">{rev.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteReview(rev.id)}
                      title="Delete review"
                      aria-label="Delete review"
                      className="w-8 h-8 rounded-lg bg-rose-950/60 hover:bg-rose-600 border border-rose-500/30 text-rose-200 hover:text-white flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
