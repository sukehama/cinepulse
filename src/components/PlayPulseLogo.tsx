import React from 'react';

interface PlayPulseLogoProps {
  className?: string;
  cutoutColor?: string;
  withGlow?: boolean;
  ariaLabel?: string;
}

export const PLAY_TRIANGLE_PATH =
  'M 38 22 Q 38 10 48.4 16 L 97.6 44 Q 108 50 97.6 56 L 48.4 84 Q 38 90 38 78 Z';

export const PULSE_TAIL_PATH = 'M 12 50 L 38.2 50';

export const PULSE_CUTOUT_PATH =
  'M 37.8 50 L 46 50 L 50.5 43.5 L 54.5 52.5 L 60.5 29.5 L 67.5 70.5 L 73.5 41.5 L 77.5 50 L 89 50';

export const PlayPulseLogo: React.FC<PlayPulseLogoProps> = ({
  className = 'w-9 h-8',
  cutoutColor = '#121212',
  withGlow = false,
  ariaLabel = 'CinePulse',
}) => {
  return (
    <svg
      viewBox="0 0 120 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label={ariaLabel}
    >
      {withGlow && (
        <defs>
          <filter id="cp-gold-glow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      )}
      <g filter={withGlow ? 'url(#cp-gold-glow)' : undefined}>
        {/* Gold rounded play triangle */}
        <path d={PLAY_TRIANGLE_PATH} fill="#FACC15" />

        {/* Gold entry tail entering from the left */}
        <path
          d={PULSE_TAIL_PATH}
          stroke="#FACC15"
          strokeWidth="5.4"
          strokeLinecap="round"
        />

        {/* Dark heartbeat pulse cutout inside the triangle */}
        <path
          d={PULSE_CUTOUT_PATH}
          stroke={cutoutColor}
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
};

/**
 * Draws the exact Play-Pulse vector logo onto a 2D HTML5 Canvas at (x, y) with width w and height h.
 * Ideal for Share / Wrapped PNG exports.
 */
export function drawPlayPulseLogoCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  cutoutColor = '#121212'
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / 120, h / 100);

  // Gold rounded play triangle
  ctx.beginPath();
  ctx.moveTo(38, 22);
  ctx.quadraticCurveTo(38, 10, 48.4, 16);
  ctx.lineTo(97.6, 44);
  ctx.quadraticCurveTo(108, 50, 97.6, 56);
  ctx.lineTo(48.4, 84);
  ctx.quadraticCurveTo(38, 90, 38, 78);
  ctx.closePath();
  ctx.fillStyle = '#FACC15';
  ctx.fill();

  // Left gold entry tail
  ctx.beginPath();
  ctx.moveTo(12, 50);
  ctx.lineTo(38.2, 50);
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Dark heartbeat cutout wave inside triangle
  ctx.beginPath();
  ctx.moveTo(37.8, 50);
  ctx.lineTo(46, 50);
  ctx.lineTo(50.5, 43.5);
  ctx.lineTo(54.5, 52.5);
  ctx.lineTo(60.5, 29.5);
  ctx.lineTo(67.5, 70.5);
  ctx.lineTo(73.5, 41.5);
  ctx.lineTo(77.5, 50);
  ctx.lineTo(89, 50);
  ctx.strokeStyle = cutoutColor;
  ctx.lineWidth = 5.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}
