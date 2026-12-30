import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { CONTENT } from '../content.js';

export default function LoadingScreen({ progress = 0 }) {
  const sparkles = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        left: `${(i * 37 + 11) % 96 + 2}%`,
        top: `${(i * 53 + 7) % 90 + 5}%`,
        size: (i % 3) + 1.5,
        dur: `${2.4 + (i % 4) * 0.7}s`,
        delay: `${(i % 5) * 0.35}s`,
      })),
    []
  );

  return (
    <motion.div
      key="loader"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.9, ease: [0.22, 1, 0.36, 1] } }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#070312] px-6 text-center"
    >
      {/* Radial velvet aura */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(92, 42, 128, 0.32), rgba(14, 6, 30, 0.9) 55%, #070312 100%)',
        }}
      />

      {/* Twinkling starlets */}
      {sparkles.map((s) => (
        <span
          key={s.id}
          className="animate-twinkle pointer-events-none absolute rounded-full bg-[#fce8c8]"
          style={{
            left: s.left,
            top: s.top,
            width: s.size,
            height: s.size,
            '--dur': s.dur,
            '--delay': s.delay,
            boxShadow: '0 0 8px rgba(245, 216, 168, 0.85)',
          }}
        />
      ))}

      {/* Breathing luminous star emblem */}
      <div className="relative mb-8 flex h-24 w-24 items-center justify-center">
        <div
          className="animate-pulse-halo absolute inset-0 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(247, 168, 196, 0.42) 0%, rgba(245, 216, 168, 0.14) 45%, transparent 72%)',
          }}
        />
        <motion.svg
          viewBox="0 0 64 64"
          className="relative h-14 w-14 drop-shadow-[0_0_18px_rgba(245,216,168,0.65)]"
          animate={{ rotate: [0, 8, -8, 0], scale: [0.95, 1.06, 0.95] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
        >
          <defs>
            <linearGradient id="loadStarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff5e4" />
              <stop offset="55%" stopColor="#f7a8c4" />
              <stop offset="100%" stopColor="#f5d8a8" />
            </linearGradient>
          </defs>
          <path
            fill="url(#loadStarGrad)"
            d="M32 6 L36.8 25.2 L56 32 L36.8 38.8 L32 58 L27.2 38.8 L8 32 L27.2 25.2 Z"
          />
        </motion.svg>
      </div>

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9 }}
        className="font-handwritten text-gradient-rose text-2xl sm:text-3xl"
      >
        {CONTENT.loading.caption}
      </motion.p>

      {/* Delicate starlight progress filament */}
      <div className="relative mt-6 h-[2px] w-44 overflow-hidden rounded-full bg-white/10">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            background: 'linear-gradient(90deg, #f7a8c4, #f5d8a8, #fff5e6)',
            boxShadow: '0 0 12px rgba(245, 216, 168, 0.85)',
          }}
          initial={{ width: '6%' }}
          animate={{ width: `${Math.max(8, Math.min(100, progress))}%` }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
        />
      </div>
    </motion.div>
  );
}
