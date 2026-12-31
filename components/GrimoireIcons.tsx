"use client";

import React from 'react';
import { GRIMOIRE_RELIC_MAP, isValidRelicKey } from '@/lib/grimoire';

interface GrimoireRelicIconProps {
  relicKey: string;
  className?: string;
  alt?: string;
}

export function GrimoireRelicIcon({
  relicKey,
  className = 'w-full h-full object-cover rounded-lg',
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
  if (relicKey === 'lootbox_points') {
    return (
      <div className={`${className} flex items-center justify-center bg-amber-950/60 p-1`}>
        <LycorisPetalIcon className="w-full h-full object-contain" />
      </div>
    );
  }
  if (relicKey === 'tcg_pack') {
    return (
      <img
        src="/icons/grimoire/tcg/tcg_pack_closed.webp"
        alt={alt || 'Pacotinho Lycoris TCG'}
        loading="lazy"
        decoding="async"
        className={`${className} object-contain`}
      />
    );
  }
  return <GrimoireBookIcon className={className} />;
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

export function LycorisPetalIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/lycoris-petal.webp"
      alt="Lycoris"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function LycorisDiamondIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/tier-diamond.webp"
      alt="Diamond"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function LycorisMedalIcon({
  rank,
  className = 'w-4 h-4',
}: {
  rank: 1 | 2 | 3;
  className?: string;
}) {
  const map = {
    1: { src: '/icons/medal-gold.webp', alt: 'Ouro (1º)' },
    2: { src: '/icons/medal-silver.webp', alt: 'Prata (2º)' },
    3: { src: '/icons/medal-bronze.webp', alt: 'Bronze (3º)' },
  }[rank];
  return (
    <img
      src={map.src}
      alt={map.alt}
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function GrimoireActionIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/grimoire-action.webp"
      alt="Ações do Grimório"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function EnigmaLockIcon({
  unlocked = false,
  className = 'w-5 h-5',
}: {
  unlocked?: boolean;
  className?: string;
}) {
  return (
    <img
      src={unlocked ? '/icons/enigma-unlock.webp' : '/icons/enigma-lock.webp'}
      alt={unlocked ? 'Enigma desbloqueado' : 'Enigma selado'}
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function LycorisGiftIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/lycoris-gift.webp"
      alt="Presente"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function GrimoireSwordsIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/grimoire-swords.webp"
      alt="Maldições"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function GrimoireShieldIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/grimoire-shield.webp"
      alt="Defesas"
      loading="lazy"
      decoding="async"
      className={`${className} object-contain inline-block shrink-0`}
    />
  );
}

export function GrimoireDiceIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <img
      src="/icons/grimoire-dice.webp"
      alt="Evento Aleatório"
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
