"use client";

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Sparkles, X } from 'lucide-react';
import { stripEmojis } from '@/lib/grimoire';

export interface ShopToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ShopActionToastProps {
  toast: ShopToastMessage | null;
  currencyName?: string;
  onClose: () => void;
}

function formatCurrencyInMessage(text: string, currencyName?: string): string {
  const clean = stripEmojis(text);
  if (!currencyName || !clean) return clean;
  const trimmed = currencyName.trim();
  if (!trimmed || trimmed.toLowerCase() === 'pontos') return clean;
  // Substitui "X pontos" ou "de pontos" em mensagens genéricas de RPC pelo nome da moeda da loja
  return clean.replace(/(\d[\d.,]*\s+)pontos\b/gi, `$1${trimmed}`);
}

export default function ShopActionToast({
  toast,
  currencyName,
  onClose,
}: ShopActionToastProps) {
  useEffect(() => {
    if (!toast) return;
    const ms = toast.type === 'error' ? 5600 : 4600;
    const timer = window.setTimeout(() => {
      onClose();
    }, ms);
    return () => window.clearTimeout(timer);
  }, [toast, onClose]);

  if (!toast || typeof document === 'undefined') return null;

  const displayText = formatCurrencyInMessage(toast.text, currencyName);

  const styleMap =
    toast.type === 'error'
      ? {
          wrap: 'bg-[#1a090e]/95 border-rose-500/80 text-rose-100 shadow-[0_18px_50px_-10px_rgba(225,29,72,0.65)]',
          iconWrap: 'bg-rose-950 border-rose-500/60 text-rose-300',
          Icon: AlertCircle,
        }
      : toast.type === 'info'
      ? {
          wrap: 'bg-[#120d1c]/95 border-gothic-gold/75 text-amber-100 shadow-[0_18px_50px_-10px_rgba(218,175,55,0.5)]',
          iconWrap: 'bg-amber-950/90 border-gothic-gold/55 text-gothic-gold',
          Icon: Sparkles,
        }
      : {
          wrap: 'bg-[#081711]/95 border-emerald-500/80 text-emerald-100 shadow-[0_18px_50px_-10px_rgba(16,185,129,0.55)]',
          iconWrap: 'bg-emerald-950 border-emerald-500/60 text-emerald-300',
          Icon: CheckCircle2,
        };

  const IconComp = styleMap.Icon;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="fixed top-4 inset-x-3 sm:inset-x-4 z-[170] flex justify-center pointer-events-none"
    >
      <div
        key={toast.id}
        className={`pointer-events-auto w-full max-w-md rounded-2xl border-2 backdrop-blur-xl px-4 py-3.5 flex items-start gap-3 animate-in fade-in slide-in-from-top-4 duration-300 ${styleMap.wrap}`}
      >
        <div
          className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${styleMap.iconWrap}`}
        >
          <IconComp className="w-4 h-4" />
        </div>
        <p className="text-xs sm:text-[13px] font-semibold leading-snug flex-1 pt-0.5 break-words">
          {displayText}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar aviso"
          className="p-1 rounded-lg opacity-75 hover:opacity-100 hover:bg-white/10 transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>,
    document.body
  );
}
