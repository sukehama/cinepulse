import React, { useState } from 'react';
import {
  ListOrdered,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Search,
  X,
  Film,
  Hash,
  Layers,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaItem } from '../types';
import { isUnreleased } from '../lib/mediaStatus';

export const ListsView: React.FC = () => {
  const {
    customLists,
    createCustomList,
    deleteCustomList,
    addMediaToList,
    removeMediaFromList,
    moveMediaInList,
    mediaList,
    getMediaById,
    fetchAndOpenMediaById,
    searchUniversalCatalog,
    resolvePosterUrl,
  } = useApp();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isRanked, setIsRanked] = useState(true);
  const [activeListId, setActiveListId] = useState<string | null>(null);

  const [addQuery, setAddQuery] = useState('');
  const [liveMatches, setLiveMatches] = useState<MediaItem[]>([]);

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const created = await createCustomList(title, description, isRanked);
    setTitle('');
    setDescription('');
    setIsRanked(true);
    setShowCreateForm(false);
    setActiveListId(created.id);
  };

  const handleSearchToAdd = async (q: string) => {
    setAddQuery(q);
    if (!q.trim()) {
      setLiveMatches([]);
      return;
    }
    const local = mediaList.filter((m) =>
      m.title.toLowerCase().includes(q.trim().toLowerCase())
    );
    setLiveMatches(local.slice(0, 6));
    if (q.trim().length >= 2) {
      const live = await searchUniversalCatalog(q.trim());
      if (live.length > 0) {
        setLiveMatches(live.slice(0, 6));
      }
    }
  };

  const selectedList =
    customLists.find((l) => l.id === activeListId) || customLists[0] || null;

  return (
    <div className="space-y-6 view-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-white tracking-tight uppercase">
            Curated Lists
          </h2>
          <p className="text-xs text-[#9BA1A6] mt-0.5">
            Build ranked countdowns or unranked film and TV collections ({customLists.length} lists)
          </p>
        </div>

        <button
          onClick={() => setShowCreateForm(!showCreateForm)}
          className="py-2.5 px-5 bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>{showCreateForm ? 'Close Form' : 'Create New List'}</span>
        </button>
      </div>

      {/* Create New List Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateList}
          className="p-5 bg-[var(--bg-card)] border border-[var(--accent)]/40 space-y-4 view-enter"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-white uppercase tracking-wider block mb-1.5">
                List Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Top 10 Sci-Fi Masterpieces of the Decade"
                className="w-full px-3 py-2 bg-black border border-[var(--border-color)] text-sm text-white focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-white uppercase tracking-wider block mb-1.5">
                List Format
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsRanked(true)}
                  className={`py-2 px-3 border text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
                    isRanked
                      ? 'bg-[var(--accent)] text-black border-[var(--accent)]'
                      : 'bg-black text-[#9BA1A6] border-[var(--border-color)] hover:text-white'
                  }`}
                >
                  <Hash className="w-3.5 h-3.5" />
                  <span>Ranked (#1, #2...)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsRanked(false)}
                  className={`py-2 px-3 border text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
                    !isRanked
                      ? 'bg-[var(--accent)] text-black border-[var(--accent)]'
                      : 'bg-black text-[#9BA1A6] border-[var(--border-color)] hover:text-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Unranked</span>
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#9BA1A6] uppercase tracking-wider block mb-1.5">
              Description (Optional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="What ties these films or series together?"
              className="w-full px-3 py-2 bg-black border border-[var(--border-color)] text-xs text-white focus:outline-none focus:border-[var(--accent)] resize-none"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-4 py-2 text-xs text-[#9BA1A6] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2 bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider"
            >
              Create List
            </button>
          </div>
        </form>
      )}

      {/* Lists Layout */}
      {customLists.length === 0 ? (
        <div className="p-16 bg-[var(--bg-card)] border border-[var(--border-color)] text-center flex flex-col items-center">
          <ListOrdered className="w-10 h-10 text-white/20 mb-3" />
          <h3 className="text-base font-bold text-white uppercase tracking-tight">
            No custom lists yet
          </h3>
          <p className="text-xs text-[#9BA1A6] mt-1 max-w-sm mb-6">
            Curate your favorite comfort shows, director marathons, or ranked year-end top tens.
          </p>
          <button
            onClick={() => setShowCreateForm(true)}
            className="py-2.5 px-6 bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider flex items-center gap-2"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Create Your First List</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Rail: User's Lists */}
          <div className="lg:col-span-4 space-y-2.5">
            {customLists.map((list) => {
              const isSelected = selectedList?.id === list.id;
              return (
                <div
                  key={list.id}
                  onClick={() => setActiveListId(list.id)}
                  className={`p-4 border cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[var(--bg-elevated)] border-[var(--accent)]'
                      : 'bg-[var(--bg-card)] border-[var(--border-color)] hover:border-white/[0.24]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 border ${
                            list.isRanked
                              ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/35'
                              : 'bg-white/[0.05] text-[#9BA1A6] border-white/[0.1]'
                          }`}
                        >
                          {list.isRanked ? 'Ranked' : 'Unranked'}
                        </span>
                        <span className="text-[11px] font-mono text-[#9BA1A6]">
                          {list.mediaIds.length} titles
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-white truncate">{list.title}</h4>
                      {list.description && (
                        <p className="text-xs text-[#9BA1A6] line-clamp-1 mt-0.5">
                          {list.description}
                        </p>
                      )}
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCustomList(list.id);
                      }}
                      title="Delete list"
                      className="p-1.5 text-[#9BA1A6] hover:text-rose-400 transition-colors"
                      aria-label="Delete list"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Pane: Selected List Contents + Add Search */}
          {selectedList && (
            <div className="lg:col-span-8 p-5 bg-[var(--bg-card)] border border-[var(--border-color)] space-y-5 transition-colors">
              <div className="border-b border-[var(--border-color)] pb-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-[var(--accent)]">
                    {selectedList.isRanked ? 'Ranked Countdown' : 'Collection'}
                  </span>
                  <span className="text-white/20">·</span>
                  <span className="text-xs font-mono text-[#9BA1A6]">
                    {selectedList.mediaIds.length} items
                  </span>
                </div>
                <h3 className="text-xl font-black text-white tracking-tight">
                  {selectedList.title}
                </h3>
                {selectedList.description && (
                  <p className="text-xs text-[#9BA1A6] mt-1">{selectedList.description}</p>
                )}
              </div>

              {/* Add Title Search Box */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA1A6]" />
                <input
                  type="text"
                  value={addQuery}
                  onChange={(e) => handleSearchToAdd(e.target.value)}
                  placeholder="Search any movie or series to add to this list..."
                  className="w-full pl-9 pr-9 py-2.5 bg-[var(--bg-canvas)] border border-[var(--border-color)] text-xs text-white focus:outline-none focus:border-[var(--accent)]"
                />
                {addQuery && (
                  <button
                    onClick={() => {
                      setAddQuery('');
                      setLiveMatches([]);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9BA1A6] hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                {addQuery.trim() && liveMatches.length > 0 && (
                  <div className="mt-2 bg-[var(--bg-elevated)] border border-[var(--border-color)] divide-y divide-white/[0.06] max-h-60 overflow-y-auto">
                    {liveMatches.map((m) => {
                      const alreadyIn = selectedList.mediaIds.includes(m.id);
                      return (
                        <div
                          key={`add_${m.id}`}
                          className="p-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.04]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={resolvePosterUrl(m.id, m.posterUrl, m)}
                              alt={m.title}
                              referrerPolicy="no-referrer"
                              className="w-8 h-12 object-cover bg-neutral-900 shrink-0"
                            />
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-white block truncate">
                                {m.title}
                              </span>
                              <span className="text-[11px] text-[#9BA1A6] font-mono">
                                {m.releaseYear} · {m.mediaType === 'tv' ? 'SERIES' : 'FILM'}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={alreadyIn}
                            onClick={() => {
                              addMediaToList(selectedList.id, m.id);
                              setAddQuery('');
                              setLiveMatches([]);
                            }}
                            className="px-3 py-1 bg-[var(--accent)] disabled:bg-white/[0.08] disabled:text-[#9BA1A6] text-black text-[11px] font-black uppercase tracking-wider shrink-0"
                          >
                            {alreadyIn ? 'Added' : '+ Add'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* List Entries */}
              {selectedList.mediaIds.length === 0 ? (
                <div className="p-8 bg-[var(--bg-canvas)]/50 border border-dashed border-[var(--border-color)] text-center">
                  <Film className="w-7 h-7 text-[#9BA1A6]/40 mx-auto mb-2" />
                  <p className="text-xs text-[#9BA1A6]">
                    Use the search bar above to add films or TV series to this list.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedList.mediaIds.map((mediaId, index) => {
                    const media = getMediaById(mediaId);
                    if (!media) return null;
                    return (
                      <div
                        key={`${selectedList.id}_${mediaId}`}
                        className="flex items-center justify-between gap-3 p-3 bg-[var(--bg-canvas)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 transition-colors"
                      >
                        <div
                          onClick={() => fetchAndOpenMediaById(media.id, media.mediaType)}
                          className="flex items-center gap-3.5 min-w-0 flex-1 cursor-pointer"
                        >
                          {selectedList.isRanked && (
                            <span className="w-7 text-center font-mono font-black text-base text-[var(--accent)] shrink-0 tabular-nums">
                              #{index + 1}
                            </span>
                          )}
                          <img
                            src={media.posterUrl}
                            alt={media.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-15 aspect-[2/3] object-cover bg-neutral-900 border border-[var(--border-color)] shrink-0"
                          />
                          <div className="min-w-0">
                            <h5 className="text-sm font-bold text-white truncate hover:text-[var(--accent)]">
                              {media.title}
                            </h5>
                            <div className="flex items-center gap-2 text-[11px] text-[#9BA1A6] font-mono">
                              <span>{media.releaseYear}</span>
                              <span>·</span>
                              <span>{media.mediaType === 'tv' ? 'SERIES' : 'FILM'}</span>
                              {!isUnreleased(media) && (media.imdbRating || media.rating) > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-[var(--accent)] tabular-nums">
                                    ★{' '}
                                    {(
                                      Math.round(((media.imdbRating || media.rating) / 2) * 10) / 10
                                    ).toFixed(1)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {selectedList.isRanked && (
                            <>
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveMediaInList(selectedList.id, mediaId, 'up')}
                                className="p-1.5 text-[#9BA1A6] hover:text-white disabled:opacity-25"
                                title="Move up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === selectedList.mediaIds.length - 1}
                                onClick={() => moveMediaInList(selectedList.id, mediaId, 'down')}
                                className="p-1.5 text-[#9BA1A6] hover:text-white disabled:opacity-25"
                                title="Move down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => removeMediaFromList(selectedList.id, mediaId)}
                            className="p-1.5 text-[#9BA1A6] hover:text-rose-400"
                            title="Remove from list"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
