import React from 'react';

interface HeartbeatPulseSvgProps {
  streak: number;
  className?: string;
  showBpmLabel?: boolean;
  accelerated?: boolean;
}

export const HeartbeatPulseSvg: React.FC<HeartbeatPulseSvgProps> = ({
  streak,
  className = 'w-6 h-6 text-[var(--accent)]',
  showBpmLabel = false,
  accelerated = false,
}) => {
  let bpm = streak <= 0 ? 0 : 55;
  let animDuration = 1.35;
  let isElectric = false;

  if (streak >= 30) {
    bpm = 130;
    animDuration = 0.52;
    isElectric = true;
  } else if (streak >= 14) {
    bpm = 100;
    animDuration = 0.72;
  } else if (streak >= 7) {
    bpm = 75;
    animDuration = 0.98;
  } else if (streak >= 3) {
    bpm = 65;
    animDuration = 1.15;
  }

  if (accelerated) {
    animDuration = 0.34;
    isElectric = true;
  }

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <svg
        viewBox="0 0 100 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${className} ${isElectric ? 'drop-shadow-[0_0_8px_var(--accent-glow)]' : ''}`}
      >
        <g
          className={streak > 0 || accelerated ? 'ecg-animated' : ''}
          style={{ '--pulse-speed': `${animDuration}s` } as React.CSSProperties}
        >
          <path
            d={
              streak > 0 || accelerated
                ? 'M 2 20 L 22 20 L 32 10 L 42 32 L 52 14 L 62 25 L 72 20 L 98 20'
                : 'M 2 20 L 36 20 L 44 17 L 52 23 L 60 20 L 98 20'
            }
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={streak > 0 || accelerated ? 1 : 0.55}
          />
        </g>
      </svg>
      {showBpmLabel && (
        <span className="text-[10px] font-mono font-bold tracking-wider text-[var(--accent)] tabular-nums">
          {bpm > 0 ? `${bpm} BPM` : 'RESTING'}
        </span>
      )}
    </div>
  );
};
