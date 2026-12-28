"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PackageCheck, Sparkles, Volume2, VolumeX, X } from 'lucide-react';
import { GRIMOIRE_RELIC_MAP, isValidRelicKey } from '@/lib/grimoire';
import { GrimoireRelicIcon, LycorisPetalIcon } from './GrimoireIcons';

export type LootboxRarity = 'curse' | 'defense' | 'buff' | 'legendary';

export interface LootboxDropPayload {
  relicKey: string;
  title: string;
  subtitle?: string;
  category?: LootboxRarity;
  discountPercent?: number | null;
  pointsPrize?: number | null;
  isJackpot?: boolean;
  bonusPoints?: number | null;
  currencyName?: string;
  currencyIconUrl?: string | null;
  isTest?: boolean;
}

interface GrimoireLootboxOverlayProps {
  drop: LootboxDropPayload | null;
  onClose: () => void;
}

const RARITY_THEMES: Record<
  LootboxRarity,
  {
    label: string;
    primary: string;
    secondary: string;
    glow: string;
    badgeCls: string;
    cardBorderCls: string;
    btnCls: string;
    chameleon?: boolean;
  }
> = {
  curse: {
    label: 'Relíquia de Maldição',
    primary: '#E11D48',
    secondary: '#FB7185',
    glow: 'rgba(225, 29, 72, 0.65)',
    badgeCls: 'bg-rose-950/90 border-rose-400/70 text-rose-200',
    cardBorderCls: 'border-rose-500/60 shadow-[0_0_40px_rgba(225,29,72,0.35)]',
    btnCls:
      'bg-gradient-to-r from-rose-700 via-lycoris-600 to-rose-700 hover:brightness-110 shadow-rose-900/50',
  },
  defense: {
    label: 'Relíquia de Defesa',
    primary: '#10B981',
    secondary: '#38BDF8',
    glow: 'rgba(16, 185, 129, 0.6)',
    badgeCls: 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200',
    cardBorderCls: 'border-emerald-400/60 shadow-[0_0_40px_rgba(16,185,129,0.3)]',
    btnCls:
      'bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 hover:brightness-110 shadow-emerald-900/50',
  },
  buff: {
    label: 'Relíquia de Buff',
    primary: '#DAAF37',
    secondary: '#FDE68A',
    glow: 'rgba(218, 175, 55, 0.65)',
    badgeCls: 'bg-amber-950/90 border-gothic-gold/80 text-gothic-gold',
    cardBorderCls: 'border-gothic-gold/70 shadow-[0_0_42px_rgba(218,175,55,0.35)]',
    btnCls:
      'bg-gradient-to-r from-amber-600 via-yellow-500 to-amber-600 text-zinc-950 hover:brightness-110 shadow-amber-900/50',
  },
  legendary: {
    label: 'Drop Lendário',
    primary: '#F472B6',
    secondary: '#38BDF8',
    glow: 'rgba(244, 114, 182, 0.72)',
    badgeCls: 'bg-black/85 border-fuchsia-300/80 text-white lyc-loot-chameleon-text',
    cardBorderCls: 'border-white/60 shadow-[0_0_52px_rgba(168,85,247,0.5)]',
    btnCls:
      'bg-gradient-to-r from-fuchsia-600 via-amber-400 to-cyan-500 text-zinc-950 hover:brightness-110 shadow-fuchsia-900/50',
    chameleon: true,
  },
};

function resolveRarity(drop: LootboxDropPayload): LootboxRarity {
  if (drop.category) return drop.category;
  if (drop.isJackpot) return 'legendary';
  if (drop.pointsPrize && drop.pointsPrize > 0) return 'buff';
  if (drop.relicKey === 'crimson_jester') return 'legendary';
  if (drop.relicKey === 'merchant_seal') return 'buff';
  if (isValidRelicKey(drop.relicKey)) {
    const cat = GRIMOIRE_RELIC_MAP[drop.relicKey].category;
    if (cat === 'curse' || cat === 'defense' || cat === 'buff') return cat;
  }
  return 'buff';
}

function playChestLatchSound() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Estalo neutro da tampa abrindo (igual para todas as raridades)
    const latchOsc = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latchOsc.type = 'triangle';
    latchOsc.frequency.setValueAtTime(190, now);
    latchOsc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
    latchGain.gain.setValueAtTime(0.001, now);
    latchGain.gain.linearRampToValueAtTime(0.14, now + 0.015);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    latchOsc.connect(latchGain);
    latchGain.connect(ctx.destination);
    latchOsc.start(now);
    latchOsc.stop(now + 0.18);

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Fallback silencioso se o navegador bloquear Web Audio
  }
}

function playChestRevealSound(rarity: LootboxRarity) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Acorde mágico de revelação por raridade (tocado somente ao revelar!)
    const notes =
      rarity === 'legendary'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : rarity === 'buff'
        ? [440, 554.37, 659.25, 880]
        : rarity === 'defense'
        ? [392, 493.88, 587.33, 783.99]
        : [329.63, 392, 493.88, 659.25];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + i * 0.07;
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(rarity === 'legendary' ? 0.09 : 0.07, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.7);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Fallback silencioso se o navegador bloquear Web Audio
  }
}

const PARTICLES = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * 360;
  const dist = 85 + (i % 4) * 34;
  const rad = (angle * Math.PI) / 180;
  return {
    id: i,
    tx: Math.round(Math.cos(rad) * dist),
    ty: Math.round(Math.sin(rad) * dist) - 42,
    size: 4 + (i % 3) * 3,
    delay: (i % 5) * 0.06,
  };
});

export default function GrimoireLootboxOverlay({
  drop,
  onClose,
}: GrimoireLootboxOverlayProps) {
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState<'closed' | 'opening' | 'revealed'>('closed');
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const rarity = useMemo(() => (drop ? resolveRarity(drop) : 'buff'), [drop]);
  const theme = RARITY_THEMES[rarity];
  const isRevealed = phase === 'revealed';

  // Reset sempre que um novo drop abrir + preload da arte aberta
  useEffect(() => {
    if (!drop) return;
    setPhase('closed');
    if (typeof window !== 'undefined') {
      const preload = new window.Image();
      preload.src = '/icons/grimoire/lootbox_open.webp';
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [drop]);

  // Trava scroll da página de fundo enquanto aberto
  useEffect(() => {
    if (!drop) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drop, onClose]);

  const handleOpenChest = useCallback(() => {
    if (phase !== 'closed') return;
    setPhase('opening');
    if (!mutedRef.current) playChestLatchSound();
    timerRef.current = setTimeout(() => {
      setPhase('revealed');
      if (!mutedRef.current) playChestRevealSound(rarity);
    }, 520);
  }, [phase, rarity]);

  if (!drop || !mounted) return null;

  const hasBonusPoints = Boolean(drop.bonusPoints && drop.bonusPoints > 0);
  const isPointsPrize = Boolean(drop.pointsPrize && drop.pointsPrize > 0);
  const currencyName = drop.currencyName || 'Lycoris';
  const relicMeta = isValidRelicKey(drop.relicKey) ? GRIMOIRE_RELIC_MAP[drop.relicKey] : null;
  const resolvedLabel = isPointsPrize
    ? drop.isJackpot
      ? `Jackpot de ${currencyName}`
      : `Tesouro em ${currencyName}`
    : drop.relicKey === 'merchant_seal' && drop.discountPercent
    ? `Selo (-${drop.discountPercent}% OFF)`
    : theme.label;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] overflow-y-auto flex items-center justify-center p-4 bg-black/90 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Baú do Grimório"
    >
      <style>{`
        @keyframes lyc-loot-shake {
          0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
          15% { transform: translate3d(-4px, -2px, 0) rotate(-2deg) scale(1.02); }
          30% { transform: translate3d(4px, 0, 0) rotate(2deg) scale(1.02); }
          45% { transform: translate3d(-3px, -3px, 0) rotate(-1.5deg) scale(1.03); }
          60% { transform: translate3d(3px, 0, 0) rotate(1.5deg) scale(1.03); }
          75% { transform: translate3d(-1px, -1px, 0) rotate(-0.5deg) scale(1.01); }
        }
        @keyframes lyc-loot-rattle-fast {
          0% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1); }
          20% { transform: translate3d(-7px, -4px, 0) rotate(-4deg) scale(1.06); }
          40% { transform: translate3d(7px, -2px, 0) rotate(4deg) scale(1.09); }
          60% { transform: translate3d(-6px, -6px, 0) rotate(-3deg) scale(1.11); }
          80% { transform: translate3d(5px, -3px, 0) rotate(2deg) scale(1.07); }
          100% { transform: translate3d(0, 0, 0) rotate(0deg) scale(1.04); }
        }
        @keyframes lyc-loot-burst-flash {
          0% { opacity: 0; transform: scale(0.3); }
          35% { opacity: 0.95; transform: scale(1.35); }
          100% { opacity: 0; transform: scale(2.1); }
        }
        @keyframes lyc-loot-rise {
          0% { opacity: 0; transform: translate3d(0, 96px, 0) scale(0.28); }
          60% { opacity: 1; transform: translate3d(0, -14px, 0) scale(1.08); }
          100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1); }
        }
        @keyframes lyc-loot-bonus-arc {
          0% { opacity: 0; transform: translate3d(-32px, 82px, 0) scale(0.3) rotate(-14deg); }
          65% { opacity: 1; transform: translate3d(8px, -10px, 0) scale(1.05) rotate(6deg); }
          100% { opacity: 1; transform: translate3d(0, 0, 0) scale(1) rotate(3deg); }
        }
        @keyframes lyc-loot-float {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
        @keyframes lyc-loot-rays {
          0% { transform: rotate(0deg) scale(1); opacity: 0.45; }
          50% { transform: rotate(180deg) scale(1.08); opacity: 0.72; }
          100% { transform: rotate(360deg) scale(1); opacity: 0.45; }
        }
        @keyframes lyc-loot-particle {
          0% { opacity: 1; transform: translate3d(0, 0, 0) scale(0.6); }
          100% { opacity: 0; transform: translate3d(var(--tx), var(--ty), 0) scale(1.35); }
        }
        @keyframes lyc-loot-chameleon {
          0% { filter: hue-rotate(0deg) saturate(1.25); }
          100% { filter: hue-rotate(360deg) saturate(1.25); }
        }
        .lyc-loot-chameleon-hue {
          animation: lyc-loot-chameleon 4.5s linear infinite;
        }
        .lyc-loot-chameleon-text {
          background: linear-gradient(90deg, #f472b6, #facc15, #34d399, #38bdf8, #c084fc, #f472b6);
          background-size: 260% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: lyc-loot-chameleon-bg 3.2s linear infinite;
        }
        @keyframes lyc-loot-chameleon-bg {
          0% { background-position: 0% 50%; }
          100% { background-position: 260% 50%; }
        }
        @media (prefers-reduced-motion: reduce) {
          .lyc-loot-anim {
            animation: none !important;
          }
        }
      `}</style>

      {/* Botões superiores (Áudio & Fechar / Pular) */}
      <div className="fixed top-4 right-4 z-[130] flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          title={muted ? 'Ativar efeito sonoro' : 'Silenciar efeito sonoro'}
          className="p-2.5 rounded-full bg-zinc-950/85 border border-zinc-700/80 text-zinc-300 hover:text-white hover:border-zinc-500 transition-colors"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Fechar"
          className="p-2.5 rounded-full bg-zinc-950/85 border border-zinc-700/80 text-zinc-300 hover:text-white hover:border-zinc-500 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Glow de fundo suave em tela cheia (sem borda circular dura e sem spoiler antes de revelar) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {!isRevealed ? (
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 48%, rgba(218, 175, 55, 0.22) 0%, rgba(161, 161, 170, 0.08) 38%, transparent 68%)',
            }}
          />
        ) : (
          <div
            className={`absolute inset-0 transition-opacity duration-500 ${
              theme.chameleon ? 'lyc-loot-chameleon-hue lyc-loot-anim' : ''
            }`}
            style={{
              opacity: 0.72,
              background: theme.chameleon
                ? 'conic-gradient(from 0deg at 50% 48%, #ec4899, #f59e0b, #10b981, #38bdf8, #a855f7, #ec4899)'
                : `radial-gradient(circle at 50% 48%, ${theme.glow} 0%, transparent 68%)`,
              maskImage: 'radial-gradient(circle at 50% 48%, rgba(0,0,0,0.85) 0%, transparent 68%)',
              WebkitMaskImage:
                'radial-gradient(circle at 50% 48%, rgba(0,0,0,0.85) 0%, transparent 68%)',
            }}
          />
        )}
      </div>

      {/* Palco Central */}
      <div className="relative my-auto w-full max-w-md flex flex-col items-center text-center select-none">
        {/* Raios de luz estilo lootbox (ativados na revelação) */}
        {isRevealed && (
          <div
            className={`pointer-events-none absolute top-[18%] left-1/2 -translate-x-1/2 -translate-y-1/2 w-[380px] h-[380px] sm:w-[460px] sm:h-[460px] rounded-full lyc-loot-anim ${
              theme.chameleon ? 'lyc-loot-chameleon-hue' : ''
            }`}
            style={{
              background: theme.chameleon
                ? 'repeating-conic-gradient(from 0deg, rgba(244,114,182,0.34) 0deg 14deg, transparent 14deg 30deg, rgba(56,189,248,0.3) 30deg 44deg, transparent 44deg 60deg)'
                : `repeating-conic-gradient(from 0deg, ${theme.glow} 0deg 14deg, transparent 14deg 32deg)`,
              maskImage: 'radial-gradient(circle, rgba(0,0,0,0.9) 18%, transparent 70%)',
              WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,0.9) 18%, transparent 70%)',
              animation: 'lyc-loot-rays 14s linear infinite',
            }}
          />
        )}

        {/* Flash neutro de explosão ao abrir (sem spoiler da raridade) */}
        {phase === 'opening' && (
          <div
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-56 h-56 rounded-full"
            style={{
              background:
                'radial-gradient(circle, #ffffff 0%, #fde68a 40%, rgba(218,175,55,0.45) 65%, transparent 82%)',
              animation: 'lyc-loot-burst-flash 0.55s ease-out forwards',
            }}
          />
        )}

        {/* Cabeçalho discreto */}
        <div className="relative z-20 mb-2 flex flex-col items-center gap-1.5">
          {drop.isTest && (
            <span className="px-2.5 py-0.5 rounded-full bg-zinc-900/90 border border-zinc-700 text-[10px] font-bold uppercase tracking-wider text-zinc-300">
              Pré-visualização Admin
            </span>
          )}
          <span
            className={`px-3 py-1 rounded-full border text-[10px] sm:text-[11px] font-black uppercase tracking-widest inline-flex items-center gap-1.5 ${
              isRevealed
                ? theme.badgeCls
                : 'bg-zinc-900/90 border-zinc-600/70 text-zinc-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            {!isRevealed ? 'Tesouro do Grimório' : resolvedLabel}
          </span>
        </div>

        {/* Item revelado saindo de dentro do baú (+ bônus opcional ao lado) */}
        <div className="relative z-20 w-full min-h-[150px] sm:min-h-[172px] flex items-end justify-center mb-[-28px] sm:mb-[-34px]">
          {phase === 'revealed' && (
            <>
              {/* Partículas mágicas saindo da boca do baú */}
              <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2">
                {PARTICLES.map((p) => (
                  <span
                    key={p.id}
                    className="block rounded-full lyc-loot-anim"
                    style={
                      {
                        position: 'absolute',
                        width: p.size,
                        height: p.size,
                        backgroundColor:
                          p.id % 2 === 0 ? theme.secondary : theme.primary,
                        boxShadow: `0 0 10px ${theme.glow}`,
                        ['--tx' as string]: `${p.tx}px`,
                        ['--ty' as string]: `${p.ty}px`,
                        animation: `lyc-loot-particle 1.15s ease-out ${p.delay}s forwards`,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>

              {/* Relíquia Principal no centro */}
              <div
                className="relative flex flex-col items-center lyc-loot-anim"
                style={{ animation: 'lyc-loot-rise 0.62s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
              >
                <div
                  className="lyc-loot-anim"
                  style={{ animation: 'lyc-loot-float 2.8s ease-in-out 0.65s infinite' }}
                >
                  <div
                    className={`w-28 h-28 sm:w-32 sm:h-32 rounded-3xl p-1.5 bg-zinc-950/90 border-2 ${theme.cardBorderCls} overflow-hidden relative`}
                    style={
                      theme.chameleon
                        ? {
                            background:
                              'linear-gradient(135deg, #ec4899, #f59e0b, #10b981, #38bdf8, #a855f7)',
                          }
                        : undefined
                    }
                  >
                    <div className="w-full h-full rounded-[20px] bg-zinc-950 overflow-hidden flex flex-col items-center justify-center p-2">
                      {isPointsPrize ? (
                        <>
                          {drop.currencyIconUrl ? (
                            <img
                              src={drop.currencyIconUrl}
                              alt={currencyName}
                              className="w-14 h-14 sm:w-16 sm:h-16 object-contain drop-shadow-[0_0_16px_rgba(218,175,55,0.6)]"
                            />
                          ) : (
                            <LycorisPetalIcon className="w-14 h-14 sm:w-16 sm:h-16 drop-shadow-[0_0_16px_rgba(218,175,55,0.6)]" />
                          )}
                          <span
                            className={`mt-1 font-mono text-sm sm:text-base font-black leading-none ${
                              theme.chameleon ? 'lyc-loot-chameleon-text' : 'text-gothic-gold'
                            }`}
                          >
                            +{Number(drop.pointsPrize).toLocaleString('pt-BR')}
                          </span>
                        </>
                      ) : (
                        <GrimoireRelicIcon
                          relicKey={drop.relicKey}
                          alt={drop.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Bônus de Pontos combinado voando ao lado do baú */}
              {hasBonusPoints && (
                <div
                  className="absolute right-2 sm:right-6 bottom-6 sm:bottom-8 lyc-loot-anim"
                  style={{
                    animation:
                      'lyc-loot-bonus-arc 0.68s cubic-bezier(0.22, 1, 0.36, 1) 0.14s both',
                  }}
                >
                  <div className="px-3 py-2 rounded-2xl bg-gradient-to-br from-amber-950/95 to-zinc-950/95 border border-gothic-gold/80 shadow-[0_0_24px_rgba(218,175,55,0.45)] flex items-center gap-1.5">
                    {drop.currencyIconUrl ? (
                      <img
                        src={drop.currencyIconUrl}
                        alt={currencyName}
                        className="w-5 h-5 object-contain shrink-0"
                      />
                    ) : (
                      <LycorisPetalIcon className="w-5 h-5 shrink-0" />
                    )}
                    <div className="text-left leading-tight">
                      <p className="text-xs font-mono font-black text-gothic-gold">
                        +{Number(drop.bonusPoints).toLocaleString('pt-BR')}
                      </p>
                      <p className="text-[9px] uppercase tracking-wider font-bold text-amber-200/80">
                        Bônus {currencyName}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Baú Gótico (fechado -> abrindo -> aberto) */}
        <button
          type="button"
          onClick={handleOpenChest}
          disabled={phase !== 'closed'}
          className={`relative z-10 w-[235px] h-[235px] sm:w-[270px] sm:h-[270px] flex items-center justify-center focus:outline-none ${
            phase === 'closed' ? 'cursor-pointer group' : 'cursor-default'
          }`}
          aria-label={phase === 'closed' ? 'Toque para abrir o baú' : 'Baú aberto'}
        >
          {/* Feixe vertical saindo de dentro do baú aberto */}
          {phase === 'revealed' && (
            <div
              className="pointer-events-none absolute bottom-[42%] left-1/2 -translate-x-1/2 w-[58%] h-[220px] blur-xl opacity-75"
              style={{
                background: theme.chameleon
                  ? 'linear-gradient(to top, #f472b6, #fde047, #38bdf8, transparent)'
                  : `linear-gradient(to top, ${theme.primary}, ${theme.secondary}, transparent)`,
                clipPath: 'polygon(18% 100%, 82% 100%, 100% 0%, 0% 0%)',
              }}
            />
          )}

          <img
            src={
              phase === 'revealed'
                ? '/icons/grimoire/lootbox_open.webp'
                : '/icons/grimoire/lootbox_closed.webp'
            }
            alt={phase === 'revealed' ? 'Baú do Grimório aberto' : 'Baú do Grimório fechado'}
            draggable={false}
            className={`relative z-10 w-full h-full object-contain drop-shadow-[0_18px_35px_rgba(0,0,0,0.8)] transition-transform duration-300 lyc-loot-anim ${
              phase === 'closed' ? 'group-hover:scale-[1.04]' : ''
            }`}
            style={
              phase === 'closed'
                ? { animation: 'lyc-loot-shake 2.4s ease-in-out infinite' }
                : phase === 'opening'
                ? { animation: 'lyc-loot-rattle-fast 0.52s ease-in-out forwards' }
                : undefined
            }
          />
        </button>

        {/* Texto e Botão de Ação */}
        <div className="relative z-20 -mt-1 w-full rounded-2xl bg-zinc-950/90 border border-zinc-800/90 p-4 space-y-3 shadow-2xl">
          {phase === 'closed' ? (
            <>
              <div className="space-y-1">
                <h3 className="font-serif text-lg sm:text-xl font-black text-white">
                  Você recebeu um Baú do Grimório!
                </h3>
                <p className="text-xs text-zinc-400">
                  Toque no baú acima para revelar a recompensa da sua ofensiva.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenChest}
                className="w-full py-2.5 px-5 rounded-xl bg-gradient-to-r from-amber-600 via-lycoris-600 to-amber-600 hover:brightness-110 text-white text-sm font-black tracking-wide inline-flex items-center justify-center gap-2 shadow-lg shadow-lycoris-900/40 transition-all"
              >
                <Sparkles className="w-4 h-4 shrink-0" />
                Abrir Baú
              </button>
            </>
          ) : phase === 'opening' ? (
            <div className="py-3">
              <p className="font-serif text-base font-bold text-gothic-gold animate-pulse">
                Destrancando o selo do baú...
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h3
                  className={`font-serif text-lg sm:text-xl font-black ${
                    theme.chameleon ? 'lyc-loot-chameleon-text' : 'text-white'
                  }`}
                >
                  {drop.title}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {drop.subtitle ||
                    relicMeta?.tagline ||
                    'Relíquia guardada diretamente na sua mochila do Grimório!'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className={`w-full py-2.5 px-5 rounded-xl text-sm font-black tracking-wide inline-flex items-center justify-center gap-2 shadow-lg transition-all ${theme.btnCls} ${
                  rarity === 'buff' || rarity === 'legendary' ? 'text-zinc-950' : 'text-white'
                }`}
              >
                <PackageCheck className="w-4 h-4 shrink-0" />
                {isPointsPrize ? 'Coletar Pontos' : 'Guardar na Mochila'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
