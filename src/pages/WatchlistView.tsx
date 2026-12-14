import React, { useState } from 'react';
import { Bookmark, Compass } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaCard } from '../components/MediaCard';

export const WatchlistView: React.FC = () => {
  const { watchlist, getMediaById, setCurrentView } = useApp();
  const [filterType, setFilterType] = useState<'all' | 'movie' | 'tv'>('all');

  const watchlistItems = watchlist
    .map((id) => getMediaById(id))
    .filter(Boolean) as any[];

  const filteredItems = watchlistItems.filter((item) => {
    if (filterType === 'movie') return item.mediaType === 'movie';
    if (filterType === 'tv') return item.mediaType === 'tv';
    return true;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-white tracking-tight uppercase">
            Your Watchlist
          </h2>
          <p className="text-xs text-[#9BA1A6] mt-0.5">
            Titles queued up for upcoming movie nights ({watchlist.length} saved)
          </p>
        </div>

        {/* Filter */}
        <div className="flex items-center gap-1 p-1 bg-[var(--bg-card)] border border-[var(--border-color)] w-full sm:w-auto overflow-x-auto no-scrollbar transition-colors">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
              filterType === 'all'
                ? 'bg-[var(--accent)] text-black font-black'
                : 'text-[#9BA1A6] hover:text-white'
            }`}
          >
            All ({watchlistItems.length})
          </button>
          <button
            onClick={() => setFilterType('movie')}
            className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
              filterType === 'movie'
                ? 'bg-[var(--accent)] text-black font-black'
                : 'text-[#9BA1A6] hover:text-white'
            }`}
          >
            Movies
          </button>
          <button
            onClick={() => setFilterType('tv')}
            className={`px-3 py-1.5 sm:py-1 text-xs font-semibold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
              filterType === 'tv'
                ? 'bg-[var(--accent)] text-black font-black'
                : 'text-[#9BA1A6] hover:text-white'
            }`}
          >
            TV Series
          </button>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="p-16 text-center bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col items-center justify-center transition-colors">
          <Bookmark className="w-10 h-10 text-white/20 mb-3" />
          <h4 className="text-base font-bold text-white mb-1 uppercase tracking-tight">
            Your Watchlist is empty
          </h4>
          <p className="text-xs text-[#9BA1A6] max-w-sm mb-6">
            Tap the bookmark button on any movie or TV series card to build your personal streaming queue.
          </p>
          <button
            onClick={() => setCurrentView('discover')}
            className="py-2.5 px-6 bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-transform active:scale-95"
          >
            <Compass className="w-4 h-4" />
            <span>Discover Titles to Watch</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 md:gap-5">
          {filteredItems.map((media) => (
            <MediaCard key={media.id} media={media} />
          ))}
        </div>
      )}
    </div>
  );
};
