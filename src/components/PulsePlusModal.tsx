import React, { useState } from 'react';
import {
  X,
  Crown,
  Sparkles,
  ShieldCheck,
  Palette,
  Star,
  Check,
  Flame,
  Zap,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { HeartbeatPulseSvg } from './HeartbeatPulseSvg';

export const PulsePlusModal: React.FC = () => {
  const {
    isPulsePlusModalOpen,
    setPulsePlusModalOpen,
    currentUser,
    activatePulsePlus,
    setThemeModalOpen,
    firebaseUser,
    setAuthModalOpen,
  } = useApp();

  const [isActivating, setIsActivating] = useState(false);

  const isPro = Boolean(currentUser.isPro);
  const streakDays = currentUser.streakDays ?? 0;

  const handleUpgrade = async () => {
    if (!firebaseUser) {
      setPulsePlusModalOpen(false);
      setAuthModalOpen(true);
      return;
    }
    setIsActivating(true);
    try {
      await activatePulsePlus();
    } finally {
      setIsActivating(false);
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
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full sm:max-w-xl max-h-[90vh] flex flex-col border-t sm:border rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-card, #0e0e12)',
              borderColor: 'rgba(250, 204, 21, 0.35)',
              boxShadow: '0 24px 80px rgba(0,0,0,0.85), 0 0 48px rgba(250,204,21,0.16)',
            }}
          >
            {/* Golden Hero Banner Header */}
            <div className="relative px-5 py-5 border-b border-white/[0.08] bg-gradient-to-br from-amber-500/20 via-yellow-500/10 to-black overflow-hidden shrink-0">
              <div className="flex items-start justify-between gap-3 relative z-10">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FACC15] to-amber-500 text-black flex items-center justify-center shadow-[0_0_24px_rgba(250,204,21,0.45)] shrink-0">
                    <Crown className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight">
                        Pulse+ Membership
                      </h2>
                      <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FACC15] via-amber-200 to-[#FACC15] text-black text-[9px] font-mono font-black uppercase tracking-widest">
                        {isPro ? 'ACTIVE' : 'PRO TIER'}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 mt-0.5">
                      {isPro
                        ? 'Your Pulse+ benefits, 3-Day Shields & Custom Studio are unlocked.'
                        : 'Elevate your cinema tracker with shields, full atmosphere presets & priority flair.'}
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
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 no-scrollbar">
              {/* Live Heartbeat Preview Strip */}
              <div className="p-4 rounded-2xl bg-black/55 border border-[#FACC15]/25 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <HeartbeatPulseSvg streak={Math.max(streakDays, 7)} className="w-12 h-8 text-[#FACC15]" />
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FACC15] block">
                      Daily Heartbeat Protection
                    </span>
                    <span className="text-sm font-bold text-white block">
                      {isPro ? '3 Streak Shields Active' : '1 Free Shield → 3 Pulse+ Shields'}
                    </span>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#FACC15]/15 border border-[#FACC15]/35 text-[#FACC15] font-mono font-black text-xs tabular-nums">
                  {streakDays}d Streak
                </span>
              </div>

              {/* Comparison Grid: Free vs Pulse+ */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Free Column */}
                <div className="p-4 rounded-2xl bg-black/40 border border-white/[0.08] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-zinc-300">
                      Pulse Free
                    </span>
                    <span className="text-xs font-mono text-zinc-400">$0 / forever</span>
                  </div>
                  <ul className="space-y-2 text-xs text-zinc-400">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span>Unlimited film &amp; TV diary logs</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span>1 Streak Protection Shield</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span>4 curated atmosphere themes</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                      <span>Stremio &amp; Trakt scrobbling</span>
                    </li>
                  </ul>
                </div>

                {/* Pulse+ Column */}
                <div className="p-4 rounded-2xl bg-gradient-to-b from-[#FACC15]/12 to-black/70 border border-[#FACC15]/45 space-y-3 relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-[#FACC15] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Pulse+</span>
                    </span>
                    <span className="text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded-full bg-[#FACC15]/20 text-[#FACC15]">
                      {isPro ? 'Unlocked' : 'Included'}
                    </span>
                  </div>
                  <ul className="space-y-2 text-xs text-white">
                    <li className="flex items-center gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                      <span>3-Day Streak Protection Shields</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Palette className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                      <span>All 8 Atmosphere Presets + Custom Studio</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Star className="w-3.5 h-3.5 text-[#FACC15] fill-current shrink-0" />
                      <span>Priority Reviews pinned with PULSE+ badge</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Crown className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                      <span>Holographic PULSE+ flair &amp; gold avatar ring</span>
                    </li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Footer CTA */}
            <div className="shrink-0 px-5 py-4 border-t border-white/[0.08] bg-black/75 flex flex-col sm:flex-row items-center justify-between gap-3">
              {isPro ? (
                <>
                  <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
                    <Zap className="w-4 h-4 text-[#FACC15]" />
                    <span>Pulse+ is active on {currentUser.handle}</span>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setPulsePlusModalOpen(false);
                        setThemeModalOpen(true);
                      }}
                      className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FACC15] to-amber-400 hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                    >
                      <Palette className="w-4 h-4" />
                      <span>Open Theme Studio</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-[11px] text-[#9BA1A6]">
                    Instant activation for early Pulse members
                  </span>
                  <button
                    type="button"
                    disabled={isActivating}
                    onClick={handleUpgrade}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#FACC15] via-amber-300 to-[#FACC15] hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(250,204,21,0.35)] transition-all active:scale-95 disabled:opacity-60"
                  >
                    <Flame className="w-4 h-4" />
                    <span>
                      {isActivating
                        ? 'Activating Pulse+...'
                        : firebaseUser
                        ? 'Activate Pulse+ Membership'
                        : 'Sign In to Activate Pulse+'}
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
