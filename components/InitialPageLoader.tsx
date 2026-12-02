"use client";

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import LycorisParticles from '@/components/LycorisParticles';

export default function InitialPageLoader({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isOverlayRoute = Boolean(pathname && pathname.startsWith('/overlay'));

  // 'dark': fundo preto + 1 única camada de pétalas nítidas + Flor Lycoris centralizada com glow e título
  // 'revealing': a mesma camada de pétalas recua suavemente (scale + blur + opacity) enquanto o conteúdo surge gradualmente por cima dela
  // 'done': animação concluída com as mesmas pétalas continuando atrás do conteúdo sem nenhum corte ou troca de posição
  const [phase, setPhase] = useState<'dark' | 'revealing' | 'done'>(
    isOverlayRoute ? 'done' : 'dark'
  );

  useEffect(() => {
    if (isOverlayRoute) {
      setPhase('done');
      return;
    }

    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setPhase('done');
      return;
    }

    let alreadyVisited = false;
    try {
      alreadyVisited = sessionStorage.getItem('lycoris_intro_seen') === '1';
      sessionStorage.setItem('lycoris_intro_seen', '1');
    } catch {
      // ignora bloqueios de storage
    }

    const darkHoldMs = alreadyVisited ? 550 : 1450;
    const revealDurationMs = alreadyVisited ? 1400 : 2100;

    const revealTimer = window.setTimeout(() => {
      setPhase('revealing');
    }, darkHoldMs);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, darkHoldMs + revealDurationMs);

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(doneTimer);
    };
  }, [isOverlayRoute]);

  // Rotas de Overlay OBS (/overlay/*): renderização 100% isolada, sem splash screen nem pétalas de fundo
  if (isOverlayRoute) {
    return <>{children}</>;
  }

  return (
    <>
      {/* Fundo Preto Profundo da Abertura (z-[0]): atrás da única camada de pétalas */}
      {phase !== 'done' && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-[0] bg-[#050505] transition-opacity ease-out ${
            phase === 'dark' ? 'opacity-100 duration-300' : 'opacity-0 duration-[1700ms]'
          }`}
        />
      )}

      {/* ÚNICA Camada Global de Pétalas (z-[1]):
          São exatamente as mesmas pétalas do início ao fim, sem trocar de camada nem de posição.
          Na abertura ('dark') ficam nítidas e levemente ampliadas; ao revelar ('revealing'/'done'),
          recuam gradualmente em profundidade (scale, blur e opacidade) enquanto o site surge à frente delas. */}
      <LycorisParticles
        className={`pointer-events-none fixed inset-0 h-full w-full z-[1] transition-all ease-out will-change-transform ${
          phase === 'dark'
            ? 'opacity-100 scale-[1.04] blur-none duration-500'
            : 'opacity-75 scale-100 blur-[0.7px] duration-[1800ms]'
        }`}
      />

      {/* Emblema Central da Abertura (z-[90]): Flor Lycoris com Glow + Nome Lycoris Garden */}
      {phase !== 'done' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center"
        >
          <div
            className={`relative flex flex-col items-center justify-center px-6 text-center transition-all ease-out ${
              phase === 'dark'
                ? 'opacity-100 scale-100 translate-y-0 duration-700'
                : 'opacity-0 scale-105 -translate-y-2 duration-[1100ms]'
            }`}
          >
            {/* Halo luminoso carmesim pulsante atrás da flor */}
            <div className="pointer-events-none absolute -inset-10 rounded-full bg-lycoris-600/25 blur-3xl animate-pulse" />
            <div className="pointer-events-none absolute w-40 h-40 sm:w-52 sm:h-52 rounded-full bg-lycoris-500/20 blur-2xl" />

            {/* Flor Lycoris Centralizada com Efeito Glow */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/lycoris-flower.png"
              alt="Lycoris Radiata"
              className="relative w-32 h-32 sm:w-44 sm:h-44 object-contain drop-shadow-[0_0_25px_rgba(225,29,72,0.85)] animate-float"
            />

            {/* Nome Lycoris Garden com Brilho Carmesim */}
            <div className="relative mt-4 sm:mt-5 space-y-1.5">
              <span className="block font-serif text-2xl sm:text-4xl font-black tracking-[0.18em] text-white text-glow">
                LYCORIS <span className="text-lycoris-500">GARDEN</span>
              </span>
              <div className="flex items-center justify-center gap-2.5 opacity-80">
                <span className="h-[1px] w-8 sm:w-12 bg-gradient-to-r from-transparent to-lycoris-500" />
                <span className="w-1.5 h-1.5 rotate-45 bg-lycoris-500 shadow-lycoris-glow" />
                <span className="h-[1px] w-8 sm:w-12 bg-gradient-to-l from-transparent to-lycoris-500" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Conteúdo da Página (sempre em z-[10], acima das pétalas z-[1]):
          Começa invisível em 'dark' para deixar as pétalas livres em destaque,
          e surge gradualmente por cima das mesmas pétalas em 'revealing'. */}
      <div
        data-intro-phase={phase}
        className={`lycoris-intro-stage relative z-[10] ${
          phase === 'done'
            ? 'opacity-100'
            : `transition-opacity ease-out ${
                phase === 'dark'
                  ? 'opacity-0 pointer-events-none duration-300'
                  : 'opacity-100 duration-[1500ms]'
              }`
        }`}
      >
        {children}
      </div>
    </>
  );
}
