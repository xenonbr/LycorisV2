"use client";

import React from 'react';
import { Palette, RotateCcw } from 'lucide-react';
import { DEFAULT_OVERLAY_THEME, OverlayThemeConfig } from '@/lib/types';

export function mergeOverlayTheme(raw?: Partial<OverlayThemeConfig> | null): OverlayThemeConfig {
  return {
    primary_color: raw?.primary_color || DEFAULT_OVERLAY_THEME.primary_color,
    secondary_color: raw?.secondary_color || DEFAULT_OVERLAY_THEME.secondary_color,
    card_bg_color: raw?.card_bg_color || DEFAULT_OVERLAY_THEME.card_bg_color,
    card_opacity:
      typeof raw?.card_opacity === 'number' && Number.isFinite(raw.card_opacity)
        ? Math.min(100, Math.max(0, raw.card_opacity))
        : DEFAULT_OVERLAY_THEME.card_opacity,
    text_primary: raw?.text_primary || DEFAULT_OVERLAY_THEME.text_primary,
    text_secondary: raw?.text_secondary || DEFAULT_OVERLAY_THEME.text_secondary,
    ...(raw?.completion_sound_url ? { completion_sound_url: raw.completion_sound_url } : {}),
  };
}

export function hexToRgbString(hex: string): string {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return '9, 9, 13';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '9, 9, 13';
  return `${r}, ${g}, ${b}`;
}

export function cardBgRgba(theme: OverlayThemeConfig): string {
  const rgb = hexToRgbString(theme.card_bg_color);
  const alpha = Math.min(1, Math.max(0, (theme.card_opacity ?? 88) / 100));
  return `rgba(${rgb}, ${alpha.toFixed(2)})`;
}

const LYCORIS_PRESETS: { name: string; theme: OverlayThemeConfig }[] = [
  {
    name: 'Red Spider Lily',
    theme: {
      primary_color: '#E11D48',
      secondary_color: '#DAAF37',
      card_bg_color: '#09090D',
      card_opacity: 88,
      text_primary: '#FFFFFF',
      text_secondary: '#A1A1AA',
    },
  },
  {
    name: 'Ouro Imperial',
    theme: {
      primary_color: '#DAAF37',
      secondary_color: '#F59E0B',
      card_bg_color: '#100C06',
      card_opacity: 90,
      text_primary: '#FFFBEB',
      text_secondary: '#D6C79C',
    },
  },
  {
    name: 'Ametista Noturna',
    theme: {
      primary_color: '#9333EA',
      secondary_color: '#F472B6',
      card_bg_color: '#0C0714',
      card_opacity: 88,
      text_primary: '#FAF5FF',
      text_secondary: '#C4B5FD',
    },
  },
  {
    name: 'Esmeralda LivePix',
    theme: {
      primary_color: '#10B981',
      secondary_color: '#DAAF37',
      card_bg_color: '#06110E',
      card_opacity: 88,
      text_primary: '#ECFDF5',
      text_secondary: '#A7F3D0',
    },
  },
];

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

function ColorField({ label, value, onChange }: ColorFieldProps) {
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#E11D48';

  return (
    <div className="space-y-1">
      <label className="block text-[11px] text-zinc-400">{label}</label>
      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 focus-within:border-lycoris-500">
        <input
          type="color"
          value={safeHex}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="w-6 h-6 rounded-md bg-transparent border-0 cursor-pointer p-0 shrink-0"
          title={`Escolher ${label}`}
        />
        <input
          type="text"
          maxLength={7}
          value={value}
          onChange={(e) => {
            const v = e.target.value.toUpperCase();
            onChange(v.startsWith('#') ? v : `#${v}`);
          }}
          className="w-full bg-transparent text-xs font-mono text-zinc-200 focus:outline-none uppercase"
        />
      </div>
    </div>
  );
}

interface OverlayThemeEditorProps {
  value: OverlayThemeConfig;
  onChange: (next: OverlayThemeConfig) => void;
}

export default function OverlayThemeEditor({ value, onChange }: OverlayThemeEditorProps) {
  const theme = mergeOverlayTheme(value);

  const update = (patch: Partial<OverlayThemeConfig>) => {
    onChange({ ...theme, ...patch });
  };

  return (
    <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-zinc-200 flex items-center gap-1.5">
          <Palette className="w-3.5 h-3.5 text-gothic-gold" />
          Personalização Visual do Overlay
        </span>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_OVERLAY_THEME })}
          className="text-[11px] text-zinc-400 hover:text-white inline-flex items-center gap-1"
        >
          <RotateCcw className="w-3 h-3" /> Padrão Lycoris
        </button>
      </div>

      {/* Presets rápidos */}
      <div className="flex flex-wrap gap-1.5">
        {LYCORIS_PRESETS.map((preset) => (
          <button
            key={preset.name}
            type="button"
            onClick={() => onChange({ ...preset.theme })}
            className="px-2.5 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-[11px] text-zinc-300 inline-flex items-center gap-1.5 transition-colors"
          >
            <span
              style={{ backgroundColor: preset.theme.primary_color }}
              className="w-2.5 h-2.5 rounded-full"
            />
            <span
              style={{ backgroundColor: preset.theme.secondary_color }}
              className="w-2.5 h-2.5 rounded-full -ml-1 ring-1 ring-zinc-950"
            />
            <span>{preset.name}</span>
          </button>
        ))}
      </div>

      {/* Color Pickers Nativos + HEX */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <ColorField
          label="Cor Primária / Destaque"
          value={theme.primary_color}
          onChange={(primary_color) => update({ primary_color })}
        />
        <ColorField
          label="Cor Secundária / Acento"
          value={theme.secondary_color}
          onChange={(secondary_color) => update({ secondary_color })}
        />
        <ColorField
          label="Fundo do Card"
          value={theme.card_bg_color}
          onChange={(card_bg_color) => update({ card_bg_color })}
        />
        <ColorField
          label="Texto Principal"
          value={theme.text_primary}
          onChange={(text_primary) => update({ text_primary })}
        />
        <ColorField
          label="Texto Secundário"
          value={theme.text_secondary}
          onChange={(text_secondary) => update({ text_secondary })}
        />
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <label>Opacidade do Card</label>
            <span className="font-mono text-zinc-200">{theme.card_opacity}%</span>
          </div>
          <div className="px-2.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center">
            <input
              type="range"
              min={0}
              max={100}
              step={2}
              value={theme.card_opacity}
              onChange={(e) => update({ card_opacity: Number(e.target.value) })}
              className="w-full accent-lycoris-500 cursor-pointer"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
