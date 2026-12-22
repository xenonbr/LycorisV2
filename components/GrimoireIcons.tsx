"use client";

import React from 'react';
import { GRIMOIRE_RELIC_MAP, isValidRelicKey } from '@/lib/grimoire';

interface GrimoireRelicIconProps {
  relicKey: string;
  className?: string;
  fallbackEmoji?: string;
  alt?: string;
}

export function GrimoireRelicIcon({
  relicKey,
  className = 'w-full h-full object-cover rounded-lg',
  fallbackEmoji = '🌹',
  alt,
}: GrimoireRelicIconProps) {
  if (isValidRelicKey(relicKey)) {
    const meta = GRIMOIRE_RELIC_MAP[relicKey];
    return (
      <img
        src={`/icons/grimoire/${relicKey}.webp`}
        alt={alt || meta.name}
        loading="lazy"
        decoding="async"
        className={className}
      />
    );
  }
  return <span aria-hidden="true">{fallbackEmoji}</span>;
}

export function GrimoireBookIcon({
  className = 'w-full h-full object-cover',
}: {
  className?: string;
}) {
  return (
    <img
      src="/icons/grimoire/grimoire_book.webp"
      alt="Grimório da Lycoris"
      loading="lazy"
      decoding="async"
      className={className}
    />
  );
}

export function NitroBadgeIcon({ className = 'w-3.5 h-3.5' }: { className?: string }) {
  return (
    <img
      src="/icons/nitro-badge.webp"
      alt="Nitro"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function LycorisFlameIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/lycoris-flame.webp"
      alt="Ofensiva"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function LycorisWheelIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <img
      src="/icons/lycoris-wheel.webp"
      alt="Roleta da Lycoris"
      loading="lazy"
      decoding="async"
      className={`${className} object-cover rounded-lg inline-block shrink-0`}
    />
  );
}

export function LycorisCrownIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/lycoris-crown.webp"
      alt="Coroa"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function LycorisTrophyIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/lycoris-trophy.webp"
      alt="Troféu"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function SalvadorCarmesimIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <img
      src="/icons/grimoire/salvador-carmesim.webp"
      alt="Salvador Carmesim"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export type GrimoireEntityKey =
  | 'queen_pratus'
  | 'petal_merchant'
  | 'mirror_voice'
  | 'eclipse_shadow'
  | 'blood_altar'
  | 'crimson_raven';

export function GrimoireEntityPortrait({
  entityKey,
  alt,
  className = 'w-full h-full object-cover',
}: {
  entityKey: GrimoireEntityKey | string;
  alt?: string;
  className?: string;
}) {
  const safeKey = [
    'queen_pratus',
    'petal_merchant',
    'mirror_voice',
    'eclipse_shadow',
    'blood_altar',
    'crimson_raven',
  ].includes(entityKey)
    ? entityKey
    : 'queen_pratus';
  return (
    <img
      src={`/icons/grimoire/events/${safeKey}.webp`}
      alt={alt || 'Entidade do Grimório'}
      loading="lazy"
      decoding="async"
      className={className}
    />
  );
}
