"use client";

import React, { useEffect, useState } from 'react';

const GLITCH_CHARS = '█▓▒░#@$%&*?!§∆Ø¥†';

function buildGlitchString(len: number, seedOffset: number): string {
  let out = '';
  for (let i = 0; i < len; i++) {
    const idx = Math.abs(
      Math.floor(Math.random() * GLITCH_CHARS.length) + seedOffset + i
    ) % GLITCH_CHARS.length;
    out += GLITCH_CHARS[idx];
  }
  return out;
}

interface CloakedGlitchTextProps {
  kind: 'name' | 'balance';
  seed?: number;
  className?: string;
}

export default function CloakedGlitchText({
  kind,
  seed = 1,
  className = '',
}: CloakedGlitchTextProps) {
  const length = kind === 'name' ? 9 : 6;
  const initialText = kind === 'name' ? '▓█░▒#@$§*' : '░█▓#%?';
  const [text, setText] = useState(initialText);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setText(buildGlitchString(length, seed));
    }, 140);
    return () => window.clearInterval(interval);
  }, [length, seed]);

  return (
    <span
      data-text={text}
      aria-label={kind === 'name' ? 'Nome oculto' : 'Saldo oculto'}
      title="Identidade e saldo ocultos pelo Manto da Invisibilidade Carmesim"
      className={`lycoris-glitch-text font-mono tracking-wider select-none ${
        kind === 'balance' ? 'text-xs font-black' : 'text-sm font-black'
      } ${className}`}
    >
      {text}
    </span>
  );
}
