import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import gsap from 'gsap';
import { ArrowRight, Heart } from 'lucide-react';
import { CONTENT } from '../content.js';
import { audioEngine } from '../engine/audioEngine.js';
import TypingText from '../components/TypingText.jsx';

export default function Scene3Letter({ isPaused, onComplete, onMarkReady }) {
  // stages: 'sealed' -> 'cracking' -> 'opening' -> 'reading' -> 'petals'
  const [stage, setStage] = useState('sealed');
  const [showHint, setShowHint] = useState(false);
  const [typingDone, setTypingDone] = useState(false);
  const [completeSignal, setCompleteSignal] = useState(0);

  const sealLeftRef = useRef(null);
  const sealRightRef = useRef(null);
  const flapRef = useRef(null);
  const scrollBoxRef = useRef(null);

  const petals = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        id: i,
        left: `${(i * 23 + 4) % 94}%`,
        size: 10 + (i % 4) * 4,
        dur: `${8 + (i % 5) * 1.8}s`,
        delay: `${(i % 7) * 1.1}s`,
        dx: `${(i % 2 === 0 ? 1 : -1) * (24 + (i % 4) * 18)}px`,
        rot: `${180 + (i % 5) * 75}deg`,
        tint: i % 3 === 0 ? '#f4a2b8' : i % 2 === 0 ? '#d95f85' : '#f7cbd6',
      })),
    []
  );

  // Burst petals used for the exit transition into Scene 4 (night garden)
  const exitPetals = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        id: i,
        x: (Math.random() - 0.5) * 160,
        y: (Math.random() - 0.5) * 200,
        tx: 160 + Math.random() * 260,
        ty: (Math.random() - 0.5) * 260 - 40,
        rot: Math.random() * 360,
        scale: 0.7 + Math.random() * 0.9,
        color: i % 3 === 0 ? '#f7b8cc' : i % 2 === 0 ? '#d95b84' : '#f5d8a8',
      })),
    []
  );

  // Gentle 8-second hint if envelope stays closed
  useEffect(() => {
    if (stage !== 'sealed' || isPaused) return;
    const t = setTimeout(() => setShowHint(true), CONTENT.features.hintDelaySeconds * 1000);
    return () => clearTimeout(t);
  }, [stage, isPaused]);

  // Smooth auto-scroll inside the paper as typing progresses
  const handleTypingProgress = () => {
    const el = scrollBoxRef.current;
    if (!el) return;
    if (el.scrollHeight > el.clientHeight) {
      el.scrollTop = el.scrollHeight;
    }
  };

  // Trigger wax crack + 3D flap open + paper rise sequence with GSAP
  const handleOpenEnvelope = () => {
    if (stage !== 'sealed') return;
    setShowHint(false);
    setStage('cracking');
    audioEngine.playEnvelopeCrack();

    const tl = gsap.timeline();
    if (sealLeftRef.current && sealRightRef.current) {
      tl.to(sealLeftRef.current, {
        x: -18,
        y: 12,
        rotation: -28,
        opacity: 0,
        duration: 0.65,
        ease: 'power2.out',
      }).to(
        sealRightRef.current,
        {
          x: 18,
          y: 14,
          rotation: 26,
          opacity: 0,
          duration: 0.65,
          ease: 'power2.out',
        },
        '<'
      );
    }

    tl.call(() => {
      setStage('opening');
      audioEngine.playPaperUnfold();
    });

    if (flapRef.current) {
      tl.to(flapRef.current, {
        rotateX: 180,
        duration: 0.95,
        ease: 'power2.inOut',
      });
    }

    tl.to({}, { duration: 0.45 }).call(() => {
      setStage('reading');
    });
  };

  // After typing finishes, allow comfortable reading and gently enable auto-advance
  useEffect(() => {
    if (!typingDone) return;
    onMarkReady?.();
  }, [typingDone, onMarkReady]);

  const handleTransitionOut = () => {
    if (stage === 'petals') return;
    audioEngine.playSoftChime(587.33);
    setStage('petals');
    setTimeout(() => onComplete?.(), 1350);
  };

  const handleTapLetter = () => {
    if (!typingDone) {
      audioEngine.playTap();
      setCompleteSignal((s) => s + 1);
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden px-4 pt-16 pb-24">
      {/* Drifting ambient rose petals */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {petals.map((p) => (
          <span
            key={p.id}
            style={{
              left: p.left,
              width: p.size,
              height: p.size * 1.25,
              background: `radial-gradient(circle at 30% 30%, #ffe8ef, ${p.tint})`,
              borderRadius: '65% 35% 65% 35% / 55% 45% 55% 45%',
              '--dx': p.dx,
              '--rot': p.rot,
              animation: `driftPetal ${p.dur} linear ${p.delay} infinite`,
              opacity: 0,
            }}
            className="absolute top-0 shadow-[0_0_8px_rgba(247,168,196,0.28)]"
          />
        ))}
      </div>

      {/* Transition petal explosion blowing into the garden */}
      <AnimatePresence>
        {stage === 'petals' && (
          <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center overflow-hidden">
            {exitPetals.map((ep) => (
              <motion.span
                key={ep.id}
                initial={{ x: ep.x, y: ep.y, opacity: 0.95, scale: ep.scale, rotate: 0 }}
                animate={{ x: ep.tx, y: ep.ty, opacity: 0, scale: ep.scale * 1.25, rotate: ep.rot }}
                transition={{ duration: 1.25, ease: [0.22, 1, 0.36, 1] }}
                className="absolute h-4 w-3.5"
                style={{
                  background: `radial-gradient(circle at 30% 30%, #fff0f4, ${ep.color})`,
                  borderRadius: '65% 35% 65% 35%',
                  boxShadow: '0 0 10px rgba(247,168,196,0.45)',
                }}
              />
            ))}
          </div>
        )}
      </AnimatePresence>

      {/* ENVELOPE STAGE */}
      <AnimatePresence>
        {(stage === 'sealed' || stage === 'cracking' || stage === 'opening') && (
          <motion.div
            key="envelope-wrap"
            initial={{ opacity: 0, scale: 0.85, y: 26 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 50, transition: { duration: 0.55 } }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-20 flex flex-col items-center"
          >
            <p className="font-handwritten text-gradient-rose mb-7 text-2xl sm:text-3xl">
              {CONTENT.scene3.envelopePrompt}
            </p>

            {/* Floating 3D Envelope */}
            <div className="animate-float-slow perspective-1200 relative">
              <button
                type="button"
                onClick={handleOpenEnvelope}
                aria-label="Open love letter envelope"
                className="preserve-3d relative block h-[200px] w-[300px] cursor-pointer rounded-xl focus:outline-none sm:h-[224px] sm:w-[336px]"
                style={{
                  boxShadow:
                    '0 28px 70px rgba(5, 1, 16, 0.7), 0 0 42px rgba(247, 168, 196, 0.25)',
                }}
              >
                {/* Back base of envelope */}
                <div
                  className="absolute inset-0 rounded-xl"
                  style={{
                    background: 'linear-gradient(155deg, #f3e1d6 0%, #e4c4be 60%, #d3a7a8 100%)',
                    border: '1px solid rgba(255, 244, 232, 0.55)',
                  }}
                />

                {/* Inner rising letter peek */}
                <div
                  className="absolute inset-x-4 top-4 bottom-3 rounded-lg transition-transform duration-700"
                  style={{
                    background: 'linear-gradient(180deg, #fffaf4 0%, #f7e6de 100%)',
                    transform: stage === 'opening' ? 'translateY(-48px)' : 'translateY(0)',
                    boxShadow: '0 4px 18px rgba(60, 20, 40, 0.16)',
                  }}
                >
                  <div className="mt-6 flex flex-col items-center gap-2 px-6 opacity-45">
                    <span className="h-[1.5px] w-2/3 rounded-full bg-[#b66e85]" />
                    <span className="h-[1.5px] w-5/6 rounded-full bg-[#b66e85]" />
                    <span className="h-[1.5px] w-1/2 rounded-full bg-[#b66e85]" />
                  </div>
                </div>

                {/* Envelope side folds */}
                <div
                  className="pointer-events-none absolute inset-0 rounded-xl"
                  style={{
                    background: 'linear-gradient(135deg, #ecd2c8 0%, #dfb9b3 100%)',
                    clipPath: 'polygon(0 0, 50% 54%, 0 100%)',
                  }}
                />
                <div
                  className="pointer-events-none absolute inset-0 rounded-xl"
                  style={{
                    background: 'linear-gradient(225deg, #ebd0c5 0%, #d8aeaa 100%)',
                    clipPath: 'polygon(100% 0, 50% 54%, 100% 100%)',
                  }}
                />
                {/* Bottom fold */}
                <div
                  className="pointer-events-none absolute inset-0 rounded-xl"
                  style={{
                    background: 'linear-gradient(0deg, #d7a6a5 0%, #efd6ce 100%)',
                    clipPath: 'polygon(0 100%, 50% 48%, 100% 100%)',
                  }}
                />

                {/* Top 3D animated flap (GSAP controls rotateX) */}
                <div
                  ref={flapRef}
                  className="preserve-3d pointer-events-none absolute inset-x-0 top-0 h-[58%] origin-top"
                  style={{
                    transform: 'rotateX(0deg)',
                    zIndex: stage === 'opening' ? 1 : 4,
                  }}
                >
                  <div
                    className="backface-hidden absolute inset-0 rounded-t-xl"
                    style={{
                      background: 'linear-gradient(180deg, #f8e6dc 0%, #e4c1ba 100%)',
                      clipPath: 'polygon(0 0, 100% 0, 50% 100%)',
                      filter: 'drop-shadow(0 6px 10px rgba(48, 12, 28, 0.24))',
                    }}
                  />
                  <div
                    className="backface-hidden absolute inset-0 rounded-t-xl"
                    style={{
                      background: 'linear-gradient(180deg, #d1909d 0%, #f1d3cb 100%)',
                      clipPath: 'polygon(0 0, 100% 0, 50% 100%)',
                      transform: 'rotateX(180deg)',
                    }}
                  />
                </div>

                {/* Glossy red wax heart seal splitting into two halves */}
                <div className="pointer-events-none absolute top-[54%] left-1/2 z-10 h-14 w-14 -translate-x-1/2 -translate-y-1/2">
                  {/* Left half */}
                  <div
                    ref={sealLeftRef}
                    className="absolute inset-0 flex items-center justify-center rounded-full"
                    style={{
                      clipPath: 'polygon(0 0, 52% 0, 48% 50%, 54% 100%, 0 100%)',
                      background:
                        'radial-gradient(circle at 32% 28%, #e4526f 0%, #a81c3a 58%, #6d0e24 100%)',
                      boxShadow: '0 8px 20px rgba(100, 8, 28, 0.65)',
                    }}
                  >
                    <Heart className="h-6 w-6 fill-[#ffd8de] text-[#ffd8de]" />
                  </div>
                  {/* Right half */}
                  <div
                    ref={sealRightRef}
                    className="absolute inset-0 flex items-center justify-center rounded-full"
                    style={{
                      clipPath: 'polygon(52% 0, 100% 0, 100% 100%, 54% 100%, 48% 50%)',
                      background:
                        'radial-gradient(circle at 32% 28%, #e4526f 0%, #a81c3a 58%, #6d0e24 100%)',
                      boxShadow: '0 8px 20px rgba(100, 8, 28, 0.65)',
                    }}
                  >
                    <Heart className="h-6 w-6 fill-[#ffd8de] text-[#ffd8de]" />
                  </div>
                </div>
              </button>
            </div>

            <div className="mt-7 h-6">
              {showHint && stage === 'sealed' && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.8 }}
                  className="text-xs tracking-[0.14em] text-[#f5d8a8]"
                >
                  {CONTENT.scene3.hint}
                </motion.p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* UNFOLDED HANDWRITTEN LETTER STAGE */}
      <AnimatePresence>
        {(stage === 'reading' || stage === 'petals') && (
          <motion.div
            key="letter-card"
            initial={{ opacity: 0, y: 60, scale: 0.88, rotateX: -14 }}
            animate={
              stage === 'petals'
                ? { opacity: 0, scale: 0.9, x: 40, filter: 'blur(8px)' }
                : { opacity: 1, y: 0, scale: 1, rotateX: 0 }
            }
            transition={{ duration: stage === 'petals' ? 0.7 : 0.95, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-20 flex max-h-[72dvh] w-full max-w-[430px] flex-col items-center"
          >
            <div
              onClick={handleTapLetter}
              className="letter-paper relative flex max-h-[60dvh] w-full flex-col overflow-hidden rounded-2xl border border-[#f5d8a8]/60 px-6 py-7 sm:px-8 sm:py-8"
            >
              {/* Delicate rose corner ornament */}
              <div className="pointer-events-none flex items-center justify-center pb-3 opacity-60">
                <span className="h-px w-10 bg-[#c98496]" />
                <Heart className="mx-2.5 h-3.5 w-3.5 fill-[#c95c7c] text-[#c95c7c]" />
                <span className="h-px w-10 bg-[#c98496]" />
              </div>

              <div
                ref={scrollBoxRef}
                className="soft-scroll flex-1 pr-1"
              >
                <p className="font-handwritten text-[24px] leading-[1.68] text-[#451d32] sm:text-[26px]">
                  <TypingText
                    text={CONTENT.scene3.letter}
                    speedMs={34}
                    active={stage === 'reading'}
                    paused={isPaused}
                    completeSignal={completeSignal}
                    onProgress={handleTypingProgress}
                    onComplete={() => setTypingDone(true)}
                  />
                </p>
              </div>

              {/* Tiny hint at bottom of letter */}
              {!typingDone && (
                <p className="mt-3 text-center text-[11px] tracking-[0.14em] text-[#8d526a]/70 uppercase">
                  {CONTENT.scene3.scrollHint}
                </p>
              )}
            </div>

            {typingDone && stage === 'reading' && (
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.25 }}
                onClick={handleTransitionOut}
                className="glow-btn mt-5 flex min-h-[48px] items-center gap-2 rounded-full px-6 text-[16px] text-[#fff8f0]"
              >
                <span>{CONTENT.scene3.continueLabel}</span>
                <ArrowRight className="h-4 w-4 text-[#f5d8a8]" />
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
