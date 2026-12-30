"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Disc3,
  Plus,
  Pencil,
  Trash2,
  Play,
  Radio,
  Check,
  ExternalLink,
  Upload,
  X,
  Zap,
  Volume2,
  EyeOff,
  RefreshCw,
  Sparkles,
  Scale,
  History,
  Settings,
  SlidersHorizontal,
  RotateCcw,
  RotateCw,
  Maximize2,
  Minimize2,
  Trophy,
  Gem,
  Coins,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Shuffle,
  Award,
  FlaskConical,
  Clock,
  Package,
  Truck,
  CheckCircle2,
  Lock,
  Unlock,
  Archive,
  ArchiveRestore,
  Search,
} from 'lucide-react';
import {
  PixIntegrationConfig,
  WheelConfig,
  WheelDeliveryStatus,
  WheelSlice,
  WheelSpinRecord,
} from '@/lib/types';
import {
  LycorisCrownIcon,
  LycorisDiamondIcon,
  LycorisGiftIcon,
  LycorisMedalIcon,
  LycorisTrophyIcon,
} from '@/components/GrimoireIcons';
import { supabase } from '@/lib/supabase';
import { drawSliceImageInWedge, pickWeightedSliceIndex } from '@/lib/wheelMath';
import { formatSuperWinTimeWindow, groupSuperWinsByWindow } from '@/lib/superWinGroups';
import { api, compressImageFile } from './adminApi';

// Mini-prévia ao vivo da fatia recortada em Canvas (idêntica ao overlay OBS)
function SliceWedgePreview({
  slice,
  totalSlices,
}: {
  slice: WheelSlice;
  totalSlices: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 220;
    const h = 130;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }

    const render = (img?: HTMLImageElement) => {
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const cx = 18;
      const cy = h / 2;
      const radius = 190;
      const sliceAngle = (Math.PI * 2) / Math.max(2, totalSlices);
      const startA = -sliceAngle / 2;
      const endA = sliceAngle / 2;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startA, endA);
      ctx.closePath();
      ctx.fillStyle = slice.bg_color || '#E11D48';
      ctx.fill();

      if (img && img.complete && img.naturalWidth > 0) {
        ctx.clip();
        drawSliceImageInWedge(ctx, img, slice, cx, cy, radius, 0, sliceAngle);
      }
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startA, endA);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(218, 175, 55, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Texto de exemplo na fatia
      ctx.save();
      ctx.translate(cx, cy);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = '700 11px Inter, system-ui, sans-serif';
      ctx.fillStyle = slice.text_color || '#FFFFFF';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 4;
      const label = slice.label.length > 18 ? `${slice.label.slice(0, 17)}…` : slice.label;
      ctx.fillText(label || 'Fatia', radius - 10, 0);
      ctx.restore();

      ctx.restore();
    };

    if (slice.bg_image_url?.trim()) {
      const img = new Image();
      img.onload = () => render(img);
      img.onerror = () => render();
      img.src = slice.bg_image_url.trim();
    } else {
      render();
    }
  }, [slice, totalSlices]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: 220, height: 130 }}
      className="rounded-xl bg-black/70 border border-zinc-800 shrink-0"
    />
  );
}

function previewHexToRgb(hex: string): string {
  const clean = (hex || '#E11D48').replace('#', '');
  if (clean.length !== 6) return '225, 29, 72';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '225, 29, 72';
  return `${r}, ${g}, ${b}`;
}

// Pré-visualização completa e fiel em tempo real da Wheel of Fortune (idêntica ao overlay OBS)
function LiveWheelPreview({
  title,
  accentColor,
  slices,
  isEditing,
}: {
  title: string;
  accentColor: string;
  slices: WheelSlice[];
  isEditing: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const rotationRef = useRef(0);
  const animRef = useRef<number | null>(null);
  const [imagesVer, setImagesVer] = useState(0);
  const [previewSpinning, setPreviewSpinning] = useState(false);

  useEffect(() => {
    for (const slice of slices) {
      const url = slice.bg_image_url?.trim();
      if (!url || imageCacheRef.current.has(url)) continue;
      const img = new Image();
      img.onload = () => {
        imageCacheRef.current.set(url, img);
        setImagesVer((v) => v + 1);
      };
      img.src = url;
    }
  }, [slices]);

  const draw = useCallback(
    (angleRad: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssSize = 310;
      if (canvas.width !== cssSize * dpr || canvas.height !== cssSize * dpr) {
        canvas.width = cssSize * dpr;
        canvas.height = cssSize * dpr;
      }

      const accentRgb = previewHexToRgb(accentColor);
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssSize, cssSize);

      const cx = cssSize / 2;
      const cy = cssSize / 2;
      const radius = cssSize / 2 - 14;
      const count = slices.length;

      // Halo externo
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${accentRgb}, 0.65)`;
      ctx.lineWidth = 4;
      ctx.shadowColor = `rgba(${accentRgb}, 0.75)`;
      ctx.shadowBlur = 16;
      ctx.stroke();
      ctx.restore();

      // Aro dourado
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(218, 175, 55, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (count === 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = '#0c0c12';
        ctx.fill();
      } else {
        const sliceAngle = (Math.PI * 2) / count;
        for (let i = 0; i < count; i++) {
          const slice = slices[i];
          const startA = angleRad + i * sliceAngle;
          const endA = startA + sliceAngle;
          const midA = startA + sliceAngle / 2;

          ctx.save();
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, startA, endA);
          ctx.closePath();
          ctx.fillStyle = slice.bg_color || '#E11D48';
          ctx.fill();

          const imgUrl = slice.bg_image_url?.trim();
          const loadedImg = imgUrl ? imageCacheRef.current.get(imgUrl) : undefined;
          if (loadedImg && loadedImg.complete && loadedImg.naturalWidth > 0) {
            ctx.clip();
            drawSliceImageInWedge(ctx, loadedImg, slice, cx, cy, radius, midA, sliceAngle);
          }
          ctx.restore();

          // Divisória
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, radius, startA, endA);
          ctx.closePath();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.lineWidth = count > 16 ? 0.9 : 1.4;
          ctx.stroke();

          // Texto do campo
          const fontSize = count <= 6 ? 11 : count <= 10 ? 10 : count <= 16 ? 8.5 : 7.5;
          const maxChars = count <= 8 ? 16 : count <= 14 ? 13 : 10;
          const rawLabel = (slice.label || `#${i + 1}`).trim();
          const label =
            rawLabel.length > maxChars ? `${rawLabel.slice(0, maxChars - 1)}…` : rawLabel;

          // Texto do campo (inverte no hemisfério esquerdo para nunca ficar de cabeça para baixo)
          const normalizedA = ((midA % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const isLeftHalf = normalizedA > Math.PI / 2 && normalizedA < (Math.PI * 3) / 2;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
          ctx.fillStyle = slice.text_color || '#FFFFFF';
          ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
          ctx.shadowBlur = 4;
          if (isLeftHalf) {
            ctx.rotate(midA + Math.PI);
            ctx.textAlign = 'left';
            ctx.fillText(label, -(radius - 10), 0);
          } else {
            ctx.rotate(midA);
            ctx.textAlign = 'right';
            ctx.fillText(label, radius - 10, 0);
          }
          ctx.restore();
        }

        // Pinos dourados
        for (let i = 0; i < count; i++) {
          const a = angleRad + i * sliceAngle;
          ctx.beginPath();
          ctx.arc(
            cx + Math.cos(a) * (radius - 3),
            cy + Math.sin(a) * (radius - 3),
            2.2,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = '#DAAF37';
          ctx.fill();
        }
      }

      // Medalhão central
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 26, 0, Math.PI * 2);
      ctx.fillStyle = '#09090d';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#DAAF37';
      ctx.shadowColor = 'rgba(218, 175, 55, 0.65)';
      ctx.shadowBlur = 10;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, 20, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${accentRgb}, 0.75)`;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#DAAF37';
      ctx.font = '700 6.5px Cinzel, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('WHEEL OF', cx, cy - 4);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('FORTUNE', cx, cy + 4.5);
      ctx.restore();

      ctx.restore();
    },
    [accentColor, slices]
  );

  useEffect(() => {
    draw(rotationRef.current);
  }, [draw, imagesVer]);

  useEffect(() => {
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const handleTestSpinPreview = () => {
    if (previewSpinning || slices.length < 2) return;
    setPreviewSpinning(true);
    const startAngle = rotationRef.current;
    const extraTurns = (3 + Math.random() * 2) * Math.PI * 2;
    const duration = 2600;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      const curr = startAngle + extraTurns * eased;
      rotationRef.current = curr;
      draw(curr);
      if (t < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        animRef.current = null;
        setPreviewSpinning(false);
      }
    };
    animRef.current = requestAnimationFrame(step);
  };

  return (
    <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif text-sm font-bold text-white whitespace-nowrap">
              Pré-visualização ao Vivo
            </h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                isEditing
                  ? 'bg-amber-950/70 border-gothic-gold/60 text-gothic-gold'
                  : 'bg-lycoris-950/70 border-lycoris-500/50 text-lycoris-300'
              }`}
            >
              {isEditing ? 'Editando' : 'Nova Roleta'}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 truncate mt-0.5">
            {title.trim() || 'Sem título ainda'} • {slices.length} campos
          </p>
        </div>
        <button
          type="button"
          disabled={previewSpinning || slices.length < 2}
          onClick={handleTestSpinPreview}
          className="self-start sm:self-auto px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 border border-zinc-700 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1 shrink-0"
        >
          <Play className="w-3 h-3 text-gothic-gold" />
          {previewSpinning ? 'Girando...' : 'Testar giro'}
        </button>
      </div>

      <div className="relative mx-auto flex items-center justify-center w-[310px] h-[310px] max-w-full">
        {/* Ponteiro fixo no topo (12h) */}
        <div className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 z-10">
          <svg
            width="28"
            height="30"
            viewBox="0 0 38 42"
            className="drop-shadow-[0_3px_10px_rgba(225,29,72,0.8)]"
          >
            <polygon
              points="19,40 3,6 19,12 35,6"
              fill="#DAAF37"
              stroke="#09090d"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <circle cx="19" cy="12" r="4" fill={accentColor || '#E11D48'} />
          </svg>
        </div>

        <canvas
          ref={canvasRef}
          style={{ width: 310, height: 310 }}
          className="max-w-full h-auto"
        />
      </div>
    </div>
  );
}

export interface AdminWheelItem extends WheelConfig {
  spins?: WheelSpinRecord[];
  super_wins?: WheelSpinRecord[];
}

interface WheelTabProps {
  wheels: AdminWheelItem[];
  setWheels: React.Dispatch<React.SetStateAction<AdminWheelItem[]>>;
  pixIntegration?: PixIntegrationConfig | null;
  initialSubTab?: 'wheels' | 'prizes' | 'history';
  focusNonce?: number;
  onOpenSettings: () => void;
  onReload: () => Promise<void> | void;
  showToast: (msg: string) => void;
}

const DEFAULT_SLICES: WheelSlice[] = [
  { id: 'slice-1', label: 'VIP 1 Semana', weight: 25, bg_color: '#E11D48', text_color: '#FFFFFF' },
  { id: 'slice-2', label: 'Desafio no Chat', weight: 25, bg_color: '#181822', text_color: '#FFFFFF' },
  { id: 'slice-3', label: 'Prêmio Dourado', weight: 10, bg_color: '#DAAF37', text_color: '#09090B' },
  { id: 'slice-4', label: 'Salve na Live', weight: 40, bg_color: '#4C0519', text_color: '#FFFFFF' },
];

const SLICE_COLOR_CYCLE = ['#E11D48', '#181822', '#DAAF37', '#4C0519', '#9333EA', '#0F766E'];

export default function WheelTab({
  wheels,
  setWheels,
  pixIntegration,
  initialSubTab,
  focusNonce = 0,
  onOpenSettings,
  onReload,
  showToast,
}: WheelTabProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [accentColor, setAccentColor] = useState('#E11D48');
  const [slices, setSlices] = useState<WheelSlice[]>(DEFAULT_SLICES);
  const [livepixEnabled, setLivepixEnabled] = useState(true);
  const [livepixMinAmount, setLivepixMinAmount] = useState('5');
  const [livepixMultiSpin, setLivepixMultiSpin] = useState(false);
  const [uploadingSliceIdx, setUploadingSliceIdx] = useState<number | null>(null);
  const [expandedImageIdx, setExpandedImageIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isLivePixConnected = Boolean(
    pixIntegration?.livepix_client_id && pixIntegration?.livepix_has_secret
  );

  const [selectedId, setSelectedId] = useState<string | null>(wheels[0]?.id || null);
  const [spinning, setSpinning] = useState(false);
  const [simModalOpen, setSimModalOpen] = useState(false);
  const [simNick, setSimNick] = useState('Apoiador_Teste');
  const [simAmount, setSimAmount] = useState('10');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [obsSound, setObsSound] = useState(true);
  const [obsHideIdle, setObsHideIdle] = useState(false);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'wheels' | 'prizes' | 'history'>(
    initialSubTab || 'wheels'
  );

  useEffect(() => {
    if (focusNonce > 0 && initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab, focusNonce]);

  // Filtros e paginação da aba Histórico de Giros (100 mais recentes globalmente)
  const [historySearch, setHistorySearch] = useState('');
  const [historyWheelFilter, setHistoryWheelFilter] = useState<string>('all');
  const [historyOriginFilter, setHistoryOriginFilter] = useState<
    'all' | 'livepix' | 'shop_redeem' | 'admin_gift' | 'manual' | 'test'
  >('all');
  const [historyRarityFilter, setHistoryRarityFilter] = useState<
    'all' | 'common' | 'bronze' | 'gold' | 'diamond' | 'legendary'
  >('all');
  const [historyPeriodFilter, setHistoryPeriodFilter] = useState<'all' | 'today' | '7d' | '30d'>(
    'all'
  );
  const [historyPage, setHistoryPage] = useState(1);
  const [historyRefreshing, setHistoryRefreshing] = useState(false);
  const [clearingCommon, setClearingCommon] = useState(false);

  useEffect(() => {
    setHistoryPage(1);
  }, [historySearch, historyWheelFilter, historyOriginFilter, historyRarityFilter, historyPeriodFilter]);
  const [superWinFilter, setSuperWinFilter] = useState<'all' | 'legendary' | 'diamond' | 'gold' | 'bronze'>('all');
  const [superWinArchiveTab, setSuperWinArchiveTab] = useState<'active' | 'archived'>('active');
  const [prizeWheelFilter, setPrizeWheelFilter] = useState<string>('all');
  const [prizeStatusFilter, setPrizeStatusFilter] = useState<'all' | WheelDeliveryStatus>('all');
  const [prizeSearch, setPrizeSearch] = useState('');
  const [updatingDeliveryId, setUpdatingDeliveryId] = useState<string | null>(null);
  const [archivingGroupId, setArchivingGroupId] = useState<string | null>(null);

  // Modal: Presentear Giro para uma carteira cadastrada
  const [giftModalOpen, setGiftModalOpen] = useState(false);
  const [giftSupporters, setGiftSupporters] = useState<Array<{ id: string; display_nick: string; balance: number }>>([]);
  const [giftLoadingSupporters, setGiftLoadingSupporters] = useState(false);
  const [giftSearch, setGiftSearch] = useState('');
  const [giftSelectedId, setGiftSelectedId] = useState('');
  const [giftSpinsCount, setGiftSpinsCount] = useState('1');
  const [giftReason, setGiftReason] = useState('');
  const [giftSubmitting, setGiftSubmitting] = useState(false);

  const openGiftModal = async () => {
    setGiftModalOpen(true);
    setGiftSearch('');
    setGiftSelectedId('');
    setGiftSpinsCount('1');
    setGiftReason('');
    if (giftSupporters.length > 0) return;
    setGiftLoadingSupporters(true);
    try {
      const res = await api('/api/points');
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data?.supporters) ? data.supporters : [];
        setGiftSupporters(
          list.map((s: { id: string; display_nick: string; balance?: number }) => ({
            id: String(s.id),
            display_nick: String(s.display_nick || ''),
            balance: Number(s.balance || 0),
          }))
        );
      }
    } catch {
      // silencioso
    } finally {
      setGiftLoadingSupporters(false);
    }
  };

  const [internalTestReport, setInternalTestReport] = useState<{
    wheelId: string;
    totalSpins: number;
    rows: Array<{
      id: string;
      label: string;
      bg_color: string;
      expectedPct: number;
      hits: number;
      tier: 'legendary' | 'diamond' | 'gold' | 'bronze' | null;
    }>;
  } | null>(null);

  const handleRunInternalPercentTest = (wheelToTest: AdminWheelItem, spinCount = 100) => {
    const wheelSlices = Array.isArray(wheelToTest.slices) ? wheelToTest.slices : [];
    if (wheelSlices.length < 2) {
      showToast('A roleta precisa de pelo menos 2 campos para testar.');
      return;
    }
    const counts = new Array<number>(wheelSlices.length).fill(0);
    for (let i = 0; i < spinCount; i++) {
      const idx = pickWeightedSliceIndex(wheelSlices);
      if (idx >= 0 && idx < counts.length) counts[idx]++;
    }
    const sumW = wheelSlices.reduce(
      (acc, s) => acc + (Number.isFinite(s.weight) && s.weight > 0 ? s.weight : 0),
      0
    );
    const rows = wheelSlices.map((s, idx) => ({
      id: s.id || String(idx),
      label: s.label,
      bg_color: s.bg_color || '#E11D48',
      expectedPct: sumW > 0 ? ((Math.max(0, Number(s.weight) || 0) / sumW) * 100) : 0,
      hits: counts[idx],
      tier: (s.is_legendary_prize
        ? 'legendary'
        : s.is_diamond_prize
        ? 'diamond'
        : s.is_grand_prize
        ? 'gold'
        : s.is_bronze_prize
        ? 'bronze'
        : null) as 'legendary' | 'diamond' | 'gold' | 'bronze' | null,
    }));
    setInternalTestReport({
      wheelId: wheelToTest.id,
      totalSpins: spinCount,
      rows,
    });
  };

  useEffect(() => {
    if (!selectedId && wheels.length > 0) {
      setSelectedId(wheels[0].id);
    } else if (selectedId && !wheels.some((w) => w.id === selectedId)) {
      setSelectedId(wheels[0]?.id || null);
    }
  }, [wheels, selectedId]);

  const selectedWheel = useMemo(
    () => wheels.find((w) => w.id === selectedId) || null,
    [wheels, selectedId]
  );

  const refreshWheels = useCallback(async () => {
    try {
      const res = await api('/api/wheels?admin=1');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.wheels)) setWheels(data.wheels);
      }
    } catch {
      // ignora erro temporário
    }
  }, [setWheels]);

  // Atualiza histórico de giros em tempo real
  useEffect(() => {
    if (!selectedId) return;
    const interval = window.setInterval(() => {
      if (!document.hidden) refreshWheels();
    }, 15000);
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      try {
        channel = supabase
          .channel(`admin-wheel-${selectedId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'wheel_spins',
              filter: `wheel_id=eq.${selectedId}`,
            },
            () => refreshWheels()
          )
          .subscribe();
      } catch {
        channel = null;
      }
    }
    return () => {
      window.clearInterval(interval);
      if (supabase && channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignora erro ao encerrar canal
        }
      }
    };
  }, [selectedId, refreshWheels]);

  const totalWeight = useMemo(
    () => slices.reduce((sum, s) => sum + (Number.isFinite(s.weight) && s.weight > 0 ? s.weight : 0), 0),
    [slices]
  );

  const handleMoveSlice = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= slices.length ||
      toIdx >= slices.length
    ) {
      return;
    }
    setSlices((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setExpandedImageIdx((curr) => {
      if (curr === null) return null;
      if (curr === fromIdx) return toIdx;
      if (fromIdx < curr && toIdx >= curr) return curr - 1;
      if (fromIdx > curr && toIdx <= curr) return curr + 1;
      return curr;
    });
  };

  const handleShuffleSlices = () => {
    setSlices((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
    setExpandedImageIdx(null);
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setAccentColor('#E11D48');
    setSlices(
      DEFAULT_SLICES.map((s) => ({ ...s, id: crypto.randomUUID() }))
    );
    setLivepixEnabled(true);
    setLivepixMinAmount('5');
    setLivepixMultiSpin(false);
  };

  const handleStartEdit = (w: AdminWheelItem) => {
    setEditingId(w.id);
    setTitle(w.title);
    setAccentColor(w.accent_color || '#E11D48');
    setSlices(
      w.slices && w.slices.length >= 2
        ? w.slices.map((s) => ({ ...s }))
        : DEFAULT_SLICES.map((s) => ({ ...s, id: crypto.randomUUID() }))
    );
    setLivepixEnabled(Boolean(w.livepix_enabled));
    setLivepixMinAmount(String(w.livepix_min_amount ?? 5));
    setLivepixMultiSpin(Boolean(w.livepix_multi_spin));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleAddSlice = () => {
    if (slices.length >= 24) {
      showToast('Máximo de 24 campos por roleta.');
      return;
    }
    const nextColor = SLICE_COLOR_CYCLE[slices.length % SLICE_COLOR_CYCLE.length];
    setSlices((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        label: `Prêmio ${prev.length + 1}`,
        weight: 10,
        bg_color: nextColor,
        text_color: nextColor === '#DAAF37' ? '#09090B' : '#FFFFFF',
      },
    ]);
  };

  const handleRemoveSlice = (idx: number) => {
    if (slices.length <= 2) return;
    setSlices((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpdateSlice = (idx: number, patch: Partial<WheelSlice>) => {
    setSlices((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleEqualizeWeights = () => {
    if (slices.length === 0) return;

    const unlockedIndices: number[] = [];
    let lockedSum = 0;
    slices.forEach((s, idx) => {
      if (s.locked) {
        lockedSum += Math.max(0, Number(s.weight) || 0);
      } else {
        unlockedIndices.push(idx);
      }
    });

    if (unlockedIndices.length === 0) {
      showToast('Todas as fatias estão travadas! Destrave pelo menos uma para nivelar.');
      return;
    }

    const lockedCount = slices.length - unlockedIndices.length;
    const remaining = Math.max(0, Math.round((100 - lockedSum) * 10000) / 10000);

    if (lockedSum >= 100) {
      setSlices((prev) => prev.map((s) => (s.locked ? s : { ...s, weight: 0 })));
      showToast(
        `As fatias travadas já somam ${Number(lockedSum.toFixed(2))}%. As demais foram zeradas.`
      );
      return;
    }

    // Distribui o restante igualmente (com ajuste fino na última fatia destravada para fechar em 100%)
    const useHighPrecision = remaining / unlockedIndices.length < 0.1;
    const scale = useHighPrecision ? 10000 : 100;
    const baseEach = Math.floor((remaining / unlockedIndices.length) * scale) / scale;
    const usedByOthers = baseEach * (unlockedIndices.length - 1);
    const lastEach = Math.max(
      0,
      Math.round((remaining - usedByOthers) * scale) / scale
    );
    const lastUnlockedIdx = unlockedIndices[unlockedIndices.length - 1];

    setSlices((prev) =>
      prev.map((s, idx) => {
        if (s.locked) return s;
        return {
          ...s,
          weight: idx === lastUnlockedIdx ? lastEach : baseEach,
        };
      })
    );

    if (lockedCount > 0) {
      showToast(
        `Porcentagens niveladas entre ${unlockedIndices.length} fatia(s) destravada(s) (${lockedCount} travada(s) mantida(s))!`
      );
    } else {
      showToast('Chances niveladas igualmente!');
    }
  };

  const handleUploadSliceImage = async (idx: number, file: File) => {
    setUploadingSliceIdx(idx);
    try {
      const compressed = await compressImageFile(file, 720, 0.8);
      const fd = new FormData();
      fd.append('file', compressed);
      fd.append('folder', 'wheels');
      const res = await api('/api/upload', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.url) {
        handleUpdateSlice(idx, {
          bg_image_url: data.url,
          bg_image_fit: slices[idx]?.bg_image_fit || 'cover',
          bg_image_rotate: slices[idx]?.bg_image_rotate ?? 0,
          bg_image_zoom: slices[idx]?.bg_image_zoom ?? 100,
          bg_image_offset_x: slices[idx]?.bg_image_offset_x ?? 0,
          bg_image_offset_y: slices[idx]?.bg_image_offset_y ?? 0,
        });
        setExpandedImageIdx(idx);
        showToast('Imagem enviada! Ajuste o enquadramento abaixo.');
      } else {
        showToast(data?.error || 'Falha ao enviar imagem.');
      }
    } catch {
      showToast('Erro ao processar imagem.');
    } finally {
      setUploadingSliceIdx(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlices = slices.filter((s) => s.label.trim().length > 0);
    if (title.trim().length < 2) {
      showToast('Digite um título para a roleta.');
      return;
    }
    if (cleanSlices.length < 2) {
      showToast('Preencha pelo menos 2 campos/fatias.');
      return;
    }

    setSubmitting(true);
    try {
      const isEdit = Boolean(editingId);
      const res = await api('/api/wheels', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(isEdit ? { id: editingId } : {}),
          title: title.trim(),
          accent_color: accentColor,
          slices: cleanSlices,
          livepix_enabled: livepixEnabled,
          livepix_min_amount: Number(livepixMinAmount) || 0,
          livepix_multi_spin: livepixMultiSpin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data?.wheel?.id) setSelectedId(data.wheel.id);
        resetForm();
        showToast(isEdit ? 'Wheel of Fortune atualizada!' : 'Wheel of Fortune criada!');
        await refreshWheels();
        await onReload();
      } else {
        showToast(data?.error || 'Erro ao salvar roleta.');
      }
    } catch {
      showToast('Erro de conexão ao salvar roleta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Tem certeza que deseja excluir esta Wheel of Fortune?')) return;
    try {
      const res = await api(`/api/wheels?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        if (editingId === id) resetForm();
        showToast('Roleta excluída.');
        await refreshWheels();
      }
    } catch {
      showToast('Erro ao excluir roleta.');
    }
  };

  const handleSpin = async (
    wheelId: string,
    action: 'spin' | 'test_livepix' | 'clear_history' | 'clear_super_wins',
    simParams?: { donor_name: string; amount_brl: number }
  ) => {
    if (
      action === 'clear_super_wins' &&
      !confirm('Tem certeza que deseja limpar o histórico de vencedores de Superganhos desta roleta?')
    ) {
      return;
    }
    setSpinning(true);
    try {
      const res = await api('/api/wheels/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wheel_id: wheelId,
          action,
          ...(action === 'test_livepix'
            ? {
                donor_name: (simParams?.donor_name || 'Apoiador_Teste').trim() || 'Apoiador_Teste',
                amount_brl:
                  simParams?.amount_brl ?? (selectedWheel?.livepix_min_amount || 10),
              }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (action === 'clear_history') {
          showToast('Histórico de giros limpo.');
        } else if (action === 'clear_super_wins') {
          showToast('Histórico de vencedores de Superganhos limpo.');
        } else if (action === 'test_livepix') {
          const cnt = Number(data?.count || 1);
          showToast(
            cnt > 10
              ? `PIX simulado! Multi-Giro Gacha (×${cnt}) disparado no overlay OBS.`
              : cnt > 1
              ? `PIX simulado! ${cnt} giros disparados no overlay OBS.`
              : 'PIX simulado! A roleta está girando no overlay OBS.'
          );
        } else {
          showToast('Play disparado! A roleta está girando ao vivo no OBS.');
        }
        await refreshWheels();
      } else {
        showToast(data?.error || 'Erro ao acionar roleta.');
      }
    } catch {
      showToast('Erro de conexão.');
    } finally {
      setSpinning(false);
    }
  };

  const handleUpdateDeliveryStatus = async (
    wheelId: string,
    groupId: string,
    spinIds: string[],
    deliveryStatus: WheelDeliveryStatus
  ) => {
    const labelMap: Record<WheelDeliveryStatus, string> = {
      pending: 'Pendente',
      preparing: 'Em preparo',
      shipped: 'Enviado',
      delivered: 'Entregue',
    };

    const idSet = new Set(spinIds);
    const nowIso = new Date().toISOString();
    setUpdatingDeliveryId(groupId);
    setWheels((prev) =>
      prev.map((w) =>
        w.id !== wheelId
          ? w
          : {
              ...w,
              super_wins: (w.super_wins || []).map((sp) =>
                idSet.has(sp.id)
                  ? { ...sp, delivery_status: deliveryStatus, delivery_updated_at: nowIso }
                  : sp
              ),
              spins: (w.spins || []).map((sp) =>
                idSet.has(sp.id)
                  ? { ...sp, delivery_status: deliveryStatus, delivery_updated_at: nowIso }
                  : sp
              ),
            }
      )
    );

    try {
      const res = await api('/api/wheels/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wheel_id: wheelId,
          action: 'update_delivery_status',
          spin_ids: spinIds,
          delivery_status: deliveryStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const countNote = spinIds.length > 1 ? ` (${spinIds.length} prêmios)` : '';
        showToast(`Andamento atualizado para: ${labelMap[deliveryStatus]}${countNote}.`);
        await refreshWheels();
      } else {
        showToast(data?.error || 'Erro ao atualizar andamento da entrega.');
        await refreshWheels();
      }
    } catch {
      showToast('Erro de conexão ao atualizar andamento.');
      await refreshWheels();
    } finally {
      setUpdatingDeliveryId(null);
    }
  };

  const handleToggleArchiveSuperWin = async (
    wheelId: string,
    groupId: string,
    spinIds: string[],
    archived: boolean
  ) => {
    if (!spinIds || spinIds.length === 0) return;
    const idSet = new Set(spinIds);
    const nowIso = archived ? new Date().toISOString() : null;
    setArchivingGroupId(groupId);
    setWheels((prev) =>
      prev.map((w) =>
        w.id !== wheelId
          ? w
          : {
              ...w,
              super_wins: (w.super_wins || []).map((sp) =>
                idSet.has(sp.id)
                  ? { ...sp, admin_archived: archived, admin_archived_at: nowIso }
                  : sp
              ),
              spins: (w.spins || []).map((sp) =>
                idSet.has(sp.id)
                  ? { ...sp, admin_archived: archived, admin_archived_at: nowIso }
                  : sp
              ),
            }
      )
    );

    try {
      const res = await api('/api/wheels/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wheel_id: wheelId,
          action: 'archive_super_wins',
          spin_ids: spinIds,
          archived,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(
          archived
            ? 'Vencedor arquivado no painel interno (continua visível na loja).'
            : 'Vencedor restaurado para os ativos.'
        );
        await refreshWheels();
      } else {
        showToast(data?.error || 'Erro ao arquivar vencedor.');
        await refreshWheels();
      }
    } catch {
      showToast('Erro de conexão ao arquivar vencedor.');
      await refreshWheels();
    } finally {
      setArchivingGroupId(null);
    }
  };

  const openSimModal = () => {
    if (!selectedWheel) return;
    const defaultVal =
      selectedWheel.livepix_min_amount && selectedWheel.livepix_min_amount > 0
        ? String(selectedWheel.livepix_min_amount)
        : '10';
    setSimAmount(defaultVal);
    if (!simNick.trim()) setSimNick('Apoiador_Teste');
    setSimModalOpen(true);
  };

  const handleConfirmSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWheel) return;
    const parsed = Number(String(simAmount).replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      showToast('Informe um valor válido em R$.');
      return;
    }
    setSimModalOpen(false);
    await handleSpin(selectedWheel.id, 'test_livepix', {
      donor_name: simNick.trim() || 'Apoiador_Teste',
      amount_brl: parsed,
    });
  };

  const handleCopy = async (key: string, text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    showToast(msg);
    setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 2500);
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const buildObsUrl = (wheelId: string) => {
    const params = new URLSearchParams();
    if (obsSound) params.set('sound', '1');
    if (obsHideIdle) params.set('hide_idle', '1');
    const qs = params.toString();
    return `${origin}/overlay/roleta/${wheelId}${qs ? `?${qs}` : ''}`;
  };

  const handleGiftSpinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWheel || !giftSelectedId || giftSubmitting) return;
    const count = Math.min(50, Math.max(1, Math.trunc(Number(giftSpinsCount) || 1)));
    setGiftSubmitting(true);
    try {
      const res = await api('/api/wheels/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          wheel_id: selectedWheel.id,
          action: 'gift_spin',
          supporter_id: giftSelectedId,
          spins_count: count,
          gift_reason: giftReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || 'Erro ao presentear giro.');
        return;
      }
      setGiftModalOpen(false);
      showToast(
        `${count === 1 ? '1 giro presenteado' : `${count} giros presenteados`} para ${data?.donor_name || 'o participante'}!`
      );
      await refreshWheels();
    } catch {
      showToast('Erro de conexão ao presentear giro.');
    } finally {
      setGiftSubmitting(false);
    }
  };

  const unifiedPrizeGroups = useMemo(() => {
    const active: Array<ReturnType<typeof groupSuperWinsByWindow>[number] & { wheel_id: string; wheel_title: string }> = [];
    const archived: Array<ReturnType<typeof groupSuperWinsByWindow>[number] & { wheel_id: string; wheel_title: string }> = [];
    let activeRawTotal = 0;
    let archivedRawTotal = 0;
    let pendingGroups = 0;
    let preparingGroups = 0;
    let shippedGroups = 0;
    let deliveredGroups = 0;

    for (const w of wheels) {
      const list = w.super_wins || [];
      const actRaw = list.filter((sp) => !sp.admin_archived);
      const arcRaw = list.filter((sp) => Boolean(sp.admin_archived));
      activeRawTotal += actRaw.length;
      archivedRawTotal += arcRaw.length;

      for (const g of groupSuperWinsByWindow(actRaw, { fallbackDonor: 'Giro Manual' })) {
        active.push({ ...g, wheel_id: w.id, wheel_title: w.title });
        const st = g.delivery_status || 'pending';
        if (st === 'delivered') deliveredGroups++;
        else if (st === 'shipped') shippedGroups++;
        else if (st === 'preparing') preparingGroups++;
        else pendingGroups++;
      }
      for (const g of groupSuperWinsByWindow(arcRaw, { fallbackDonor: 'Giro Manual' })) {
        archived.push({ ...g, wheel_id: w.id, wheel_title: w.title });
      }
    }
    const byLatest = (
      a: { latestAt: string },
      b: { latestAt: string }
    ) => Date.parse(b.latestAt) - Date.parse(a.latestAt);
    active.sort(byLatest);
    archived.sort(byLatest);

    return {
      active,
      archived,
      activeRawTotal,
      archivedRawTotal,
      kpis: {
        pending: pendingGroups,
        preparing: preparingGroups,
        shipped: shippedGroups,
        delivered: deliveredGroups,
      },
    };
  }, [wheels]);

  const filteredGiftSupporters = useMemo(() => {
    const q = giftSearch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    if (!q) return giftSupporters.slice(0, 50);
    return giftSupporters
      .filter((s) =>
        s.display_nick
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 50);
  }, [giftSupporters, giftSearch]);

  const allHistorySpins = useMemo(() => {
    const merged: Array<WheelSpinRecord & { wheel_title: string; wheel_accent: string }> = [];
    for (const w of wheels) {
      for (const sp of w.spins || []) {
        merged.push({
          ...sp,
          wheel_title: w.title,
          wheel_accent: w.accent_color || '#E11D48',
        });
      }
    }
    merged.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return merged.slice(0, 100);
  }, [wheels]);

  const handleRefreshHistory = async () => {
    setHistoryRefreshing(true);
    try {
      await refreshWheels();
      showToast('Histórico de giros atualizado.');
    } catch {
      showToast('Erro ao atualizar histórico.');
    } finally {
      setHistoryRefreshing(false);
    }
  };

  const handleClearCommonHistory = async () => {
    const targetWheelIds =
      historyWheelFilter !== 'all'
        ? [historyWheelFilter]
        : Array.from(new Set(allHistorySpins.filter((s) => !s.prize_tier).map((s) => s.wheel_id)));
    if (targetWheelIds.length === 0) {
      showToast('Não há giros comuns para limpar.');
      return;
    }
    const label =
      historyWheelFilter !== 'all'
        ? 'os giros comuns desta roleta'
        : `os giros comuns de ${targetWheelIds.length} roleta(s)`;
    if (
      !confirm(
        `Limpar ${label}? Superprêmios (Bronze, Ouro, Diamante e Legendary) NÃO serão apagados.`
      )
    ) {
      return;
    }
    setClearingCommon(true);
    try {
      for (const wid of targetWheelIds) {
        await api('/api/wheels/spin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wheel_id: wid, action: 'clear_common_history' }),
        });
      }
      await refreshWheels();
      showToast('Giros comuns removidos. Superprêmios preservados.');
    } catch {
      showToast('Erro ao limpar giros comuns.');
    } finally {
      setClearingCommon(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-abas do módulo Wheel of Spin: Roletas, Prêmios e Histórico de Giros */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-2xl bg-zinc-950/90 border border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveSubTab('wheels')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all min-w-0 ${
              activeSubTab === 'wheels'
                ? 'bg-gradient-to-r from-lycoris-600 to-rose-700 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Disc3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">Roletas</span>
            <span
              className={`px-1 sm:px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-black leading-none shrink-0 ${
                activeSubTab === 'wheels' ? 'bg-black/30 text-white' : 'bg-zinc-800 text-zinc-300'
              }`}
            >
              {wheels.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('prizes')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all min-w-0 ${
              activeSubTab === 'prizes'
                ? 'bg-gothic-gold text-zinc-950 shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <LycorisTrophyIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">Prêmios</span>
            {unifiedPrizeGroups.kpis.pending > 0 && (
              <span
                className={`px-1 sm:px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-black leading-none shrink-0 ${
                  activeSubTab === 'prizes'
                    ? 'bg-zinc-950 text-gothic-gold'
                    : 'bg-amber-500/20 border border-amber-500/50 text-amber-300'
                }`}
              >
                {unifiedPrizeGroups.kpis.pending}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className={`inline-flex items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-bold transition-all min-w-0 ${
              activeSubTab === 'history'
                ? 'bg-sky-600 text-white shadow'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate sm:hidden">Histórico</span>
            <span className="hidden sm:inline truncate">Histórico de Giros</span>
            <span
              className={`px-1 sm:px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-black leading-none shrink-0 ${
                activeSubTab === 'history'
                  ? 'bg-zinc-950/50 text-sky-100'
                  : 'bg-zinc-800 text-zinc-300'
              }`}
            >
              {allHistorySpins.length}
            </span>
          </button>
        </div>
      </div>

      {activeSubTab === 'wheels' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Formulário: Criar / Editar Wheel of Fortune */}
      <form
        onSubmit={handleSave}
        className={`lg:col-span-6 rounded-2xl bg-zinc-950/90 border p-6 space-y-5 h-fit ${
          editingId
            ? 'border-gothic-gold/60 shadow-[0_0_24px_-8px_rgba(218,175,55,0.35)]'
            : 'border-zinc-800'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
            {editingId ? (
              <>
                <Pencil className="w-4 h-4 text-gothic-gold" /> Editando Wheel of Fortune
              </>
            ) : (
              <>
                <Disc3 className="w-5 h-5 text-gothic-gold" /> Nova Wheel of Fortune
              </>
            )}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] font-semibold text-zinc-300"
            >
              Cancelar edição
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs text-zinc-400 mb-1">Nome da Roleta *</label>
            <input
              required
              maxLength={120}
              placeholder="Ex: Roleta de Desafios da Live"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Cor do Halo</label>
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800">
              <input
                type="color"
                value={accentColor}
                onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
                className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer p-0"
              />
              <span className="font-mono text-xs text-zinc-300">{accentColor}</span>
            </div>
          </div>
        </div>

        {/* Campos / Fatias 100% Personalizáveis */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-zinc-200">
                Campos da Roleta ({slices.length}/24)
              </span>
              <span
                className={`ml-2 text-[11px] font-mono ${
                  Math.abs(totalWeight - 100) < 0.05
                    ? 'text-emerald-400'
                    : 'text-amber-300'
                }`}
              >
                Soma: {Number(totalWeight.toFixed(2))}%
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleShuffleSlices}
                title="Misturar a ordem dos campos aleatoriamente"
                className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-300 inline-flex items-center gap-1"
              >
                <Shuffle className="w-3 h-3 text-lycoris-400" /> Embaralhar
              </button>
              <button
                type="button"
                onClick={handleEqualizeWeights}
                title="Distribui o restante até 100% entre as fatias destravadas (mantém as fatias com cadeado intactas)"
                className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-300 inline-flex items-center gap-1"
              >
                <Scale className="w-3 h-3 text-gothic-gold" /> Nivelar %
                {slices.some((s) => s.locked) && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded bg-amber-950/80 border border-gothic-gold/50 text-[9px] font-bold text-gothic-gold inline-flex items-center gap-0.5">
                    <Lock className="w-2.5 h-2.5" />
                    {slices.filter((s) => s.locked).length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleAddSlice}
                className="px-2.5 py-1 rounded-lg bg-lycoris-950/70 hover:bg-lycoris-900/70 border border-lycoris-600/60 text-[11px] font-semibold text-lycoris-200 inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Campo
              </button>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {slices.map((slice, idx) => {
              const rawRealPct = totalWeight > 0 ? (slice.weight / totalWeight) * 100 : 0;
              const realPct =
                rawRealPct > 0 && rawRealPct < 0.1
                  ? rawRealPct.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
                  : rawRealPct > 0 && rawRealPct < 1
                  ? rawRealPct.toFixed(2)
                  : rawRealPct.toFixed(1);
              const isDragTarget =
                dragOverIdx === idx && draggedIdx !== null && draggedIdx !== idx;
              return (
                <div
                  key={slice.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedIdx(idx);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverIdx !== idx) setDragOverIdx(idx);
                  }}
                  onDragLeave={() => {
                    if (dragOverIdx === idx) setDragOverIdx(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedIdx !== null && draggedIdx !== idx) {
                      handleMoveSlice(draggedIdx, idx);
                    }
                    setDraggedIdx(null);
                    setDragOverIdx(null);
                  }}
                  onDragEnd={() => {
                    setDraggedIdx(null);
                    setDragOverIdx(null);
                  }}
                  className={`rounded-xl border p-3 space-y-2.5 transition-all ${
                    draggedIdx === idx ? 'opacity-50 scale-[0.99]' : ''
                  } ${
                    isDragTarget
                      ? 'border-gothic-gold ring-1 ring-gothic-gold/60 bg-amber-950/25'
                      : slice.is_diamond_prize
                        ? 'bg-cyan-950/20 border-cyan-400/70 shadow-[0_0_20px_-8px_rgba(34,211,238,0.45)]'
                        : slice.is_grand_prize
                          ? 'bg-amber-950/15 border-gothic-gold/60'
                          : slice.is_bronze_prize
                            ? 'bg-orange-950/20 border-amber-700/70'
                            : 'bg-zinc-900/75 border-zinc-800'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex items-center justify-between sm:justify-start gap-1.5 min-w-0 sm:flex-1">
                      <div className="flex items-center gap-1.5 min-w-0 sm:flex-1">
                        <span
                          title="Arraste para reordenar"
                          className="hidden sm:inline-flex text-zinc-600 hover:text-zinc-300 cursor-grab active:cursor-grabbing shrink-0"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </span>
                        <div className="flex sm:flex-col items-center gap-1 sm:gap-0 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveSlice(idx, idx - 1)}
                            title="Mover para cima"
                            aria-label="Mover fatia para cima"
                            className="p-1 sm:p-0 rounded bg-zinc-950 sm:bg-transparent border border-zinc-800 sm:border-0 text-zinc-400 sm:text-zinc-500 hover:text-gothic-gold disabled:opacity-25 leading-none"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === slices.length - 1}
                            onClick={() => handleMoveSlice(idx, idx + 1)}
                            title="Mover para baixo"
                            aria-label="Mover fatia para baixo"
                            className="p-1 sm:p-0 rounded bg-zinc-950 sm:bg-transparent border border-zinc-800 sm:border-0 text-zinc-400 sm:text-zinc-500 hover:text-gothic-gold disabled:opacity-25 leading-none"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="text-[11px] sm:text-[10px] font-mono font-bold text-zinc-400 sm:text-zinc-500 w-6 sm:w-5 shrink-0">
                          #{idx + 1}
                        </span>
                        <input
                          required
                          maxLength={80}
                          placeholder="Conteúdo / Prêmio da fatia"
                          value={slice.label}
                          onChange={(e) => handleUpdateSlice(idx, { label: e.target.value })}
                          className="hidden sm:block flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                        />
                      </div>

                      {/* Controles de %, Cadeado e Remover — visíveis na direita tanto no mobile quanto no desktop */}
                      <div className="flex items-center gap-1 shrink-0">
                        <div
                          className="flex items-center gap-1 shrink-0"
                          title={
                            slice.locked
                              ? 'Porcentagem travada (não será alterada ao clicar em Nivelar %)'
                              : 'Chance em % (aceita 0% absoluto ou frações como 0.01%)'
                          }
                        >
                          <input
                            type="number"
                            step="any"
                            min="0"
                            max="1000"
                            value={slice.weight}
                            disabled={Boolean(slice.locked)}
                            onChange={(e) => {
                              if (slice.locked) return;
                              const raw = e.target.value;
                              if (raw === '') {
                                handleUpdateSlice(idx, { weight: 0 });
                                return;
                              }
                              const parsed = Number(raw);
                              handleUpdateSlice(idx, {
                                weight:
                                  Number.isFinite(parsed) && parsed >= 0
                                    ? Math.round(parsed * 10000) / 10000
                                    : 0,
                              });
                            }}
                            className={`w-16 sm:w-20 px-2 py-1.5 text-xs font-mono text-right rounded-lg bg-zinc-950 border focus:outline-none ${
                              slice.locked
                                ? 'border-gothic-gold/55 text-gothic-gold/90 opacity-85 cursor-not-allowed'
                                : 'border-zinc-800 text-gothic-gold focus:border-gothic-gold'
                            }`}
                          />
                          <span className="text-[10px] text-zinc-400 font-mono">%</span>
                          <button
                            type="button"
                            onClick={() => handleUpdateSlice(idx, { locked: !slice.locked })}
                            title={
                              slice.locked
                                ? 'Porcentagem travada — clique para destravar'
                                : 'Travar % desta fatia (protege ao usar Nivelar %)'
                            }
                            aria-label={
                              slice.locked
                                ? 'Destravar porcentagem da fatia'
                                : 'Travar porcentagem da fatia'
                            }
                            className={`p-1.5 rounded-lg border transition-colors ${
                              slice.locked
                                ? 'bg-amber-950/75 border-gothic-gold/65 text-gothic-gold hover:bg-amber-900/70'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-500 hover:text-zinc-200 hover:border-zinc-600'
                            }`}
                          >
                            {slice.locked ? (
                              <Lock className="w-3.5 h-3.5" />
                            ) : (
                              <Unlock className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {slices.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSlice(idx)}
                            title="Remover campo"
                            aria-label="Remover fatia"
                            className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-red-400"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Input de texto em largura total no mobile (< sm) */}
                    <input
                      required
                      maxLength={80}
                      placeholder="Conteúdo / Prêmio da fatia"
                      value={slice.label}
                      onChange={(e) => handleUpdateSlice(idx, { label: e.target.value })}
                      className="sm:hidden w-full px-2.5 py-2 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                    />
                  </div>

                  {/* Personalização visual do campo: Cor de Fundo, Cor do Texto e Imagem de Fundo */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 cursor-pointer shrink-0">
                      <input
                        type="color"
                        value={slice.bg_color || '#E11D48'}
                        onChange={(e) =>
                          handleUpdateSlice(idx, { bg_color: e.target.value.toUpperCase() })
                        }
                        className="w-4 h-4 rounded bg-transparent border-0 cursor-pointer p-0"
                      />
                      <span>Fundo</span>
                    </label>

                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 cursor-pointer shrink-0">
                      <input
                        type="color"
                        value={slice.text_color || '#FFFFFF'}
                        onChange={(e) =>
                          handleUpdateSlice(idx, { text_color: e.target.value.toUpperCase() })
                        }
                        className="w-4 h-4 rounded bg-transparent border-0 cursor-pointer p-0"
                      />
                      <span>Texto</span>
                    </label>

                    <div className="flex-1 min-w-[200px] flex items-center gap-1.5 overflow-hidden">
                      <input
                        type="url"
                        placeholder="Imagem de fundo (URL opcional)"
                        value={slice.bg_image_url || ''}
                        onChange={(e) =>
                          handleUpdateSlice(idx, { bg_image_url: e.target.value })
                        }
                        className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-lycoris-500"
                      />
                      <label className="px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-lycoris-500 text-zinc-300 cursor-pointer inline-flex items-center gap-1 shrink-0">
                        <Upload className="w-3 h-3 text-lycoris-400" />
                        {uploadingSliceIdx === idx ? '...' : 'Foto'}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={uploadingSliceIdx === idx}
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadSliceImage(idx, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {slice.bg_image_url?.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedImageIdx((curr) => (curr === idx ? null : idx))
                          }
                          title="Ajustar enquadramento, rotação e zoom da foto"
                          className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1 shrink-0 transition-colors ${
                            expandedImageIdx === idx
                              ? 'bg-amber-950/70 border-gothic-gold text-gothic-gold'
                              : 'bg-zinc-950 border-zinc-700 text-zinc-300 hover:border-gothic-gold hover:text-gothic-gold'
                          }`}
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>Ajustar</span>
                        </button>
                      )}
                    </div>

                    <label
                      title="Ativar animação de Ganho Bronze (brilho bronze/cobre, partículas e destaque da imagem) quando cair neste item"
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border cursor-pointer shrink-0 select-none transition-colors ${
                        slice.is_bronze_prize && !slice.is_grand_prize && !slice.is_diamond_prize
                          ? 'bg-orange-950/80 border-amber-600 text-amber-400 font-semibold'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-amber-700/70 hover:text-amber-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(
                          slice.is_bronze_prize && !slice.is_grand_prize && !slice.is_diamond_prize
                        )}
                        onChange={(e) =>
                          handleUpdateSlice(idx, {
                            is_bronze_prize: e.target.checked,
                            ...(e.target.checked
                              ? { is_grand_prize: false, is_diamond_prize: false }
                              : {}),
                          })
                        }
                        className="w-3.5 h-3.5 accent-amber-600 rounded cursor-pointer"
                      />
                      <Award className="w-3 h-3" />
                      <span>Ganho Bronze</span>
                    </label>

                    <label
                      title="Ativar animação especial de Ganho Ouro (confetes, aviso de prêmio ouro e destaque da imagem) quando cair neste item"
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border cursor-pointer shrink-0 select-none transition-colors ${
                        slice.is_grand_prize && !slice.is_diamond_prize
                          ? 'bg-amber-950/75 border-gothic-gold text-gothic-gold font-semibold'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-gothic-gold/50 hover:text-zinc-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(slice.is_grand_prize && !slice.is_diamond_prize)}
                        onChange={(e) =>
                          handleUpdateSlice(idx, {
                            is_grand_prize: e.target.checked,
                            ...(e.target.checked
                              ? { is_bronze_prize: false, is_diamond_prize: false, is_legendary_prize: false }
                              : {}),
                          })
                        }
                        className="w-3.5 h-3.5 accent-amber-400 rounded cursor-pointer"
                      />
                      <Trophy className="w-3 h-3" />
                      <span>Ganho Ouro</span>
                    </label>

                    <label
                      title="Ativar animação suprema de Ganho Diamond (chuva de diamantes, visual de joias, fanfarra cristalina e destaque da imagem)"
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border cursor-pointer shrink-0 select-none transition-colors ${
                        slice.is_diamond_prize && !slice.is_legendary_prize
                          ? 'bg-cyan-950/80 border-cyan-300 text-cyan-200 font-semibold shadow-[0_0_12px_rgba(34,211,238,0.35)]'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-cyan-400/60 hover:text-cyan-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(slice.is_diamond_prize && !slice.is_legendary_prize)}
                        onChange={(e) =>
                          handleUpdateSlice(idx, {
                            is_diamond_prize: e.target.checked,
                            ...(e.target.checked
                              ? { is_bronze_prize: false, is_grand_prize: false, is_legendary_prize: false }
                              : {}),
                          })
                        }
                        className="w-3.5 h-3.5 accent-cyan-400 rounded cursor-pointer"
                      />
                      <Gem className="w-3 h-3" />
                      <span>Ganho Diamond</span>
                    </label>

                    <label
                      title="Ativar categoria máxima Legendary (cor camaleão iridescente animada na roleta, no resultado e na loja)"
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border cursor-pointer shrink-0 select-none transition-colors ${
                        slice.is_legendary_prize
                          ? 'lycoris-legendary-badge border-white/75 font-bold shadow-[0_0_16px_rgba(236,72,153,0.5)]'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-fuchsia-400/60 hover:text-fuchsia-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(slice.is_legendary_prize)}
                        onChange={(e) =>
                          handleUpdateSlice(idx, {
                            is_legendary_prize: e.target.checked,
                            ...(e.target.checked
                              ? { is_bronze_prize: false, is_grand_prize: false, is_diamond_prize: false }
                              : {}),
                          })
                        }
                        className="w-3.5 h-3.5 accent-fuchsia-400 rounded cursor-pointer"
                      />
                      <span className="inline-flex items-center gap-1">
                        <LycorisCrownIcon className="w-3.5 h-3.5 shrink-0" />
                        Legendary
                      </span>
                    </label>

                    <label
                      title="Pontos ganhos (+) ou perdidos (-) na carteira do apoiador quando girar via LivePix e cair nesta fatia (use 0 para nenhum efeito)"
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border shrink-0 transition-colors ${
                        (slice.points_delta || 0) > 0
                          ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                          : (slice.points_delta || 0) < 0
                          ? 'bg-rose-950/70 border-rose-500/60 text-rose-300'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                      }`}
                    >
                      <Coins className="w-3 h-3 shrink-0" />
                      <span className="text-[10px] font-semibold">Pts</span>
                      <input
                        type="number"
                        step="10"
                        min="-1000000"
                        max="1000000"
                        value={slice.points_delta ?? 0}
                        onChange={(e) => {
                          const v = Math.trunc(Number(e.target.value) || 0);
                          handleUpdateSlice(idx, { points_delta: v === 0 ? undefined : v });
                        }}
                        className="w-16 bg-transparent font-mono text-[11px] font-bold text-right focus:outline-none"
                      />
                    </label>

                    <span className="text-[10px] font-mono text-zinc-500 ml-auto shrink-0 whitespace-nowrap">
                      Real: {realPct}%
                    </span>
                  </div>

                  {/* Painel visual de ajuste da foto na fatia */}
                  {slice.bg_image_url?.trim() && expandedImageIdx === idx && (
                    <div className="pt-2.5 mt-1 border-t border-zinc-800/90 flex flex-col sm:flex-row gap-3 items-start lycoris-expand-panel">
                      <SliceWedgePreview slice={slice} totalSlices={slices.length} />

                      <div className="flex-1 w-full space-y-2.5 text-[11px]">
                        {/* Modo: Preencher vs Ajustar para caber + Girar 90° */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleUpdateSlice(idx, { bg_image_fit: 'cover' })}
                            className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1 font-semibold ${
                              (slice.bg_image_fit || 'cover') === 'cover'
                                ? 'bg-lycoris-600/25 border-lycoris-500 text-white'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Maximize2 className="w-3 h-3" /> Preencher
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateSlice(idx, { bg_image_fit: 'contain' })}
                            className={`px-2 py-1 rounded-lg border inline-flex items-center gap-1 font-semibold ${
                              slice.bg_image_fit === 'contain'
                                ? 'bg-lycoris-600/25 border-lycoris-500 text-white'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Minimize2 className="w-3 h-3" /> Caber
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSlice(idx, {
                                bg_image_rotate: (((slice.bg_image_rotate ?? 0) - 90) % 360 + 360) % 360,
                              })
                            }
                            title="Girar -90°"
                            className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-gothic-gold"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSlice(idx, {
                                bg_image_rotate: ((slice.bg_image_rotate ?? 0) + 90) % 360,
                              })
                            }
                            title="Girar +90°"
                            className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-gothic-gold"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateSlice(idx, {
                                bg_image_fit: 'cover',
                                bg_image_rotate: 0,
                                bg_image_zoom: 100,
                                bg_image_offset_x: 0,
                                bg_image_offset_y: 0,
                              })
                            }
                            className="ml-auto text-[10px] text-zinc-400 hover:text-white underline"
                          >
                            Resetar
                          </button>
                        </div>

                        {/* Sliders: Rotação, Zoom, Posição X e Posição Y */}
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                          <label className="space-y-0.5">
                            <span className="flex justify-between text-[10px] text-zinc-400">
                              <span>Girar</span>
                              <span className="font-mono text-zinc-200">{slice.bg_image_rotate ?? 0}°</span>
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={360}
                              step={5}
                              value={slice.bg_image_rotate ?? 0}
                              onChange={(e) =>
                                handleUpdateSlice(idx, { bg_image_rotate: Number(e.target.value) })
                              }
                              className="w-full accent-gothic-gold"
                            />
                          </label>

                          <label className="space-y-0.5">
                            <span className="flex justify-between text-[10px] text-zinc-400">
                              <span>Zoom</span>
                              <span className="font-mono text-zinc-200">{slice.bg_image_zoom ?? 100}%</span>
                            </span>
                            <input
                              type="range"
                              min={50}
                              max={250}
                              step={5}
                              value={slice.bg_image_zoom ?? 100}
                              onChange={(e) =>
                                handleUpdateSlice(idx, { bg_image_zoom: Number(e.target.value) })
                              }
                              className="w-full accent-lycoris-500"
                            />
                          </label>

                          <label className="space-y-0.5">
                            <span className="flex justify-between text-[10px] text-zinc-400">
                              <span>Posição X</span>
                              <span className="font-mono text-zinc-200">{slice.bg_image_offset_x ?? 0}</span>
                            </span>
                            <input
                              type="range"
                              min={-100}
                              max={100}
                              step={2}
                              value={slice.bg_image_offset_x ?? 0}
                              onChange={(e) =>
                                handleUpdateSlice(idx, { bg_image_offset_x: Number(e.target.value) })
                              }
                              className="w-full accent-lycoris-500"
                            />
                          </label>

                          <label className="space-y-0.5">
                            <span className="flex justify-between text-[10px] text-zinc-400">
                              <span>Posição Y</span>
                              <span className="font-mono text-zinc-200">{slice.bg_image_offset_y ?? 0}</span>
                            </span>
                            <input
                              type="range"
                              min={-100}
                              max={100}
                              step={2}
                              value={slice.bg_image_offset_y ?? 0}
                              onChange={(e) =>
                                handleUpdateSlice(idx, { bg_image_offset_y: Number(e.target.value) })
                              }
                              className="w-full accent-lycoris-500"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Configuração LivePix Webhook */}
        <div className="rounded-xl bg-zinc-900/60 border border-emerald-900/50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Zap className="w-4 h-4" />
              Integração Automática LivePix (Webhook)
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={livepixEnabled}
                onChange={(e) => setLivepixEnabled(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-950 text-emerald-500"
              />
              <span>Ativo</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                Valor mínimo do Pix (R$)
              </label>
              <input
                type="number"
                step="0.50"
                min="0"
                value={livepixMinAmount}
                onChange={(e) => setLivepixMinAmount(e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-4">
              <input
                type="checkbox"
                checked={livepixMultiSpin}
                onChange={(e) => setLivepixMultiSpin(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-950 text-emerald-500"
              />
              <span>Múltiplos giros (ex.: R$ 15 = 3×)</span>
            </label>
          </div>

          <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-400">
              {isLivePixConnected ? (
                <>
                  <strong className="text-emerald-300">API LivePix conectada</strong> via
                  Configurações (valida valor mínimo e exibe nome do apoiador).
                </>
              ) : (
                <>
                  Conecte seu <strong>Client ID / Secret</strong> em{' '}
                  <strong className="text-zinc-200">Configurações</strong> para validar valor mínimo
                  e mostrar o apoiador.
                </>
              )}
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-2.5 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-700 text-[11px] font-semibold text-gothic-gold inline-flex items-center gap-1 shrink-0"
            >
              <Settings className="w-3 h-3" />
              {isLivePixConnected ? 'Gerenciar Conexão' : 'Configurar LivePix'}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all disabled:opacity-50 ${
            editingId
              ? 'bg-gothic-gold text-zinc-950 hover:brightness-110'
              : 'bg-lycoris-600 hover:bg-lycoris-500 text-white shadow-lycoris-glow'
          }`}
        >
          {submitting
            ? 'Salvando...'
            : editingId
            ? 'Salvar Alterações da Roleta'
            : 'Criar Wheel of Fortune'}
        </button>
      </form>

      {/* Coluna Direita: Pré-visualização ao Vivo, Lista, Controles de Live e Histórico */}
      <div className="lg:col-span-6 space-y-5">
        <LiveWheelPreview
          title={title}
          accentColor={accentColor}
          slices={slices}
          isEditing={Boolean(editingId)}
        />

        {/* Lista de Roletas Criadas */}
        <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-3">
          <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-gothic-gold" />
            Roletas Criadas ({wheels.length})
          </h3>

          {wheels.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-4">
              Nenhuma Wheel of Fortune criada ainda. Crie a primeira ao lado!
            </p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {wheels.map((w) => {
                const isSel = w.id === selectedId;
                return (
                  <div
                    key={w.id}
                    onClick={() => setSelectedId(w.id)}
                    className={`cursor-pointer rounded-xl p-3 border flex items-center justify-between gap-2 transition-all ${
                      isSel
                        ? 'bg-lycoris-950/35 border-lycoris-500/70'
                        : 'bg-zinc-900/60 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{w.title}</p>
                      <div className="flex items-center gap-2 mt-0.5 text-[10px] text-zinc-400">
                        <span>{w.slices.length} campos</span>
                        {w.livepix_enabled && (
                          <span className="text-emerald-400 font-semibold inline-flex items-center gap-0.5">
                            <Zap className="w-2.5 h-2.5" /> LivePix ON
                          </span>
                        )}
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleStartEdit(w)}
                        title="Editar roleta"
                        className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(w.id)}
                        title="Excluir roleta"
                        className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Controles ao Vivo da Roleta Selecionada */}
        {selectedWheel && (
          <>
            <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-serif text-lg font-bold text-white truncate">
                  {selectedWheel.title}
                </h3>
                <span className="text-[11px] font-mono text-zinc-400">
                  OBS: 700×700
                </span>
              </div>

              {/* Botões Principais: Girar Roleta, Simular Pix e Presentear Giro */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={spinning}
                  onClick={() => handleSpin(selectedWheel.id, 'spin')}
                  className="py-3 px-4 rounded-xl bg-gradient-to-r from-lycoris-600 via-lycoris-500 to-amber-500 hover:brightness-110 disabled:opacity-50 text-white font-bold text-sm shadow-lycoris-glow flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {spinning ? 'Girando...' : 'Girar Roleta (Play)'}
                </button>

                <button
                  type="button"
                  disabled={spinning}
                  onClick={openSimModal}
                  className="py-3 px-4 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 disabled:opacity-50 border border-emerald-500/50 text-emerald-200 font-semibold text-xs flex items-center justify-center gap-1.5"
                >
                  <Zap className="w-4 h-4 text-emerald-400" />
                  Simular Pix (Testar)
                </button>
              </div>

              <button
                type="button"
                disabled={spinning || giftSubmitting}
                onClick={openGiftModal}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-950/55 hover:bg-amber-900/65 disabled:opacity-50 border border-gothic-gold/60 text-gothic-gold font-extrabold text-xs flex items-center justify-center gap-2 shadow transition-colors"
              >
                <LycorisGiftIcon className="w-4 h-4 shrink-0" />
                Presentear Giro para Participante
              </button>

              {/* Botão: Teste interno de % (100 giros locais sem disparar OBS) */}
              <button
                type="button"
                onClick={() => handleRunInternalPercentTest(selectedWheel, 100)}
                className="w-full py-2 px-3 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 hover:border-purple-400/60 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <FlaskConical className="w-3.5 h-3.5 text-purple-400" />
                Teste interno de % (100 giros sem overlay)
              </button>

              {/* Relatório Temporário do Teste Interno de % */}
              {internalTestReport && internalTestReport.wheelId === selectedWheel.id && (() => {
                const diamondHits = internalTestReport.rows
                  .filter((r) => r.tier === 'diamond')
                  .reduce((sum, r) => sum + r.hits, 0);
                const goldHits = internalTestReport.rows
                  .filter((r) => r.tier === 'gold')
                  .reduce((sum, r) => sum + r.hits, 0);
                const bronzeHits = internalTestReport.rows
                  .filter((r) => r.tier === 'bronze')
                  .reduce((sum, r) => sum + r.hits, 0);
                const totalSuperWins = diamondHits + goldHits + bronzeHits;
                const superWinActualPct = (totalSuperWins / internalTestReport.totalSpins) * 100;
                const superWinExpectedPct = internalTestReport.rows
                  .filter((r) => r.tier !== null)
                  .reduce((sum, r) => sum + r.expectedPct, 0);
                const superExpLabel =
                  superWinExpectedPct > 0 && superWinExpectedPct < 0.1
                    ? superWinExpectedPct.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
                    : superWinExpectedPct > 0 && superWinExpectedPct < 1
                    ? superWinExpectedPct.toFixed(2)
                    : superWinExpectedPct.toFixed(1);

                return (
                <div className="rounded-xl bg-purple-950/20 border border-purple-500/40 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-purple-200 inline-flex items-center gap-1.5">
                      <FlaskConical className="w-3.5 h-3.5 text-purple-400" />
                      Relatório Temporário ({internalTestReport.totalSpins} giros)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRunInternalPercentTest(selectedWheel, 100)}
                        className="text-[11px] font-semibold text-purple-300 hover:text-white inline-flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" /> Rodar novamente
                      </button>
                      <button
                        type="button"
                        onClick={() => setInternalTestReport(null)}
                        title="Fechar relatório"
                        className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Resumo de Superganhos no teste */}
                  <div className="rounded-lg bg-zinc-950/90 border border-gothic-gold/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
                      <Trophy className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
                      <span>Superganhos:</span>
                      <span className="font-mono font-bold text-gothic-gold">
                        {totalSuperWins}x ({superWinActualPct.toFixed(0)}%)
                      </span>
                      <span className="font-mono text-[10px] text-zinc-500">
                        cfg {superExpLabel}%
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      <span className="px-1.5 py-0.5 rounded bg-cyan-950/80 border border-cyan-500/40 text-cyan-200 inline-flex items-center gap-1">
                        <LycorisDiamondIcon className="w-3 h-3" /> {diamondHits}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/80 border border-gothic-gold/40 text-gothic-gold inline-flex items-center gap-1">
                        <LycorisTrophyIcon className="w-3 h-3" /> {goldHits}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-orange-950/80 border border-amber-600/40 text-amber-400 inline-flex items-center gap-1">
                        <LycorisMedalIcon rank={3} className="w-3 h-3" /> {bronzeHits}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {internalTestReport.rows.map((row) => {
                      const actualPct = (row.hits / internalTestReport.totalSpins) * 100;
                      const expLabel =
                        row.expectedPct > 0 && row.expectedPct < 0.1
                          ? row.expectedPct.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
                          : row.expectedPct > 0 && row.expectedPct < 1
                          ? row.expectedPct.toFixed(2)
                          : row.expectedPct.toFixed(1);
                      return (
                        <div
                          key={row.id}
                          className="rounded-lg bg-zinc-950/80 border border-zinc-800/80 px-2.5 py-1.5 space-y-1 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                style={{ backgroundColor: row.bg_color }}
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                              />
                              <span className="font-semibold text-zinc-100 truncate">
                                {row.label}
                              </span>
                              {row.tier === 'diamond' && (
                                <span className="text-[9px] px-1 py-0.5 rounded bg-cyan-950 text-cyan-200 border border-cyan-500/40 shrink-0 inline-flex items-center">
                                  <LycorisDiamondIcon className="w-3 h-3" />
                                </span>
                              )}
                              {row.tier === 'gold' && (
                                <span className="text-[9px] px-1 py-0.5 rounded bg-amber-950 text-gothic-gold border border-gothic-gold/40 shrink-0 inline-flex items-center">
                                  <LycorisTrophyIcon className="w-3 h-3" />
                                </span>
                              )}
                              {row.tier === 'bronze' && (
                                <span className="text-[9px] px-1 py-0.5 rounded bg-orange-950 text-amber-400 border border-amber-600/40 shrink-0 inline-flex items-center">
                                  <LycorisMedalIcon rank={3} className="w-3 h-3" />
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0 font-mono">
                              <span className="text-zinc-500">cfg {expLabel}%</span>
                              <span className="font-bold text-gothic-gold">
                                {row.hits}x ({actualPct.toFixed(0)}%)
                              </span>
                            </div>
                          </div>
                          <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                            <div
                              style={{
                                width: `${Math.min(100, actualPct)}%`,
                                backgroundColor: row.bg_color,
                              }}
                              className="h-full rounded-full transition-all duration-300"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                );
              })()}

              {/* Link OBS + Toggles */}
              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-gothic-gold flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5" /> Overlay OBS Studio
                  </span>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={obsSound}
                        onChange={(e) => setObsSound(e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-950 text-gothic-gold"
                      />
                      <Volume2 className="w-3 h-3 text-gothic-gold" />
                      Som
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={obsHideIdle}
                        onChange={(e) => setObsHideIdle(e.target.checked)}
                        className="rounded border-zinc-700 bg-zinc-950 text-gothic-gold"
                      />
                      <EyeOff className="w-3 h-3 text-gothic-gold" />
                      Ocultar parada
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        `obs-${selectedWheel.id}`,
                        buildObsUrl(selectedWheel.id),
                        'Link OBS da Wheel of Fortune copiado! Use 700×700 no Browser Source.'
                      )
                    }
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all ${
                      copiedKey === `obs-${selectedWheel.id}`
                        ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-300'
                        : 'bg-amber-950/50 border-gothic-gold/55 text-gothic-gold hover:bg-amber-900/60'
                    }`}
                  >
                    {copiedKey === `obs-${selectedWheel.id}` ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Link OBS Copiado!
                      </>
                    ) : (
                      <>
                        <Radio className="w-3.5 h-3.5" /> Copiar Link OBS
                      </>
                    )}
                  </button>
                  <a
                    href={buildObsUrl(selectedWheel.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Abrir prévia da roleta OBS"
                    className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>

            {/* Histórico de Giros */}
            <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-serif text-sm font-bold text-white flex items-center gap-2">
                  <History className="w-4 h-4 text-gothic-gold" />
                  Últimos Giros ({selectedWheel.spins?.length ?? 0})
                </h4>
                {(selectedWheel.spins?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSpin(selectedWheel.id, 'clear_history')}
                    className="text-[11px] text-zinc-400 hover:text-red-400 inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" /> Limpar histórico
                  </button>
                )}
              </div>

              {!selectedWheel.spins || selectedWheel.spins.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-4">
                  Nenhum giro registrado ainda. Clique em &ldquo;Girar Roleta&rdquo; ou envie um Pix!
                </p>
              ) : (
                <div className="rounded-xl bg-black/40 border border-zinc-800/80 divide-y divide-zinc-800/60 max-h-60 overflow-y-auto">
                  {selectedWheel.spins.map((sp) => (
                    <div
                      key={sp.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          style={{ backgroundColor: sp.slice_color || '#E11D48' }}
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                        />
                        <span className="font-semibold text-white truncate">
                          {sp.slice_label}
                        </span>
                        {sp.trigger_source === 'livepix' && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950/80 border border-emerald-600/50 text-[10px] text-emerald-300 font-bold shrink-0">
                            LivePix
                          </span>
                        )}
                        {sp.trigger_source === 'test' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-950/80 border border-amber-600/50 text-[10px] text-amber-300 font-bold shrink-0">
                            Teste
                          </span>
                        )}
                        {sp.trigger_source === 'shop_redeem' && (
                          <span className="px-1.5 py-0.5 rounded bg-lycoris-950/80 border border-lycoris-500/50 text-[10px] text-lycoris-200 font-bold shrink-0">
                            Loja
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[11px] text-zinc-400">
                        {sp.donor_name && (
                          <span className="text-zinc-300">
                            {sp.donor_name}
                            {sp.amount_brl
                              ? ` (R$ ${Number(sp.amount_brl).toFixed(2).replace('.', ',')})`
                              : ''}
                          </span>
                        )}
                        <span>
                          {new Date(sp.created_at).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
      </div>
      )}

      {/* SUB-ABA EXCLUSIVA: PRÊMIOS (Central unificada de Superganhos de todas as roletas) */}
      {activeSubTab === 'prizes' && (() => {
        const baseList =
          superWinArchiveTab === 'archived'
            ? unifiedPrizeGroups.archived
            : unifiedPrizeGroups.active;
        const searchNorm = prizeSearch
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim();

        const filteredGroups = baseList.filter((g) => {
          if (prizeWheelFilter !== 'all' && g.wheel_id !== prizeWheelFilter) return false;
          if (superWinFilter !== 'all' && !g.tiers.includes(superWinFilter)) return false;
          if (
            superWinArchiveTab === 'active' &&
            prizeStatusFilter !== 'all' &&
            (g.delivery_status || 'pending') !== prizeStatusFilter
          ) {
            return false;
          }
          if (searchNorm) {
            const hay = `${g.donor_name} ${g.wheel_title} ${g.prizes.map((p) => p.label).join(' ')}`
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
            if (!hay.includes(searchNorm)) return false;
          }
          return true;
        });

        const renderTierIcon = (tier: string, cls = 'w-3.5 h-3.5 shrink-0') => {
          if (tier === 'legendary') return <LycorisCrownIcon className={cls} />;
          if (tier === 'diamond') return <LycorisDiamondIcon className={cls} />;
          if (tier === 'gold') return <LycorisTrophyIcon className={cls} />;
          return <LycorisMedalIcon rank={3} className={cls} />;
        };

        const tierMeta = {
          legendary: {
            label: 'Legendary',
            cls: 'lycoris-legendary-badge border-white/60',
            pillCls: 'lycoris-legendary-badge border-white/50',
          },
          diamond: {
            label: 'Diamond',
            cls: 'bg-cyan-950/80 border-cyan-400/60 text-cyan-200',
            pillCls: 'bg-cyan-950/60 border-cyan-400/45 text-cyan-200',
          },
          gold: {
            label: 'Ouro',
            cls: 'bg-amber-950/80 border-gothic-gold/70 text-gothic-gold',
            pillCls: 'bg-amber-950/60 border-gothic-gold/50 text-gothic-gold',
          },
          bronze: {
            label: 'Bronze',
            cls: 'bg-orange-950/80 border-amber-600/70 text-amber-400',
            pillCls: 'bg-orange-950/60 border-amber-600/50 text-amber-300',
          },
        } as const;

        const kpiCards: Array<{
          status: WheelDeliveryStatus;
          label: string;
          count: number;
          cls: string;
          Icon: typeof Clock;
        }> = [
          {
            status: 'pending',
            label: 'Pendentes',
            count: unifiedPrizeGroups.kpis.pending,
            cls: 'border-amber-500/45 bg-amber-950/30 text-amber-200',
            Icon: Clock,
          },
          {
            status: 'preparing',
            label: 'Em preparo',
            count: unifiedPrizeGroups.kpis.preparing,
            cls: 'border-sky-500/45 bg-sky-950/30 text-sky-200',
            Icon: Package,
          },
          {
            status: 'shipped',
            label: 'Enviados',
            count: unifiedPrizeGroups.kpis.shipped,
            cls: 'border-violet-500/45 bg-violet-950/30 text-violet-200',
            Icon: Truck,
          },
          {
            status: 'delivered',
            label: 'Entregues',
            count: unifiedPrizeGroups.kpis.delivered,
            cls: 'border-emerald-500/45 bg-emerald-950/30 text-emerald-200',
            Icon: CheckCircle2,
          },
        ];

        return (
          <div className="space-y-5">
            {/* Cabeçalho */}
            <div className="rounded-2xl bg-zinc-950/90 border border-gothic-gold/35 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-serif text-lg sm:text-xl font-bold text-white flex items-center gap-2">
                    <LycorisTrophyIcon className="w-5 h-5" />
                    Central de Prêmios — Vencedores de Superganhos
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Todos os vencedores unificados de todas as roletas ({unifiedPrizeGroups.active.length} envios ativos · {unifiedPrizeGroups.activeRawTotal} prêmios). Pacotes da mesma pessoa em até 2h são agrupados automaticamente.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => refreshWheels()}
                    className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Atualizar
                  </button>
                  {prizeWheelFilter !== 'all' && (
                    <button
                      type="button"
                      onClick={() => handleSpin(prizeWheelFilter, 'clear_super_wins')}
                      className="px-3 py-1.5 rounded-xl bg-red-950/50 hover:bg-red-900/60 border border-red-500/45 text-red-300 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Limpar roleta filtrada
                    </button>
                  )}
                </div>
              </div>

              {/* Cards de KPI clicáveis */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {kpiCards.map((k) => {
                  const KIcon = k.Icon;
                  const active = superWinArchiveTab === 'active' && prizeStatusFilter === k.status;
                  return (
                    <button
                      key={k.status}
                      type="button"
                      onClick={() => {
                        setSuperWinArchiveTab('active');
                        setPrizeStatusFilter((prev) => (prev === k.status ? 'all' : k.status));
                      }}
                      className={`rounded-2xl border p-3.5 text-left transition-all ${k.cls} ${
                        active ? 'ring-2 ring-gothic-gold/80 scale-[1.01]' : 'hover:brightness-110'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider opacity-90">
                          {k.label}
                        </span>
                        <KIcon className="w-4 h-4 shrink-0 opacity-85" />
                      </div>
                      <p className="font-mono text-2xl font-black text-white mt-1">{k.count}</p>
                    </button>
                  );
                })}
              </div>

              {/* Barra de busca + Roleta + Abas Ativos/Arquivados */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-zinc-800/80">
                <div className="md:col-span-5 relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={prizeSearch}
                    onChange={(e) => setPrizeSearch(e.target.value)}
                    placeholder="Buscar por ganhador, prêmio ou roleta..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filtrar por roleta"
                  value={prizeWheelFilter}
                  onChange={(e) => setPrizeWheelFilter(e.target.value)}
                  className="md:col-span-4 px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white focus:border-gothic-gold focus:outline-none"
                >
                  <option value="all">Todas as roletas ({wheels.length})</option>
                  {wheels.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title}
                    </option>
                  ))}
                </select>
                <div className="md:col-span-3 inline-flex items-center gap-1 p-0.5 rounded-xl bg-black/70 border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setSuperWinArchiveTab('active')}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                      superWinArchiveTab === 'active'
                        ? 'bg-gothic-gold text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Ativos ({unifiedPrizeGroups.active.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSuperWinArchiveTab('archived');
                      setPrizeStatusFilter('all');
                    }}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition-colors inline-flex items-center justify-center gap-1 ${
                      superWinArchiveTab === 'archived'
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Archive className="w-3 h-3" />
                    ({unifiedPrizeGroups.archived.length})
                  </button>
                </div>
              </div>

              {/* Filtros de Tier + Status */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Todos', icon: null },
                      { id: 'legendary', label: 'Legendary', icon: <LycorisCrownIcon className="w-3.5 h-3.5 shrink-0" /> },
                      { id: 'diamond', label: 'Diamond', icon: <LycorisDiamondIcon className="w-3.5 h-3.5 shrink-0" /> },
                      { id: 'gold', label: 'Ouro', icon: <LycorisTrophyIcon className="w-3.5 h-3.5 shrink-0" /> },
                      { id: 'bronze', label: 'Bronze', icon: <LycorisMedalIcon rank={3} className="w-3.5 h-3.5 shrink-0" /> },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSuperWinFilter(f.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                        superWinFilter === f.id
                          ? 'bg-lycoris-600 border-lycoris-500 text-white'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f.icon}
                      <span>{f.label}</span>
                    </button>
                  ))}
                </div>

                {superWinArchiveTab === 'active' && prizeStatusFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setPrizeStatusFilter('all')}
                    className="text-[11px] font-bold text-gothic-gold hover:underline inline-flex items-center gap-1"
                  >
                    <X className="w-3 h-3" /> Limpar filtro de status
                  </button>
                )}
              </div>
            </div>

            {/* Grade de Vencedores */}
            {filteredGroups.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-10 text-center text-xs text-zinc-500">
                {superWinArchiveTab === 'archived'
                  ? 'Nenhum vencedor arquivado neste filtro.'
                  : 'Nenhum vencedor de Superganho encontrado neste filtro.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredGroups.map((group) => {
                  const meta = tierMeta[group.highestTier] || tierMeta.gold;
                  const deliveryStatus: WheelDeliveryStatus = group.delivery_status || 'pending';
                  const deliveryMeta =
                    deliveryStatus === 'delivered'
                      ? { cls: 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300', Icon: CheckCircle2 }
                      : deliveryStatus === 'shipped'
                      ? { cls: 'bg-violet-950/80 border-violet-500/50 text-violet-300', Icon: Truck }
                      : deliveryStatus === 'preparing'
                      ? { cls: 'bg-sky-950/80 border-sky-500/50 text-sky-300', Icon: Package }
                      : { cls: 'bg-amber-950/75 border-amber-500/45 text-amber-300', Icon: Clock };
                  const DeliveryIcon = deliveryMeta.Icon;
                  const isUpdating = updatingDeliveryId === group.id;
                  const isArchiving = archivingGroupId === group.id;
                  const isArchivedView = superWinArchiveTab === 'archived';

                  return (
                    <div
                      key={`${group.wheel_id}:${group.id}`}
                      className={`rounded-2xl bg-zinc-950/90 border p-4 space-y-3 transition-colors ${
                        group.highestTier === 'legendary' && !isArchivedView
                          ? 'lycoris-legendary-card'
                          : 'border-zinc-800 hover:border-gothic-gold/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold shrink-0 ${meta.cls}`}
                          >
                            {renderTierIcon(group.highestTier, 'w-3 h-3 shrink-0')}
                            {meta.label}
                          </span>
                          <span className="font-bold text-white text-sm truncate">
                            {group.donor_name}
                          </span>
                          {group.totalPrizes > 1 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-gothic-gold/15 border border-gothic-gold/40 text-[10px] font-mono font-bold text-gothic-gold shrink-0">
                              {group.totalPrizes} prêmios
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isArchiving}
                          onClick={() =>
                            handleToggleArchiveSuperWin(
                              group.wheel_id,
                              group.id,
                              group.spinIds,
                              !isArchivedView
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-50 transition-colors shrink-0 ${
                            isArchivedView
                              ? 'bg-emerald-950/50 hover:bg-emerald-900/60 border-emerald-500/40 text-emerald-300'
                              : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-300 hover:text-white'
                          }`}
                        >
                          {isArchivedView ? (
                            <>
                              <ArchiveRestore className="w-3 h-3" /> Restaurar
                            </>
                          ) : (
                            <>
                              <Archive className="w-3 h-3" /> Arquivar
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-zinc-300">
                          <Disc3 className="w-3 h-3 text-lycoris-400" />
                          {group.wheel_title}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {group.prizes.map((p) => {
                          const pMeta = tierMeta[p.tier] || tierMeta.gold;
                          return (
                            <span
                              key={p.key}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${pMeta.pillCls}`}
                            >
                              {renderTierIcon(p.tier, 'w-3 h-3 shrink-0')}
                              {p.count > 1 && (
                                <span className="font-mono font-extrabold text-white">
                                  {p.count}×
                                </span>
                              )}
                              <span className="truncate max-w-[240px]">{p.label}</span>
                            </span>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/75 text-[11px] text-zinc-400">
                        <div className="flex items-center gap-2 shrink-0">
                          {group.totalAmountBrl != null && (
                            <span className="font-mono text-emerald-300 font-semibold">
                              R$ {Number(group.totalAmountBrl).toFixed(2).replace('.', ',')}
                            </span>
                          )}
                          <span>{formatSuperWinTimeWindow(group.earliestAt, group.latestAt)}</span>
                        </div>

                        <label
                          className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                            deliveryMeta.cls
                          } ${isUpdating ? 'opacity-60 pointer-events-none' : ''}`}
                        >
                          <DeliveryIcon className="w-3 h-3 shrink-0" />
                          <select
                            aria-label={`Andamento da entrega para ${group.donor_name}`}
                            value={deliveryStatus}
                            disabled={isUpdating}
                            onChange={(e) =>
                              handleUpdateDeliveryStatus(
                                group.wheel_id,
                                group.id,
                                group.spinIds,
                                e.target.value as WheelDeliveryStatus
                              )
                            }
                            className="bg-transparent text-inherit text-[11px] font-semibold focus:outline-none cursor-pointer pr-1"
                          >
                            <option value="pending" className="bg-zinc-950 text-amber-300">
                              Pendente
                            </option>
                            <option value="preparing" className="bg-zinc-950 text-sky-300">
                              Em preparo
                            </option>
                            <option value="shipped" className="bg-zinc-950 text-violet-300">
                              Enviado
                            </option>
                            <option value="delivered" className="bg-zinc-950 text-emerald-300">
                              Entregue
                            </option>
                          </select>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* SUB-ABA EXCLUSIVA: HISTÓRICO DE GIROS (auditoria dos 100 giros mais recentes) */}
      {activeSubTab === 'history' && (() => {
        const searchNorm = historySearch
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim();

        const nowMs = Date.now();
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const todayMs = startOfToday.getTime();

        const filtered = allHistorySpins.filter((sp) => {
          if (historyWheelFilter !== 'all' && sp.wheel_id !== historyWheelFilter) return false;
          if (historyOriginFilter !== 'all' && sp.trigger_source !== historyOriginFilter) return false;
          if (historyRarityFilter === 'common' && sp.prize_tier) return false;
          if (
            historyRarityFilter !== 'all' &&
            historyRarityFilter !== 'common' &&
            sp.prize_tier !== historyRarityFilter
          ) {
            return false;
          }
          if (historyPeriodFilter !== 'all') {
            const ts = Date.parse(sp.created_at);
            if (!Number.isFinite(ts)) return false;
            if (historyPeriodFilter === 'today' && ts < todayMs) return false;
            if (historyPeriodFilter === '7d' && nowMs - ts > 7 * 86_400_000) return false;
            if (historyPeriodFilter === '30d' && nowMs - ts > 30 * 86_400_000) return false;
          }
          if (searchNorm) {
            const hay = `${sp.donor_name || ''} ${sp.slice_label || ''} ${sp.wheel_title || ''}`
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase();
            if (!hay.includes(searchNorm)) return false;
          }
          return true;
        });

        const pageSize = 25;
        const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
        const safePage = Math.min(historyPage, totalPages);
        const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

        const originBadge = (src: WheelSpinRecord['trigger_source']) => {
          if (src === 'livepix') {
            return (
              <span className="px-2 py-0.5 rounded-md bg-emerald-950/85 border border-emerald-500/45 text-[10px] font-bold text-emerald-300">
                LivePix
              </span>
            );
          }
          if (src === 'shop_redeem') {
            return (
              <span className="px-2 py-0.5 rounded-md bg-lycoris-950/85 border border-lycoris-500/45 text-[10px] font-bold text-lycoris-200">
                Resgate Loja
              </span>
            );
          }
          if (src === 'admin_gift') {
            return (
              <span className="px-2 py-0.5 rounded-md bg-purple-950/85 border border-purple-500/45 text-[10px] font-bold text-purple-200">
                Presente Adm
              </span>
            );
          }
          if (src === 'test') {
            return (
              <span className="px-2 py-0.5 rounded-md bg-amber-950/85 border border-amber-500/45 text-[10px] font-bold text-amber-300">
                Teste
              </span>
            );
          }
          return (
            <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-700 text-[10px] font-bold text-zinc-300">
              Manual
            </span>
          );
        };

        const rarityBadge = (tier?: WheelSpinRecord['prize_tier']) => {
          if (tier === 'legendary') {
            return (
              <span className="lycoris-legendary-badge px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-white">
                Legendary
              </span>
            );
          }
          if (tier === 'diamond') {
            return (
              <span className="px-2 py-0.5 rounded-full bg-cyan-950/85 border border-cyan-400/55 text-[10px] font-black uppercase text-cyan-200">
                Diamante
              </span>
            );
          }
          if (tier === 'gold') {
            return (
              <span className="px-2 py-0.5 rounded-full bg-amber-950/85 border border-gothic-gold/60 text-[10px] font-black uppercase text-gothic-gold">
                Ouro
              </span>
            );
          }
          if (tier === 'bronze') {
            return (
              <span className="px-2 py-0.5 rounded-full bg-orange-950/85 border border-orange-500/50 text-[10px] font-black uppercase text-orange-300">
                Bronze
              </span>
            );
          }
          return (
            <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-[10px] font-semibold text-zinc-400">
              Comum
            </span>
          );
        };

        return (
          <div className="space-y-4">
            <div className="rounded-3xl bg-zinc-950/90 border border-zinc-800 p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-lg font-black text-white flex items-center gap-2">
                      <History className="w-5 h-5 text-sky-400 shrink-0" />
                      <span>Histórico de Giros</span>
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-sky-950/75 border border-sky-500/40 text-[11px] font-mono font-bold text-sky-200 shrink-0">
                      {allHistorySpins.length}/100
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                    Últimos 100 giros somando todas as suas roletas. A poda automática remove apenas os
                    mais antigos e nunca apaga superprêmios pendentes de entrega.
                  </p>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleRefreshHistory}
                    disabled={historyRefreshing}
                    className="w-full sm:w-auto justify-center px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${historyRefreshing ? 'animate-spin' : ''}`} />
                    <span>Atualizar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearCommonHistory}
                    disabled={clearingCommon}
                    className="w-full sm:w-auto justify-center px-3 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/45 text-xs font-bold text-rose-200 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {clearingCommon ? 'Limpando...' : 'Limpar comuns'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Filtros compactos (2x2 no mobile, 5 colunas no desktop) */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
                <div className="relative col-span-2 lg:col-span-1">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Buscar nick ou prêmio..."
                    className="w-full min-w-0 pl-8 pr-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-sky-500/60"
                  />
                </div>
                <select
                  value={historyWheelFilter}
                  onChange={(e) => setHistoryWheelFilter(e.target.value)}
                  className="w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-sky-500/60"
                >
                  <option value="all">Todas as roletas</option>
                  {wheels.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title}
                    </option>
                  ))}
                </select>
                <select
                  value={historyOriginFilter}
                  onChange={(e) =>
                    setHistoryOriginFilter(e.target.value as typeof historyOriginFilter)
                  }
                  className="w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-sky-500/60"
                >
                  <option value="all">Todas as origens</option>
                  <option value="livepix">LivePix</option>
                  <option value="shop_redeem">Resgate Loja</option>
                  <option value="admin_gift">Presente Adm</option>
                  <option value="manual">Manual</option>
                  <option value="test">Teste</option>
                </select>
                <select
                  value={historyRarityFilter}
                  onChange={(e) =>
                    setHistoryRarityFilter(e.target.value as typeof historyRarityFilter)
                  }
                  className="w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-sky-500/60"
                >
                  <option value="all">Todas raridades</option>
                  <option value="common">Comum</option>
                  <option value="bronze">Bronze</option>
                  <option value="gold">Ouro</option>
                  <option value="diamond">Diamante</option>
                  <option value="legendary">Legendary</option>
                </select>
                <select
                  value={historyPeriodFilter}
                  onChange={(e) =>
                    setHistoryPeriodFilter(e.target.value as typeof historyPeriodFilter)
                  }
                  className="w-full min-w-0 px-2.5 sm:px-3 py-2 rounded-xl bg-black/60 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-sky-500/60"
                >
                  <option value="all">Todo período</option>
                  <option value="today">Hoje</option>
                  <option value="7d">Últimos 7 dias</option>
                  <option value="30d">Últimos 30 dias</option>
                </select>
              </div>

              {/* Resultados */}
              {pageItems.length === 0 ? (
                <div className="rounded-2xl bg-black/45 border border-zinc-800/80 p-8 text-center text-xs text-zinc-400">
                  Nenhum giro encontrado com os filtros atuais.
                </div>
              ) : (
                <>
                  {/* Cards padronizados para Mobile (< md) */}
                  <div className="md:hidden space-y-2.5">
                    {pageItems.map((sp) => (
                      <div
                        key={sp.id}
                        className="rounded-2xl bg-black/50 border border-zinc-800/90 p-3 space-y-2"
                      >
                        {/* Linha 1: Prêmio + Raridade */}
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              style={{ backgroundColor: sp.slice_color || '#E11D48' }}
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                            />
                            <span className="text-xs font-bold text-white truncate">
                              {sp.slice_label}
                            </span>
                          </div>
                          <div className="shrink-0">{rarityBadge(sp.prize_tier)}</div>
                        </div>

                        {/* Linha 2: Participante + Roleta */}
                        <div className="flex items-center justify-between gap-2 min-w-0 text-[11px]">
                          <span className="text-zinc-200 font-semibold truncate">
                            {sp.donor_name || 'Giro na Live'}
                          </span>
                          <span
                            style={{ borderColor: `${sp.wheel_accent}55` }}
                            className="px-2 py-0.5 rounded-md border bg-zinc-950/80 text-[10px] text-zinc-300 max-w-[48%] truncate shrink-0"
                          >
                            {sp.wheel_title}
                          </span>
                        </div>

                        {/* Linha 3: Origem + Valor + Data/Hora */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-zinc-800/70">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {originBadge(sp.trigger_source)}
                            {sp.amount_brl != null && Number(sp.amount_brl) > 0 && (
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-950/60 border border-emerald-500/35 text-[10px] font-mono font-bold text-emerald-300 shrink-0">
                                R$ {Number(sp.amount_brl).toFixed(2).replace('.', ',')}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-zinc-400 shrink-0 tabular-nums">
                            {new Date(sp.created_at).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Tabela completa para Desktop (md+) */}
                  <div className="hidden md:block rounded-2xl bg-black/45 border border-zinc-800/80 overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-400">
                          <th className="px-3.5 py-2.5 font-bold">Prêmio</th>
                          <th className="px-3.5 py-2.5 font-bold">Participante</th>
                          <th className="px-3.5 py-2.5 font-bold">Roleta</th>
                          <th className="px-3.5 py-2.5 font-bold">Origem</th>
                          <th className="px-3.5 py-2.5 font-bold">Raridade</th>
                          <th className="px-3.5 py-2.5 font-bold text-right">Valor</th>
                          <th className="px-3.5 py-2.5 font-bold text-right">Data / Hora</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/60">
                        {pageItems.map((sp) => (
                          <tr key={sp.id} className="hover:bg-zinc-900/50 transition-colors">
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              <div className="inline-flex items-center gap-2 max-w-[220px]">
                                <span
                                  style={{ backgroundColor: sp.slice_color || '#E11D48' }}
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                />
                                <span className="font-bold text-white truncate">
                                  {sp.slice_label}
                                </span>
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-zinc-200 font-semibold">
                              {sp.donor_name || 'Giro na Live'}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-zinc-400">
                              <span
                                style={{ borderColor: `${sp.wheel_accent}55` }}
                                className="px-2 py-0.5 rounded-md border bg-zinc-950/70 text-[11px]"
                              >
                                {sp.wheel_title}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              {originBadge(sp.trigger_source)}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap">
                              {rarityBadge(sp.prize_tier)}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-right font-mono text-zinc-300">
                              {sp.amount_brl != null && Number(sp.amount_brl) > 0
                                ? `R$ ${Number(sp.amount_brl).toFixed(2).replace('.', ',')}`
                                : '—'}
                            </td>
                            <td className="px-3.5 py-2.5 whitespace-nowrap text-right font-mono text-[11px] text-zinc-400">
                              {new Date(sp.created_at).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                year: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Paginação 25 por página */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-zinc-400 pt-1">
                    <span className="text-center sm:text-left">
                      Mostrando {(safePage - 1) * pageSize + 1}–
                      {Math.min(safePage * pageSize, filtered.length)} de {filtered.length} registro
                      {filtered.length === 1 ? '' : 's'}
                    </span>
                    {totalPages > 1 && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 disabled:opacity-40 text-zinc-200 font-semibold"
                        >
                          Anterior
                        </button>
                        <span className="px-2.5 font-mono text-zinc-300">
                          {safePage}/{totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setHistoryPage((p) => Math.min(totalPages, p + 1))}
                          className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 disabled:opacity-40 text-zinc-200 font-semibold"
                        >
                          Próxima
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal Portal: Simular PIX na Roleta (Nome + Valor em R$) */}
      {simModalOpen &&
        selectedWheel &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setSimModalOpen(false)}
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[#0d0d12] border border-emerald-500/40 shadow-[0_0_50px_-10px_rgba(16,185,129,0.45)] p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                    <Zap className="w-3.5 h-3.5" /> Simulador ao vivo OBS
                  </span>
                  <h3 className="font-serif text-lg font-bold text-white mt-0.5">
                    Simular PIX — {selectedWheel.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSimModalOpen(false)}
                  className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmSimulate} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                    Nome do doador
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    autoFocus
                    value={simNick}
                    onChange={(e) => setSimNick(e.target.value)}
                    placeholder="Ex: Tales, Lontsu, Apoiador..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-zinc-300">
                    Valor do PIX (R$)
                  </label>
                  <input
                    type="number"
                    required
                    step="0.50"
                    min="0.50"
                    max="100000"
                    value={simAmount}
                    onChange={(e) => setSimAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-sm font-mono font-bold text-gothic-gold focus:outline-none focus:border-gothic-gold"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {['5', '10', '20', '50', '120', '260'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setSimAmount(preset)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold transition-colors ${
                          simAmount === preset
                            ? 'bg-emerald-950/80 border-emerald-500 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        R$ {preset}
                      </button>
                    ))}
                  </div>

                  {/* Prévia instantânea de quantos giros serão disparados */}
                  {(() => {
                    const parsedVal = Number(String(simAmount).replace(',', '.'));
                    const minAmt = Number(selectedWheel.livepix_min_amount ?? 0);
                    const estSpins =
                      selectedWheel.livepix_multi_spin &&
                      Number.isFinite(parsedVal) &&
                      parsedVal > 0 &&
                      minAmt > 0
                        ? Math.max(1, Math.min(200, Math.floor(parsedVal / minAmt)))
                        : 1;
                    return (
                      <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 px-3 py-2 text-[11px] text-zinc-300 flex items-center justify-between gap-2">
                        <span>
                          {estSpins > 10 ? (
                            <>
                              Disparará{' '}
                              <strong className="text-gothic-gold">×{estSpins} giros</strong>{' '}
                              <span className="text-emerald-300 font-bold">(Modo Gacha ✦)</span>
                            </>
                          ) : estSpins > 1 ? (
                            <>
                              Disparará <strong className="text-white">{estSpins} giros</strong> em
                              sequência
                            </>
                          ) : (
                            <>
                              Disparará <strong className="text-white">1 giro</strong> de teste
                            </>
                          )}
                        </span>
                        {minAmt > 0 && (
                          <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                            R$ {minAmt}/giro
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSimModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-300"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={spinning}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    {spinning ? 'Disparando...' : 'Disparar Simulação'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Modal Portal: Presentear Giro para Participante */}
      {giftModalOpen &&
        selectedWheel &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setGiftModalOpen(false)}
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[#0d0d12] border border-gothic-gold/50 shadow-[0_0_50px_-10px_rgba(218,175,55,0.45)] p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-gothic-gold">
                    <LycorisGiftIcon className="w-4 h-4" /> Presentear Giro ao Vivo
                  </span>
                  <h3 className="font-serif text-lg font-bold text-white mt-0.5">
                    {selectedWheel.title}
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Gira no OBS e na Loja em nome da carteira escolhida e registra automaticamente em
                    &ldquo;Meus Prêmios&rdquo; + envia pop-up ao participante.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setGiftModalOpen(false)}
                  aria-label="Fechar"
                  className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleGiftSpinSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                    Participante (Carteira cadastrada)
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={giftSearch}
                      onChange={(e) => setGiftSearch(e.target.value)}
                      placeholder="Buscar por nome..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto rounded-xl bg-black/70 border border-zinc-800 divide-y divide-zinc-800/80">
                    {giftLoadingSupporters ? (
                      <p className="text-xs text-zinc-500 text-center py-4">Carregando carteiras...</p>
                    ) : filteredGiftSupporters.length === 0 ? (
                      <p className="text-xs text-zinc-500 text-center py-4">
                        Nenhuma carteira encontrada.
                      </p>
                    ) : (
                      filteredGiftSupporters.map((s) => {
                        const isSel = giftSelectedId === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setGiftSelectedId(s.id)}
                            className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                              isSel
                                ? 'bg-amber-950/65 text-gothic-gold font-bold'
                                : 'text-zinc-200 hover:bg-zinc-900'
                            }`}
                          >
                            <span className="truncate">{s.display_nick}</span>
                            <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                              {s.balance.toLocaleString('pt-BR')} pts
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                      Qtd. Giros
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={giftSpinsCount}
                      onChange={(e) => setGiftSpinsCount(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-sm font-mono font-bold text-gothic-gold focus:border-gothic-gold focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                      Motivo (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={giftReason}
                      onChange={(e) => setGiftReason(e.target.value)}
                      placeholder="Ex: Sorteio Discord"
                      className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white placeholder:text-zinc-500 focus:border-gothic-gold focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setGiftModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-300"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={!giftSelectedId || giftSubmitting}
                    className="px-4 py-2 rounded-xl bg-gothic-gold hover:brightness-110 disabled:opacity-45 text-zinc-950 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg"
                  >
                    <LycorisGiftIcon className="w-3.5 h-3.5" />
                    {giftSubmitting ? 'Enviando...' : 'Presentear & Girar'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
