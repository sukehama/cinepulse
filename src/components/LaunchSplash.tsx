import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  PLAY_TRIANGLE_PATH,
  PULSE_CUTOUT_PATH,
  PULSE_TAIL_PATH,
} from './PlayPulseLogo';

interface LaunchSplashProps {
  onComplete?: () => void;
}

export const LaunchSplash: React.FC<LaunchSplashProps> = ({ onComplete }) => {
  const [shouldShow, setShouldShow] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('cinepulse_splash_shown') !== '1';
    } catch {
      return false;
    }
  });
  const [isFadingOut, setIsFadingOut] = useState(false);

  useEffect(() => {
    if (!shouldShow) {
      onComplete?.();
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const fadeDelay = prefersReduced ? 220 : 940;
    const hideDelay = prefersReduced ? 450 : 1220;

    const fadeTimer = setTimeout(() => setIsFadingOut(true), fadeDelay);
    const doneTimer = setTimeout(() => {
      try {
        sessionStorage.setItem('cinepulse_splash_shown', '1');
      } catch {
        // ignore storage errors
      }
      setShouldShow(false);
      onComplete?.();
    }, hideDelay);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [shouldShow]);

  if (!shouldShow) return null;

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: isFadingOut ? 0 : 1 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className="fixed inset-0 z-[200] bg-[#121212] flex flex-col items-center justify-center select-none pointer-events-auto"
      aria-hidden="true"
    >
      {/* Subtle golden atmospheric halo behind the triangle */}
      <motion.div
        initial={{ opacity: 0, scale: 0.7 }}
        animate={{ opacity: [0, 0.7, 0.45], scale: [0.7, 1.12, 1] }}
        transition={{ duration: 0.85, delay: 0.24, ease: 'easeOut' }}
        className="absolute w-64 h-64 rounded-full bg-[radial-gradient(circle,rgba(250,204,21,0.22)_0%,rgba(250,204,21,0.06)_48%,transparent_75%)] blur-xl pointer-events-none"
      />

      <div className="relative flex flex-col items-center gap-4">
        <svg
          viewBox="0 0 120 100"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-28 h-24 sm:w-32 sm:h-28 drop-shadow-[0_0_24px_rgba(250,204,21,0.28)]"
        >
          {/* Gold rounded play triangle with spring pop triggered as pulse enters */}
          <motion.path
            d={PLAY_TRIANGLE_PATH}
            fill="#FACC15"
            style={{ transformOrigin: '64px 50px' }}
            initial={{ opacity: 0, scale: 0.72 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{
              type: 'spring',
              stiffness: 340,
              damping: 20,
              delay: 0.24,
            }}
          />

          {/* Gold entry tail draws left-to-right */}
          <motion.path
            d={PULSE_TAIL_PATH}
            stroke="#FACC15"
            strokeWidth="5.4"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0.6 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.26, ease: 'easeOut' }}
          />

          {/* Dark #121212 heartbeat pulse cutout draws across inside the triangle */}
          <motion.path
            d={PULSE_CUTOUT_PATH}
            stroke="#121212"
            strokeWidth="5.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.48, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, delay: 0.44, ease: 'easeOut' }}
          className="text-center"
        >
          <span className="text-xl sm:text-2xl font-black tracking-tight text-white block leading-none">
            CinePulse
          </span>
          <span className="text-[10px] font-semibold tracking-[0.26em] uppercase text-[#FACC15]/85 block mt-1.5">
            Film &amp; Series Archive
          </span>
        </motion.div>
      </div>
    </motion.div>
  );
};
