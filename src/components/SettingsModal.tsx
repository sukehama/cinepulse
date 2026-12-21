import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Settings as SettingsIcon,
  RefreshCw,
  Database,
  Download,
  UploadCloud,
  CheckCircle2,
  Check,
  Copy,
  Tv,
  ExternalLink,
  KeyRound,
  AlertCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { THEME_PRESETS } from './ThemeSelectorModal';
import { WatchHistoryEntry } from '../types';

export const SettingsModal: React.FC = () => {
  const {
    isSettingsModalOpen,
    setSettingsModalOpen,
    currentUser,
    firebaseUser,
    setAuthModalOpen,
    updateThemeGradient,
    importHistorySource,
    syncStremioAccountProgress,
    watchHistory,
    watchlist,
    importTraktJsonFiles,
    showCriticBadgesOnCards,
    setShowCriticBadgesOnCards,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'sync' | 'theme' | 'data' | 'api'>('sync');
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Trakt JSON Importer progress state
  const [traktProgress, setTraktProgress] = useState<{ pct: number; label: string } | null>(null);
  const [isImportingTrakt, setIsImportingTrakt] = useState(false);

  // Stremio Scrobbler & Account Sync state
  const [stremioMode, setStremioMode] = useState<'authKey' | 'credentials'>('authKey');
  const [stremioAuthKey, setStremioAuthKey] = useState('');
  const [stremioEmail, setStremioEmail] = useState('');
  const [stremioPassword, setStremioPassword] = useState('');
  const [isSyncingStremio, setIsSyncingStremio] = useState(false);
  const [copiedAddonUrl, setCopiedAddonUrl] = useState(false);

  if (!isSettingsModalOpen) return null;

  const scrobblerUserId = firebaseUser?.uid || currentUser.id;
  const manifestUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/stremio/${encodeURIComponent(scrobblerUserId)}/manifest.json`
      : `/api/stremio/${encodeURIComponent(scrobblerUserId)}/manifest.json`;
  const stremioInstallHref =
    typeof window !== 'undefined'
      ? `stremio://${window.location.host}/api/stremio/${encodeURIComponent(scrobblerUserId)}/manifest.json`
      : '#';

  const handleCopyAddonUrl = async () => {
    try {
      await navigator.clipboard.writeText(manifestUrl);
      setCopiedAddonUrl(true);
      setTimeout(() => setCopiedAddonUrl(false), 2500);
    } catch {
      setSyncError('Unable to copy automatically. Select and copy the Addon URL manually.');
    }
  };

  const handleStremioAccountSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncError(null);
    setSyncStatus(null);
    setIsSyncingStremio(true);

    try {
      const summary = await syncStremioAccountProgress(
        stremioMode === 'authKey'
          ? { authKey: stremioAuthKey }
          : { email: stremioEmail, password: stremioPassword }
      );
      setStremioPassword('');
      setSyncStatus(
        `Stremio synced: ${summary.syncedContinue} active in Continue Watching, ${summary.autoCompleted} auto-completed (final 20m), ${summary.historyImported} watched imported.`
      );
      setTimeout(() => setSyncStatus(null), 7000);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to sync Stremio progress.');
    } finally {
      setIsSyncingStremio(false);
    }
  };

  const handleTestImport = (source: 'trakt' | 'letterboxd' | 'netflix') => {
    setIsProcessing(true);
    setSyncStatus('Connecting and querying watch logs...');
    setTimeout(async () => {
      const count = await importHistorySource(source);
      setIsProcessing(false);
      setSyncStatus(
        count > 0
          ? `Successfully imported ${count} entries from ${source.toUpperCase()}.`
          : `No new entries found from ${source.toUpperCase()} — upload a CSV export to import.`
      );
      setTimeout(() => setSyncStatus(null), 4000);
    }, 500);
  };

  const handleCsvFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    source: 'letterboxd' | 'netflix'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      const lines = text.split('\n').filter((l) => l.trim().length > 0);

      const entries: WatchHistoryEntry[] = [];
      for (let i = 1; i < lines.length; i++) {
        const parts = lines[i].split(',');
        if (parts.length >= 2) {
          const title = parts[0]?.replace(/"/g, '').trim();
          const date =
            parts[1]?.replace(/"/g, '').trim() || new Date().toISOString().split('T')[0];
          if (title) {
            entries.push({
              id: `csv_${Date.now()}_${i}`,
              mediaId: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
              mediaTitle: title,
              mediaType: 'movie',
              posterUrl: 'https://images.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
              releaseYear: 2024,
              watchedAt: date.length === 10 ? date : new Date().toISOString().split('T')[0],
              userRating: 4.0,
              review: `Imported from ${file.name}`,
              isRewatch: false,
              source,
            });
          }
        }
      }

      await importHistorySource(source, entries);
      setIsProcessing(false);
      setSyncStatus(`Parsed & imported ${entries.length} items from ${file.name}.`);
      setTimeout(() => setSyncStatus(null), 4000);
    };
    reader.readAsText(file);
  };

  const exportBackupJson = () => {
    const data = {
      user: currentUser,
      history: watchHistory,
      watchlist,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cinepulse_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTraktJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    e.target.value = '';

    setSyncError(null);
    setSyncStatus(null);
    setIsImportingTrakt(true);
    setTraktProgress({ pct: 5, label: `Preparing ${files.length} Trakt file(s)...` });

    try {
      const result = await importTraktJsonFiles(files, (pct, label) => {
        setTraktProgress({ pct, label });
      });
      setSyncStatus(
        `Trakt import complete: +${result.moviesAdded} movies, +${result.episodesAdded} episodes, ${result.ratingsUpdated} ratings updated, +${result.watchlistAdded} watchlisted.`
      );
      setTimeout(() => setSyncStatus(null), 8000);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Failed to parse or import Trakt JSON files.'
      );
    } finally {
      setIsImportingTrakt(false);
      setTimeout(() => setTraktProgress(null), 1200);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/85 backdrop-blur-2xl">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        className="relative w-full max-w-2xl max-h-[85vh] flex flex-col bg-[var(--bg-elevated)]/96 border border-white/[0.14] rounded-3xl shadow-[0_32px_90px_-20px_rgba(0,0,0,0.9)] overflow-hidden"
      >
        {/* Sticky Top Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] bg-black/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-white/[0.05] text-[#F5C518] flex items-center justify-center border border-white/[0.12] shrink-0">
              <SettingsIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight uppercase truncate">
                Settings
              </h2>
              <p className="text-[11px] text-[#9BA1A6] truncate">
                Importers, atmosphere presets &amp; local backups
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Centered Horizontal Pill Tab Bar */}
        <div className="shrink-0 flex items-center justify-center gap-2 overflow-x-auto no-scrollbar px-5 py-3 border-b border-white/[0.08] bg-black/40">
          {(
            [
              { id: 'sync', label: 'Importers' },
              { id: 'theme', label: 'Atmosphere' },
              { id: 'data', label: 'Backup' },
              { id: 'api', label: 'Catalog' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-[#F5C518] text-black shadow-md shadow-amber-500/10'
                  : 'bg-white/[0.05] text-[#9BA1A6] hover:text-white border border-white/[0.08]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Internally Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 no-scrollbar">
          {syncStatus && (
            <div className="p-3 bg-[#F5C518]/10 border border-[#F5C518]/30 text-[#F5C518] text-xs flex items-center gap-2 rounded-lg">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{syncStatus}</span>
            </div>
          )}

          {syncError && (
            <div className="p-3 bg-red-500/10 border border-red-500/35 text-red-300 text-xs flex items-center gap-2 rounded-lg">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{syncError}</span>
            </div>
          )}

          {/* Tab 1: Sync & Importers */}
          {activeTab === 'sync' && (
            <div className="space-y-4">
              {/* Stremio Live Scrobbler & Account Sync */}
              <div className="p-4 bg-black border border-[#F5C518]/30 rounded-xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Tv className="w-4 h-4 text-[#F5C518]" />
                      <span className="font-bold text-sm text-white">
                        Stremio Scrobbler &amp; Account Sync
                      </span>
                    </div>
                    <p className="text-xs text-[#9BA1A6] mt-1 leading-relaxed">
                      Movies &amp; episodes with &gt;20m left appear in <span className="text-white font-semibold">Continue Watching</span>; reaching the final 20m (or ≥85%) auto-logs <span className="text-white font-semibold">Watched</span> and queues the next episode.
                    </p>
                  </div>
                </div>

                {!firebaseUser && (
                  <div className="p-2.5 bg-white/[0.04] border border-white/[0.1] rounded-lg flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#9BA1A6]">
                      Sign in for your personal cloud-synced scrobbler URL.
                    </span>
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="px-2.5 py-1 rounded bg-[#F5C518] text-black text-[11px] font-black uppercase tracking-wider shrink-0"
                    >
                      Sign In
                    </button>
                  </div>
                )}

                {/* Personal Addon URL & Install Actions */}
                <div className="space-y-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#9BA1A6]">
                    Personal Stremio Addon Manifest URL
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={manifestUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 min-w-0 px-3 py-2 bg-[#09090B] border border-white/[0.12] rounded-lg text-[11px] font-mono text-white/90 focus:outline-none focus:border-[#F5C518]"
                    />
                    <button
                      type="button"
                      onClick={handleCopyAddonUrl}
                      className="h-9 px-3 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/[0.14] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      {copiedAddonUrl ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#F5C518]" />
                          <span className="text-[#F5C518]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy URL</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <a
                      href={stremioInstallHref}
                      className="h-9 px-4 rounded-lg bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>One-Click Install in Stremio</span>
                    </a>
                  </div>
                </div>

                {/* One-Click Stremio Account Progress Pull */}
                <form
                  onSubmit={handleStremioAccountSync}
                  className="pt-3 border-t border-white/[0.08] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-[#F5C518]" />
                      <span>Pull Stremio Library &amp; Progress Now</span>
                    </span>

                    <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.08]">
                      <button
                        type="button"
                        onClick={() => setStremioMode('authKey')}
                        className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors ${
                          stremioMode === 'authKey'
                            ? 'bg-[#F5C518] text-black'
                            : 'text-[#9BA1A6] hover:text-white'
                        }`}
                      >
                        AuthKey
                      </button>
                      <button
                        type="button"
                        onClick={() => setStremioMode('credentials')}
                        className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors ${
                          stremioMode === 'credentials'
                            ? 'bg-[#F5C518] text-black'
                            : 'text-[#9BA1A6] hover:text-white'
                        }`}
                      >
                        Email / Pass
                      </button>
                    </div>
                  </div>

                  {stremioMode === 'authKey' ? (
                    <input
                      type="text"
                      value={stremioAuthKey}
                      onChange={(e) => setStremioAuthKey(e.target.value)}
                      placeholder="Paste your Stremio AuthKey"
                      className="w-full px-3 py-2 bg-[#09090B] border border-white/[0.12] rounded-lg text-xs text-white placeholder:text-[#9BA1A6] focus:outline-none focus:border-[#F5C518]"
                    />
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="email"
                        value={stremioEmail}
                        onChange={(e) => setStremioEmail(e.target.value)}
                        placeholder="Stremio email"
                        autoComplete="off"
                        className="w-full px-3 py-2 bg-[#09090B] border border-white/[0.12] rounded-lg text-xs text-white placeholder:text-[#9BA1A6] focus:outline-none focus:border-[#F5C518]"
                      />
                      <input
                        type="password"
                        value={stremioPassword}
                        onChange={(e) => setStremioPassword(e.target.value)}
                        placeholder="Stremio password (never saved)"
                        autoComplete="off"
                        className="w-full px-3 py-2 bg-[#09090B] border border-white/[0.12] rounded-lg text-xs text-white placeholder:text-[#9BA1A6] focus:outline-none focus:border-[#F5C518]"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSyncingStremio}
                    className="h-9 px-4 bg-white/[0.08] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 transition-colors rounded-lg disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingStremio ? 'animate-spin' : ''}`} />
                    <span>
                      {isSyncingStremio ? 'Syncing Stremio Progress...' : 'Sync Stremio Account Progress'}
                    </span>
                  </button>
                </form>
              </div>

              {/* Trakt.tv JSON Importer */}
              <div className="p-4 bg-black border border-white/[0.1] rounded-xl space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-bold text-sm text-white block">
                      Trakt.tv JSON Export Importer
                    </span>
                    <p className="text-xs text-[#9BA1A6] mt-0.5 leading-relaxed">
                      Upload <span className="font-mono text-white/80">watched-movies.json</span>,{' '}
                      <span className="font-mono text-white/80">watched-shows.json</span>,{' '}
                      <span className="font-mono text-white/80">ratings-movies.json</span>,{' '}
                      <span className="font-mono text-white/80">ratings-shows.json</span>, or{' '}
                      <span className="font-mono text-white/80">watchlist.json</span> (select multiple files at once).
                    </p>
                  </div>
                </div>

                {traktProgress && (
                  <div className="p-3 rounded-lg bg-[#09090B] border border-[#F5C518]/30 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-white/90 truncate">{traktProgress.label}</span>
                      <span className="text-[#F5C518] font-bold shrink-0">{traktProgress.pct}%</span>
                    </div>
                    <div className="w-full h-1.5 bg-white/[0.08] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#F5C518] transition-all duration-300"
                        style={{ width: `${traktProgress.pct}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <label
                    className={`py-2 px-4 bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider inline-flex items-center gap-2 transition-colors rounded-lg cursor-pointer ${
                      isImportingTrakt ? 'opacity-60 pointer-events-none' : ''
                    }`}
                  >
                    <UploadCloud className="w-4 h-4" />
                    <span>{isImportingTrakt ? 'Importing Trakt...' : 'Choose Trakt JSON Files'}</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      multiple
                      disabled={isImportingTrakt}
                      onChange={handleTraktJsonUpload}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => handleTestImport('trakt')}
                    disabled={isProcessing || isImportingTrakt}
                    className="py-2 px-3.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.14] text-white font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors rounded-lg"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isProcessing ? 'animate-spin' : ''}`} />
                    <span>Quick Sync</span>
                  </button>
                </div>
              </div>

              {/* Letterboxd CSV */}
              <div className="p-4 bg-black border border-white/[0.1] rounded-xl space-y-3">
                <span className="font-bold text-sm text-white block">
                  Letterboxd Diary Import (diary.csv / watched.csv)
                </span>
                <p className="text-xs text-[#9BA1A6]">
                  Export your archive from Letterboxd Settings and upload your CSV file.
                </p>

                <div className="border border-dashed border-white/[0.15] rounded-lg p-4 text-center">
                  <UploadCloud className="w-6 h-6 text-[#F5C518] mx-auto mb-1.5" />
                  <label className="inline-block py-1.5 px-4 bg-white hover:bg-neutral-200 text-black text-xs font-black uppercase tracking-wider cursor-pointer transition-colors rounded-md">
                    Choose Letterboxd CSV
                    <input
                      type="file"
                      accept=".csv"
                      onChange={(e) => handleCsvFileUpload(e, 'letterboxd')}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Netflix CSV */}
              <div className="p-4 bg-black border border-white/[0.1] rounded-xl space-y-3">
                <span className="font-bold text-sm text-white block">
                  Netflix Viewing History (NetflixViewingHistory.csv)
                </span>
                <p className="text-xs text-[#9BA1A6]">
                  Upload your viewing activity export from Netflix Account Settings.
                </p>

                <div className="border border-dashed border-white/[0.15] rounded-lg p-4 text-center">
                  <UploadCloud className="w-6 h-6 text-[#F5C518] mx-auto mb-1.5" />
                  <label className="inline-block py-1.5 px-4 bg-white hover:bg-neutral-200 text-black text-xs font-black uppercase tracking-wider cursor-pointer transition-colors rounded-md">
                    Choose Netflix CSV
                    <input
                      type="file"
                      accept=".csv"
                      onChange={(e) => handleCsvFileUpload(e, 'netflix')}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Atmosphere & Themes */}
          {activeTab === 'theme' && (
            <div className="space-y-4">
              <p className="text-xs text-[#9BA1A6]">
                Select an ambient cinematic gradient for your backdrop and showcase cards:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {THEME_PRESETS.map((preset) => {
                  const isSelected = currentUser.themeGradient.name === preset.name;
                  return (
                    <button
                      key={preset.name}
                      onClick={() => updateThemeGradient(preset)}
                      className={`flex flex-col p-3 border rounded-xl text-left transition-all ${
                        isSelected
                          ? 'border-[#F5C518] bg-black ring-1 ring-[#F5C518]/50'
                          : 'border-white/[0.1] hover:border-white/[0.25] bg-black/50'
                      }`}
                    >
                      <div
                        className="w-full h-12 rounded-lg mb-2 border border-white/10 flex items-center justify-center"
                        style={{
                          background: `linear-gradient(135deg, ${preset.from}, ${preset.via || preset.to}, ${preset.to})`,
                        }}
                      >
                        {isSelected && (
                          <div className="w-6 h-6 rounded-full bg-[#F5C518] text-black flex items-center justify-center">
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-white">{preset.name}</span>
                      <span className="text-[10px] text-[#9BA1A6] line-clamp-1">
                        {preset.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 3: Data Backup */}
          {activeTab === 'data' && (
            <div className="space-y-4 text-xs text-[#9BA1A6]">
              <div className="p-4 bg-black border border-white/[0.1] rounded-xl space-y-3">
                <span className="font-bold text-sm text-white block">
                  Export Pulse Library Backup
                </span>
                <p className="text-[#9BA1A6]">
                  Download a full JSON backup of your watch diary, ratings, reviews, and watchlist.
                </p>
                <button
                  onClick={exportBackupJson}
                  className="py-2.5 px-4 bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-transform active:scale-95 rounded-lg"
                >
                  <Download className="w-4 h-4" />
                  <span>Export Library JSON</span>
                </button>
              </div>
            </div>
          )}

          {/* Tab 4: Metadata Engine & Display Preferences */}
          {activeTab === 'api' && (
            <div className="space-y-4 text-xs text-[#9BA1A6]">
              <div className="p-4 bg-black border border-white/[0.1] rounded-xl flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <span className="font-bold text-sm text-white block">
                    Show IMDb &amp; Rotten Tomatoes Badges on Cards
                  </span>
                  <p className="text-xs text-[#9BA1A6] leading-relaxed">
                    Keep poster grids clean with only Year &amp; Star Rating (OFF), or show IMDb and Rotten Tomatoes badges directly below every poster card (Detail pages always show full badges).
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={showCriticBadgesOnCards}
                  onClick={() => setShowCriticBadgesOnCards(!showCriticBadgesOnCards)}
                  aria-label="Toggle IMDb and Rotten Tomatoes badges on poster cards"
                  className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center shrink-0 ${
                    showCriticBadgesOnCards
                      ? 'bg-[#F5C518] justify-end'
                      : 'bg-white/20 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow" />
                </button>
              </div>

              <div className="p-4 bg-black border border-white/[0.1] rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#F5C518]" />
                  <span className="font-bold text-sm text-white">
                    Universal Film &amp; Series Catalog
                  </span>
                </div>
                <p className="leading-relaxed">
                  Pulse indexes global cinema and television metadata, IMDb ratings, Rotten Tomatoes Tomatometer scores, full cast biographies, and episode guides across every release worldwide.
                </p>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
};
