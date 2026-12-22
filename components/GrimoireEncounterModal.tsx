"use client";

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Sparkles,
  X,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Coins,
  Tag,
  Zap,
  Backpack,
} from 'lucide-react';
import { GrimoireEntityPortrait, GrimoireEntityKey, GrimoireRelicIcon } from './GrimoireIcons';
import { GRIMOIRE_RELIC_MAP, isValidRelicKey } from '@/lib/grimoire';

export interface ActiveEncounterOption {
  key: string;
  label: string;
  hint: string;
  minBalance: number;
  canAfford: boolean;
  isSafeDecline: boolean;
}

export interface ActiveEncounterPayload {
  id: string;
  event_key: string;
  entity_key: GrimoireEntityKey;
  entity_name: string;
  entity_title: string;
  accent_color: string;
  title: string;
  rarity: 'common' | 'rare' | 'legendary';
  narrative: string;
  expires_at: string;
  created_at: string;
  options: ActiveEncounterOption[];
}

export interface EncounterResolveResult {
  ok: boolean;
  isPositive: boolean;
  isSafeDecline: boolean;
  pointsDelta: number;
  newBalance: number;
  rewardRelicKey: string | null;
  rewardDiscountPercent: number;
  rewardBuff: string | null;
  summary: string;
  entityKey: GrimoireEntityKey;
  entityName: string;
  title: string;
}

interface GrimoireEncounterModalProps {
  open: boolean;
  encounter: ActiveEncounterPayload | null;
  shopKey: string;
  currencyName: string;
  onClose: () => void;
  onResolved: (result: EncounterResolveResult) => Promise<void> | void;
}

const BUFF_LABELS: Record<string, string> = {
  barrier_6h: 'Barreira de Pétalas ativa por 6h',
  elixir_2x: 'Elixir Carmesim (2x no próximo check-in) ativado',
  mirror_24h: 'Espelho de Lycoris armado por 24h',
  shadow_veil: 'Véu das Sombras armado para seu próximo ataque',
};

export default function GrimoireEncounterModal({
  open,
  encounter,
  shopKey,
  currencyName,
  onClose,
  onResolved,
}: GrimoireEncounterModalProps) {
  const [snapshotEncounter, setSnapshotEncounter] = useState<ActiveEncounterPayload | null>(null);
  const [submittingKey, setSubmittingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<EncounterResolveResult | null>(null);

  // Mantém uma cópia local do encontro enquanto o modal estiver aberto,
  // para que limpar pendingEncounter no pai após a resposta NÃO feche o modal antes do usuário ver o resultado.
  useEffect(() => {
    if (!open) {
      setSnapshotEncounter(null);
      setSubmittingKey(null);
      setErrorMsg(null);
      setResult(null);
      return;
    }
    if (encounter) {
      setSnapshotEncounter((prev) => {
        if (!prev || prev.id !== encounter.id) {
          setSubmittingKey(null);
          setErrorMsg(null);
          setResult(null);
          return encounter;
        }
        return encounter;
      });
    }
  }, [encounter, open]);

  const activeEncounter = encounter || snapshotEncounter;
  const isVisible = Boolean(open && activeEncounter);

  // Trava 100% o scroll da página atrás (desktop + mobile Chrome / iOS Safari)
  useEffect(() => {
    if (!isVisible || typeof window === 'undefined') return;
    const scrollY = window.scrollY;
    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;
    const prevBodyOverscroll = body.style.overscrollBehavior;

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overscrollBehavior = 'none';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      body.style.overscrollBehavior = prevBodyOverscroll;
      window.scrollTo(0, scrollY);
    };
  }, [isVisible]);

  if (!isVisible || !activeEncounter || typeof document === 'undefined') return null;

  const rarityBadge =
    activeEncounter.rarity === 'legendary'
      ? { label: 'Chamado Lendário', cls: 'lycoris-legendary-badge border-white/60' }
      : activeEncounter.rarity === 'rare'
      ? {
          label: 'Chamado Raro',
          cls: 'bg-purple-950/90 border-purple-400/70 text-purple-200',
        }
      : {
          label: 'Chamado do Jardim',
          cls: 'bg-lycoris-950/90 border-lycoris-500/60 text-lycoris-200',
        };

  const handleChoose = async (option: ActiveEncounterOption) => {
    if (submittingKey || !option.canAfford) return;
    setSubmittingKey(option.key);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/points/wallet/grimoire/encounters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          encounter_id: activeEncounter.id,
          option_key: option.key,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json?.error || 'Não foi possível responder ao chamado.');
        return;
      }
      const parsed = json as EncounterResolveResult;
      setResult(parsed);
      void Promise.resolve(onResolved(parsed)).catch(() => {});
    } catch {
      setErrorMsg('Erro de conexão ao responder ao chamado.');
    } finally {
      setSubmittingKey(null);
    }
  };

  const grantedRelic =
    result?.rewardRelicKey && isValidRelicKey(result.rewardRelicKey)
      ? GRIMOIRE_RELIC_MAP[result.rewardRelicKey]
      : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md overscroll-none touch-none lycoris-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submittingKey) onClose();
      }}
    >
      <div
        style={{
          borderColor: `${activeEncounter.accent_color}88`,
          boxShadow: `0 0 65px -15px ${activeEncounter.accent_color}99`,
        }}
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto overscroll-contain touch-pan-y rounded-3xl bg-gradient-to-b from-[#160914] via-[#0d0911] to-[#08080c] border-2 p-5 sm:p-6 space-y-4 lycoris-modal-panel"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={Boolean(submittingKey)}
          aria-label="Fechar"
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Cabeçalho com Retrato da Entidade */}
        <div className="flex items-center gap-4 pr-6">
          <div
            style={{ borderColor: `${activeEncounter.accent_color}aa` }}
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 shrink-0 shadow-xl bg-black"
          >
            <GrimoireEntityPortrait
              entityKey={activeEncounter.entity_key}
              alt={activeEncounter.entity_name}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0 space-y-1">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider ${rarityBadge.cls}`}
            >
              <Sparkles className="w-3 h-3" />
              {rarityBadge.label}
            </span>
            <h3 className="font-serif text-lg sm:text-xl font-black text-white leading-tight">
              {activeEncounter.title}
            </h3>
            <p className="text-[11px] font-semibold text-gothic-gold">
              {activeEncounter.entity_name} ·{' '}
              <span className="text-zinc-400 font-normal">{activeEncounter.entity_title}</span>
            </p>
          </div>
        </div>

        {/* Narrativa ou Resultado */}
        {!result ? (
          <>
            <div className="rounded-2xl bg-black/55 border border-zinc-800/90 p-4 text-xs sm:text-sm text-zinc-200 leading-relaxed italic">
              “{activeEncounter.narrative}”
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-rose-950/75 border border-rose-500/55 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2">
              {activeEncounter.options.map((opt) => {
                const isBusy = submittingKey === opt.key;
                const disabled = Boolean(submittingKey) || !opt.canAfford;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleChoose(opt)}
                    className={`w-full text-left rounded-2xl border px-4 py-3 transition-all ${
                      opt.isSafeDecline
                        ? 'bg-zinc-950/80 hover:bg-zinc-900 border-zinc-800 text-zinc-300'
                        : opt.canAfford
                        ? 'bg-gradient-to-r from-lycoris-950/85 via-zinc-950/90 to-zinc-950/90 hover:brightness-115 border-lycoris-500/55 text-white shadow-md'
                        : 'bg-zinc-950/50 border-zinc-800/70 text-zinc-500 cursor-not-allowed opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-bold flex items-center gap-1.5">
                        {opt.isSafeDecline && (
                          <ShieldCheck className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                        {isBusy ? 'Selando escolha...' : opt.label}
                      </span>
                      {opt.minBalance > 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 ${
                            opt.canAfford
                              ? 'bg-amber-950/80 border border-gothic-gold/50 text-gothic-gold'
                              : 'bg-rose-950/80 border border-rose-500/40 text-rose-300'
                          }`}
                        >
                          Mín. {opt.minBalance.toLocaleString('pt-BR')} {currencyName}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-1">{opt.hint}</p>
                  </button>
                );
              })}
            </div>

            <p className="text-[10px] text-zinc-500 text-center">
              Se fechar agora, este chamado ficará pendente no topo do Grimório até expirar.
            </p>
          </>
        ) : (
          <div className="space-y-4">
            <div
              className={`rounded-2xl border p-4 sm:p-5 space-y-3 text-center ${
                result.isSafeDecline
                  ? 'bg-zinc-900/80 border-zinc-700 text-zinc-200'
                  : result.isPositive
                  ? 'bg-emerald-950/55 border-emerald-500/60 text-emerald-100'
                  : 'bg-rose-950/55 border-rose-500/60 text-rose-100'
              }`}
            >
              <div className="flex items-center justify-center gap-2 text-sm font-black uppercase tracking-wider">
                {result.isSafeDecline ? (
                  <ShieldCheck className="w-5 h-5 text-zinc-300" />
                ) : result.isPositive ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-rose-400" />
                )}
                <span>
                  {result.isSafeDecline
                    ? 'Caminho Seguro'
                    : result.isPositive
                    ? 'Destino Favorável!'
                    : 'Provação do Jardim'}
                </span>
              </div>

              <p className="text-xs sm:text-sm leading-relaxed">{result.summary}</p>

              {/* Resumo objetivo dos ganhos / perdas / recompensas */}
              <div className="flex flex-col items-center gap-2 pt-1">
                {result.pointsDelta !== 0 ? (
                  <div className="inline-flex flex-wrap items-center justify-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-black/65 border border-white/20 text-xs font-mono font-black">
                      <Coins className="w-3.5 h-3.5 text-gothic-gold" />
                      <span
                        className={result.pointsDelta > 0 ? 'text-emerald-300' : 'text-rose-300'}
                      >
                        {result.pointsDelta > 0 ? '+' : ''}
                        {result.pointsDelta.toLocaleString('pt-BR')} {currencyName}
                      </span>
                    </span>
                    <span className="text-[11px] text-zinc-300 font-mono">
                      Saldo atual: <strong className="text-white">{result.newBalance.toLocaleString('pt-BR')}</strong>
                    </span>
                  </div>
                ) : (
                  !grantedRelic &&
                  !result.rewardDiscountPercent &&
                  !result.rewardBuff && (
                    <span className="text-[11px] text-zinc-400">
                      Seu saldo permaneceu inalterado ({result.newBalance.toLocaleString('pt-BR')}{' '}
                      {currencyName}).
                    </span>
                  )
                )}

                {grantedRelic && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-950/75 border border-gothic-gold/50 text-xs text-amber-100 font-semibold">
                    <GrimoireRelicIcon
                      relicKey={grantedRelic.key}
                      alt={grantedRelic.name}
                      className="w-5 h-5 rounded object-cover"
                    />
                    <Backpack className="w-3.5 h-3.5 text-gothic-gold shrink-0" />
                    <span>+1 {grantedRelic.name} na mochila!</span>
                  </div>
                )}

                {result.rewardDiscountPercent > 0 && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-950/75 border border-gothic-gold/50 text-xs text-gothic-gold font-bold">
                    <Tag className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Selo do Mercador ({result.rewardDiscountPercent}% OFF) adicionado à mochila!
                    </span>
                  </div>
                )}

                {result.rewardBuff && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-950/80 border border-purple-400/50 text-xs text-purple-200 font-bold">
                    <Zap className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                    <span>{BUFF_LABELS[result.rewardBuff] || result.rewardBuff}</span>
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-600 hover:brightness-110 text-white text-xs font-extrabold uppercase tracking-wider shadow-lg"
            >
              Continuar no Jardim
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
