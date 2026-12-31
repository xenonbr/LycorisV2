"use client";

import type { TcgRarity } from '@/lib/tcg';

const STORAGE_KEY = 'lycoris_tcg_sfx_muted';

const RARITY_RANK: Record<TcgRarity, number> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  legendary: 5,
};

let sharedCtx: AudioContext | null = null;
let cachedMuted: boolean | null = null;
const muteListeners = new Set<(muted: boolean) => void>();

export function isTcgAudioMuted(): boolean {
  if (cachedMuted !== null) return cachedMuted;
  if (typeof window === 'undefined') return false;
  try {
    cachedMuted = window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    cachedMuted = false;
  }
  return cachedMuted;
}

export function setTcgAudioMuted(muted: boolean): void {
  cachedMuted = muted;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
    } catch {
      // Ignora indisponibilidade do localStorage
    }
  }
  muteListeners.forEach((fn) => {
    try {
      fn(muted);
    } catch {
      // noop
    }
  });
}

export function subscribeTcgAudioMuted(fn: (muted: boolean) => void): () => void {
  muteListeners.add(fn);
  return () => {
    muteListeners.delete(fn);
  };
}

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined' || isTcgAudioMuted()) return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedCtx || sharedCtx.state === 'closed') {
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function playTone(
  ctx: AudioContext,
  opts: {
    type?: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startTime: number;
    duration: number;
    peakGain: number;
    attack?: number;
    detune?: number;
  }
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const attack = opts.attack ?? 0.015;
  const endTime = opts.startTime + opts.duration;

  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.freqStart, opts.startTime);
  if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.freqEnd),
      endTime
    );
  }
  if (opts.detune) {
    osc.detune.setValueAtTime(opts.detune, opts.startTime);
  }

  gain.gain.setValueAtTime(0.0001, opts.startTime);
  gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(opts.startTime);
  osc.stop(endTime + 0.02);
}

/**
 * Tilintar metálico/místico ao comprar um pacotinho na loja.
 */
export function playPackBuySfx(): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [1174.66, 1479.98, 1760.0]; // D6 -> F#6 -> A6
    notes.forEach((freq, i) => {
      const t0 = now + i * 0.065;
      playTone(ctx, {
        type: 'sine',
        freqStart: freq,
        startTime: t0,
        duration: 0.24,
        peakGain: 0.09,
        attack: 0.008,
      });
      playTone(ctx, {
        type: 'triangle',
        freqStart: freq * 2,
        startTime: t0,
        duration: 0.14,
        peakGain: 0.028,
        attack: 0.006,
      });
    });
  } catch {
    // Fallback silencioso
  }
}

/**
 * Rasgo 100% neutro da embalagem metálica/foil (ZERO spoiler antes de virar as cartas).
 */
export function playPackTearSfx(): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1) Rasgo de foil (ruído bandpass subindo de 900Hz para 3400Hz)
    const tearSrc = ctx.createBufferSource();
    tearSrc.buffer = createNoiseBuffer(ctx, 0.34);
    const tearFilter = ctx.createBiquadFilter();
    tearFilter.type = 'bandpass';
    tearFilter.Q.setValueAtTime(1.8, now);
    tearFilter.frequency.setValueAtTime(900, now);
    tearFilter.frequency.exponentialRampToValueAtTime(3400, now + 0.28);

    const tearGain = ctx.createGain();
    tearGain.gain.setValueAtTime(0.0001, now);
    tearGain.gain.linearRampToValueAtTime(0.2, now + 0.03);
    tearGain.gain.linearRampToValueAtTime(0.14, now + 0.17);
    tearGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.33);

    tearSrc.connect(tearFilter);
    tearFilter.connect(tearGain);
    tearGain.connect(ctx.destination);
    tearSrc.start(now);
    tearSrc.stop(now + 0.35);

    // 2) Estalo curto do lacre cedendo
    playTone(ctx, {
      type: 'triangle',
      freqStart: 240,
      freqEnd: 78,
      startTime: now + 0.02,
      duration: 0.12,
      peakGain: 0.12,
      attack: 0.006,
    });

    // 3) Leve whoosh grave ao abrir (~420ms total)
    const whooshSrc = ctx.createBufferSource();
    whooshSrc.buffer = createNoiseBuffer(ctx, 0.26);
    const whooshFilter = ctx.createBiquadFilter();
    whooshFilter.type = 'lowpass';
    whooshFilter.frequency.setValueAtTime(1100, now + 0.16);
    whooshFilter.frequency.exponentialRampToValueAtTime(220, now + 0.42);

    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.0001, now + 0.16);
    whooshGain.gain.linearRampToValueAtTime(0.11, now + 0.22);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    whooshSrc.connect(whooshFilter);
    whooshFilter.connect(whooshGain);
    whooshGain.connect(ctx.destination);
    whooshSrc.start(now + 0.16);
    whooshSrc.stop(now + 0.43);
  } catch {
    // Fallback silencioso
  }
}

/**
 * Whoosh rápido e nítido de papel ao virar ou avançar carta.
 */
export function playCardFlipSfx(): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 0.14);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.5, now);
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(650, now + 0.11);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.14);

    // Clique suave de papel
    playTone(ctx, {
      type: 'triangle',
      freqStart: 420,
      freqEnd: 180,
      startTime: now + 0.01,
      duration: 0.055,
      peakGain: 0.055,
      attack: 0.004,
    });
  } catch {
    // Fallback silencioso
  }
}

/**
 * Riser sutil de aura/suspense durante revealDelayMs (incomum+).
 * Retorna função de cancelamento para interromper se o jogador fechar ou revelar todas.
 */
export function playCardSuspenseSfx(
  rarity: TcgRarity,
  durationMs: number
): () => void {
  if (durationMs <= 0 || rarity === 'common') return () => {};
  try {
    const ctx = getAudioCtx();
    if (!ctx) return () => {};
    const now = ctx.currentTime;
    const dur = Math.max(0.1, durationMs / 1000);

    const intensity =
      rarity === 'legendary'
        ? 1.0
        : rarity === 'epic'
        ? 0.8
        : rarity === 'rare'
        ? 0.58
        : 0.35;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = rarity === 'legendary' || rarity === 'epic' ? 'sawtooth' : 'triangle';
    const startFreq = rarity === 'legendary' ? 140 : rarity === 'epic' ? 175 : 220;
    const endFreq = rarity === 'legendary' ? 740 : rarity === 'epic' ? 620 : 480;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(
      rarity === 'legendary' ? 2800 : 1800,
      now + dur
    );

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.08 * intensity, now + dur * 0.88);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.04);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.06);

    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      try {
        const t = ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), t);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
        osc.stop(t + 0.04);
      } catch {
        // noop
      }
    };
  } catch {
    return () => {};
  }
}

/**
 * 5 assinaturas sonoras distintas ao revelar a face da carta.
 */
export function playCardRevealSfx(rarity: TcgRarity): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (rarity === 'common') {
      // Toque suave de harpa/sine (G4 -> B4)
      [392.0, 493.88].forEach((freq, i) => {
        playTone(ctx, {
          type: 'sine',
          freqStart: freq,
          startTime: now + i * 0.06,
          duration: 0.22,
          peakGain: 0.075,
          attack: 0.012,
        });
      });
      return;
    }

    if (rarity === 'uncommon') {
      // Acorde cristalino ascendente (A4 -> C#5 -> E5)
      [440.0, 554.37, 659.25].forEach((freq, i) => {
        playTone(ctx, {
          type: i === 2 ? 'triangle' : 'sine',
          freqStart: freq,
          startTime: now + i * 0.065,
          duration: 0.31,
          peakGain: 0.085,
          attack: 0.012,
        });
      });
      return;
    }

    if (rarity === 'rare') {
      // Arpejo brilhante de 4 notas (B4 -> D#5 -> F#5 -> B5) com harmônico agudo
      [493.88, 622.25, 739.99, 987.77].forEach((freq, i) => {
        const t0 = now + i * 0.06;
        playTone(ctx, {
          type: 'sine',
          freqStart: freq,
          startTime: t0,
          duration: 0.44,
          peakGain: 0.09,
          attack: 0.012,
        });
        if (i >= 2) {
          playTone(ctx, {
            type: 'triangle',
            freqStart: freq * 2,
            startTime: t0 + 0.01,
            duration: 0.28,
            peakGain: 0.028,
            attack: 0.01,
          });
        }
      });
      return;
    }

    if (rarity === 'epic') {
      // Base grave quente (E3 + B3)
      [164.81, 246.94].forEach((freq) => {
        playTone(ctx, {
          type: 'triangle',
          freqStart: freq,
          startTime: now,
          duration: 0.85,
          peakGain: 0.09,
          attack: 0.04,
        });
      });
      // Acorde místico (E4 -> G#4 -> B4 -> E5 -> G#5) com shimmer
      [329.63, 415.3, 493.88, 659.25, 830.61].forEach((freq, i) => {
        const t0 = now + 0.03 + i * 0.07;
        playTone(ctx, {
          type: i % 2 === 0 ? 'sine' : 'triangle',
          freqStart: freq,
          startTime: t0,
          duration: 0.62,
          peakGain: 0.09,
          attack: 0.02,
          detune: i % 2 === 0 ? 4 : -4,
        });
      });
      playTone(ctx, {
        type: 'sine',
        freqStart: 1661.22,
        startTime: now + 0.24,
        duration: 0.56,
        peakGain: 0.03,
        attack: 0.04,
      });
      return;
    }

    // Legendary (Carmesim): impacto grave suave + fanfarra majestosa + brilho sustentado
    playTone(ctx, {
      type: 'sine',
      freqStart: 130.81,
      freqEnd: 65.41,
      startTime: now,
      duration: 0.65,
      peakGain: 0.19,
      attack: 0.012,
    });
    playTone(ctx, {
      type: 'triangle',
      freqStart: 196.0,
      startTime: now + 0.04,
      duration: 1.15,
      peakGain: 0.085,
      attack: 0.045,
    });

    const fanfare = [261.63, 392.0, 523.25, 659.25, 783.99, 987.77, 1046.5];
    fanfare.forEach((freq, i) => {
      const t0 = now + 0.04 + i * 0.08;
      const isLast = i === fanfare.length - 1;
      playTone(ctx, {
        type: i % 2 === 0 ? 'triangle' : 'sine',
        freqStart: freq,
        startTime: t0,
        duration: isLast ? 0.92 : 0.62,
        peakGain: isLast ? 0.11 : 0.09,
        attack: 0.018,
      });
      if (i >= 4) {
        playTone(ctx, {
          type: 'sine',
          freqStart: freq * 2,
          startTime: t0 + 0.02,
          duration: isLast ? 0.9 : 0.5,
          peakGain: 0.032,
          attack: 0.03,
          detune: 5,
        });
      }
    });

    // Shimmer dourado sustentado
    playTone(ctx, {
      type: 'sine',
      freqStart: 2093.0,
      startTime: now + 0.42,
      duration: 0.85,
      peakGain: 0.03,
      attack: 0.08,
      detune: -5,
    });
  } catch {
    // Fallback silencioso
  }
}

/**
 * Fragmentação cristalina + tilintar de moedas ao desencantar carta repetida.
 */
export function playDisenchantSfx(): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Fragmentação descendente
    [1318.51, 987.77, 739.99].forEach((freq, i) => {
      playTone(ctx, {
        type: 'triangle',
        freqStart: freq,
        freqEnd: freq * 0.72,
        startTime: now + i * 0.035,
        duration: 0.16,
        peakGain: 0.065,
        attack: 0.008,
      });
    });

    // 2 tilintares de moedas recebidas
    [1567.98, 2093.0].forEach((freq, i) => {
      playTone(ctx, {
        type: 'sine',
        freqStart: freq,
        startTime: now + 0.12 + i * 0.075,
        duration: 0.24,
        peakGain: 0.08,
        attack: 0.006,
      });
    });
  } catch {
    // Fallback silencioso
  }
}

/**
 * Selo de envio de proposta de troca P2P (E5 -> A5).
 */
export function playTradeSendSfx(): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    playTone(ctx, {
      type: 'sine',
      freqStart: 659.25,
      startTime: now,
      duration: 0.18,
      peakGain: 0.08,
      attack: 0.01,
    });
    playTone(ctx, {
      type: 'triangle',
      freqStart: 880.0,
      startTime: now + 0.07,
      duration: 0.25,
      peakGain: 0.075,
      attack: 0.012,
    });
  } catch {
    // Fallback silencioso
  }
}

/**
 * Resolução harmônica celebratória ao aceitar troca P2P (C5 -> E5 -> G5 -> C6).
 */
export function playTradeAcceptSfx(): void {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      playTone(ctx, {
        type: i === 3 ? 'triangle' : 'sine',
        freqStart: freq,
        startTime: now + i * 0.065,
        duration: i === 3 ? 0.45 : 0.3,
        peakGain: i === 3 ? 0.095 : 0.08,
        attack: 0.012,
      });
    });
  } catch {
    // Fallback silencioso
  }
}

export function getHighestRarity(rarities: TcgRarity[]): TcgRarity {
  let best: TcgRarity = 'common';
  for (const r of rarities) {
    if ((RARITY_RANK[r] ?? 0) > (RARITY_RANK[best] ?? 0)) {
      best = r;
    }
  }
  return best;
}
