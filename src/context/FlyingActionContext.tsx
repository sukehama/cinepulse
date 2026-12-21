import React, {
  createContext,
  useContext,
  useCallback,
  useRef,
  useState,
  useEffect,
} from 'react';
import { createPortal } from 'react-dom';

export type FlyTarget = 'diary' | 'watchlist';

interface FlyingOrbItem {
  id: string;
  target: FlyTarget;
  startX: number;
  startY: number;
  cp1X: number;
  cp1Y: number;
  cp2X: number;
  cp2Y: number;
  endX: number;
  endY: number;
}

interface FlyingActionContextValue {
  triggerFlyTo: (
    target: FlyTarget,
    source?: HTMLElement | DOMRect | { clientX: number; clientY: number } | null,
    options?: { posterUrl?: string }
  ) => void;
  triggerStreakIgnition: () => void;
  diaryImpactSeq: number;
  watchlistImpactSeq: number;
  streakIgnited: boolean;
}

const FlyingActionContext = createContext<FlyingActionContextValue | undefined>(undefined);

function resolveStartCoords(
  source?: HTMLElement | DOMRect | { clientX: number; clientY: number } | null
): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 0, y: 0 };
  if (!source) {
    return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
  }
  if ('clientX' in source && 'clientY' in source) {
    return { x: source.clientX, y: source.clientY };
  }
  if ('getBoundingClientRect' in source) {
    const r = source.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return { x: source.left + source.width / 2, y: source.top + source.height / 2 };
}

function findVisibleTargetRect(target: FlyTarget): DOMRect | null {
  if (typeof document === 'undefined') return null;
  const candidates = document.querySelectorAll<HTMLElement>(`[data-fly-target="${target}"]`);
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return rect;
    }
  }
  return null;
}

function cubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const mt = 1 - t;
  return (
    mt * mt * mt * p0 +
    3 * mt * mt * t * p1 +
    3 * mt * t * t * p2 +
    t * t * t * p3
  );
}

/** Smooth ease-out-quart for silky 60fps magnetic deceleration into the nav target */
function easeOutQuart(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

const FlyingOrb: React.FC<{
  orb: FlyingOrbItem;
  onArrive: (id: string, target: FlyTarget) => void;
}> = ({ orb, onArrive }) => {
  const orbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = orbRef.current;
    if (!node) return;

    const duration = 520;
    const startTime = performance.now();
    let rafId = 0;
    let finished = false;

    const step = (now: number) => {
      if (finished) return;
      const rawT = Math.min(1, (now - startTime) / duration);
      const t = easeOutQuart(rawT);

      const x = cubicBezier(orb.startX, orb.cp1X, orb.cp2X, orb.endX, t);
      const y = cubicBezier(orb.startY, orb.cp1Y, orb.cp2Y, orb.endY, t);

      // Pure GPU-composited scale & opacity (gentle swell -> sleek taper)
      const scale =
        rawT < 0.2
          ? 0.5 + (rawT / 0.2) * 0.65
          : 1.15 - ((rawT - 0.2) / 0.8) * 0.55;
      const opacity =
        rawT < 0.1
          ? rawT / 0.1
          : rawT > 0.8
          ? Math.max(0, 1 - (rawT - 0.8) / 0.2)
          : 1;

      node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
      node.style.opacity = opacity.toFixed(3);

      if (rawT < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        finished = true;
        onArrive(orb.id, orb.target);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      finished = true;
      cancelAnimationFrame(rafId);
    };
  }, [orb, onArrive]);

  return (
    <div
      ref={orbRef}
      style={{
        transform: `translate3d(${orb.startX}px, ${orb.startY}px, 0) translate(-50%, -50%) scale(0.5)`,
        opacity: 0,
        willChange: 'transform, opacity',
      }}
      className="fixed top-0 left-0 pointer-events-none"
    >
      {/* Minimal 13px glowing golden sphere with soft radial halo */}
      <div className="relative w-[13px] h-[13px] flex items-center justify-center">
        <span
          className="absolute -inset-[10px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(250, 204, 21, 0.55) 0%, rgba(250, 204, 21, 0.16) 45%, rgba(250, 204, 21, 0) 72%)',
          }}
        />
        <span
          className="relative w-[13px] h-[13px] rounded-full"
          style={{
            background:
              'radial-gradient(circle at 35% 32%, #FEF9C3 0%, #FACC15 48%, #D97706 100%)',
            boxShadow: '0 0 12px rgba(250, 204, 21, 0.85), 0 0 24px rgba(250, 204, 21, 0.4)',
          }}
        />
      </div>
    </div>
  );
};

export const FlyingActionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [orbs, setOrbs] = useState<FlyingOrbItem[]>([]);
  const [diaryImpactSeq, setDiaryImpactSeq] = useState(0);
  const [watchlistImpactSeq, setWatchlistImpactSeq] = useState(0);
  const [streakIgnited, setStreakIgnited] = useState(false);
  const ignitionTimerRef = useRef<number | null>(null);

  const triggerStreakIgnition = useCallback(() => {
    setStreakIgnited(false);
    requestAnimationFrame(() => {
      setStreakIgnited(true);
    });
    if (ignitionTimerRef.current) {
      window.clearTimeout(ignitionTimerRef.current);
    }
    ignitionTimerRef.current = window.setTimeout(() => {
      setStreakIgnited(false);
    }, 1850);
  }, []);

  useEffect(() => {
    return () => {
      if (ignitionTimerRef.current) {
        window.clearTimeout(ignitionTimerRef.current);
      }
    };
  }, []);

  const handleArrive = useCallback((id: string, target: FlyTarget) => {
    setOrbs((prev) => prev.filter((item) => item.id !== id));
    if (target === 'diary') {
      setDiaryImpactSeq((s) => s + 1);
    } else {
      setWatchlistImpactSeq((s) => s + 1);
    }
  }, []);

  const triggerFlyTo = useCallback(
    (
      target: FlyTarget,
      source?: HTMLElement | DOMRect | { clientX: number; clientY: number } | null
    ) => {
      if (typeof window === 'undefined') return;

      const prefersReduced =
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) {
        if (target === 'diary') setDiaryImpactSeq((s) => s + 1);
        else setWatchlistImpactSeq((s) => s + 1);
        return;
      }

      const start = resolveStartCoords(source);
      const destRect = findVisibleTargetRect(target);
      const endX = destRect
        ? destRect.left + destRect.width / 2
        : target === 'diary'
        ? window.innerWidth * 0.46
        : window.innerWidth * 0.56;
      const endY = destRect ? destRect.top + destRect.height / 2 : 30;

      // Graceful cubic-bezier S/arc lift toward the destination tab
      const dx = endX - start.x;
      const dy = endY - start.y;
      const lift = destRect && destRect.top > window.innerHeight * 0.5 ? -80 : -115;
      const cp1X = start.x + dx * 0.22;
      const cp1Y = start.y + lift;
      const cp2X = start.x + dx * 0.78;
      const cp2Y = endY + (dy < 0 ? 48 : -64);

      const id = `orb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setOrbs((prev) => [
        ...prev.slice(-5),
        {
          id,
          target,
          startX: start.x,
          startY: start.y,
          cp1X,
          cp1Y,
          cp2X,
          cp2Y,
          endX,
          endY,
        },
      ]);
    },
    []
  );

  return (
    <FlyingActionContext.Provider
      value={{
        triggerFlyTo,
        triggerStreakIgnition,
        diaryImpactSeq,
        watchlistImpactSeq,
        streakIgnited,
      }}
    >
      {children}
      {typeof document !== 'undefined' &&
        orbs.length > 0 &&
        createPortal(
          <div className="pointer-events-none fixed inset-0 z-[200] overflow-hidden" aria-hidden="true">
            {orbs.map((orb) => (
              <FlyingOrb key={orb.id} orb={orb} onArrive={handleArrive} />
            ))}
          </div>,
          document.body
        )}
    </FlyingActionContext.Provider>
  );
};

export function useFlyingAction(): FlyingActionContextValue {
  const ctx = useContext(FlyingActionContext);
  if (!ctx) {
    throw new Error('useFlyingAction must be used inside FlyingActionProvider');
  }
  return ctx;
}
