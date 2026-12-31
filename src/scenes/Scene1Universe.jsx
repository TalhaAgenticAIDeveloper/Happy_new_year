import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import gsap from 'gsap';
import { CONTENT } from '../content.js';
import { getCappedDpr, prefersReducedMotion } from '../engine/devicePerf.js';
import { useTabVisible } from '../engine/useViewport.js';
import { audioEngine } from '../engine/audioEngine.js';
import HiddenStar from '../components/HiddenStar.jsx';

const HOLD_DURATION_MS = 4389; // Exact duration of /music/press_and_hold.wav (4.389s)
const RING_RADIUS = 54;
const RING_CIRC = 2 * Math.PI * RING_RADIUS;

// Precomputed normalized parametric heart polygon (48 smooth points around origin)
// x in [-1, 1], top cleft at y = -0.3125, bottom tip at y = +1.0625
const HEART_NORM_POINTS = Array.from({ length: 48 }, (_, i) => {
  const t = (i / 48) * Math.PI * 2;
  const x = Math.pow(Math.sin(t), 3);
  const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
  return { x, y };
});

function buildHeartSvgD(cx, cy, scale) {
  if (scale <= 0.1) return `M ${cx.toFixed(1)} ${cy.toFixed(1)} Z`;
  let d = '';
  for (let i = 0; i < HEART_NORM_POINTS.length; i++) {
    const pt = HEART_NORM_POINTS[i];
    const px = cx + pt.x * scale;
    const py = cy + pt.y * scale;
    d += i === 0 ? `M ${px.toFixed(1)} ${py.toFixed(1)}` : ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
  }
  return `${d} Z`;
}

function buildHeartCssClip(cx, cy, scale) {
  return `path('${buildHeartSvgD(cx, cy, scale)}')`;
}

export default function Scene1Universe({
  isPaused,
  onStartMusic,
  onStartThemeAfterBlast,
  onEnter,
  onPortalMount,
  scene2LayerRef,
  collectedStars,
  onCollectStar,
}) {
  // Stages: 'dark' -> 'ready' -> 'silence' -> 'birth' -> 'name' -> 'moon' -> 'line1' -> 'line2' -> 'portal'
  const [stage, setStage] = useState('dark');
  const [showPrompt2, setShowPrompt2] = useState(false);
  const [holdPct, setHoldPct] = useState(0); // 0..1 ring progress
  const [isHolding, setIsHolding] = useState(false);
  const [missedTapCue, setMissedTapCue] = useState(0);
  const [portalOpening, setPortalOpening] = useState(false);

  const missedTimerRef = useRef(null);
  const stageTimersRef = useRef([]);
  const portalLockedRef = useRef(false);
  const starBtnRef = useRef(null);
  const isTouchActiveRef = useRef(false);
  const activePointerIdRef = useRef(null);
  const heartBtnRef = useRef(null);
  const heartLabelRef = useRef(null);
  const orbitWrapRef = useRef(null);
  const ring1Ref = useRef(null);
  const ring2Ref = useRef(null);
  const outlineSvgPathRef = useRef(null);
  const outlineSvgWrapRef = useRef(null);
  const nameWrapRef = useRef(null);
  const tlRef = useRef(null);

  const reduced = prefersReducedMotion();
  const tabVisible = useTabVisible();

  const canvasRef = useRef(null);
  const shakeWrapRef = useRef(null);
  const burstFlashRef = useRef(null);

  const stageRef = useRef('dark');
  stageRef.current = stage;
  const holdRef = useRef(0);
  const holdingRef = useRef(false);
  const lastVibRef = useRef(0);
  const birthTimeRef = useRef(0);
  const dustPullRef = useRef([]);
  const warpStarsRef = useRef([]);
  const nebulaeRef = useRef([]);

  // Orbiting tiny golden & pink sparkles encircling the large glowing heart
  const orbitSparkles = useMemo(
    () =>
      Array.from({ length: 8 }, (_, i) => {
        const angle = (i / 8) * Math.PI * 2;
        return {
          id: i,
          left: `${50 + Math.cos(angle) * 48}%`,
          top: `${50 + Math.sin(angle) * 44}%`,
          size: i % 2 === 0 ? 7 : 5,
          color: i % 2 === 0 ? '#ffe7b3' : '#f9b2cd',
          delay: `${(i * 0.28).toFixed(2)}s`,
        };
      }),
    []
  );

  // Gentle delayed cue: "Ise tham lo... aur jadoo dekho ❤️"
  useEffect(() => {
    if (stage !== 'dark' || isPaused) return;
    const t = setTimeout(() => setShowPrompt2(true), reduced ? 400 : 1900);
    return () => clearTimeout(t);
  }, [stage, isPaused, reduced]);

  // Subtle decorative sparkles near her solid written name
  const nameSparkles = useMemo(
    () => [
      { left: '16%', top: '28%', size: 8, delay: '0s' },
      { left: '84%', top: '26%', size: 9, delay: '0.6s' },
      { left: '34%', top: '20%', size: 6, delay: '1.1s' },
      { left: '72%', top: '36%', size: 7, delay: '0.3s' },
    ],
    []
  );

  // Hold progress loop (fills over press_and_hold.wav duration, shrinks smoothly back if released early)
  useEffect(() => {
    if (stage !== 'dark' && stage !== 'ready') return;

    let rafId = null;
    let last = performance.now();

    const step = (now) => {
      rafId = requestAnimationFrame(step);
      const dt = Math.min(50, now - last);
      last = now;

      let p = holdRef.current;
      if (holdingRef.current) {
        const timerNext = Math.min(1, p + dt / HOLD_DURATION_MS);
        p = audioEngine.getHoldProgress(timerNext);
        if (!reduced && navigator.vibrate && now - lastVibRef.current > Math.max(110, 420 - p * 310)) {
          lastVibRef.current = now;
          try {
            navigator.vibrate(14 + Math.round(p * 18));
          } catch {
            // ignore
          }
        }
        // As soon as press_and_hold.wav completes, fire the dramatic blast & enter next phase automatically!
        if (p >= 1 && stageRef.current === 'dark') {
          try {
            navigator.vibrate?.([35, 35, 65]);
          } catch {
            // ignore
          }
          triggerBirthSequence();
          return;
        }
      } else if (stageRef.current === 'dark' && p > 0) {
        p = Math.max(0, p - dt / 1100);
      }

      if (Math.abs(p - holdRef.current) > 0.0001) {
        holdRef.current = p;
        setHoldPct(p);
        audioEngine.updateHoldZoom(p);
      }

      if (!reduced && shakeWrapRef.current) {
        if (p > 0.06 && (holdingRef.current || stageRef.current === 'ready')) {
          const amp = holdingRef.current ? p * 3.8 : 1.1;
          const jx = Math.sin(now * 0.075) * amp;
          const jy = Math.cos(now * 0.068) * amp * 0.7;
          shakeWrapRef.current.style.transform = `translate3d(${jx}px, ${jy}px, 0)`;
        } else {
          shakeWrapRef.current.style.transform = '';
        }
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [stage, reduced]);

  // Fires immediately when press_and_hold.wav finishes: plays after_first_scene.wav + huge blast!
  const triggerBirthSequence = () => {
    if (stageRef.current !== 'dark' && stageRef.current !== 'ready') return;
    // Lock synchronously so holdEl.onended + rAF p>=1 can NEVER double-fire!
    stageRef.current = 'birth';
    audioEngine.stopHoldZoom(true);
    onStartMusic?.(); // Unlocks theme.mp3 for Scene 2 without playing it yet!
    holdingRef.current = false;
    setIsHolding(false);
    holdRef.current = 1;
    setHoldPct(1);

    if (shakeWrapRef.current) {
      shakeWrapRef.current.style.transform = '';
    }

    // Play after_first_scene.wav right at the dramatic blast!
    audioEngine.playAfterFirstScene();
    birthTimeRef.current = performance.now();
    setStage('birth');

    if (burstFlashRef.current) {
      burstFlashRef.current.style.transition = 'none';
      burstFlashRef.current.style.opacity = '1';
      requestAnimationFrame(() => {
        if (burstFlashRef.current) {
          burstFlashRef.current.style.transition = 'opacity 1.8s cubic-bezier(0.22, 1, 0.36, 1)';
          burstFlashRef.current.style.opacity = '0';
        }
      });
    }

    stageTimersRef.current.forEach(clearTimeout);
    stageTimersRef.current = [
      setTimeout(() => setStage('name'), reduced ? 500 : 2100),
      // Always wait for after_first_scene.wav (4.8s) to wrap up before fading in theme.mp3!
      setTimeout(() => onStartThemeAfterBlast?.(), 4400),
      setTimeout(() => setStage('moon'), reduced ? 1200 : 4900),
      setTimeout(() => setStage('line1'), reduced ? 2000 : 7200),
      setTimeout(() => setStage('line2'), reduced ? 4800 : 12200),
      setTimeout(() => setStage('portal'), reduced ? 7200 : 17000),
    ];
  };

  const beginHold = () => {
    if (holdingRef.current) return;
    if (stageRef.current !== 'dark' && stageRef.current !== 'ready') return;
    if (missedTimerRef.current) clearTimeout(missedTimerRef.current);
    setMissedTapCue(0);
    holdingRef.current = true;
    setIsHolding(true);
    audioEngine.startHoldZoom(() => {
      if (holdingRef.current && stageRef.current === 'dark') {
        triggerBirthSequence();
      }
    });
  };

  const endHold = () => {
    if (stageRef.current === 'ready') {
      triggerBirthSequence();
      return;
    }
    if (!holdingRef.current) return;
    holdingRef.current = false;
    activePointerIdRef.current = null;
    setIsHolding(false);
    audioEngine.stopHoldZoom(false);
  };

  // Native non-passive touch listeners stop iOS/Android from firing long-press cancel / callout!
  useEffect(() => {
    if (stage !== 'dark' && stage !== 'ready') return;
    const btn = starBtnRef.current;
    if (!btn) return;

    const onTouchStart = (e) => {
      e.preventDefault(); // prevents context menu, text select, magnifier & stray pointercancel
      e.stopPropagation();
      isTouchActiveRef.current = true;
      beginHold();
    };
    const onTouchEnd = (e) => {
      if (!isTouchActiveRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.touches.length === 0) {
        isTouchActiveRef.current = false;
        endHold();
      }
    };
    const onTouchMove = (e) => {
      e.preventDefault(); // keeps hold rock-solid even if thumb drifts slightly
    };

    btn.addEventListener('touchstart', onTouchStart, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: false });
    btn.addEventListener('touchmove', onTouchMove, { passive: false });

    return () => {
      btn.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      btn.removeEventListener('touchmove', onTouchMove);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const handleStarPointerDown = (e) => {
    e.stopPropagation();
    // Touch is already managed reliably by non-passive touch listeners above
    if (e.pointerType === 'touch' || isTouchActiveRef.current) return;
    if (e.button !== undefined && e.button !== 0) return;
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    beginHold();
  };

  const handleStarPointerUp = (e) => {
    e.stopPropagation();
    if (e.pointerType === 'touch' || isTouchActiveRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    endHold();
  };

  const handleOutsideTap = (e) => {
    if (stage !== 'dark' && stage !== 'ready') return;
    if (holdingRef.current || isTouchActiveRef.current) return;
    if (e.button !== undefined && e.button !== 0) return;
    audioEngine.playTap();
    setMissedTapCue((c) => c + 1);
    if (missedTimerRef.current) clearTimeout(missedTimerRef.current);
    missedTimerRef.current = setTimeout(() => {
      setMissedTapCue(0);
    }, 2800);
  };

  useEffect(() => {
    return () => {
      if (missedTimerRef.current) clearTimeout(missedTimerRef.current);
      stageTimersRef.current.forEach(clearTimeout);
      audioEngine.stopHoldZoom(false);
      tlRef.current?.kill();
    };
  }, []);

  // Pre-mount paused Scene 2 on top, completely clipped to a 0-scale heart before tap!
  useEffect(() => {
    if (stage !== 'portal') return;
    onPortalMount?.(true);
    let raf = 0;
    const initHiddenHeartClip = () => {
      const layer = scene2LayerRef?.current;
      const btn = heartBtnRef.current;
      if (!layer || !btn) {
        raf = requestAnimationFrame(initHiddenHeartClip);
        return;
      }
      const r = btn.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const zeroClip = buildHeartCssClip(cx, cy, 0);
      layer.style.clipPath = zeroClip;
      layer.style.WebkitClipPath = zeroClip;
      layer.style.opacity = '0';
      layer.style.pointerEvents = 'none';
    };
    raf = requestAnimationFrame(initHiddenHeartClip);
    return () => cancelAnimationFrame(raf);
  }, [stage, onPortalMount, scene2LayerRef]);

  // "THROUGH MY HEART" TRANSITION (single GSAP timeline, zero white/light flash, zero remount!)
  const handleEnterThroughHeart = () => {
    if (stage !== 'portal' || portalLockedRef.current) return;
    portalLockedRef.current = true;
    setPortalOpening(true);

    const layer = scene2LayerRef?.current;

    // Reduced motion: simple calm crossfade straight into Scene 2
    if (reduced) {
      audioEngine.playHeartbeat(0.75);
      if (layer) {
        layer.style.clipPath = 'none';
        layer.style.WebkitClipPath = 'none';
        gsap.fromTo(layer, { opacity: 0 }, { opacity: 1, duration: 0.75, onComplete: () => onEnter?.() });
      } else {
        onEnter?.();
      }
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const r = heartBtnRef.current?.getBoundingClientRect();
    const cx = r ? r.left + r.width / 2 : vw / 2;
    const cy = r ? r.top + r.height * 0.48 : vh * 0.46;

    // Guarantee heart covers ALL 4 screen corners + top cleft dips well past y = 0
    const maxCorner = Math.max(
      Math.hypot(cx, cy),
      Math.hypot(vw - cx, cy),
      Math.hypot(cx, vh - cy),
      Math.hypot(vw - cx, vh - cy)
    );
    const endScale = Math.max((cy + 48) / 0.31, (maxCorner + 70) / 0.78);

    const proxy = { s: 0 };
    const syncHeartMask = () => {
      const d = buildHeartSvgD(cx, cy, proxy.s);
      if (layer) {
        const clipVal = `path('${d}')`;
        layer.style.clipPath = clipVal;
        layer.style.WebkitClipPath = clipVal;
      }
      if (outlineSvgPathRef.current) {
        outlineSvgPathRef.current.setAttribute('d', d);
      }
    };

    // Start cleanly hidden at scale 0 (zero flash)
    syncHeartMask();
    if (layer) layer.style.opacity = '0';

    const tl = gsap.timeline({
      onComplete: () => {
        // Remove clip completely so Scene 2 fills the entire view cleanly with zero remount
        if (layer) {
          layer.style.clipPath = 'none';
          layer.style.WebkitClipPath = 'none';
        }
        onEnter?.();
      },
    });
    tlRef.current = tl;

    // 1. 0.0 -> 0.8s: heart beats TWICE (stronger each time), soft rings radiate out, text fades
    tl.call(() => audioEngine.playHeartbeat(0.75), [], 0);
    if (heartBtnRef.current) {
      tl.to(heartBtnRef.current, { scale: 1.24, duration: 0.14, ease: 'power2.out' }, 0)
        .to(heartBtnRef.current, { scale: 0.96, duration: 0.18, ease: 'power2.inOut' }, 0.14);
    }
    if (ring1Ref.current) {
      tl.fromTo(
        ring1Ref.current,
        { scale: 0.85, opacity: 0.78 },
        { scale: 2.5, opacity: 0, duration: 0.72, ease: 'power2.out' },
        0.04
      );
    }

    tl.call(() => audioEngine.playHeartbeat(1.18), [], 0.36);
    if (heartBtnRef.current) {
      tl.to(heartBtnRef.current, { scale: 1.42, duration: 0.16, ease: 'power2.out' }, 0.36)
        .to(heartBtnRef.current, { scale: 1.05, duration: 0.24, ease: 'power2.inOut' }, 0.52);
    }
    if (ring2Ref.current) {
      tl.fromTo(
        ring2Ref.current,
        { scale: 0.85, opacity: 0.9 },
        { scale: 3.1, opacity: 0, duration: 0.82, ease: 'power2.out' },
        0.4
      );
    }
    if (heartLabelRef.current) {
      tl.to(heartLabelRef.current, { opacity: 0, y: 12, duration: 0.48, ease: 'power2.out' }, 0.12);
    }
    if (orbitWrapRef.current) {
      tl.to(orbitWrapRef.current, { opacity: 0, scale: 1.25, duration: 0.55, ease: 'power2.out' }, 0.2);
    }

    // 2. 0.8 -> 1.8s: center of the heart becomes a window showing Scene 2's stars!
    if (layer) {
      tl.set(layer, { opacity: 1 }, 0.8);
    }
    if (outlineSvgWrapRef.current) {
      tl.fromTo(
        outlineSvgWrapRef.current,
        { opacity: 0 },
        { opacity: 0.95, duration: 0.3, ease: 'power2.out' },
        0.8
      );
    }
    tl.to(
      proxy,
      {
        s: Math.min(82, vw * 0.22),
        duration: 1.0,
        ease: 'power2.out',
        onUpdate: syncHeartMask,
      },
      0.8
    );
    if (heartBtnRef.current) {
      tl.to(heartBtnRef.current, { opacity: 0, scale: 1.32, duration: 0.36, ease: 'power2.out' }, 0.78);
    }

    // 3. 1.8 -> 3.2s: heart window grows smoothly beyond all screen corners & rose-gold outline tracks its edge
    tl.to(
      proxy,
      {
        s: endScale,
        duration: 1.4,
        ease: 'power2.in',
        onUpdate: syncHeartMask,
      },
      1.8
    );
    if (outlineSvgWrapRef.current) {
      tl.to(outlineSvgWrapRef.current, { opacity: 0, duration: 0.45, ease: 'power2.out' }, 2.75);
    }
    if (nameWrapRef.current) {
      tl.to(nameWrapRef.current, { y: -48, opacity: 0, duration: 0.95, ease: 'power2.inOut' }, 1.9);
    }
  };

  // Canvas 2D: Dust pulled inward during hold + layered 3D galaxies, nebulae & star rush after birth
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = null;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = getCappedDpr(2);

    const initParticles = () => {
      const dustCount = reduced ? 16 : 68;
      dustPullRef.current = Array.from({ length: dustCount }, () => {
        const angle = Math.random() * Math.PI * 2;
        const dist = 70 + Math.random() * Math.max(width, height) * 0.55;
        return {
          angle,
          dist,
          maxDist: dist,
          speed: 0.7 + Math.random() * 1.1,
          size: 1 + Math.random() * 2.1,
          color: Math.random() > 0.45 ? '#ffe7b3' : '#f7a8c4',
        };
      });

      const warpCount = reduced ? 70 : Math.min(260, Math.floor(width < 460 ? 150 : 240));
      warpStarsRef.current = Array.from({ length: warpCount }, () => {
        const layer = Math.random() < 0.2 ? 3 : Math.random() < 0.55 ? 2 : 1;
        return {
          x: (Math.random() - 0.5) * width * 1.4,
          y: (Math.random() - 0.5) * height * 1.4,
          z: 0.2 + Math.random() * 1.8,
          layer,
          size: layer === 3 ? 2.1 : layer === 2 ? 1.4 : 0.9,
          color:
            Math.random() > 0.74
              ? '#f7b2cd'
              : Math.random() > 0.5
                ? '#f5d8a8'
                : '#fff9f2',
          twPhase: Math.random() * Math.PI * 2,
        };
      });

      nebulaeRef.current = [
        { rx: -0.25, ry: -0.18, r: 0.48, color: 'rgba(130, 56, 182, 0.34)' },
        { rx: 0.22, ry: 0.2, r: 0.46, color: 'rgba(224, 102, 158, 0.26)' },
        { rx: 0.04, ry: -0.05, r: 0.38, color: 'rgba(245, 206, 146, 0.16)' },
      ];
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = getCappedDpr(2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles();
    };

    resize();
    window.addEventListener('resize', resize);

    let last = performance.now();
    let elapsed = 0;

    const render = (now) => {
      rafId = requestAnimationFrame(render);
      if (!tabVisible) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!isPaused) elapsed += dt;

      const cx = width / 2;
      const cy = height / 2;
      const curStage = stageRef.current;

      ctx.clearRect(0, 0, width, height);

      if (curStage === 'dark' || curStage === 'ready') {
        const hp = holdRef.current;
        if (hp > 0.02 || holdingRef.current) {
          for (let i = 0; i < dustPullRef.current.length; i++) {
            const d = dustPullRef.current[i];
            if (!isPaused && !reduced) {
              d.dist -= d.speed * (1.2 + hp * 5.8);
              d.angle += 0.008 + hp * 0.024;
              if (d.dist < 18) {
                d.dist = d.maxDist * (0.7 + Math.random() * 0.45);
                d.angle = Math.random() * Math.PI * 2;
              }
            }
            const px = cx + Math.cos(d.angle) * d.dist;
            const py = cy + Math.sin(d.angle) * d.dist;
            ctx.globalAlpha = Math.min(0.9, hp * 1.15) * (1 - d.dist / (Math.max(width, height) * 0.8));
            ctx.fillStyle = d.color;
            ctx.beginPath();
            ctx.arc(px, py, d.size, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
        return;
      }

      if (curStage === 'silence') return;

      const sinceBirth = Math.max(0, (now - birthTimeRef.current) / 1000);
      const rushFactor = reduced ? 0.15 : Math.max(0.14, 1.45 * Math.exp(-sinceBirth * 0.48) + 0.14);
      const nebulaAlpha = Math.min(1, sinceBirth / 2.2);

      for (let i = 0; i < nebulaeRef.current.length; i++) {
        const n = nebulaeRef.current[i];
        const drift = reduced ? 0 : Math.sin(elapsed * 0.28 + i * 2) * 18;
        const nx = cx + n.rx * width + drift;
        const ny = cy + n.ry * height + Math.cos(elapsed * 0.22 + i) * 12;
        const nr = Math.max(width, height) * n.r * (0.6 + Math.min(0.55, sinceBirth * 0.25));
        const g = ctx.createRadialGradient(nx, ny, 8, nx, ny, nr);
        g.addColorStop(0, n.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = nebulaAlpha;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(nx, ny, nr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.translate(cx, cy * 0.92);
      ctx.rotate(-0.42 + (reduced ? 0 : elapsed * 0.015));
      const galR = Math.max(width, height) * 0.56;
      const gg = ctx.createRadialGradient(0, 0, 10, 0, 0, galR);
      gg.addColorStop(0, `rgba(255, 224, 186, ${0.14 * nebulaAlpha})`);
      gg.addColorStop(0.35, `rgba(232, 128, 178, ${0.12 * nebulaAlpha})`);
      gg.addColorStop(0.7, `rgba(118, 52, 168, ${0.08 * nebulaAlpha})`);
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gg;
      ctx.scale(1.4, 0.45);
      ctx.beginPath();
      ctx.arc(0, 0, galR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      for (let i = 0; i < warpStarsRef.current.length; i++) {
        const s = warpStarsRef.current[i];
        if (!isPaused) {
          s.z -= dt * rushFactor * (0.35 + s.layer * 0.3);
          if (s.z <= 0.12) {
            s.z = 1.9;
            s.x = (Math.random() - 0.5) * width * 1.4;
            s.y = (Math.random() - 0.5) * height * 1.4;
          }
        }
        const sx = cx + s.x / s.z;
        const sy = cy + s.y / s.z;
        if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;

        const tw = 0.45 + 0.55 * Math.sin(elapsed * 2.2 + s.twPhase);
        const depthAlpha = Math.min(1, (2.0 - s.z) * 0.8) * tw;

        if (!reduced && rushFactor > 0.32) {
          const prevZ = s.z + rushFactor * 0.12;
          const px = cx + s.x / prevZ;
          const py = cy + s.y / prevZ;
          ctx.strokeStyle = s.color;
          ctx.globalAlpha = depthAlpha * 0.72;
          ctx.lineWidth = s.size * 0.9;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(sx, sy);
          ctx.stroke();
        } else {
          ctx.fillStyle = s.color;
          ctx.globalAlpha = depthAlpha;
          ctx.beginPath();
          ctx.arc(sx, sy, s.size * Math.min(1.6, 1.05 / s.z), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isPaused, tabVisible, reduced]);

  const born = stage !== 'dark' && stage !== 'ready' && stage !== 'silence';
  const showMoon = ['moon', 'line1', 'line2'].includes(stage);
  const showHeartPortal = stage === 'portal';
  const beatDuration = Math.max(0.32, 1.25 - holdPct * 0.92);

  return (
    <div
      className="h-full w-full select-none"
      style={{
        touchAction: stage === 'dark' || stage === 'ready' ? 'none' : 'auto',
      }}
      onPointerDown={handleOutsideTap}
      onPointerUp={(e) => {
        if (e.pointerType === 'touch' || isTouchActiveRef.current) return;
        if (holdingRef.current || stage === 'ready') endHold();
      }}
      onPointerCancel={(e) => {
        // Ignore spurious mobile touch pointercancel; touchend handles real finger release!
        if (e.pointerType === 'touch' || isTouchActiveRef.current) return;
        endHold();
      }}
    >
      <div
        ref={shakeWrapRef}
        className={`h-full w-full ${stage === 'dark' || stage === 'ready' ? 'will-change-transform' : ''}`}
      >
        {/* Pure black base only before universe birth */}
        <div
          className="pointer-events-none fixed inset-0 z-[5] bg-[#010004] transition-opacity duration-1000"
          style={{ opacity: born ? 0.35 : 1 }}
        />

        {/* Background Canvas 2D: pulled dust + exploding galaxies/nebulae/3D stars */}
        <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-10 h-full w-full" />

        {/* Subtle velvet base emerging only after universe birth (background photo starts from Scene 2 onwards) */}
        <motion.div
          animate={{ opacity: born ? 1 : 0 }}
          transition={{ duration: 1.6, ease: 'easeOut' }}
          className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
          style={{
            background:
              'radial-gradient(circle at 50% 45%, rgba(62, 24, 96, 0.4), rgba(14, 5, 28, 0.68) 56%, rgba(4, 1, 10, 0.86) 100%)',
          }}
        />

        {/* Hidden golden star #1 stays quietly in the cosmos after birth */}
        {born && (
          <HiddenStar
            starId="star-1"
            collected={collectedStars.includes('star-1')}
            collectedCount={collectedStars.length}
            onCollect={onCollectStar}
            style={{ top: '20%', right: '11%' }}
          />
        )}

        {/* STEP 1–2: PURE DARKNESS, HEARTBEAT STAR & HOLD RING */}
        <AnimatePresence>
          {(stage === 'dark' || stage === 'ready' || stage === 'silence') && (
            <motion.div
              key="birth-seed"
              exit={{ opacity: 0, transition: { duration: 0.25 } }}
              className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center px-6 text-center"
            >
              <button
                ref={starBtnRef}
                type="button"
                aria-label="Hold the glowing star"
                onPointerDown={handleStarPointerDown}
                onPointerUp={handleStarPointerUp}
                onPointerCancel={(e) => {
                  // Never let a spurious mobile touch cancel kill an active hold!
                  if (e.pointerType === 'touch' || isTouchActiveRef.current) return;
                  endHold();
                }}
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}
                className="pointer-events-auto relative flex h-44 w-44 cursor-pointer items-center justify-center rounded-full focus:outline-none sm:h-48 sm:w-48"
                style={{
                  touchAction: 'none',
                  WebkitTouchCallout: 'none',
                  WebkitUserSelect: 'none',
                  userSelect: 'none',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                {/* Always show the hold ring so press_and_hold.wav progress is crystal clear */}
              <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90 overflow-visible">
                    <circle
                      cx="64"
                      cy="64"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="rgba(255, 232, 186, 0.12)"
                      strokeWidth="2"
                    />
                    <circle
                      cx="64"
                      cy="64"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="url(#holdRingGrad)"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRC}
                      strokeDashoffset={RING_CIRC * (1 - holdPct)}
                      style={{
                        filter: 'drop-shadow(0 0 10px rgba(255, 224, 152, 0.9))',
                      }}
                    />
                    <defs>
                      <linearGradient id="holdRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#f7a8c4" />
                        <stop offset="55%" stopColor="#ffe7b0" />
                        <stop offset="100%" stopColor="#fff9eb" />
                      </linearGradient>
                    </defs>
                  </svg>

                <motion.div
                  animate={
                    stage === 'silence'
                      ? { scale: 0.55, opacity: 0.95 }
                      : {
                          scale: [
                            1 + holdPct * 0.45,
                            1.34 + holdPct * 0.65,
                            1.06 + holdPct * 0.45,
                            1.22 + holdPct * 0.55,
                            1 + holdPct * 0.45,
                          ],
                          opacity: [0.85, 1, 0.9, 1, 0.85],
                        }
                  }
                  transition={
                    stage === 'silence'
                      ? { duration: 0.25 }
                      : { duration: beatDuration, repeat: Infinity, ease: 'easeInOut' }
                  }
                  className="absolute flex items-center justify-center"
                >
                  <div
                    className="h-10 w-10 rounded-full"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(255, 250, 232, 0.98) 0%, rgba(255, 214, 148, 0.52) 38%, rgba(247, 168, 196, 0.14) 68%, transparent 100%)',
                      boxShadow: `0 0 ${24 + holdPct * 52}px rgba(255, 226, 160, 0.85)`,
                    }}
                  />
                  <span className="absolute h-2.5 w-2.5 rounded-full bg-[#fffdf5] shadow-[0_0_18px_#fff2c6]" />
                </motion.div>
              </button>

              <div className="mt-10 min-h-[112px] max-w-sm">
                <AnimatePresence mode="wait">
                  {missedTapCue > 0 && stage === 'dark' ? (
                    <motion.p
                      key={`missed-${missedTapCue}`}
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      className="font-handwritten text-gradient-rose text-glow-gold text-[28px] leading-snug sm:text-[32px]"
                    >
                      Sitara tumhara intezar kar raha hai... ✨
                    </motion.p>
                  ) : stage === 'ready' ? (
                    <motion.p
                      key="release-now"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.35 }}
                      className="font-handwritten text-gradient-rose text-glow-gold text-[34px] leading-snug sm:text-[40px]"
                    >
                      Ab chhor do ✨
                    </motion.p>
                  ) : stage === 'silence' ? null : (
                    <motion.div
                      key="wait-lines"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 1.0 }}
                      className="flex flex-col items-center gap-3"
                    >
                      <p className="text-glow-soft text-[20px] leading-relaxed font-light text-[#fff2ec]/90 sm:text-[23px]">
                        Is andhere mein ek sitara sirf tumhara intezar kar raha hai...
                      </p>
                      {showPrompt2 && (
                        <motion.p
                          initial={{ opacity: 0 }}
                          animate={{ opacity: isHolding ? 0.45 : [0.55, 1, 0.55] }}
                          transition={
                            isHolding
                              ? { duration: 0.2 }
                              : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }
                          }
                          className="font-handwritten text-[26px] text-[#f5d8a8] sm:text-[28px]"
                        >
                          Ise tham lo... aur jadoo dekho ❤️
                        </motion.p>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* STEP 4: SOLID GLOWING HANDWRITTEN NAME WRITTEN BY A SHOOTING STAR */}
        {['name', 'moon', 'line1', 'line2', 'portal'].includes(stage) && (
          <div
            ref={nameWrapRef}
            className="pointer-events-none fixed inset-x-0 top-[10%] z-20 flex flex-col items-center px-4 sm:top-[9%]"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                y: showMoon || showHeartPortal ? -12 : 0,
                scale: showMoon || showHeartPortal ? 0.94 : 1,
              }}
              transition={{ duration: 1.0, ease: [0.22, 1, 0.36, 1] }}
              className="relative flex w-full max-w-[340px] flex-col items-center justify-center sm:max-w-[420px]"
            >
              {nameSparkles.map((sp, i) => (
                <svg
                  key={i}
                  viewBox="0 0 24 24"
                  className="animate-twinkle absolute"
                  style={{
                    left: sp.left,
                    top: sp.top,
                    width: sp.size * 2,
                    height: sp.size * 2,
                    '--dur': '3s',
                    '--delay': sp.delay,
                  }}
                >
                  <path
                    fill="#ffe8b3"
                    d="M12 2 L14 9.5 L22 12 L14 14.5 L12 22 L10 14.5 L2 12 L10 9.5 Z"
                  />
                </svg>
              ))}

              {!reduced && stage === 'name' && (
                <motion.div
                  initial={{ x: '-44%', opacity: 0 }}
                  animate={{ x: ['-44%', '46%'], opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 2.1, ease: [0.42, 0, 0.22, 1] }}
                  className="pointer-events-none absolute top-1/2 left-1/2 z-30 flex -translate-y-1/2 items-center"
                >
                  <span className="h-[2.5px] w-24 rounded-full bg-gradient-to-r from-transparent via-[#ffd6e8] to-[#fffdf5]" />
                  <span className="-ml-1.5 h-3.5 w-3.5 rounded-full bg-[#fffdf6] shadow-[0_0_18px_#fff2be,0_0_36px_#f7a8c4]" />
                </motion.div>
              )}

              <motion.h1
                initial={reduced ? { opacity: 0 } : { clipPath: 'inset(0 100% 0 0)', opacity: 1 }}
                animate={reduced ? { opacity: 1 } : { clipPath: 'inset(0 0% 0 0)', opacity: 1 }}
                transition={{ duration: reduced ? 0.8 : 2.1, ease: [0.42, 0, 0.22, 1] }}
                className="font-handwritten text-gradient-rose text-glow-gold px-4 py-1 text-[76px] leading-[1.15] font-bold tracking-wide sm:text-[94px]"
                style={{
                  filter:
                    'drop-shadow(0 0 14px rgba(247, 168, 196, 0.62)) drop-shadow(0 0 32px rgba(245, 216, 168, 0.34))',
                }}
              >
                {CONTENT.herNickname}
              </motion.h1>

              <svg viewBox="0 0 280 24" className="-mt-2 h-6 w-56 overflow-visible sm:w-64">
                <defs>
                  <linearGradient id="flourishGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="rgba(247,168,196,0)" />
                    <stop offset="30%" stopColor="#f7b2cd" />
                    <stop offset="68%" stopColor="#ffe7b0" />
                    <stop offset="100%" stopColor="rgba(255,244,214,0)" />
                  </linearGradient>
                </defs>
                <motion.path
                  d="M16 14 Q112 2 182 12 T264 10"
                  fill="none"
                  stroke="url(#flourishGrad)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  initial={{ pathLength: reduced ? 1 : 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 0.92 }}
                  transition={{ duration: 1.5, delay: reduced ? 0 : 0.9, ease: [0.22, 1, 0.36, 1] }}
                  style={{ filter: 'drop-shadow(0 0 8px rgba(255, 224, 152, 0.78))' }}
                />
              </svg>
            </motion.div>
          </div>
        )}

        {/* STEP 5: DETAILED MOON WITH CRATERS (cleanly dissolves when heart portal arrives) */}
        <AnimatePresence>
          {showMoon && (
            <motion.div
              key="moon-display"
              initial={{ opacity: 0, y: 110, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.85, ease: 'easeInOut' } }}
              transition={{ duration: 1.8, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none fixed inset-x-0 top-[33%] z-20 flex items-center justify-center sm:top-[34%]"
            >
              <div className="relative flex h-44 w-44 items-center justify-center">
                <div
                  className="animate-pulse-halo absolute -inset-12 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(255, 242, 206, 0.42) 0%, rgba(247, 168, 196, 0.16) 48%, transparent 76%)',
                  }}
                />
                <svg
                  viewBox="0 0 180 180"
                  className="h-36 w-36 drop-shadow-[0_0_38px_rgba(255,232,178,0.52)] sm:h-40 sm:w-40"
                >
                  <defs>
                    <radialGradient id="moonSurf" cx="34%" cy="30%" r="72%">
                      <stop offset="0%" stopColor="#fffdf6" />
                      <stop offset="48%" stopColor="#f8e6c2" />
                      <stop offset="82%" stopColor="#e4c2a0" />
                      <stop offset="100%" stopColor="#c99c8c" />
                    </radialGradient>
                  </defs>
                  <circle cx="90" cy="90" r="76" fill="url(#moonSurf)" />
                  <ellipse cx="64" cy="64" rx="18" ry="14" fill="#d3af92" opacity="0.34" />
                  <circle cx="116" cy="76" r="14" fill="#caa088" opacity="0.28" />
                  <ellipse cx="78" cy="118" rx="22" ry="15" fill="#c99f88" opacity="0.26" />
                  <circle cx="104" cy="126" r="8" fill="#be927e" opacity="0.3" />
                  <circle cx="52" cy="98" r="6" fill="#be927e" opacity="0.25" />
                  <circle cx="96" cy="48" r="5" fill="#c9a28c" opacity="0.28" />
                  <circle cx="128" cy="106" r="7" fill="#b88d7c" opacity="0.24" />
                </svg>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* STEP 6: "THROUGH MY HEART" — ONE LARGE GLOWING BEATING HEART + ORBITING SPARKLES */}
        <AnimatePresence>
          {showHeartPortal && (
            <motion.div
              key="heart-portal"
              initial={{ opacity: 0, scale: 0.78 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 1.0, ease: [0.22, 1, 0.36, 1] }}
              className="fixed inset-x-0 top-[31%] z-30 flex flex-col items-center justify-center px-6 sm:top-[32%]"
            >
              <div className="relative flex h-[220px] w-[220px] items-center justify-center sm:h-[246px] sm:w-[246px]">
                {/* Soft heartbeat pulse rings emitted on double-beat */}
                <span
                  ref={ring1Ref}
                  className="pointer-events-none absolute h-32 w-32 rounded-full border-2 border-[#f7b2cd]/80 opacity-0"
                  style={{ boxShadow: '0 0 22px rgba(247,168,196,0.65)' }}
                />
                <span
                  ref={ring2Ref}
                  className="pointer-events-none absolute h-32 w-32 rounded-full border-2 border-[#ffe6b0]/85 opacity-0"
                  style={{ boxShadow: '0 0 28px rgba(245,216,168,0.75)' }}
                />

                {/* Orbiting tiny sparkles circling gently around the heart */}
                <div
                  ref={orbitWrapRef}
                  className="pointer-events-none absolute inset-0"
                >
                  <motion.div
                    animate={reduced ? undefined : { rotate: 360 }}
                    transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
                    className="relative h-full w-full"
                  >
                    {orbitSparkles.map((sp) => (
                      <svg
                        key={sp.id}
                        viewBox="0 0 24 24"
                        className="animate-twinkle absolute -translate-x-1/2 -translate-y-1/2"
                        style={{
                          left: sp.left,
                          top: sp.top,
                          width: sp.size * 2,
                          height: sp.size * 2,
                          '--dur': '2.6s',
                          '--delay': sp.delay,
                          filter: `drop-shadow(0 0 6px ${sp.color})`,
                        }}
                      >
                        <path
                          fill={sp.color}
                          d="M12 2 L14 9.5 L22 12 L14 14.5 L12 22 L10 14.5 L2 12 L10 9.5 Z"
                        />
                      </svg>
                    ))}
                  </motion.div>
                </div>

                {/* Large glowing beating heart button (GSAP controls heartbeat/expand on ref directly!) */}
                <button
                  ref={heartBtnRef}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleEnterThroughHeart();
                  }}
                  disabled={portalOpening}
                  aria-label="Tap my heart to enter"
                  className="relative z-10 flex h-40 w-40 cursor-pointer items-center justify-center rounded-full focus:outline-none disabled:pointer-events-none sm:h-44 sm:w-44"
                >
                  {/* Ambient rose-gold aura behind the heart */}
                  <div
                    className="animate-pulse-halo pointer-events-none absolute -inset-6 rounded-full"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(247, 138, 184, 0.52) 0%, rgba(245, 216, 168, 0.22) 48%, transparent 74%)',
                    }}
                  />
                  <motion.svg
                    viewBox="0 0 120 110"
                    animate={
                      portalOpening || reduced
                        ? undefined
                        : { scale: [1, 1.07, 1, 1.045, 1] }
                    }
                    transition={{ duration: 1.55, repeat: Infinity, ease: 'easeInOut' }}
                    className="relative h-36 w-36 drop-shadow-[0_0_26px_rgba(244,108,162,0.78)] sm:h-40 sm:w-40"
                  >
                    <defs>
                      <radialGradient id="portalHeartGrad" cx="36%" cy="28%" r="74%">
                        <stop offset="0%" stopColor="#ffd8e8" />
                        <stop offset="38%" stopColor="#f06ca2" />
                        <stop offset="82%" stopColor="#ba2b68" />
                        <stop offset="100%" stopColor="#72184a" />
                      </radialGradient>
                    </defs>
                    <path
                      fill="url(#portalHeartGrad)"
                      stroke="#ffe4b5"
                      strokeWidth="2"
                      d="M60 98 C60 98 10 68 10 34 C10 18 22 7 36 7 C46 7 54 13 60 22 C66 13 74 7 84 7 C98 7 110 18 110 34 C110 68 60 98 60 98 Z"
                    />
                    {/* Soft glossy glass specular highlight */}
                    <path
                      fill="none"
                      stroke="rgba(255,250,245,0.52)"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      d="M26 30 C28 21 36 16 44 17"
                    />
                  </motion.svg>
                </button>
              </div>

              {/* Invitation text directly beneath the beating heart */}
              <p
                ref={heartLabelRef}
                className="font-handwritten text-gradient-rose text-glow-gold mt-3 text-center text-[32px] leading-snug sm:text-[37px]"
              >
                Mere dil mein aao ❤️
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Full-screen thin rose-gold outline tracking the expanding heart window edge */}
        <svg
          ref={outlineSvgWrapRef}
          className="pointer-events-none fixed inset-0 z-30 h-full w-full opacity-0"
          style={{
            filter: 'drop-shadow(0 0 10px rgba(245, 206, 152, 0.85)) drop-shadow(0 0 20px rgba(247, 168, 196, 0.5))',
          }}
        >
          <path
            ref={outlineSvgPathRef}
            fill="none"
            stroke="#f5cfa0"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>

        {/* Sequential poetic English lines below the moon */}
        <div className="pointer-events-none fixed inset-x-0 bottom-14 z-20 flex flex-col items-center px-6 text-center sm:bottom-16">
          <AnimatePresence mode="wait">
            {stage === 'line1' && (
              <motion.p
                key="u-line1"
                initial={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -12, filter: 'blur(4px)' }}
                transition={{ duration: 1.0, ease: [0.22, 1, 0.36, 1] }}
                className="text-glow-soft max-w-md text-[21px] leading-relaxed font-light text-[#fff2ec] sm:text-[25px]"
              >
                {CONTENT.scene1.line1}
              </motion.p>
            )}

            {stage === 'line2' && (
              <motion.p
                key="u-line2"
                initial={{ opacity: 0, y: 18, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -12, filter: 'blur(4px)' }}
                transition={{ duration: 1.0, ease: [0.22, 1, 0.36, 1] }}
                className="font-handwritten text-gradient-rose text-glow-gold max-w-md text-[32px] leading-snug sm:text-[39px]"
              >
                {CONTENT.scene1.line2}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Step 3 ONLY: star birth release flash (NOT used during the heart portal transition!) */}
        <div
          ref={burstFlashRef}
          className="pointer-events-none fixed inset-0 z-40 opacity-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, #fffdf5 0%, rgba(255, 224, 168, 0.92) 34%, rgba(247, 168, 196, 0.65) 68%, rgba(62, 22, 94, 0.25) 100%)',
          }}
        />
      </div>
    </div>
  );
}
