"use client";

import { useEffect, useRef, useState } from 'react';
import { OverlayThemeConfig } from '@/lib/types';

/**
 * Controla a exibição periódica de qualquer overlay OBS:
 * - Se `periodic_enabled` for false/ausente, permanece 100% visível.
 * - Se `periodic_enabled` for true, exibe por `durationSec` segundos a cada `intervalSec` segundos,
 *   começando visível imediatamente ao abrir a fonte no OBS.
 * - Se `forceVisible` for true (ex.: PIX entrando na meta ou tempo somado no timer), acorda na hora!
 */
export function usePeriodicVisibility(
  theme?: Partial<OverlayThemeConfig> | null,
  forceVisible = false
): boolean {
  const periodicEnabled = Boolean(theme?.periodic_enabled);
  const intervalSec = Math.max(
    10,
    Math.min(7200, Math.round(Number(theme?.periodic_interval_seconds) || 300))
  );
  const rawDurationSec = Math.max(
    3,
    Math.min(600, Math.round(Number(theme?.periodic_duration_seconds) || 15))
  );
  const durationSec = Math.min(rawDurationSec, Math.max(3, intervalSec - 2));

  const startMsRef = useRef<number>(Date.now());
  const [cycleVisible, setCycleVisible] = useState(true);

  useEffect(() => {
    if (!periodicEnabled) {
      setCycleVisible(true);
      return;
    }

    // Reinicia o ciclo visível sempre que o usuário ativa ou altera o intervalo
    startMsRef.current = Date.now();
    setCycleVisible(true);

    const cycleMs = intervalSec * 1000;
    const showMs = durationSec * 1000;

    const tick = () => {
      const elapsed = (Date.now() - startMsRef.current) % cycleMs;
      setCycleVisible(elapsed < showMs);
    };

    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [periodicEnabled, intervalSec, durationSec]);

  if (!periodicEnabled) return true;
  return cycleVisible || forceVisible;
}
