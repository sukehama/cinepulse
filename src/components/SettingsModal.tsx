import React, { useState } from 'react';
import {
  X,
  Settings as SettingsIcon,
  RefreshCw,
  Database,
  Download,
  UploadCloud,
  CheckCircle2,
  Check,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { THEME_PRESETS } from './ThemeSelectorModal';
import { WatchHistoryEntry } from '../types';

export const SettingsModal: React.FC = () => {
  const {
    isSettingsModalOpen,
    setSettingsModalOpen,
    currentUser,
    updateThemeGradient,
    importHistorySource,
    watchHistory,
    watchlist,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'sync' | 'theme' | 'data' | 'api'>('sync');
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isSettingsModalOpen) return null;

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

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full sm:max-w-2xl max-h-[85vh] flex flex-col bg-[#0a0a0c] border-t sm:border border-white/[0.15] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden">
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

        {/* Scrollable Horizontal Pill Tab Bar */}
        <div className="shrink-0 flex items-center gap-2 overflow-x-auto no-scrollbar px-5 py-3 border-b border-white/[0.08] bg-black/40">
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

          {/* Tab 1: Sync & Importers */}
          {activeTab === 'sync' && (
            <div className="space-y-4">
              {/* Trakt.tv */}
              <div className="p-4 bg-black border border-white/[0.1] rounded-xl space-y-2.5">
                <span className="font-bold text-sm text-white block">
                  Trakt.tv Official Sync
                </span>
                <p className="text-xs text-[#9BA1A6]">
                  Sync your verified Trakt watch history, episode progress, and diary entries.
                </p>
                <button
                  onClick={() => handleTestImport('trakt')}
                  disabled={isProcessing}
                  className="py-2 px-4 bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-colors rounded-lg"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isProcessing ? 'animate-spin' : ''}`} />
                  <span>Sync Trakt Watch History</span>
                </button>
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
                  Export CinePulse Library Backup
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

          {/* Tab 4: Metadata Engine */}
          {activeTab === 'api' && (
            <div className="space-y-4 text-xs text-[#9BA1A6]">
              <div className="p-4 bg-black border border-white/[0.1] rounded-xl space-y-2">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#F5C518]" />
                  <span className="font-bold text-sm text-white">
                    Universal Film &amp; Series Catalog
                  </span>
                </div>
                <p className="leading-relaxed">
                  CinePulse indexes global cinema and television metadata, IMDb ratings, Rotten Tomatoes Tomatometer scores, full cast biographies, and episode guides across every release worldwide.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
