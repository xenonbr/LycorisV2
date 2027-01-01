'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Carregamento progressivo por fileiras para grades de cartas do Lycoris TCG.
 *
 * - Somente as primeiras fileiras entram no DOM (a fileira 1 com prioridade alta).
 * - Novas fileiras sao liberadas de cima para baixo quando a anterior termina de carregar
 *   (ou apos um timeout curto de seguranca) e apenas enquanto a ponta da grade esta perto
 *   da area visivel, evitando congestionar a rede com dezenas de imagens simultaneas.
 * - Cada carta aparece com animacao em cascata (fade + leve subida).
 */

export interface TcgGridColumns {
  base: number;
  sm?: number;
  md?: number;
  lg?: number;
}

const INITIAL_ROWS = 3;
const ROW_GATE_TIMEOUT_MS = 1100;
const ROW_GATE_FAST_MS = 90;
const LOOKAHEAD_PX = 900;

function resolveColumns(cfg: TcgGridColumns): number {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return cfg.base;
  if (cfg.lg && window.matchMedia('(min-width: 1024px)').matches) return cfg.lg;
  if (cfg.md && window.matchMedia('(min-width: 768px)').matches) return cfg.md;
  if (cfg.sm && window.matchMedia('(min-width: 640px)').matches) return cfg.sm;
  return cfg.base;
}

function useGridColumns(cfg: TcgGridColumns): number {
  const cfgKey = `${cfg.base}-${cfg.sm ?? 0}-${cfg.md ?? 0}-${cfg.lg ?? 0}`;
  const [cols, setCols] = useState<number>(cfg.base);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  useLayoutEffect(() => {
    const update = () => setCols(resolveColumns(cfgRef.current));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [cfgKey]);

  return cols;
}

export interface ProgressiveGrid {
  /** Quantidade de itens liberados (prefixo da lista). */
  visibleCount: number;
  /** Elemento sentinela: renderize logo apos a grade. */
  sentinelRef: (el: HTMLDivElement | null) => void;
  /** Props de estilo/classe de entrada para o item `index`. */
  itemProps: (index: number) => {
    className: string;
    style: React.CSSProperties;
    priority: boolean;
    onImageSettled: () => void;
  };
}

/**
 * @param total     total de itens da lista filtrada
 * @param resetKey  string que reinicia a cascata (filtros, colecao, colecionador...)
 * @param columns   colunas por breakpoint (deve refletir as classes grid-cols-* da grade)
 */
export function useProgressiveGrid(
  total: number,
  resetKey: string,
  columns: TcgGridColumns
): ProgressiveGrid {
  const cols = useGridColumns(columns);
  const [rows, setRows] = useState(INITIAL_ROWS);
  const [near, setNear] = useState(true);
  const [gateTick, setGateTick] = useState(0);
  const settledRef = useRef<Set<number>>(new Set());
  const [sentinelEl, setSentinelEl] = useState<HTMLDivElement | null>(null);

  // Reinicia a cascata quando filtros/colecao/colunas mudam.
  useEffect(() => {
    settledRef.current = new Set();
    setRows(INITIAL_ROWS);
    setGateTick((n) => n + 1);
  }, [resetKey, cols]);

  // Observa a proximidade da ponta da grade com a area visivel.
  useEffect(() => {
    const el = sentinelEl;
    if (!el) {
      // Grade desmontada (ex.: troca de aba): pausa e reinicia a cascata para a proxima exibicao.
      setNear(false);
      settledRef.current = new Set();
      setRows(INITIAL_ROWS);
      return;
    }
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) setNear(e.isIntersecting);
      },
      { rootMargin: `0px 0px ${LOOKAHEAD_PX}px 0px` }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [sentinelEl]);

  const visibleCount = Math.min(total, rows * cols);
  const hasMore = visibleCount < total;

  // Libera a proxima fileira quando a ultima terminou de carregar (ou no timeout).
  useEffect(() => {
    if (!hasMore || !near) return;
    const lastRowStart = (rows - 1) * cols;
    const lastRowEnd = Math.min(total, rows * cols);
    const lastRowSize = Math.max(0, lastRowEnd - lastRowStart);
    let settled = 0;
    for (let i = lastRowStart; i < lastRowEnd; i += 1) {
      if (settledRef.current.has(i)) settled += 1;
    }
    const rowDone = settled >= lastRowSize;
    const delay = rowDone ? ROW_GATE_FAST_MS : ROW_GATE_TIMEOUT_MS;
    const t = window.setTimeout(() => setRows((r) => r + 1), delay);
    return () => window.clearTimeout(t);
  }, [hasMore, near, rows, cols, total, gateTick]);

  const itemProps = useCallback(
    (index: number) => {
      const row = Math.floor(index / cols);
      const col = index % cols;
      const delay = row < INITIAL_ROWS ? row * 110 + col * 40 : col * 45;
      return {
        className: 'lycoris-tcg-grid-item',
        style: { animationDelay: `${delay}ms` } as React.CSSProperties,
        priority: row === 0,
        onImageSettled: () => {
          if (!settledRef.current.has(index)) {
            settledRef.current.add(index);
            setGateTick((n) => n + 1);
          }
        },
      };
    },
    [cols]
  );

  return { visibleCount, sentinelRef: setSentinelEl, itemProps };
}

interface TcgProgressiveImageProps {
  src: string;
  alt: string;
  className?: string;
  /** Fileira 1: prioridade alta de rede. */
  priority?: boolean;
  onSettled?: () => void;
  /** Mostra brilho de carregamento ate a arte terminar de carregar. */
  decoding?: 'async' | 'auto' | 'sync';
}

/**
 * Imagem de carta com shimmer tematico (carmesim/dourado) e fade-in no onLoad.
 * Deve ser renderizada dentro de um container `relative` com proporcao 5:7.
 */
export function TcgProgressiveImage({
  src,
  alt,
  className = '',
  priority = false,
  onSettled,
  decoding = 'async',
}: TcgProgressiveImageProps) {
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;

  const settle = useCallback(() => {
    setLoaded(true);
    settledRef.current?.();
  }, []);

  useEffect(() => {
    setLoaded(false);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      settle();
    }
  }, [src, settle]);

  return (
    <>
      {!loaded && <span aria-hidden className="lycoris-tcg-shimmer absolute inset-0" />}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding={decoding}
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={settle}
        onError={settle}
        className={`${className} transition-[opacity,transform] duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </>
  );
}
