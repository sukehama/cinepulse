import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  BookOpen,
  Bookmark,
  ListOrdered,
  Compass,
  Palette,
  ChevronDown,
  LogOut,
  User,
  Sliders,
  ShieldCheck,
  Sparkles,
  Crown,
} from 'lucide-react';
import { useApp, NavView } from '../context/AppContext';
import { PlayPulseLogo } from './PlayPulseLogo';
import { HeartbeatPulseSvg } from './HeartbeatPulseSvg';

export const Navbar: React.FC = () => {
  const {
    currentView,
    setCurrentView,
    currentUser,
    setThemeModalOpen,
    setSettingsModalOpen,
    setPulsePlusModalOpen,
    watchlist,
    watchHistory,
    customLists,
    firebaseUser,
    setAuthModalOpen,
    incomingFriendRequests,
    signInWithGoogle,
    signOutUser,
    isAdmin,
    appConfig,
    setAdminModalOpen,
    setWrappedModalOpen,
  } = useApp();

  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsProfileDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const streakDays = currentUser.streakDays ?? 0;
  const isPro = Boolean(currentUser.isPro);

  const navItems: { id: NavView; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'discover', label: 'Discover', icon: Compass },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'diary', label: 'Diary', icon: BookOpen, count: watchHistory.length },
    { id: 'watchlist', label: 'Watchlist', icon: Bookmark, count: watchlist.length },
    { id: 'lists', label: 'Lists', icon: ListOrdered, count: customLists.length },
  ];

  const mobilePillItems: { id: NavView; label: string; icon: React.ElementType }[] = [
    { id: 'discover', label: 'Discover', icon: Compass },
    { id: 'search', label: 'Search', icon: Search },
    { id: 'diary', label: 'Diary', icon: BookOpen },
    { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <>
      <header className="fixed top-0 left-0 right-0 h-16 bg-[var(--bg-canvas)]/92 backdrop-blur-xl border-b border-[var(--border-color)] z-50 transition-colors">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          {/* LEFT: MINIMAL BRAND LOGO */}
          <div className="flex items-center shrink-0">
            <button
              onClick={() => setCurrentView('discover')}
              className="flex items-center gap-2 sm:gap-3 text-left group transition-transform active:scale-95"
              aria-label="Pulse Home"
            >
              <PlayPulseLogo
                className="w-9 h-7 sm:w-10 sm:h-8 shrink-0 transition-transform duration-200 group-hover:scale-105"
                cutoutColor="var(--bg-canvas)"
              />
              <div>
                <span className="text-base sm:text-lg font-black tracking-tight text-white block leading-none">
                  Pulse
                </span>
                <span className="text-[9px] sm:text-[10px] text-[#9BA1A6] font-semibold tracking-wider uppercase block mt-0.5">
                  FILM &amp; TV TRACKER
                </span>
              </div>
            </button>
          </div>

          {/* CENTER: DESKTOP NAVIGATION (Hidden on mobile < 768px) */}
          <nav className="hidden md:flex items-center gap-1.5 lg:gap-2.5" aria-label="Main Navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setCurrentView(item.id)}
                  className={`relative px-3 py-2 text-sm font-medium tracking-wide transition-colors duration-200 flex items-center gap-2 ${
                    isActive ? 'text-white font-semibold' : 'text-[#9BA1A6] hover:text-white'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 transition-colors ${
                      isActive ? 'text-[var(--accent)]' : 'text-[#9BA1A6]'
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span
                      className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                        isActive
                          ? 'bg-[var(--accent)]/20 text-[var(--accent)]'
                          : 'text-[#9BA1A6] bg-white/[0.04]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* RIGHT: STREAK BADGE (MOBILE + DESKTOP) + PULSE+ + LISTS SHORTCUT + PROFILE DROPDOWN */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0" ref={dropdownRef}>
            {/* Living Heartbeat Pulse Streak Pill — visible on BOTH mobile and desktop */}
            <button
              type="button"
              onClick={() => setCurrentView('profile')}
              className={`flex items-center gap-1.5 px-2 sm:px-2.5 h-8 sm:h-9 rounded-full border text-xs font-mono font-bold tabular-nums transition-all active:scale-95 ${
                streakDays > 0
                  ? 'bg-white/[0.06] border-[var(--accent)]/35 text-[var(--accent)] hover:border-[var(--accent)]'
                  : 'bg-white/[0.03] border-[var(--border-color)] text-[#9BA1A6] hover:text-white'
              }`}
              title={
                streakDays > 0
                  ? `${streakDays}-day Daily Pulse Streak${currentUser.streakActiveToday ? ' · Logged today' : ' · Log 1 title today to keep pulsing'}`
                  : 'Log 1 film or episode today to start your Daily Pulse Streak'
              }
              aria-label={`Daily Pulse Streak: ${streakDays} days`}
            >
              <HeartbeatPulseSvg
                streak={streakDays}
                className={`w-5 h-3.5 ${streakDays > 0 ? 'text-[var(--accent)]' : 'text-[#9BA1A6]'}`}
              />
              <span>{streakDays}d</span>
            </button>

            {/* Visible Pulse+ Badge / Upgrade Pill */}
            <button
              type="button"
              onClick={() => setPulsePlusModalOpen(true)}
              className={`h-8 sm:h-9 px-2.5 sm:px-3 rounded-full inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-black uppercase tracking-wider transition-all active:scale-95 shrink-0 ${
                isPro
                  ? 'bg-gradient-to-r from-[#F5C518] via-amber-300 to-[#FACC15] text-black shadow-[0_0_16px_rgba(250,204,21,0.35)] border border-amber-200/70'
                  : 'bg-white/[0.06] hover:bg-[var(--accent)]/20 border border-[var(--accent)]/40 text-[var(--accent)]'
              }`}
              title={isPro ? 'Pulse+ Active — View Membership Perks' : 'Upgrade to Pulse+'}
              aria-label={isPro ? 'Pulse+ Active' : 'Upgrade to Pulse+'}
            >
              <Crown className="w-3 h-3 shrink-0" />
              <span>Pulse+</span>
            </button>

            {/* Mobile-only compact Lists shortcut */}
            <button
              onClick={() => setCurrentView('lists')}
              aria-label="Lists"
              title="Curated Lists"
              className={`md:hidden relative w-8 h-8 rounded-full flex items-center justify-center border transition-all active:scale-95 ${
                currentView === 'lists'
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-black shadow-[0_0_12px_var(--accent-glow)]'
                  : 'bg-[var(--bg-card)] border-[var(--border-color)] text-[#9BA1A6] hover:text-white'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
              {customLists.length > 0 && currentView !== 'lists' && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-black font-mono font-black text-[9px] flex items-center justify-center">
                  {customLists.length}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                onClick={() => setIsProfileDropdownOpen(!isProfileDropdownOpen)}
                className={`relative flex items-center gap-1.5 sm:gap-2 p-1 pr-2 rounded-full border transition-all duration-200 group active:scale-95 bg-[var(--bg-card)] ${
                  isPro
                    ? 'border-[#F5C518]/65 hover:border-[#FACC15] shadow-[0_0_12px_rgba(245,197,24,0.2)]'
                    : 'border-[var(--border-color)] hover:border-[var(--accent)]'
                }`}
                aria-label="User Account Menu"
                aria-expanded={isProfileDropdownOpen}
              >
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(currentUser.name)}&background=18181b&color=F5C518&size=128&bold=true`;
                  }}
                  className="w-7 h-7 rounded-full object-cover object-[50%_18%]"
                />
                {incomingFriendRequests.length > 0 && (
                  <span
                    className="absolute -top-1 -left-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--accent)] text-black font-mono font-black text-[9px] flex items-center justify-center shadow"
                    title={`${incomingFriendRequests.length} friend request(s)`}
                  >
                    {incomingFriendRequests.length}
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#9BA1A6] group-hover:text-white transition-transform duration-200 ${
                    isProfileDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isProfileDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-[var(--bg-elevated)] border border-[var(--border-color)] shadow-2xl z-50 p-3 space-y-3 view-enter">
                  <div className="pb-3 border-b border-[var(--border-color)]">
                    <div className="flex items-center gap-3">
                      <img
                        src={currentUser.avatarUrl}
                        alt={currentUser.name}
                        referrerPolicy="no-referrer"
                        className={`w-10 h-10 rounded-full object-cover object-[50%_18%] border ${
                          isPro ? 'border-[#F5C518]' : 'border-[var(--border-color)]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-white block truncate">
                            {currentUser.name}
                          </span>
                          {isPro && (
                            <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-[#F5C518] to-amber-300 text-black text-[9px] font-black uppercase tracking-wider shrink-0">
                              PULSE+
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-[#9BA1A6] block truncate">
                          {currentUser.handle}
                        </span>
                        {firebaseUser?.email && (
                          <span className="text-[11px] text-[#9BA1A6] font-mono block truncate mt-0.5">
                            {firebaseUser.email}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Sign-In Options / Sign-Out */}
                  <div className="space-y-1.5">
                    {!firebaseUser ? (
                      <>
                        <button
                          onClick={() => {
                            setIsProfileDropdownOpen(false);
                            signInWithGoogle();
                          }}
                          className="w-full flex items-center justify-center gap-2.5 py-2 px-3 bg-white hover:bg-neutral-200 text-black font-bold text-xs transition-colors active:scale-95"
                        >
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24">
                            <path
                              fill="#4285F4"
                              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                            />
                          </svg>
                          <span>Sign In with Google</span>
                        </button>
                        <button
                          onClick={() => {
                            setIsProfileDropdownOpen(false);
                            setAuthModalOpen(true);
                          }}
                          className="w-full py-2 px-3 bg-[var(--accent)]/15 hover:bg-[var(--accent)] border border-[var(--accent)]/40 text-[var(--accent)] hover:text-black font-bold text-xs uppercase tracking-wider transition-colors"
                        >
                          Email Sign In / Sign Up
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => {
                          setIsProfileDropdownOpen(false);
                          signOutUser();
                        }}
                        className="w-full flex items-center justify-between py-2 px-3 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 transition-colors"
                      >
                        <span className="font-semibold">Sign Out</span>
                        <LogOut className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Profile Links */}
                  <div className="space-y-1 pt-1 border-t border-[var(--border-color)]">
                    <button
                      onClick={() => {
                        setCurrentView('profile');
                        setIsProfileDropdownOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs text-[#9BA1A6] hover:text-white hover:bg-white/[0.04] transition-colors text-left"
                    >
                      <User className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>View Profile &amp; Showcase</span>
                    </button>

                    <button
                      onClick={() => {
                        setPulsePlusModalOpen(true);
                        setIsProfileDropdownOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 text-xs text-[#FACC15] hover:bg-[#FACC15]/10 transition-colors text-left font-bold"
                    >
                      <span className="flex items-center gap-2.5">
                        <Crown className="w-3.5 h-3.5 text-[#FACC15]" />
                        <span>{isPro ? 'Pulse+ Membership' : 'Upgrade to Pulse+'}</span>
                      </span>
                      {isPro && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#FACC15]/20 text-[#FACC15]">
                          ACTIVE
                        </span>
                      )}
                    </button>

                    <button
                      onClick={() => {
                        setSettingsModalOpen(true);
                        setIsProfileDropdownOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs text-[#9BA1A6] hover:text-white hover:bg-white/[0.04] transition-colors text-left"
                    >
                      <Sliders className="w-3.5 h-3.5 text-[#9BA1A6]" />
                      <span>Settings &amp; Importers</span>
                    </button>

                    <button
                      onClick={() => {
                        setThemeModalOpen(true);
                        setIsProfileDropdownOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs text-[#9BA1A6] hover:text-white hover:bg-white/[0.04] transition-colors text-left"
                    >
                      <Palette className="w-3.5 h-3.5 text-[#9BA1A6]" />
                      <span>Atmosphere Theme</span>
                    </button>

                    {(appConfig.wrapped2026Enabled || isAdmin) && (
                      <button
                        onClick={() => {
                          setWrappedModalOpen(true);
                          setIsProfileDropdownOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs text-[var(--accent)] hover:bg-[var(--accent)]/10 transition-colors text-left font-bold"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>2026 Wrapped</span>
                      </button>
                    )}

                    {isAdmin && (
                      <button
                        onClick={() => {
                          setAdminModalOpen(true);
                          setIsProfileDropdownOpen(false);
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-1.5 text-xs text-[var(--accent)] hover:bg-[var(--accent)]/15 border border-[var(--accent)]/25 bg-[var(--accent)]/5 transition-colors text-left font-black uppercase tracking-wider mt-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>Admin Panel</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* MOBILE FLOATING GLASSMORPHIC BOTTOM PILL BAR (Below md:) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md rounded-full bg-[var(--bg-elevated)]/90 backdrop-blur-xl border border-[var(--border-color)] shadow-2xl shadow-black/80 px-1.5 py-1.5 flex items-center justify-between gap-1 transition-colors"
      >
        {mobilePillItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setCurrentView(item.id)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex items-center justify-center rounded-full px-3 py-2.5 transition-all duration-300 ease-out active:scale-95 ${
                isActive
                  ? 'bg-[var(--accent)] text-black font-black shadow-[0_0_20px_var(--accent-glow)] flex-1 min-w-0'
                  : 'text-[#9BA1A6] hover:text-white hover:bg-white/[0.06] shrink-0'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 transition-transform duration-300 ease-out ${
                  isActive ? 'scale-105 stroke-[2.5]' : ''
                }`}
              />
              <span
                className={`text-[11px] font-black tracking-tight whitespace-nowrap overflow-hidden transition-all duration-300 ease-out ${
                  isActive
                    ? 'max-w-[84px] opacity-100 ml-1.5'
                    : 'max-w-0 opacity-0 ml-0 min-[420px]:max-w-[68px] min-[420px]:opacity-75 min-[420px]:ml-1 min-[420px]:font-semibold'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
