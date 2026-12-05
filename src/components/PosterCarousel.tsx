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

export const PosterCarousel: React.FC<PosterCarouselProps> = ({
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

  // Support Shift+Wheel or horizontal trackpad wheel cleanly without trapping normal vertical page scroll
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
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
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
              className="w-7 h-7 flex items-center justify-center bg-[#0a0a0c] border border-white/[0.1] text-white hover:border-[#F5C518] hover:text-[#F5C518] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount('right')}
              disabled={!canScrollRight}
              aria-label={`Scroll ${title} right`}
              className="w-7 h-7 flex items-center justify-center bg-[#0a0a0c] border border-white/[0.1] text-white hover:border-[#F5C518] hover:text-[#F5C518] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div className="relative group/rail">
        {/* Left Edge Floating Arrow */}
        {canScrollLeft && !isLoading && (
          <button
            type="button"
            onClick={() => scrollByAmount('left')}
            aria-label={`Previous ${title}`}
            className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 z-30 w-10 h-14 items-center justify-center bg-black/85 hover:bg-[#F5C518] text-white hover:text-black border border-white/20 hover:border-[#F5C518] backdrop-blur-md opacity-0 group-hover/rail:opacity-100 transition-all duration-200 shadow-2xl"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {/* Scroll Container with Click-and-Drag + Trackpad Support */}
        <div
          ref={scrollRef}
          onScroll={updateScrollButtons}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={stopDrag}
          onMouseLeave={stopDrag}
          onClickCapture={handleClickCapture}
          className={`flex gap-4 overflow-x-auto no-scrollbar pb-2 pt-1 -mx-4 px-4 sm:mx-0 sm:px-0 select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {isLoading
            ? Array.from({ length: 7 }).map((_, i) => (
                <div
                  key={`skel_${i}`}
                  className="w-36 sm:w-44 shrink-0 bg-[#0a0a0c] border border-white/[0.08] animate-pulse"
                >
                  <div className="w-full aspect-[2/3] bg-white/[0.05]" />
                  <div className="p-3 space-y-2">
                    <div className="h-3.5 bg-white/[0.08] w-3/4" />
                    <div className="h-3 bg-white/[0.05] w-1/3" />
                  </div>
                </div>
              ))
            : items.map((media) => {
                const matchInfo = matchMap?.[media.id];
                return (
                  <div key={`${title}_${media.id}`} className="w-36 sm:w-44 shrink-0">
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
            className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 z-30 w-10 h-14 items-center justify-center bg-black/85 hover:bg-[#F5C518] text-white hover:text-black border border-white/20 hover:border-[#F5C518] backdrop-blur-md opacity-0 group-hover/rail:opacity-100 transition-all duration-200 shadow-2xl"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </section>
  );
};
