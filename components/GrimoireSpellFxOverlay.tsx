"use client";

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link2, Sparkles } from 'lucide-react';
import { GRIMOIRE_RELIC_MAP, GrimoireRelicKey } from '@/lib/grimoire';
import { GrimoireRelicIcon, LycorisFlameIcon, LycorisPetalIcon } from './GrimoireIcons';

export interface SpellFxTrigger {
  id: number;
  relicKey: GrimoireRelicKey;
  title: string;
  subtitle?: string;
  variant?: 'default' | 'ally_save' | 'veil_shatter' | 'empty_bag';
}

interface GrimoireSpellFxOverlayProps {
  fx: SpellFxTrigger | null;
  onDone: () => void;
}

const ORBIT_ANGLES = Array.from({ length: 16 }, (_, i) => i * 22.5);
const DRAIN_RAYS = Array.from({ length: 12 }, (_, i) => i * 30);
const FALL_PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 19 + 5) % 94}%`,
  delay: `${(i % 6) * 0.14}s`,
  dur: `${1.35 + (i % 4) * 0.22}s`,
  size: 14 + (i % 3) * 6,
}));
const RISE_BUBBLES = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 17 + 4) % 92}%`,
  delay: `${(i % 5) * 0.14}s`,
  dur: `${1.2 + (i % 4) * 0.25}s`,
  size: 8 + (i % 4) * 5,
}));

export default function GrimoireSpellFxOverlay({ fx, onDone }: GrimoireSpellFxOverlayProps) {
  useEffect(() => {
    if (!fx) return;
    const durationMs = fx.relicKey === 'fog_curse' ? 2350 : 2100;
    const timer = window.setTimeout(() => {
      onDone();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [fx, onDone]);

  if (!fx || typeof document === 'undefined') return null;

  const meta = GRIMOIRE_RELIC_MAP[fx.relicKey];
  const key = fx.relicKey;

  return createPortal(
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[180] pointer-events-none overflow-hidden select-none flex items-center justify-center"
    >
      <style>{`
        @keyframes lyc-fx-fade {
          0% { opacity: 0; }
          12% { opacity: 1; }
          80% { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes lyc-badge-pop {
          0% { opacity: 0; transform: scale(0.72) translateY(18px); }
          18% { opacity: 1; transform: scale(1.04) translateY(0); }
          30% { transform: scale(1); }
          82% { opacity: 1; transform: scale(1) translateY(0); }
          100% { opacity: 0; transform: scale(0.92) translateY(-10px); }
        }
        @keyframes lyc-orbit-spin {
          0% { transform: rotate(0deg) scale(0.75); opacity: 0; }
          20% { opacity: 1; }
          85% { opacity: 1; }
          100% { transform: rotate(220deg) scale(1.18); opacity: 0; }
        }
        @keyframes lyc-suck-in {
          0% { transform: rotate(var(--a)) translateX(46vmax) scale(1.2); opacity: 0; }
          22% { opacity: 0.95; }
          88% { transform: rotate(var(--a)) translateX(18px) scale(0.45); opacity: 0.9; }
          100% { transform: rotate(var(--a)) translateX(0px) scale(0.1); opacity: 0; }
        }
        @keyframes lyc-slash {
          0% { transform: translate(-60%, -60%) rotate(-32deg) scaleX(0.1); opacity: 0; }
          28% { transform: translate(0%, 0%) rotate(-32deg) scaleX(1.3); opacity: 1; }
          65% { transform: translate(18%, 18%) rotate(-32deg) scaleX(1.1); opacity: 0.35; }
          100% { transform: translate(35%, 35%) rotate(-32deg) scaleX(0.5); opacity: 0; }
        }
        @keyframes lyc-fog-in {
          0% { opacity: 0; transform: scale(1.22); }
          30% { opacity: 0.92; transform: scale(1.02); }
          72% { opacity: 0.88; transform: scale(1); }
          100% { opacity: 0; transform: scale(1.1); }
        }
        @keyframes lyc-mirror-sweep {
          0% { transform: translateX(-140%) skewX(-28deg); opacity: 0; }
          25% { opacity: 1; }
          60% { transform: translateX(140%) skewX(-28deg); opacity: 0.9; }
          100% { transform: translateX(180%) skewX(-28deg); opacity: 0; }
        }
        @keyframes lyc-ripple {
          0% { transform: scale(0.25); opacity: 0.95; }
          100% { transform: scale(3.2); opacity: 0; }
        }
        @keyframes lyc-snow-fall {
          0% { transform: translateY(-10vh) rotate(0deg); opacity: 0; }
          18% { opacity: 0.95; }
          85% { opacity: 0.85; }
          100% { transform: translateY(108vh) rotate(260deg); opacity: 0; }
        }
        @keyframes lyc-mana-rise {
          0% { transform: translateY(18vh) scale(0.6); opacity: 0; }
          25% { opacity: 0.95; }
          85% { opacity: 0.7; }
          100% { transform: translateY(-88vh) scale(1.3); opacity: 0; }
        }
        @keyframes lyc-chain-left {
          0% { transform: translateX(-110%) rotate(22deg); opacity: 0; }
          30% { transform: translateX(0%) rotate(22deg); opacity: 1; }
          80% { transform: translateX(0%) rotate(22deg); opacity: 0.9; }
          100% { transform: translateX(-20%) rotate(22deg); opacity: 0; }
        }
        @keyframes lyc-chain-right {
          0% { transform: translateX(110%) rotate(-22deg); opacity: 0; }
          30% { transform: translateX(0%) rotate(-22deg); opacity: 1; }
          80% { transform: translateX(0%) rotate(-22deg); opacity: 0.9; }
          100% { transform: translateX(20%) rotate(-22deg); opacity: 0; }
        }
        @keyframes lyc-eclipse-moon {
          0% { transform: translateX(-52px) scale(0.95); opacity: 0.2; }
          42% { transform: translateX(0px) scale(1); opacity: 1; }
          82% { transform: translateX(0px) scale(1.03); opacity: 1; }
          100% { transform: translateX(18px) scale(0.92); opacity: 0; }
        }
        @keyframes lyc-stamp {
          0% { transform: scale(2.1) rotate(-18deg); opacity: 0; }
          26% { transform: scale(0.95) rotate(3deg); opacity: 1; }
          38% { transform: scale(1.02) rotate(0deg); opacity: 1; }
          82% { transform: scale(1) rotate(0deg); opacity: 1; }
          100% { transform: scale(0.88) rotate(6deg); opacity: 0; }
        }
        @keyframes lyc-swipe-steal {
          0% { transform: translateX(65vw) scale(0.8); opacity: 0; }
          32% { transform: translateX(0vw) scale(1.2); opacity: 1; }
          55% { transform: translateX(-4vw) scale(1.05); opacity: 1; }
          100% { transform: translateX(-70vw) scale(0.75); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .lyc-fx-anim { animation-duration: 0.45s !important; }
        }
      `}</style>

      {/* 1) CEIFADOR DE OFENSIVA: aura de drenagem + corte de foice + chamas puxadas */}
      {key === 'reaper_streak' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              'radial-gradient(circle at center, rgba(225,29,72,0.18) 0%, rgba(127,29,29,0.52) 55%, rgba(9,9,13,0.88) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          <div
            className="absolute left-1/2 top-1/2 w-[140vmax] h-2 -ml-[70vmax] -mt-1 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #fb7185 35%, #fff 50%, #e11d48 65%, transparent 100%)',
              boxShadow: '0 0 36px 8px rgba(225,29,72,0.9)',
              animation: 'lyc-slash 1.4s cubic-bezier(0.22,1,0.36,1) forwards',
            }}
          />
          {DRAIN_RAYS.map((deg) => (
            <span
              key={deg}
              className="absolute left-1/2 top-1/2 text-lg"
              style={
                {
                  '--a': `${deg}deg`,
                  animation: `lyc-suck-in 1.65s ease-in ${(deg % 90) * 0.004}s forwards`,
                } as React.CSSProperties
              }
            >
              <LycorisFlameIcon className="w-6 h-6" />
            </span>
          ))}
        </div>
      )}

      {/* 2) SANGUESSUGA CARMESIM: sucção carmesim + partículas de drenagem convergindo */}
      {key === 'crimson_leech' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              'radial-gradient(circle at center, rgba(190,18,60,0.42) 0%, rgba(45,6,18,0.55) 60%, rgba(9,9,13,0.85) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          {DRAIN_RAYS.map((deg, idx) => (
            <div
              key={deg}
              className="absolute left-1/2 top-1/2 flex items-center gap-1.5"
              style={
                {
                  '--a': `${deg}deg`,
                  animation: `lyc-suck-in 1.65s cubic-bezier(0.4,0,0.85,1) ${(idx % 4) * 0.1}s forwards`,
                } as React.CSSProperties
              }
            >
              <span className="w-8 h-1.5 rounded-full bg-gradient-to-r from-transparent via-rose-500 to-red-300 shadow-[0_0_16px_rgba(244,63,94,0.95)]" />
              {idx % 2 === 0 ? (
                <GrimoireRelicIcon
                  relicKey="crimson_leech"
                  className="w-6 h-6 rounded-full object-cover ring-1 ring-rose-400/70"
                />
              ) : (
                <span className="w-3 h-4 rounded-b-full rounded-t-[2px] bg-gradient-to-b from-rose-400 to-red-700 shadow-[0_0_14px_rgba(225,29,72,0.95)] rotate-12" />
              )}
            </div>
          ))}
        </div>
      )}

      {/* 3) NÉVOA DO ESQUECIMENTO: névoa densa roxa/escura cobrindo e escurecendo toda a tela */}
      {key === 'fog_curse' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              'radial-gradient(circle at 20% 25%, rgba(147,51,234,0.45), transparent 55%), radial-gradient(circle at 80% 75%, rgba(88,28,135,0.58), transparent 55%), rgba(7,4,14,0.86)',
            backdropFilter: 'blur(4px)',
            animation: 'lyc-fog-in 2.35s ease-in-out forwards',
          }}
        >
          <div className="absolute inset-0 opacity-45 flex items-center justify-around px-6">
            <GrimoireRelicIcon
              relicKey="fog_curse"
              className="w-20 h-20 sm:w-28 sm:h-28 rounded-full object-cover opacity-55 blur-[1px] animate-pulse"
            />
            <div className="w-40 h-40 sm:w-64 sm:h-64 rounded-full bg-purple-600/25 blur-3xl animate-pulse" />
            <GrimoireRelicIcon
              relicKey="fog_curse"
              className="w-20 h-20 sm:w-28 sm:h-28 rounded-full object-cover opacity-55 blur-[1px] animate-pulse"
            />
          </div>
        </div>
      )}

      {/* 4) SELO DE SANGUE: correntes SVG cruzando a tela + selo rúnico */}
      {key === 'blood_seal' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              'radial-gradient(circle at center, rgba(220,38,38,0.34) 0%, rgba(9,9,13,0.82) 75%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          <div
            className="absolute left-0 right-0 top-1/2 -mt-4 h-8 flex items-center justify-center gap-4 text-red-400/90 border-y border-red-500/55 bg-black/55"
            style={{ animation: 'lyc-chain-left 1.9s ease-out forwards' }}
          >
            {Array.from({ length: 8 }).map((_, i) => (
              <Link2 key={i} className="w-5 h-5 drop-shadow-[0_0_8px_rgba(248,113,113,0.9)]" />
            ))}
          </div>
          <div
            className="absolute left-0 right-0 top-1/2 -mt-4 h-8 flex items-center justify-center gap-4 text-red-400/90 border-y border-red-500/55 bg-black/55"
            style={{ animation: 'lyc-chain-right 1.9s ease-out forwards' }}
          >
            {Array.from({ length: 8 }).map((_, i) => (
              <Link2 key={i} className="w-5 h-5 drop-shadow-[0_0_8px_rgba(248,113,113,0.9)]" />
            ))}
          </div>
        </div>
      )}

      {/* 5) MÃOS LEVES: puxão furtivo atravessando a tela */}
      {key === 'sleight_of_hand' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              fx.variant === 'empty_bag'
                ? 'radial-gradient(circle at center, rgba(113,113,122,0.32), rgba(9,9,13,0.78))'
                : 'radial-gradient(circle at center, rgba(168,85,247,0.36), rgba(9,9,13,0.82))',
            animation: 'lyc-fx-fade 2.05s ease-out forwards',
          }}
        >
          <div
            className="absolute top-1/2 -mt-12 left-1/2 -ml-16 flex items-center gap-3 drop-shadow-[0_0_24px_rgba(168,85,247,0.9)]"
            style={{ animation: 'lyc-swipe-steal 1.75s cubic-bezier(0.22,1,0.36,1) forwards' }}
          >
            <GrimoireRelicIcon
              relicKey="sleight_of_hand"
              className="w-16 h-16 rounded-2xl object-cover ring-2 ring-purple-400/80"
            />
            {fx.variant === 'empty_bag' ? (
              <span className="w-10 h-2 rounded-full bg-zinc-400/50 blur-[2px]" />
            ) : (
              <Sparkles className="w-8 h-8 text-gothic-gold" />
            )}
          </div>
        </div>
      )}

      {/* 6) ESPELHO DE LYCORIS: reflexão cristalina diagonal + onda prismática */}
      {key === 'lycoris_mirror' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              fx.variant === 'veil_shatter'
                ? 'radial-gradient(circle at center, rgba(56,189,248,0.42) 0%, rgba(99,102,241,0.28) 45%, rgba(9,9,13,0.8) 100%)'
                : 'radial-gradient(circle at center, rgba(56,189,248,0.36) 0%, rgba(14,165,233,0.12) 50%, rgba(9,9,13,0.68) 100%)',
            animation: 'lyc-fx-fade 2.05s ease-out forwards',
          }}
        >
          <div
            className="absolute inset-y-0 w-44"
            style={{
              background:
                'linear-gradient(90deg, transparent, rgba(186,230,253,0.75), rgba(255,255,255,0.95), rgba(56,189,248,0.7), transparent)',
              animation: 'lyc-mirror-sweep 1.25s ease-in-out forwards',
            }}
          />
          <div
            className="absolute left-1/2 top-1/2 w-36 h-36 -ml-18 -mt-18 rounded-full border-4 border-sky-300/80 shadow-[0_0_45px_rgba(56,189,248,0.9)]"
            style={{ animation: 'lyc-ripple 1.45s ease-out forwards' }}
          />
        </div>
      )}

      {/* 7) BARREIRA DE PÉTALAS: pétalas circulando toda a tela em órbita protetora */}
      {key === 'petal_barrier' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              fx.variant === 'ally_save'
                ? 'radial-gradient(circle at center, rgba(218,175,55,0.28) 0%, rgba(16,185,129,0.26) 52%, rgba(9,9,13,0.7) 100%)'
                : 'radial-gradient(circle at center, rgba(16,185,129,0.28) 0%, rgba(225,29,72,0.18) 55%, rgba(9,9,13,0.72) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          <div
            className="relative w-[min(86vw,460px)] h-[min(86vw,460px)] rounded-full border-2 border-emerald-400/45 shadow-[0_0_60px_rgba(16,185,129,0.45)]"
            style={{ animation: 'lyc-orbit-spin 2.05s cubic-bezier(0.22,1,0.36,1) forwards' }}
          >
            {ORBIT_ANGLES.map((deg, idx) => (
              <span
                key={deg}
                className="absolute left-1/2 top-1/2"
                style={{
                  transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(calc(-1 * min(42vw, 226px)))`,
                }}
              >
                {fx.variant === 'ally_save' && idx % 3 === 0 ? (
                  <Sparkles className="w-6 h-6 text-gothic-gold drop-shadow-[0_0_10px_rgba(218,175,55,0.9)]" />
                ) : (
                  <LycorisPetalIcon className="w-7 h-7 drop-shadow-[0_0_10px_rgba(16,185,129,0.8)]" />
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 8) PÉTALA CONGELADA: geada nos cantos + pétalas congeladas e cristais caindo */}
      {key === 'frozen_petal' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              'radial-gradient(circle at center, transparent 35%, rgba(96,165,250,0.35) 78%, rgba(186,230,253,0.55) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          {FALL_PARTICLES.map((p, idx) => (
            <span
              key={idx}
              className="absolute -top-6 drop-shadow-[0_0_12px_rgba(147,197,253,0.9)]"
              style={{
                left: p.left,
                animation: `lyc-snow-fall ${p.dur} linear ${p.delay} forwards`,
              }}
            >
              {idx % 3 === 0 ? (
                <LycorisPetalIcon className="w-6 h-6 opacity-90" />
              ) : (
                <GrimoireRelicIcon
                  relicKey="frozen_petal"
                  className="w-6 h-6 rounded-full object-cover opacity-90"
                />
              )}
            </span>
          ))}
        </div>
      )}

      {/* 9) ELIXIR CARMESIM 2X: aura de mana verde-esmeralda borbulhando e subindo */}
      {key === 'crimson_elixir' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              'linear-gradient(to top, rgba(16,185,129,0.55) 0%, rgba(52,211,153,0.22) 42%, rgba(9,9,13,0.65) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          {RISE_BUBBLES.map((b, idx) => (
            <span
              key={idx}
              className="absolute bottom-0 rounded-full bg-emerald-300/80 shadow-[0_0_18px_rgba(52,211,153,0.95)]"
              style={{
                left: b.left,
                width: `${b.size}px`,
                height: `${b.size}px`,
                animation: `lyc-mana-rise ${b.dur} ease-out ${b.delay} forwards`,
              }}
            />
          ))}
        </div>
      )}

      {/* 10) FLOR DO ECLIPSE: eclipse dourado se alinhando + coroa solar */}
      {key === 'eclipse_flower' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(245,158,11,0.34) 0%, rgba(9,9,13,0.88) 70%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          <div className="relative w-44 h-44 rounded-full bg-amber-400/20 border-4 border-amber-300 shadow-[0_0_80px_18px_rgba(245,158,11,0.75)] flex items-center justify-center">
            <div
              className="w-36 h-36 rounded-full bg-[#09090d] shadow-[inset_0_0_25px_rgba(245,158,11,0.6)]"
              style={{ animation: 'lyc-eclipse-moon 1.95s ease-in-out forwards' }}
            />
          </div>
        </div>
      )}

      {/* 11) BÊNÇÃO CARMESIM (PIX): chuva ascendente de flores carmesim + brilho dourado */}
      {key === 'pix_blessing' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              'linear-gradient(to top, rgba(244,63,94,0.48) 0%, rgba(218,175,55,0.22) 45%, rgba(9,9,13,0.68) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          {RISE_BUBBLES.map((b, idx) => (
            <span
              key={idx}
              className="absolute bottom-0 drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]"
              style={{
                left: b.left,
                animation: `lyc-mana-rise ${b.dur} ease-out ${b.delay} forwards`,
              }}
            >
              {idx % 2 === 0 ? (
                <LycorisPetalIcon className="w-6 h-6" />
              ) : (
                <Sparkles className="w-5 h-5 text-gothic-gold" />
              )}
            </span>
          ))}
        </div>
      )}

      {/* 12) SELO DO MERCADOR: carimbo dourado giratório */}
      {key === 'merchant_seal' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(234,179,8,0.34) 0%, rgba(9,9,13,0.74) 72%)',
            animation: 'lyc-fx-fade 2.05s ease-out forwards',
          }}
        >
          <div
            className="w-48 h-48 rounded-full border-4 border-dashed border-gothic-gold/80 shadow-[0_0_60px_rgba(234,179,8,0.65)]"
            style={{ animation: 'lyc-stamp 1.85s cubic-bezier(0.22,1,0.36,1) forwards' }}
          />
        </div>
      )}

      {/* 13) VÉU DAS SOMBRAS: sombras espectrais envolvendo a tela */}
      {key === 'shadow_veil' && (
        <div
          className="absolute inset-0 lyc-fx-anim"
          style={{
            background:
              'radial-gradient(circle at center, rgba(99,102,241,0.18) 0%, rgba(15,10,32,0.82) 55%, rgba(4,4,8,0.95) 100%)',
            animation: 'lyc-fog-in 2.05s ease-in-out forwards',
          }}
        />
      )}

      {/* 14) ANULADOR SANGUINÁRIO: onda de estilhaço carmesim rompendo escudos e espelhos */}
      {key === 'blood_nullifier' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(159,18,57,0.5) 0%, rgba(45,4,16,0.72) 55%, rgba(6,4,8,0.9) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          <div
            className="w-56 h-56 rounded-full border-4 border-rose-400/90 shadow-[0_0_80px_rgba(225,29,72,0.9)]"
            style={{ animation: 'lyc-ripple 1.45s cubic-bezier(0.18,0.85,0.32,1) forwards' }}
          />
          <div
            className="absolute left-1/2 top-1/2 w-[140vmax] h-2 -ml-[70vmax] -mt-1 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #f43f5e 35%, #fff 50%, #9f1239 65%, transparent 100%)',
              boxShadow: '0 0 36px 8px rgba(244,63,94,0.95)',
              animation: 'lyc-slash 1.3s cubic-bezier(0.22,1,0.36,1) forwards',
            }}
          />
        </div>
      )}

      {/* 15) MANTO DA INVISIBILIDADE CARMESIM: véu carmesim-violeta translúcido envolvendo a tela */}
      {key === 'crimson_cloak' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(139,92,246,0.22) 0%, rgba(76,29,149,0.55) 48%, rgba(8,5,18,0.92) 100%)',
            backdropFilter: 'blur(3px)',
            animation: 'lyc-fog-in 2.1s ease-in-out forwards',
          }}
        >
          <div
            className="w-72 h-72 rounded-full border-2 border-violet-400/60 shadow-[0_0_70px_rgba(139,92,246,0.55)]"
            style={{ animation: 'lyc-orbit-spin 2.05s ease-out forwards' }}
          />
        </div>
      )}

      {/* 16) BOBO DA CORTE CARMESIM: metamorfose coringa dourada e carmesim */}
      {key === 'crimson_jester' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(245,158,11,0.36) 0%, rgba(159,18,57,0.45) 55%, rgba(9,9,13,0.85) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          {ORBIT_ANGLES.map((deg, idx) => (
            <span
              key={deg}
              className="absolute left-1/2 top-1/2"
              style={{
                transform: `rotate(${deg}deg) translateX(135px)`,
                animation: `lyc-orbit-spin 2.0s ease-out ${(idx % 4) * 0.06}s forwards`,
              }}
            >
              {idx % 2 === 0 ? (
                <GrimoireRelicIcon
                  relicKey="crimson_jester"
                  className="w-7 h-7 rounded-lg object-cover ring-1 ring-amber-400/70"
                />
              ) : (
                <Sparkles className="w-5 h-5 text-gothic-gold" />
              )}
            </span>
          ))}
        </div>
      )}

      {/* 17) LUPA CARMESIM: lente rubi com anéis de varredura tática secreta */}
      {key === 'crimson_lens' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(225,29,72,0.28) 0%, rgba(136,19,55,0.42) 45%, rgba(9,9,13,0.88) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          <div
            className="absolute w-52 h-52 rounded-full border-2 border-rose-400/80 shadow-[0_0_45px_rgba(225,29,72,0.55)]"
            style={{ animation: 'lyc-ripple 1.4s ease-out forwards' }}
          />
          <div
            className="absolute w-52 h-52 rounded-full border border-gothic-gold/70"
            style={{ animation: 'lyc-ripple 1.4s ease-out 0.35s forwards' }}
          />
          <div
            className="w-80 h-80 rounded-full border border-dashed border-rose-400/55"
            style={{ animation: 'lyc-orbit-spin 2.0s linear forwards' }}
          />
        </div>
      )}

      {/* 18) RESET TOTAL: ampulheta carmesim invertendo o fluxo do tempo com ondas douradas */}
      {key === 'total_reset' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(218,175,55,0.34) 0%, rgba(159,18,57,0.44) 50%, rgba(9,9,13,0.88) 100%)',
            animation: 'lyc-fx-fade 2.1s ease-out forwards',
          }}
        >
          <div
            className="w-72 h-72 rounded-full border-2 border-gothic-gold/75 shadow-[0_0_70px_rgba(218,175,55,0.5)]"
            style={{ animation: 'lyc-orbit-spin 2.0s ease-in-out reverse forwards' }}
          />
          {RISE_BUBBLES.slice(0, 14).map((b, i) => (
            <span
              key={i}
              className="absolute bottom-0 rounded-full bg-gradient-to-t from-rose-500 to-gothic-gold shadow-[0_0_10px_rgba(218,175,55,0.75)]"
              style={{
                left: b.left,
                width: `${b.size}px`,
                height: `${b.size}px`,
                animation: `lyc-mana-rise ${b.dur} ease-out ${b.delay} forwards`,
              }}
            />
          ))}
        </div>
      )}

      {/* 19) LUAR CARMESIM: eclipse lunar sangrento com halo dourado restaurando as ações do dia */}
      {key === 'crimson_moonlight' && (
        <div
          className="absolute inset-0 lyc-fx-anim flex items-center justify-center"
          style={{
            background:
              'radial-gradient(circle at center, rgba(220,38,38,0.42) 0%, rgba(127,29,29,0.5) 45%, rgba(9,9,13,0.9) 100%)',
            animation: 'lyc-fx-fade 2.2s ease-out forwards',
          }}
        >
          <div
            className="absolute w-80 h-80 rounded-full border-2 border-gothic-gold/70 shadow-[0_0_90px_rgba(220,38,38,0.65)]"
            style={{ animation: 'lyc-orbit-spin 2.2s linear forwards' }}
          />
          <div
            className="w-60 h-60 rounded-full border border-rose-400/70"
            style={{ animation: 'lyc-ripple 1.5s ease-out forwards' }}
          />
          {RISE_BUBBLES.slice(0, 16).map((b, i) => (
            <span
              key={i}
              className="absolute bottom-0 rounded-full bg-gradient-to-t from-red-700 via-rose-500 to-amber-300 shadow-[0_0_12px_rgba(220,38,38,0.85)]"
              style={{
                left: b.left,
                width: `${b.size}px`,
                height: `${b.size}px`,
                animation: `lyc-mana-rise ${b.dur} ease-out ${b.delay} forwards`,
              }}
            />
          ))}
        </div>
      )}

      {/* Emblema Central da Magia */}
      <div
        className="relative z-10 max-w-sm mx-4 px-6 py-4 rounded-3xl bg-black/80 backdrop-blur-md border text-center shadow-[0_20px_70px_rgba(0,0,0,0.85)]"
        style={{
          borderColor: `${meta?.accentHex || '#E11D48'}88`,
          animation: 'lyc-badge-pop 2.05s cubic-bezier(0.22,1,0.36,1) forwards',
        }}
      >
        <div className="w-16 h-16 mx-auto mb-2 rounded-2xl overflow-hidden border border-white/20 shadow-lg">
          <GrimoireRelicIcon relicKey={fx.relicKey} className="w-full h-full object-cover" />
        </div>
        <p className="font-serif text-base sm:text-lg font-black text-white leading-tight">
          {fx.title}
        </p>
        {fx.subtitle && (
          <p className="text-xs text-zinc-300 mt-1 leading-snug">{fx.subtitle}</p>
        )}
      </div>
    </div>,
    document.body
  );
}
