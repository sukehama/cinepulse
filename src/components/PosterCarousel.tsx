import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MediaItem } from '../types';
import { MediaCard } from './MediaCard';

interface PosterCarouselProps {
  title: string;
  icon: React.ReactNode;
  items: MediaItem[];
  isLoading?: boolean;
  matchMap?: Record<string, { matchPercent: number; reason: string }>;
}

const PosterCarouselInner: React.FC<PosterCarouselProps> = ({
  title,
  icon,
  items,
  isLoading = false,
  matchMap,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const dragState = useRef({
    active: false,
    startX: 0,
    scrollLeft: 0,
    moved: false,
  });

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);
    return () => window.removeEventListener('resize', updateScrollButtons);
  }, [items, updateScrollButtons]);

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = Math.max(320, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el) return;
    if (e.shiftKey && Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el || e.button !== 0) return;
    dragState.current = {
      active: true,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el || !dragState.current.active) return;
    const x = e.pageX - el.offsetLeft;
    const walk = x - dragState.current.startX;
    if (Math.abs(walk) > 14) {
      dragState.current.moved = true;
      setIsDragging(true);
      el.scrollLeft = dragState.current.scrollLeft - walk * 1.15;
    }
  };

  const stopDrag = () => {
    dragState.current.active = false;
    setTimeout(() => {
      dragState.current.moved = false;
      setIsDragging(false);
    }, 30);
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (dragState.current.moved) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
        <div className="flex items-center gap-2.5">
          {icon}
          <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
            {title}
          </h3>
        </div>
        {!isLoading && items.length > 0 && (
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollByAmount('left')}
              disabled={!canScrollLeft}
              aria-label={`Scroll ${title} left`}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-white/[0.04] border border-white/[0.08] text-white hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-25 disabled:pointer-events-none transition-all active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount('right')}
              disabled={!canScrollRight}
              aria-label={`Scroll ${title} right`}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-white/[0.04] border border-white/[0.08] text-white hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-25 disabled:pointer-events-none transition-all active:scale-95"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div className="relative group/rail">
        {/* Left & Right Subtle Edge Fade Masks */}
        {canScrollLeft && !isLoading && (
          <div
            aria-hidden="true"
            className="hidden sm:block pointer-events-none absolute inset-y-0 left-0 w-12 z-20"
            style={{
              background: 'linear-gradient(to right, var(--bg-canvas, #09090b), transparent)',
            }}
          />
        )}
        {canScrollRight && !isLoading && (
          <div
            aria-hidden="true"
            className="hidden sm:block pointer-events-none absolute inset-y-0 right-0 w-14 z-20"
            style={{
              background: 'linear-gradient(to left, var(--bg-canvas, #09090b), transparent)',
            }}
          />
        )}

        {/* Left Edge Floating Arrow */}
        {canScrollLeft && !isLoading && (
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            aria-label={`Previous ${title}`}
            className="hidden md:flex absolute left-2 top-[40%] -translate-y-1/2 z-30 w-10 h-10 rounded-full items-center justify-center bg-black/80 hover:bg-[var(--accent)] text-white hover:text-black border border-white/15 hover:border-[var(--accent)] backdrop-blur-md opacity-0 group-hover/rail:opacity-100 transition-all duration-200 shadow-2xl active:scale-95"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {/* Smooth Horizontal Snap Scroll Container */}
        <div
          ref={scrollRef}
          onScroll={updateScrollButtons}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={stopDrag}
          onMouseLeave={stopDrag}
          onClickCapture={handleClickCapture}
          className={`flex gap-3.5 sm:gap-4 overflow-x-auto snap-x snap-mandatory no-scrollbar pb-2 pt-1.5 -mx-4 px-4 sm:mx-0 sm:px-0 select-none ${
            isDragging ? 'cursor-grabbing snap-none' : 'cursor-grab'
          }`}
        >
          {isLoading
            ? Array.from({ length: 7 }).map((_, i) => (
                <div
                  key={`skel_${i}`}
                  className="w-36 sm:w-44 shrink-0 snap-start space-y-2.5 animate-pulse"
                >
                  <div className="w-full aspect-[2/3] rounded-2xl bg-white/[0.06]" />
                  <div className="h-3.5 rounded bg-white/[0.07] w-3/4" />
                  <div className="h-3 rounded bg-white/[0.04] w-1/3" />
                </div>
              ))
            : items.map((media) => {
                const matchInfo = matchMap?.[media.id];
                return (
                  <div key={`${title}_${media.id}`} className="w-36 sm:w-44 shrink-0 snap-start">
                    <MediaCard
                      media={media}
                      matchPercent={matchInfo?.matchPercent}
                      matchReason={matchInfo?.reason}
                    />
                  </div>
                );
              })}
        </div>

        {/* Right Edge Floating Arrow */}
        {canScrollRight && !isLoading && (
          <button
            type="button"
            onClick={() => scrollByAmount('right')}
            aria-label={`Next ${title}`}
            className="hidden md:flex absolute right-2 top-[40%] -translate-y-1/2 z-30 w-10 h-10 rounded-full items-center justify-center bg-black/80 hover:bg-[var(--accent)] text-white hover:text-black border border-white/15 hover:border-[var(--accent)] backdrop-blur-md opacity-0 group-hover/rail:opacity-100 transition-all duration-200 shadow-2xl active:scale-95"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </section>
  );
};

export const PosterCarousel = React.memo(PosterCarouselInner);
