import React, { useState, useEffect, useMemo } from 'react';
import { X, Calendar, MapPin, Star, Film, ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../context/AppContext';

type PersonFilter = 'all' | 'directed' | 'acted' | 'movie' | 'tv';

function isDirectedRole(role: {
  creditType?: 'cast' | 'crew';
  job?: string;
  character?: string;
}): boolean {
  if (role.creditType === 'crew') return true;
  const j = (role.job || '').toLowerCase();
  const c = (role.character || '').toLowerCase();
  return (
    j.includes('director') ||
    j.includes('creator') ||
    j.includes('writer') ||
    j.includes('executive producer') ||
    c === 'director' ||
    c === 'creator'
  );
}

function isActedRole(role: {
  creditType?: 'cast' | 'crew';
  job?: string;
  character?: string;
}): boolean {
  if (role.creditType !== 'crew') return true;
  // Include films where a director/writer also acted in a named character role
  const c = (role.character || '').trim().toLowerCase();
  return Boolean(
    c &&
      c !== 'director' &&
      c !== 'creator' &&
      c !== 'writer' &&
      c !== 'executive producer' &&
      c !== 'featured role'
  );
}

export const ActorProfileModal: React.FC = () => {
  const { selectedActor, closeActorProfile, fetchAndOpenMediaById, resolvePosterUrl } = useApp();
  const [filterType, setFilterType] = useState<PersonFilter>('all');
  const [showFullFilmography, setShowFullFilmography] = useState<boolean>(false);
  const [isBioExpanded, setIsBioExpanded] = useState<boolean>(false);

  const roles = selectedActor?.roles || [];

  const directedCount = useMemo(
    () => roles.filter((r) => isDirectedRole(r)).length,
    [roles]
  );

  const isDirectorProfile = useMemo(() => {
    const dept = (selectedActor?.knownFor || '').toLowerCase();
    const craft = (selectedActor?.primaryCraft || '').toLowerCase();
    return (dept === 'directing' || craft === 'director') && directedCount > 0;
  }, [selectedActor?.knownFor, selectedActor?.primaryCraft, directedCount]);

  // Default Directors to "Directed" filter; default Actors to "All"
  useEffect(() => {
    setFilterType(isDirectorProfile ? 'directed' : 'all');
    setShowFullFilmography(false);
    setIsBioExpanded(false);
  }, [selectedActor?.id, isDirectorProfile]);

  if (!selectedActor) return null;

  const craftLabel =
    selectedActor.primaryCraft ||
    (selectedActor.knownFor?.toLowerCase() === 'directing'
      ? 'Director'
      : selectedActor.knownFor?.toLowerCase() === 'writing'
      ? 'Writer'
      : selectedActor.knownFor?.toLowerCase() === 'production'
      ? 'Producer'
      : 'Actor');

  const birthYear = selectedActor.birthday
    ? selectedActor.birthday.match(/\d{4}/)?.[0] || selectedActor.birthday
    : '';

  const filteredRoles = roles.filter((role) => {
    if (filterType === 'directed') return isDirectedRole(role);
    if (filterType === 'acted') return isActedRole(role);
    if (filterType === 'movie') return role.mediaType === 'movie';
    if (filterType === 'tv') return role.mediaType === 'tv';
    return true;
  });

  const initialLimit = 12;
  const visibleRoles = showFullFilmography
    ? filteredRoles
    : filteredRoles.slice(0, initialLimit);
  const remainingCount = Math.max(0, filteredRoles.length - initialLimit);
  const isSkeletonLoading = Boolean(selectedActor.isLoading) && roles.length === 0;

  const filterOptions: { key: PersonFilter; label: string; count?: number }[] = [
    { key: 'all', label: 'All', count: roles.length },
    ...(directedCount > 0
      ? [{ key: 'directed' as const, label: 'Directed', count: directedCount }]
      : []),
    {
      key: 'acted',
      label: 'Acted',
      count: roles.filter((r) => isActedRole(r)).length,
    },
    {
      key: 'movie',
      label: 'Movies',
      count: roles.filter((r) => r.mediaType === 'movie').length,
    },
    {
      key: 'tv',
      label: 'TV',
      count: roles.filter((r) => r.mediaType === 'tv').length,
    },
  ];

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 md:p-6 overflow-y-auto bg-black/90 backdrop-blur-xl animate-in fade-in duration-150">
      <div className="relative w-full sm:max-w-4xl max-h-[92vh] overflow-y-auto bg-[#0A0A0C] border-t sm:border border-white/[0.12] rounded-t-3xl sm:rounded-2xl shadow-2xl no-scrollbar">
        {/* Sticky Minimal Header */}
        <div className="sticky top-0 z-30 h-14 px-5 sm:px-7 flex items-center justify-between gap-3 bg-[#0A0A0C]/90 backdrop-blur-xl border-b border-white/[0.08]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-full bg-[#F5C518]/15 border border-[#F5C518]/35 text-[10px] font-black uppercase tracking-widest text-[#F5C518] shrink-0">
              {craftLabel}
            </span>
            <span className="text-sm font-bold text-white truncate">
              {selectedActor.name}
            </span>
          </div>

          <button
            type="button"
            onClick={closeActorProfile}
            className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black text-white flex items-center justify-center border border-white/15 transition-colors shrink-0"
            aria-label="Close Person Profile"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-7 space-y-6">
          {/* Sleek Editorial Person Header */}
          <header className="relative flex flex-col sm:flex-row items-center sm:items-start gap-5 sm:gap-6 pb-6 border-b border-white/[0.08]">
            {/* Circular Portrait with Theater Gold Ring */}
            <div className="relative shrink-0">
              <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full p-1 bg-gradient-to-br from-[#F5C518] via-amber-500/70 to-amber-900/40 shadow-[0_0_28px_rgba(245,197,24,0.2)]">
                <img
                  src={selectedActor.photoUrl}
                  alt={selectedActor.name}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    const target = e.target as HTMLImageElement;
                    target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                      selectedActor.name
                    )}&background=18181b&color=F5C518&size=512&bold=true`;
                  }}
                  className="w-full h-full rounded-full object-cover object-[50%_18%] bg-black border-2 border-[#0A0A0C]"
                />
              </div>
            </div>

            <div className="flex-1 min-w-0 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                <span className="px-2.5 py-0.5 rounded-full bg-[#F5C518] text-black text-[10px] font-black uppercase tracking-widest">
                  {craftLabel}
                </span>
                {birthYear && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-[#9BA1A6]">
                    <Calendar className="w-3 h-3 text-white/40" />
                    <span>b. {birthYear}</span>
                  </span>
                )}
                {selectedActor.placeOfBirth && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#9BA1A6]">
                    <MapPin className="w-3 h-3 text-white/40 shrink-0" />
                    <span className="truncate max-w-[220px] sm:max-w-none">
                      {selectedActor.placeOfBirth}
                    </span>
                  </span>
                )}
              </div>

              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {selectedActor.name}
              </h2>

              {/* 2-line Expandable Editorial Bio */}
              {isSkeletonLoading && !selectedActor.biography ? (
                <div className="space-y-2 mt-3 animate-pulse">
                  <div className="h-3 w-full bg-white/[0.08] rounded" />
                  <div className="h-3 w-4/5 bg-white/[0.05] rounded mx-auto sm:mx-0" />
                </div>
              ) : (
                selectedActor.biography && (
                  <div className="mt-2.5">
                    <p
                      className={`text-xs sm:text-sm text-[#9BA1A6] leading-relaxed ${
                        isBioExpanded ? '' : 'line-clamp-2'
                      }`}
                    >
                      {selectedActor.biography}
                    </p>
                    {selectedActor.biography.length > 125 && (
                      <button
                        type="button"
                        onClick={() => setIsBioExpanded((prev) => !prev)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#F5C518] hover:text-amber-300 transition-colors"
                      >
                        <span>{isBioExpanded ? 'Show less' : 'Read full bio'}</span>
                        {isBioExpanded ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                )
              )}
            </div>
          </header>

          {/* Filmography Controls + Poster Grid */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-black text-white uppercase tracking-tight">
                  Filmography
                </h3>
                <p className="text-xs text-[#9BA1A6]">
                  {filteredRoles.length} {filteredRoles.length === 1 ? 'credit' : 'credits'} · Tap any poster for details
                </p>
              </div>

              {/* Clean Scrollable Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {filterOptions.map((opt) => {
                  const active = filterType === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setFilterType(opt.key);
                        setShowFullFilmography(false);
                      }}
                      className={`px-3.5 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap shrink-0 active:scale-95 ${
                        active
                          ? 'bg-[#F5C518] text-black font-black shadow-[0_0_14px_rgba(245,197,24,0.28)]'
                          : 'bg-white/[0.05] text-[#9BA1A6] hover:text-white border border-white/[0.08]'
                      }`}
                    >
                      {opt.label}
                      {typeof opt.count === 'number' ? ` (${opt.count})` : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {isSkeletonLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-black border border-white/[0.08] rounded-xl overflow-hidden animate-pulse"
                  >
                    <div className="w-full aspect-[2/3] bg-white/[0.06]" />
                    <div className="p-2.5 space-y-1.5">
                      <div className="h-3.5 w-4/5 bg-white/[0.08] rounded" />
                      <div className="h-3 w-3/5 bg-white/[0.05] rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : visibleRoles.length === 0 ? (
              <div className="p-10 text-center bg-black/50 border border-white/[0.08] rounded-2xl text-[#9BA1A6] text-xs flex flex-col items-center gap-2">
                <Film className="w-6 h-6 text-white/25" />
                <span>No credits found in this category.</span>
              </div>
            ) : (
              <>
                {/* Editorial 2-Col Mobile / 4-Col Desktop 2:3 Poster Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
                  {visibleRoles.map((role) => {
                    const roleCaption =
                      filterType === 'directed' && role.job
                        ? role.job
                        : role.creditType === 'crew' && role.job
                        ? role.job
                        : role.character;

                    return (
                      <button
                        key={`${role.mediaType}_${role.mediaId}_${role.year}`}
                        type="button"
                        onClick={() => {
                          closeActorProfile();
                          fetchAndOpenMediaById(role.mediaId, role.mediaType, {
                            id: role.mediaId,
                            tmdbId: /^\d+$/.test(String(role.mediaId))
                              ? Number(role.mediaId)
                              : 0,
                            title: role.mediaTitle,
                            mediaType: role.mediaType,
                            releaseYear: role.year,
                            posterUrl: role.posterUrl,
                            backdropUrl: role.posterUrl,
                            rating: role.rating,
                            imdbRating: role.imdbRating || role.rating,
                            rottenTomatoes: role.rottenTomatoes,
                          });
                        }}
                        className="group text-left bg-black border border-white/[0.08] hover:border-[#F5C518] rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98]"
                      >
                        <div className="relative w-full aspect-[2/3] bg-neutral-900 overflow-hidden">
                          <img
                            src={resolvePosterUrl(role.mediaId, role.posterUrl)}
                            alt={role.mediaTitle}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            onError={(e) => {
                              const target = e.target as HTMLImageElement;
                              target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent(
                                role.mediaTitle
                              )}&background=18181b&color=F5C518&size=342&bold=true`;
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />

                          {/* Media Type + Rating Badges */}
                          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-md border border-white/15 text-[9px] font-black uppercase tracking-wider text-white/90">
                            {role.mediaType === 'tv' ? 'SERIES' : 'FILM'}
                          </span>
                          {role.rating > 0 && (
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-md border border-white/15 inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-[#F5C518]">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              <span>{role.rating.toFixed(1)}</span>
                            </span>
                          )}
                        </div>

                        <div className="p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs sm:text-sm font-bold text-white truncate group-hover:text-[#F5C518] transition-colors">
                              {role.mediaTitle}
                            </h4>
                            <span className="text-[10px] font-mono text-[#9BA1A6] shrink-0">
                              {role.year || '—'}
                            </span>
                          </div>

                          <p className="text-[11px] text-[#9BA1A6] truncate mt-0.5">
                            {roleCaption ? (
                              <span
                                className={
                                  role.creditType === 'crew'
                                    ? 'text-[#F5C518]/90 font-semibold'
                                    : ''
                                }
                              >
                                {role.creditType === 'crew' ? roleCaption : `as ${roleCaption}`}
                              </span>
                            ) : (
                              'Featured'
                            )}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {remainingCount > 0 && !showFullFilmography && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setShowFullFilmography(true)}
                      className="px-5 py-2.5 rounded-full bg-white/[0.06] hover:bg-[#F5C518] hover:text-black border border-white/[0.14] hover:border-[#F5C518] text-xs font-bold uppercase tracking-wider text-white transition-all active:scale-95"
                    >
                      View Full Filmography (+{remainingCount} more)
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
