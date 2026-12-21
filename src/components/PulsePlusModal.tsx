import React, { useState } from 'react';
import {
  X,
  Crown,
  Sparkles,
  ShieldCheck,
  Palette,
  Star,
  Check,
  Zap,
  BarChart3,
  Ticket,
  AlertCircle,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { HeartbeatPulseSvg } from './HeartbeatPulseSvg';
import { CinemaAnalyticsView } from './CinemaAnalyticsView';

const PULSE_PLUS_PERKS = [
  {
    icon: BarChart3,
    title: 'Deep Cinema Analytics Dashboard',
    desc: 'Monthly watch-time trends, genre & decade breakdown, director/actor loyalty rankings, rating distribution curve, and binge velocity.',
  },
  {
    icon: ShieldCheck,
    title: '3-Day Heartbeat Streak Shields',
    desc: 'Protect your daily viewing streak for up to 3 missed days automatically instead of 1.',
  },
  {
    icon: Palette,
    title: 'All 8 Atmospheres + Custom Glass Studio',
    desc: 'Unlock every cinema theme preset and tailor accent glow, blur, and obsidian canvas colors.',
  },
  {
    icon: Star,
    title: 'Priority Pinned Reviews',
    desc: 'Your film, series, and episode reviews float to the top with a subtle gold Pulse+ badge.',
  },
  {
    icon: Crown,
    title: 'Holographic Gold Flair & Avatar Ring',
    desc: 'Stand out across Discover, community reviews, public lists, and member profiles.',
  },
  {
    icon: Ticket,
    title: 'Custom 2026 Wrapped Tickets & Showcase',
    desc: 'Export ultra-crisp poster tickets and showcase cards ready for social sharing.',
  },
];

export const PulsePlusModal: React.FC = () => {
  const {
    isPulsePlusModalOpen,
    setPulsePlusModalOpen,
    currentUser,
    startPulsePlusCheckout,
    setThemeModalOpen,
    setWrappedModalOpen,
    firebaseUser,
    setAuthModalOpen,
    watchHistory,
    mediaList,
  } = useApp();

  const [billingPlan, setBillingPlan] = useState<'monthly' | 'yearly'>('yearly');
  const [activeTab, setActiveTab] = useState<'perks' | 'analytics' | 'compare'>('perks');
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);

  const isPro = Boolean(currentUser.isPro);
  const streakDays = currentUser.streakDays ?? 0;

  const monthlyPrice = 4.99;
  const yearlyPrice = 44.99;
  const yearlyMonthlyEquiv = (yearlyPrice / 12).toFixed(2);

  const handleCheckout = async () => {
    setCheckoutNotice(null);
    if (!firebaseUser) {
      setPulsePlusModalOpen(false);
      setAuthModalOpen(true);
      return;
    }

    setIsCheckingOut(true);
    try {
      const result = await startPulsePlusCheckout(billingPlan);
      if (result.configured && result.url) {
        window.location.assign(result.url);
        return;
      }
      setCheckoutNotice(
        result.message ||
          result.error ||
          'Checkout not configured yet. Add STRIPE_SECRET_KEY & price IDs (or Lemon Squeezy URLs) in server environment variables to accept live payments.'
      );
    } finally {
      setIsCheckingOut(false);
    }
  };

  return (
    <AnimatePresence>
      {isPulsePlusModalOpen && (
        <div
          className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center sm:p-4 bg-black/85 backdrop-blur-md"
          onClick={() => setPulsePlusModalOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full sm:max-w-3xl max-h-[92vh] flex flex-col border-t sm:border rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-card, #0e0e12)',
              borderColor: 'rgba(250, 204, 21, 0.35)',
              boxShadow: '0 24px 80px rgba(0,0,0,0.88), 0 0 48px rgba(250,204,21,0.14)',
            }}
          >
            {/* Header */}
            <div className="relative px-5 sm:px-6 pt-5 pb-4 border-b border-white/[0.08] bg-gradient-to-br from-amber-500/20 via-yellow-500/10 to-black shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FACC15] to-amber-500 text-black flex items-center justify-center shadow-[0_0_24px_rgba(250,204,21,0.4)] shrink-0">
                    <Crown className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight">
                        Pulse+ Membership
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FACC15] via-amber-200 to-[#FACC15] text-black text-[9px] font-mono font-black uppercase tracking-widest">
                        {isPro ? 'ACTIVE' : 'PRO TIER'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 mt-0.5">
                      {isPro
                        ? currentUser.subscription?.plan
                          ? `Active ${currentUser.subscription.plan} subscription on ${currentUser.handle}.`
                          : `Full Pulse+ membership unlocked on ${currentUser.handle}.`
                        : 'Power-user analytics, 3-day streak shields, full atmosphere studio, and exportable cinema cards.'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPulsePlusModalOpen(false)}
                  className="w-9 h-9 rounded-full bg-black/60 hover:bg-[#FACC15] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
                  aria-label="Close Pulse+ modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Monthly / Yearly Toggle + Sub-tabs */}
              <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 rounded-full bg-black/50 border border-white/[0.08] w-fit">
                  {(
                    [
                      { id: 'perks', label: 'Perks' },
                      { id: 'analytics', label: 'Analytics' },
                      { id: 'compare', label: 'Compare' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors ${
                        activeTab === tab.id
                          ? 'bg-white text-black'
                          : 'text-[#9BA1A6] hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {!isPro && (
                  <div className="flex items-center gap-1 p-1 rounded-full bg-black/55 border border-[#FACC15]/25 w-fit">
                    <button
                      type="button"
                      onClick={() => {
                        setBillingPlan('monthly');
                        setCheckoutNotice(null);
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors ${
                        billingPlan === 'monthly'
                          ? 'bg-[#FACC15] text-black'
                          : 'text-[#9BA1A6] hover:text-white'
                      }`}
                    >
                      Monthly · ${monthlyPrice}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBillingPlan('yearly');
                        setCheckoutNotice(null);
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors flex items-center gap-1.5 ${
                        billingPlan === 'yearly'
                          ? 'bg-[#FACC15] text-black'
                          : 'text-[#9BA1A6] hover:text-white'
                      }`}
                    >
                      <span>Yearly · ${yearlyMonthlyEquiv}/mo</span>
                      <span
                        className={`text-[9px] font-mono px-1.5 py-0.5 rounded-full ${
                          billingPlan === 'yearly'
                            ? 'bg-black/20 text-black'
                            : 'bg-[#FACC15]/20 text-[#FACC15]'
                        }`}
                      >
                        SAVE 25%
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 no-scrollbar">
              {checkoutNotice && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-400/40 flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-[#FACC15] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <p className="font-bold text-white">Checkout not configured yet</p>
                    <p className="text-zinc-300 leading-relaxed">{checkoutNotice}</p>
                  </div>
                </div>
              )}

              {activeTab === 'perks' && (
                <div className="space-y-4">
                  {/* Live Streak Strip */}
                  <div className="p-4 rounded-2xl bg-black/55 border border-[#FACC15]/25 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <HeartbeatPulseSvg
                        streak={Math.max(streakDays, 7)}
                        className="w-12 h-8 text-[#FACC15]"
                      />
                      <div>
                        <span className="text-[10px] font-mono uppercase tracking-widest text-[#FACC15] block">
                          Daily Heartbeat Protection
                        </span>
                        <span className="text-sm font-bold text-white block">
                          {isPro
                            ? '3 Streak Shields Active'
                            : 'Upgrade from 1 Shield to 3 Pulse+ Shields'}
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-[#FACC15]/15 border border-[#FACC15]/35 text-[#FACC15] font-mono font-black text-xs tabular-nums">
                      {streakDays}d
                    </span>
                  </div>

                  {/* Interactive Perk Breakdown Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {PULSE_PLUS_PERKS.map((perk) => {
                      const Icon = perk.icon;
                      return (
                        <button
                          key={perk.title}
                          type="button"
                          onClick={() => {
                            if (perk.icon === BarChart3) setActiveTab('analytics');
                            else if (perk.icon === Palette && isPro) {
                              setPulsePlusModalOpen(false);
                              setThemeModalOpen(true);
                            } else if (perk.icon === Ticket && isPro) {
                              setPulsePlusModalOpen(false);
                              setWrappedModalOpen(true);
                            }
                          }}
                          className="p-4 rounded-2xl bg-black/45 hover:bg-white/[0.04] border border-white/[0.08] hover:border-[#FACC15]/35 text-left transition-all space-y-1.5"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/30 text-[#FACC15] flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <h3 className="text-xs font-bold text-white leading-snug">
                              {perk.title}
                            </h3>
                          </div>
                          <p className="text-[11px] text-[#9BA1A6] leading-relaxed">
                            {perk.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'analytics' && (
                <CinemaAnalyticsView
                  history={watchHistory}
                  mediaList={mediaList}
                  locked={!isPro}
                  onUnlockClick={() => setActiveTab('perks')}
                  compact
                />
              )}

              {activeTab === 'compare' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-4 rounded-2xl bg-black/40 border border-white/[0.08] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-zinc-300">
                        Pulse Free
                      </span>
                      <span className="text-xs font-mono text-zinc-400">$0 / forever</span>
                    </div>
                    <ul className="space-y-2 text-xs text-zinc-400">
                      {[
                        'Unlimited film, series & episode logs',
                        'Public & private custom lists',
                        'Following feed & community reviews',
                        '1 Streak Protection Shield',
                        '4 core Atmosphere themes',
                        'Stremio & Trakt JSON importing',
                      ].map((row) => (
                        <li key={row} className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span>{row}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-4 rounded-2xl bg-gradient-to-b from-[#FACC15]/12 to-black/70 border border-[#FACC15]/45 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-[#FACC15] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Pulse+</span>
                      </span>
                      <span className="text-xs font-mono font-black text-white">
                        {billingPlan === 'yearly'
                          ? `$${yearlyPrice}/yr`
                          : `$${monthlyPrice}/mo`}
                      </span>
                    </div>
                    <ul className="space-y-2 text-xs text-white">
                      {[
                        'Everything in Pulse Free',
                        'Deep Cinema Analytics Dashboard',
                        '3-Day Heartbeat Streak Shields',
                        'All 8 Atmosphere Presets + Custom Studio',
                        'Priority pinned reviews with gold badge',
                        'Holographic Pulse+ flair & avatar ring',
                        'Custom 2026 Wrapped Ticket & Showcase exports',
                      ].map((row) => (
                        <li key={row} className="flex items-center gap-2">
                          <Check className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                          <span>{row}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-black/75 flex flex-col sm:flex-row items-center justify-between gap-3">
              {isPro ? (
                <>
                  <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
                    <Zap className="w-4 h-4 text-[#FACC15]" />
                    <span>Pulse+ is active on {currentUser.handle}</span>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setActiveTab('analytics')}
                      className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <BarChart3 className="w-3.5 h-3.5 text-[#FACC15]" />
                      <span>Analytics</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPulsePlusModalOpen(false);
                        setThemeModalOpen(true);
                      }}
                      className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FACC15] to-amber-400 hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>Theme Studio</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-center sm:text-left">
                    <span className="text-sm font-black text-white tabular-nums">
                      {billingPlan === 'yearly'
                        ? `$${yearlyPrice} / year`
                        : `$${monthlyPrice} / month`}
                    </span>
                    <span className="block text-[11px] text-[#9BA1A6]">
                      {billingPlan === 'yearly'
                        ? `Billed annually ($${yearlyMonthlyEquiv}/mo · Save 25%) · Cancel anytime`
                        : 'Billed monthly · Cancel anytime'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isCheckingOut}
                    onClick={handleCheckout}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#FACC15] via-amber-300 to-[#FACC15] hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(250,204,21,0.3)] transition-all active:scale-95 disabled:opacity-60"
                  >
                    {isCheckingOut ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ExternalLink className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isCheckingOut
                        ? 'Preparing Checkout...'
                        : firebaseUser
                        ? `Continue to Checkout`
                        : 'Sign In to Upgrade'}
                    </span>
                  </button>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
