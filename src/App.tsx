import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { FlyingActionProvider } from './context/FlyingActionContext';
import { Navbar } from './components/Navbar';
import { DiscoverView } from './pages/DiscoverView';
import { SearchView } from './pages/SearchView';
import { DiaryView } from './pages/DiaryView';
import { WatchlistView } from './pages/WatchlistView';
import { ListsView } from './pages/ListsView';
import { ProfileView } from './pages/ProfileView';

import { MediaDetailModal } from './components/MediaDetailModal';
import { ActorProfileModal } from './components/ActorProfileModal';
import { LogWatchModal } from './components/LogWatchModal';
import { SettingsModal } from './components/SettingsModal';
import { ProfileShowcaseModal } from './components/ProfileShowcaseModal';
import { ThemeSelectorModal } from './components/ThemeSelectorModal';
import { AuthModal } from './components/AuthModal';
import { UserProfileModal } from './components/UserProfileModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { Wrapped2026Modal } from './components/Wrapped2026Modal';
import { PulsePlusModal } from './components/PulsePlusModal';
import { LaunchSplash } from './components/LaunchSplash';

const AppContent: React.FC = () => {
  const { currentView, currentUser } = useApp();

  const theme = currentUser.themeGradient;
  const fallbackBg = `radial-gradient(ellipse 95% 58% at 50% -10%, ${theme.from || '#172554'}cc 0%, ${(theme.via || theme.from || '#312e81')}66 44%, transparent 78%), linear-gradient(180deg, ${theme.from || '#172554'}42 0%, ${theme.to || '#000000'} 64%, ${theme.bgPrimary || '#09090b'} 100%)`;

  const isDiscover = currentView === 'discover';

  return (
    <div
      className="min-h-screen flex flex-col text-white relative selection:bg-[var(--accent)] selection:text-black transition-colors duration-300"
      style={{ backgroundColor: 'var(--bg-canvas, #09090b)' }}
    >
      {/* Global Atmosphere Gradient Layer driven by --bg-gradient */}
      <div
        className="fixed inset-0 pointer-events-none transition-all duration-700 z-0"
        style={{ background: `var(--bg-gradient, ${fallbackBg})` }}
      />

      {/* 1.2s Animated Cinema Launch Splash (once per session) */}
      <LaunchSplash />

      {/* Elevated Floating Glass Navigation Bar */}
      <Navbar />

      {/* Main Viewport Container — edge-to-edge top bleed on Discover for Hero Spotlight */}
      <main
        className={`relative z-10 flex-1 min-w-0 pb-28 md:pb-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full ${
          isDiscover ? 'pt-16' : 'pt-24'
        }`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={currentView}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.19, ease: [0.16, 1, 0.3, 1] }}
          >
            {currentView === 'discover' && <DiscoverView />}
            {currentView === 'search' && <SearchView />}
            {currentView === 'diary' && <DiaryView />}
            {currentView === 'watchlist' && <WatchlistView />}
            {currentView === 'lists' && <ListsView />}
            {currentView === 'profile' && <ProfileView />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Global Interactive Modals */}
      <MediaDetailModal />
      <ActorProfileModal />
      <LogWatchModal />
      <SettingsModal />
      <ProfileShowcaseModal />
      <ThemeSelectorModal />
      <PulsePlusModal />
      <AuthModal />
      <UserProfileModal />
      <AdminPanelModal />
      <Wrapped2026Modal />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <FlyingActionProvider>
        <AppContent />
      </FlyingActionProvider>
    </AppProvider>
  );
}
