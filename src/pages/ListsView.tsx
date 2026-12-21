import React, { useState, useMemo } from 'react';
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
  Globe,
  Lock,
  Heart,
  Copy,
  UserCheck,
  Star,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CustomList, MediaItem } from '../types';
import { isUnreleased } from '../lib/mediaStatus';

export const ListsView: React.FC = () => {
  const {
    firebaseUser,
    customLists,
    publicLists,
    likedPublicListIds,
    createCustomList,
    deleteCustomList,
    toggleListVisibility,
    toggleLikePublicList,
    clonePublicList,
    addMediaToList,
    removeMediaFromList,
    moveMediaInList,
    mediaList,
    getMediaById,
    getCommunityUserScore,
    fetchAndOpenMediaById,
    searchUniversalCatalog,
    resolvePosterUrl,
    openUserProfile,
    isFollowing,
    toggleFollow,
  } = useApp();

  const [scopeTab, setScopeTab] = useState<'mine' | 'community'>('mine');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isRanked, setIsRanked] = useState(true);
  const [isPublic, setIsPublic] = useState(false);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [activeCommunityListId, setActiveCommunityListId] = useState<string | null>(null);

  const [addQuery, setAddQuery] = useState('');
  const [liveMatches, setLiveMatches] = useState<MediaItem[]>([]);

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const created = await createCustomList(title, description, isRanked, isPublic);
    if (!created) return;
    setTitle('');
    setDescription('');
    setIsRanked(true);
    setIsPublic(false);
    setShowCreateForm(false);
    setScopeTab('mine');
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

  const getCollagePosters = (list: CustomList): string[] => {
    if (list.coverPosters && list.coverPosters.length > 0) {
      return list.coverPosters.slice(0, 4);
    }
    return list.mediaIds
      .slice(0, 4)
      .map((id) => {
        const m = getMediaById(id);
        return m ? resolvePosterUrl(m.id, m.posterUrl, m) : '';
      })
      .filter(Boolean);
  };

  const selectedList = useMemo(
    () => customLists.find((l) => l.id === activeListId) || customLists[0] || null,
    [customLists, activeListId]
  );

  const selectedCommunityList = useMemo(
    () =>
      publicLists.find((l) => l.id === activeCommunityListId) || publicLists[0] || null,
    [publicLists, activeCommunityListId]
  );

  const renderCollageHeader = (list: CustomList, heightClass = 'h-24') => {
    const posters = getCollagePosters(list);
    return (
      <div className={`${heightClass} w-full bg-neutral-950 grid grid-cols-4 gap-px overflow-hidden`}>
        {posters.length > 0 ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <img
              key={idx}
              src={posters[idx % posters.length]}
              alt=""
              referrerPolicy="no-referrer"
              loading="lazy"
              className="w-full h-full object-cover opacity-90"
            />
          ))
        ) : (
          <div className="col-span-4 flex items-center justify-center bg-gradient-to-br from-neutral-900 to-black text-white/15">
            <Film className="w-7 h-7" />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 view-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-white tracking-tight uppercase">
            Curated Lists
          </h2>
          <p className="text-xs text-[#9BA1A6] mt-0.5">
            Build private rankings or publish public collections for the Pulse community.
          </p>
        </div>

        <button
          onClick={() => setShowCreateForm(!showCreateForm)}
          className="h-10 px-5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>{showCreateForm ? 'Close Form' : 'Create List'}</span>
        </button>
      </div>

      {/* Scope Tabs: My Lists vs Public Community Lists */}
      <div className="flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.08] w-fit">
        <button
          type="button"
          onClick={() => setScopeTab('mine')}
          className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
            scopeTab === 'mine'
              ? 'bg-[var(--accent)] text-black'
              : 'text-[#9BA1A6] hover:text-white'
          }`}
        >
          <ListOrdered className="w-3.5 h-3.5" />
          <span>My Lists ({customLists.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setScopeTab('community')}
          className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
            scopeTab === 'community'
              ? 'bg-[var(--accent)] text-black'
              : 'text-[#9BA1A6] hover:text-white'
          }`}
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Community ({publicLists.length})</span>
        </button>
      </div>

      {/* Create New List Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateList}
          className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--accent)]/40 space-y-4 view-enter"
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
                placeholder="e.g. Late Night Sci-Fi Essentials"
                className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-[var(--border-color)] text-sm text-white focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-white uppercase tracking-wider block mb-1.5">
                  Format
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsRanked(true)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                      isRanked
                        ? 'bg-[var(--accent)] text-black border-[var(--accent)]'
                        : 'bg-black text-[#9BA1A6] border-[var(--border-color)] hover:text-white'
                    }`}
                  >
                    <Hash className="w-3 h-3" />
                    <span>Ranked</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsRanked(false)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                      !isRanked
                        ? 'bg-[var(--accent)] text-black border-[var(--accent)]'
                        : 'bg-black text-[#9BA1A6] border-[var(--border-color)] hover:text-white'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span>Open</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-white uppercase tracking-wider block mb-1.5">
                  Visibility
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsPublic(false)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                      !isPublic
                        ? 'bg-white text-black border-white'
                        : 'bg-black text-[#9BA1A6] border-[var(--border-color)] hover:text-white'
                    }`}
                  >
                    <Lock className="w-3 h-3" />
                    <span>Private</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPublic(true)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1 transition-colors ${
                      isPublic
                        ? 'bg-emerald-500 text-black border-emerald-500'
                        : 'bg-black text-[#9BA1A6] border-[var(--border-color)] hover:text-white'
                    }`}
                  >
                    <Globe className="w-3 h-3" />
                    <span>Public</span>
                  </button>
                </div>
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
              className="w-full px-3.5 py-2.5 rounded-xl bg-black border border-[var(--border-color)] text-xs text-white focus:outline-none focus:border-[var(--accent)] resize-none"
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
              className="px-6 py-2 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider"
            >
              Create List
            </button>
          </div>
        </form>
      )}

      {/* MY LISTS TAB */}
      {scopeTab === 'mine' ? (
        customLists.length === 0 ? (
          <div className="p-16 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-center flex flex-col items-center">
            <ListOrdered className="w-10 h-10 text-white/20 mb-3" />
            <h3 className="text-base font-bold text-white uppercase tracking-tight">
              No custom lists yet
            </h3>
            <p className="text-xs text-[#9BA1A6] mt-1 max-w-sm mb-6">
              Curate favorite comfort shows, director marathons, or publish ranked top tens.
            </p>
            <button
              onClick={() => setShowCreateForm(true)}
              className="py-2.5 px-6 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black uppercase tracking-wider flex items-center gap-2"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Create Your First List</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Gallery Rail */}
            <div className="lg:col-span-4 space-y-3">
              {customLists.map((list) => {
                const isSelected = selectedList?.id === list.id;
                return (
                  <div
                    key={list.id}
                    onClick={() => setActiveListId(list.id)}
                    className={`rounded-2xl overflow-hidden border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)] border-[var(--accent)] shadow-lg'
                        : 'bg-[var(--bg-card)] border-[var(--border-color)] hover:border-white/[0.24]'
                    }`}
                  >
                    {renderCollageHeader(list, 'h-20')}
                    <div className="p-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span
                              className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                list.isRanked
                                  ? 'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/35'
                                  : 'bg-white/[0.05] text-[#9BA1A6] border-white/[0.1]'
                              }`}
                            >
                              {list.isRanked ? 'Ranked' : 'Open'}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded inline-flex items-center gap-1 border ${
                                list.isPublic
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                  : 'bg-white/[0.04] text-[#9BA1A6] border-white/[0.08]'
                              }`}
                            >
                              {list.isPublic ? (
                                <Globe className="w-2.5 h-2.5" />
                              ) : (
                                <Lock className="w-2.5 h-2.5" />
                              )}
                              <span>{list.isPublic ? 'Public' : 'Private'}</span>
                            </span>
                            <span className="text-[11px] font-mono text-[#9BA1A6] tabular-nums">
                              {list.mediaIds.length}
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-white truncate">{list.title}</h4>
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteCustomList(list.id);
                          }}
                          title="Delete list"
                          className="p-1.5 text-[#9BA1A6] hover:text-rose-400 transition-colors shrink-0"
                          aria-label="Delete list"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right Pane: Selected List Editor */}
            {selectedList && (
              <div className="lg:col-span-8 p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[var(--border-color)] pb-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] font-black uppercase tracking-widest text-[var(--accent)]">
                        {selectedList.isRanked ? 'Ranked Countdown' : 'Collection'}
                      </span>
                      <span className="text-white/20">·</span>
                      <span className="text-xs font-mono text-[#9BA1A6] tabular-nums">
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

                  {/* Public / Private Toggle */}
                  <button
                    type="button"
                    onClick={() =>
                      void toggleListVisibility(selectedList.id, !selectedList.isPublic)
                    }
                    className={`h-9 px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 border shrink-0 transition-all active:scale-95 ${
                      selectedList.isPublic
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                        : 'bg-white/[0.06] border-white/[0.14] text-zinc-200 hover:border-[var(--accent)]/50 hover:text-[var(--accent)]'
                    }`}
                  >
                    {selectedList.isPublic ? (
                      <>
                        <Globe className="w-3.5 h-3.5" />
                        <span>Public</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" />
                        <span>Make Public</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Add Title Search Box */}
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9BA1A6]" />
                  <input
                    type="text"
                    value={addQuery}
                    onChange={(e) => handleSearchToAdd(e.target.value)}
                    placeholder="Search any movie or series to add to this list..."
                    className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-color)] text-xs text-white focus:outline-none focus:border-[var(--accent)]"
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
                    <div className="mt-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-color)] divide-y divide-white/[0.06] max-h-60 overflow-y-auto">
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
                                className="w-8 h-12 rounded object-cover bg-neutral-900 shrink-0"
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
                                void addMediaToList(selectedList.id, m.id);
                                setAddQuery('');
                                setLiveMatches([]);
                              }}
                              className="px-3 py-1 rounded-full bg-[var(--accent)] disabled:bg-white/[0.08] disabled:text-[#9BA1A6] text-black text-[11px] font-black uppercase tracking-wider shrink-0"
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
                  <div className="p-8 rounded-xl bg-[var(--bg-canvas)]/50 border border-dashed border-[var(--border-color)] text-center">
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
                      const pulseScore = getCommunityUserScore(media) ?? 0;
                      return (
                        <div
                          key={`${selectedList.id}_${mediaId}`}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 transition-colors"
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
                              src={resolvePosterUrl(media.id, media.posterUrl, media)}
                              alt={media.title}
                              referrerPolicy="no-referrer"
                              className="w-10 aspect-[2/3] rounded-md object-cover bg-neutral-900 border border-[var(--border-color)] shrink-0"
                            />
                            <div className="min-w-0">
                              <h5 className="text-sm font-bold text-white truncate hover:text-[var(--accent)]">
                                {media.title}
                              </h5>
                              <div className="flex items-center gap-2 text-[11px] text-[#9BA1A6] font-mono">
                                <span>{media.releaseYear}</span>
                                <span>·</span>
                                <span>{media.mediaType === 'tv' ? 'SERIES' : 'FILM'}</span>
                                {!isUnreleased(media) && pulseScore > 0 && (
                                  <>
                                    <span>·</span>
                                    <span className="text-[var(--accent)] inline-flex items-center gap-0.5 tabular-nums font-bold">
                                      <Star className="w-3 h-3 fill-current" />
                                      <span>{pulseScore.toFixed(1)}</span>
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
        )
      ) : (
        /* COMMUNITY PUBLIC LISTS TAB */
        publicLists.length === 0 ? (
          <div className="p-16 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-center space-y-2">
            <Globe className="w-10 h-10 text-white/20 mx-auto" />
            <h3 className="text-base font-bold text-white">No public lists yet</h3>
            <p className="text-xs text-[#9BA1A6] max-w-sm mx-auto">
              Switch to My Lists and toggle a list Public to feature it here for everyone on Pulse.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3 content-start">
              {publicLists.map((list) => {
                const isSelected = selectedCommunityList?.id === list.id;
                const isLiked = likedPublicListIds.has(list.id);
                return (
                  <div
                    key={`comm_${list.id}`}
                    onClick={() => setActiveCommunityListId(list.id)}
                    className={`rounded-2xl overflow-hidden border cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-[var(--bg-elevated)] border-[var(--accent)] shadow-lg'
                        : 'bg-[var(--bg-card)] border-[var(--border-color)] hover:border-white/[0.24]'
                    }`}
                  >
                    {renderCollageHeader(list, 'h-24')}
                    <div className="p-3.5 space-y-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                          <Globe className="w-3 h-3" />
                          <span>{list.isRanked ? 'Ranked' : 'Collection'}</span>
                          <span className="text-[#9BA1A6] font-mono">· {list.mediaIds.length} titles</span>
                        </div>
                        <h4 className="text-sm font-bold text-white truncate mt-0.5">{list.title}</h4>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <img
                            src={
                              list.ownerAvatar ||
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                list.ownerName || 'Pulse'
                              )}&background=18181b&color=F5C518`
                            }
                            alt={list.ownerName || 'Member'}
                            referrerPolicy="no-referrer"
                            className="w-5 h-5 rounded-full object-cover border border-white/15 shrink-0"
                          />
                          <span className="text-xs text-[#9BA1A6] truncate">
                            {list.ownerName || 'Pulse Member'}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${
                            isLiked ? 'text-rose-400' : 'text-[#9BA1A6]'
                          }`}
                        >
                          <Heart className={`w-3 h-3 ${isLiked ? 'fill-current' : ''}`} />
                          <span>{list.likesCount || 0}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedCommunityList && (
              <div className="lg:col-span-7 p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-5 h-fit">
                <div className="space-y-3 border-b border-[var(--border-color)] pb-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300 inline-flex items-center gap-1">
                        <Globe className="w-3 h-3" />
                        <span>
                          Public {selectedCommunityList.isRanked ? 'Ranked List' : 'Collection'}
                        </span>
                      </span>
                      <h3 className="text-xl font-black text-white tracking-tight mt-0.5">
                        {selectedCommunityList.title}
                      </h3>
                      {selectedCommunityList.description && (
                        <p className="text-xs text-[#9BA1A6] mt-1">
                          {selectedCommunityList.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleLikePublicList(selectedCommunityList.id)}
                        className={`h-9 px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                          likedPublicListIds.has(selectedCommunityList.id)
                            ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                            : 'bg-white/[0.06] border-white/[0.12] text-white hover:border-rose-400/40'
                        }`}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${
                            likedPublicListIds.has(selectedCommunityList.id) ? 'fill-current' : ''
                          }`}
                        />
                        <span className="tabular-nums">
                          {selectedCommunityList.likesCount || 0}
                        </span>
                      </button>

                      {(!firebaseUser || selectedCommunityList.userId !== firebaseUser.uid) && (
                        <button
                          type="button"
                          onClick={() => void clonePublicList(selectedCommunityList)}
                          className="h-9 px-3.5 rounded-full bg-[var(--accent)] hover:brightness-110 text-black text-xs font-black flex items-center gap-1.5 transition-all active:scale-95"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Clone</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Owner Attribution Bar */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedCommunityList.userId) {
                          openUserProfile(selectedCommunityList.userId, {
                            uid: selectedCommunityList.userId,
                            displayName: selectedCommunityList.ownerName || 'Pulse Member',
                            handle: selectedCommunityList.ownerHandle || '@member',
                            photoURL:
                              selectedCommunityList.ownerAvatar ||
                              `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                selectedCommunityList.ownerName || 'Pulse'
                              )}&background=18181b&color=F5C518`,
                            bio: '',
                            favoriteIds: [],
                          });
                        }
                      }}
                      className="flex items-center gap-2 hover:opacity-85"
                    >
                      <img
                        src={
                          selectedCommunityList.ownerAvatar ||
                          `https://ui-avatars.com/api/?name=${encodeURIComponent(
                            selectedCommunityList.ownerName || 'Pulse'
                          )}&background=18181b&color=F5C518`
                        }
                        alt={selectedCommunityList.ownerName || 'Member'}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover border border-white/15"
                      />
                      <div className="text-left">
                        <span className="text-xs font-bold text-white block leading-tight">
                          {selectedCommunityList.ownerName || 'Pulse Member'}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--accent)] block leading-tight">
                          {selectedCommunityList.ownerHandle || '@member'}
                        </span>
                      </div>
                    </button>

                    {selectedCommunityList.userId &&
                      (!firebaseUser || selectedCommunityList.userId !== firebaseUser.uid) && (
                        <button
                          type="button"
                          onClick={() =>
                            void toggleFollow({
                              uid: selectedCommunityList.userId!,
                              displayName: selectedCommunityList.ownerName || 'Pulse Member',
                              handle: selectedCommunityList.ownerHandle || '@member',
                              photoURL:
                                selectedCommunityList.ownerAvatar ||
                                `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                  selectedCommunityList.ownerName || 'Pulse'
                                )}&background=18181b&color=F5C518`,
                            })
                          }
                          className={`h-8 px-3 rounded-full text-[11px] font-bold flex items-center gap-1 transition-colors ${
                            isFollowing(selectedCommunityList.userId)
                              ? 'bg-white/[0.08] text-[#9BA1A6] hover:text-white'
                              : 'bg-[var(--accent)]/15 border border-[var(--accent)]/40 text-[var(--accent)] hover:bg-[var(--accent)] hover:text-black'
                          }`}
                        >
                          {isFollowing(selectedCommunityList.userId) ? (
                            <>
                              <UserCheck className="w-3 h-3" />
                              <span>Following</span>
                            </>
                          ) : (
                            <span>+ Follow</span>
                          )}
                        </button>
                      )}
                  </div>
                </div>

                <div className="space-y-2">
                  {selectedCommunityList.mediaIds.map((mediaId, index) => {
                    const media = getMediaById(mediaId);
                    if (!media) {
                      return (
                        <div
                          key={`cm_${mediaId}`}
                          onClick={() => fetchAndOpenMediaById(mediaId, 'movie')}
                          className="p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-color)] flex items-center gap-3 cursor-pointer hover:border-[var(--accent)]/60"
                        >
                          {selectedCommunityList.isRanked && (
                            <span className="w-7 text-center font-mono font-black text-sm text-[var(--accent)]">
                              #{index + 1}
                            </span>
                          )}
                          <span className="text-xs font-mono text-[#9BA1A6]">{mediaId}</span>
                        </div>
                      );
                    }
                    const pulseScore = getCommunityUserScore(media) ?? 0;
                    return (
                      <div
                        key={`cm_${mediaId}`}
                        onClick={() => fetchAndOpenMediaById(media.id, media.mediaType)}
                        className="flex items-center gap-3.5 p-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-color)] hover:border-[var(--accent)]/60 cursor-pointer transition-colors"
                      >
                        {selectedCommunityList.isRanked && (
                          <span className="w-7 text-center font-mono font-black text-base text-[var(--accent)] shrink-0 tabular-nums">
                            #{index + 1}
                          </span>
                        )}
                        <img
                          src={resolvePosterUrl(media.id, media.posterUrl, media)}
                          alt={media.title}
                          referrerPolicy="no-referrer"
                          className="w-10 aspect-[2/3] rounded-md object-cover bg-neutral-900 border border-[var(--border-color)] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <h5 className="text-sm font-bold text-white truncate">{media.title}</h5>
                          <div className="flex items-center gap-2 text-[11px] text-[#9BA1A6] font-mono">
                            <span>{media.releaseYear}</span>
                            <span>·</span>
                            <span>{media.mediaType === 'tv' ? 'SERIES' : 'FILM'}</span>
                            {!isUnreleased(media) && pulseScore > 0 && (
                              <>
                                <span>·</span>
                                <span className="text-[var(--accent)] inline-flex items-center gap-0.5 tabular-nums font-bold">
                                  <Star className="w-3 h-3 fill-current" />
                                  <span>{pulseScore.toFixed(1)}</span>
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
};
