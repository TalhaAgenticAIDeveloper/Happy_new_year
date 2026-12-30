/**
 * iOS & WhatsApp in-app browser safe Audio Engine.
 * - Never auto-plays before a real user tap.
 * - Starts HTML5 Audio + Web AudioContext strictly inside tap handlers.
 * - Soft volume fades + automatic ducking during letter scenes.
 * - Subtle procedural Web Audio SFX (clicks, chimes, wax crack, fireworks, lantern).
 * - Gracefully runs silent for music if /music/theme.mp3 is missing.
 */

import { CONTENT } from '../content.js';

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.musicEl = null;
    this.musicReady = false;
    this.musicFailed = false;
    this.enabled = false;
    this.muted = false;
    this.targetMusicVolume = CONTENT.media.musicVolume;
    this.currentMusicVolume = 0;
    this.ducked = false;
    this.fadeRaf = null;
    this.preloaded = false;
  }

  preload() {
    if (this.preloaded || typeof window === 'undefined') return;
    this.preloaded = true;
    const path = CONTENT.media.musicPath;
    if (!path) {
      this.musicFailed = true;
      return;
    }
    try {
      const el = new Audio();
      el.src = path;
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      el.setAttribute('playsinline', '');
      el.addEventListener('canplay', () => {
        this.musicReady = true;
      });
      el.addEventListener('error', () => {
        this.musicFailed = true;
      });
      this.musicEl = el;
    } catch {
      this.musicFailed = true;
    }
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * MUST be called directly inside a user tap/click handler for iOS Safari.
   */
  enableWithMusic() {
    this.preload();
    this.enabled = true;
    this.muted = false;
    this.ensureContext();
    this._startMusicElement();
    this._fadeToTarget();
  }

  enableQuietly() {
    this.preload();
    this.enabled = false;
    this.muted = true;
    this.ensureContext();
    if (this.musicEl && !this.musicEl.paused) {
      this._fadeTo(0, 350, () => {
        this.musicEl?.pause();
      });
    }
  }

  toggleMute() {
    this.preload();
    this.ensureContext();
    if (this.muted || !this.enabled) {
      this.enabled = true;
      this.muted = false;
      this._startMusicElement();
      this._fadeToTarget();
      this.playSoftChime();
    } else {
      this.muted = true;
      this._fadeTo(0, 350);
    }
    return !this.muted;
  }

  setDucked(isDucked) {
    this.ducked = isDucked;
    if (this.enabled && !this.muted) {
      this._fadeToTarget();
    }
  }

  setPaused(isPaused) {
    if (!this.musicEl || this.musicFailed) return;
    if (isPaused) {
      this._fadeTo(0, 280, () => {
        this.musicEl?.pause();
      });
    } else if (this.enabled && !this.muted) {
      this._startMusicElement();
      this._fadeToTarget();
    }
  }

  _startMusicElement() {
    if (!this.musicEl || this.musicFailed) return;
    try {
      const promise = this.musicEl.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {
          // Will gracefully stay silent if MP3 missing or blocked
        });
      }
    } catch {
      this.musicFailed = true;
    }
  }

  _fadeToTarget() {
    const target = this.muted
      ? 0
      : this.ducked
        ? CONTENT.media.letterMusicVolume
        : CONTENT.media.musicVolume;
    this._fadeTo(target, 750);
  }

  _fadeTo(target, durationMs = 600, onDone) {
    if (!this.musicEl || this.musicFailed) {
      onDone?.();
      return;
    }
    if (this.fadeRaf) cancelAnimationFrame(this.fadeRaf);
    const startVol = this.currentMusicVolume;
    const startTime = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const vol = Math.max(0, Math.min(1, startVol + (target - startVol) * eased));
      this.currentMusicVolume = vol;
      try {
        this.musicEl.volume = vol;
      } catch {
        // Ignore read-only volume on certain iOS versions
      }
      if (t < 1) {
        this.fadeRaf = requestAnimationFrame(step);
      } else {
        this.fadeRaf = null;
        onDone?.();
      }
    };
    this.fadeRaf = requestAnimationFrame(step);
  }

  _canPlaySfx() {
    if (!CONTENT.features.enableSubtleSfx || this.muted) return false;
    return !!this.ensureContext();
  }

  playTap() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.08);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playSoftChime(baseFreq = 587.33) {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [baseFreq, baseFreq * 1.25, baseFreq * 1.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      gain.gain.setValueAtTime(0.0001, now + i * 0.06);
      gain.gain.linearRampToValueAtTime(0.032 - i * 0.006, now + i * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.7);
    });
  }

  playStarFound() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.075);
      gain.gain.setValueAtTime(0.0001, now + i * 0.075);
      gain.gain.linearRampToValueAtTime(0.048, now + i * 0.075 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.075 + 0.75);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.075);
      osc.stop(now + i * 0.075 + 0.8);
    });
  }

  playEnvelopeCrack() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // Soft crisp noise burst for wax seal break
    const bufferSize = Math.floor(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.25));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2200, now);
    filter.Q.setValueAtTime(1.8, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    // Warm paper rustle chime
    this.playSoftChime(493.88);
  }

  playPaperUnfold() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.45;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.linearRampToValueAtTime(2600, now + 0.24);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  playFireworkLaunch() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.35);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.018, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  playFireworkBurst(intensity = 0.7) {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Filtered crackle pop
    const len = Math.floor(ctx.sampleRate * 0.42);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100 + intensity * 1200, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.4);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.055 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    // Subtle deep thump
    const bass = ctx.createOscillator();
    const bGain = ctx.createGain();
    bass.type = 'sine';
    bass.frequency.setValueAtTime(110, now);
    bass.frequency.exponentialRampToValueAtTime(38, now + 0.25);
    bGain.gain.setValueAtTime(0.045 * intensity, now);
    bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    bass.connect(bGain);
    bGain.connect(ctx.destination);
    bass.start(now);
    bass.stop(now + 0.28);
  }

  playSoftPop() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Soft airy bubble pop pitch drop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.085);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.07, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    // Delicate sparkling air puff
    const len = Math.floor(ctx.sampleRate * 0.09);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.24));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1600, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.036, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // Subtle soft sparkle chime right behind the burst
    this.playSoftChime(659.25);
  }

  playGlassCrack() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Delicate crystalline fracture tick
    const len = Math.floor(ctx.sampleRate * 0.06);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.14));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3200, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    noise.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    // Subtle glass ping harmonic
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1680 + Math.random() * 620, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.09);
    oGain.gain.setValueAtTime(0.02, now);
    oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playGlassShatter() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Bright airy burst wash
    const len = Math.floor(ctx.sampleRate * 0.55);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(3600, now);
    hp.Q.setValueAtTime(0.7, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.095, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    noise.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    // Cascading magical crystal glass chimes (tinkling shards)
    const freqs = [1567.98, 2093.0, 2637.02, 1975.53, 3135.96, 2349.32, 2793.83];
    freqs.forEach((f, idx) => {
      const start = now + idx * 0.032 + Math.random() * 0.02;
      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, start);
      oGain.gain.setValueAtTime(0.0001, start);
      oGain.gain.linearRampToValueAtTime(0.024, start + 0.008);
      oGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(oGain);
      oGain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.46);
    });
  }

  playHeartbeat(strength = 1) {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const beats = [
      { offset: 0, startFreq: 86, endFreq: 42, vol: 0.14 * strength, dur: 0.18 },
      { offset: 0.17, startFreq: 68, endFreq: 34, vol: 0.1 * strength, dur: 0.16 },
    ];
    beats.forEach((b) => {
      const t = now + b.offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(b.startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(b.endFreq, t + b.dur);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(Math.min(0.24, b.vol), t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + b.dur + 0.06);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + b.dur + 0.08);
    });
  }

  playDoorOpenChime() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    // Warm rising dreamy harp chord matching the slow 1.8s double-door opening
    const notes = [392.0, 493.88, 587.33, 739.99, 987.77];
    notes.forEach((f, i) => {
      const start = now + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.028 - i * 0.003, start + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 1.6);
    });
  }

  playLanternRelease() {
    if (!this._canPlaySfx()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    [392.0, 493.88, 587.33, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.0001, now + i * 0.11);
      gain.gain.linearRampToValueAtTime(0.032, now + i * 0.11 + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 1.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 1.35);
    });
  }
}

export const audioEngine = new AudioEngine();
