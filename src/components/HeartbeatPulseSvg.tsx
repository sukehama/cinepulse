import React from 'react';

interface HeartbeatPulseSvgProps {
  streak: number;
  className?: string;
  showBpmLabel?: boolean;
}

export const HeartbeatPulseSvg: React.FC<HeartbeatPulseSvgProps> = ({
  streak,
  className = 'w-6 h-6 text-[#FACC15]',
  showBpmLabel = false,
}) => {
  // Determine BPM and animation duration based on streak
  let bpm = 55;
  let animDuration = 1.35; // seconds per pulse cycle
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

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <svg
        viewBox="0 0 100 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${className} ${isElectric ? 'drop-shadow-[0_0_8px_rgba(250,204,21,0.85)]' : ''}`}
        style={{ animationDuration: `${animDuration}s` }}
      >
        <style>
          {`
            @keyframes ecgPulse {
              0% { transform: scale(1); opacity: 0.85; }
              15% { transform: scale(1.12); opacity: 1; filter: drop-shadow(0 0 6px currentColor); }
              30% { transform: scale(0.96); opacity: 0.9; }
              45% { transform: scale(1.06); opacity: 1; }
              60% { transform: scale(1); opacity: 0.85; }
              100% { transform: scale(1); opacity: 0.85; }
            }
            .ecg-animated {
              animation: ecgPulse var(--pulse-speed, 1.15s) infinite cubic-bezier(0.4, 0, 0.6, 1);
              transform-origin: center;
            }
          `}
        </style>
        <g className="ecg-animated" style={{ '--pulse-speed': `${animDuration}s` } as React.CSSProperties}>
          <path
            d="M 2 20 L 22 20 L 32 10 L 42 32 L 52 14 L 62 25 L 72 20 L 98 20"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
      {showBpmLabel && (
        <span className="text-[10px] font-mono font-bold tracking-wider text-[#FACC15] tabular-nums">
          {bpm} BPM
        </span>
      )}
    </div>
  );
};
