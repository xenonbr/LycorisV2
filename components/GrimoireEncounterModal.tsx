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
  ChevronRight,
  Film,
  FlaskConical,
} from 'lucide-react';
import { GrimoireEntityPortrait, GrimoireEntityKey, GrimoireRelicIcon } from './GrimoireIcons';
import { JarBreakCelebration } from './LycorisJarVisual';
import { GRIMOIRE_RELIC_MAP, isValidRelicKey } from '@/lib/grimoire';
import {
  EncounterScenePhase,
  getGrimoireEncounterSceneSrc,
  hasSpecialGrimoireScene,
  splitEncounterNarrative,
} from '@/lib/grimoireEvents';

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
  jarPointsAdded?: number;
  jarName?: string | null;
  jarBroke?: boolean;
  jarBreakResult?: JarBreakCelebration | null;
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
  const [reducedMotion, setReducedMotion] = useState(false);
  const [failedSceneSrc, setFailedSceneSrc] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  // Mantém uma cópia local do encontro enquanto o modal estiver aberto,
  // para que limpar pendingEncounter no pai após a resposta NÃO feche o modal antes do usuário ver o resultado.
  useEffect(() => {
    if (!open) {
      setSnapshotEncounter(null);
      setSubmittingKey(null);
      setErrorMsg(null);
      setResult(null);
      setFailedSceneSrc(null);
      return;
    }
    if (encounter) {
      setSnapshotEncounter((prev) => {
        if (!prev || prev.id !== encounter.id) {
          setSubmittingKey(null);
          setErrorMsg(null);
          setResult(null);
          setFailedSceneSrc(null);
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

  const scenePhase: EncounterScenePhase = !result
    ? 'idle'
    : result.isSafeDecline
    ? 'idle'
    : result.isPositive
    ? 'win'
    : 'loss';

  const sceneSrc = getGrimoireEncounterSceneSrc(
    activeEncounter.entity_key,
    activeEncounter.event_key,
    scenePhase
  );
  const showSpecialBadge = !result && hasSpecialGrimoireScene(activeEncounter.event_key);
  const useStaticFallback = reducedMotion || failedSceneSrc === sceneSrc;
  const narrativeSegments = splitEncounterNarrative(activeEncounter.narrative);

  const stageStateClass = result
    ? result.isSafeDecline
      ? 'brightness-[0.65] saturate-50'
      : result.isPositive
      ? 'lycoris-rpg-stage-win'
      : 'lycoris-rpg-stage-loss'
    : '';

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

    // Preload sob demanda das reações apenas quando o jogador se compromete com uma escolha não-neutra
    if (!option.isSafeDecline && !reducedMotion && typeof window !== 'undefined') {
      (['win', 'loss'] as const).forEach((phase) => {
        const img = new window.Image();
        img.src = getGrimoireEncounterSceneSrc(
          activeEncounter.entity_key,
          activeEncounter.event_key,
          phase
        );
      });
    }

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
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-black/82 backdrop-blur-md overscroll-none touch-none lycoris-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submittingKey) onClose();
      }}
    >
      <div
        style={{
          borderColor: `${activeEncounter.accent_color}88`,
          boxShadow: `0 0 70px -16px ${activeEncounter.accent_color}aa`,
        }}
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y rounded-3xl bg-gradient-to-b from-[#0c0710] via-[#0d0911] to-[#08080c] border-2 lycoris-modal-panel"
      >
        {/* Palco Animado RPG 16:9 */}
        <div
          className={`relative w-full aspect-[16/9] bg-[#07040a] overflow-hidden select-none border-b border-white/10 ${stageStateClass}`}
        >
          {useStaticFallback ? (
            <div className="w-full h-full flex items-center justify-center bg-[radial-gradient(circle_at_center,rgba(225,29,72,0.16),transparent_70%)]">
              <div
                style={{ borderColor: `${activeEncounter.accent_color}aa` }}
                className="w-32 h-32 sm:w-36 sm:h-36 rounded-2xl overflow-hidden border-2 shadow-2xl bg-black"
              >
                <GrimoireEntityPortrait
                  entityKey={activeEncounter.entity_key}
                  alt={activeEncounter.entity_name}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          ) : (
            <img
              key={sceneSrc}
              src={sceneSrc}
              alt={`${activeEncounter.entity_name} — ${activeEncounter.title}`}
              decoding="async"
              onError={() => setFailedSceneSrc(sceneSrc)}
              className={`w-full h-full object-cover transition-all duration-500 ${
                result?.isSafeDecline ? 'brightness-[0.62] saturate-50' : ''
              }`}
            />
          )}

          {/* Vinheta atmosférica sutil */}
          <div className="absolute inset-0 pointer-events-none bg-gradient-to-b from-black/45 via-transparent to-[#0c0710]" />
          <div className="absolute inset-x-0 bottom-0 h-28 pointer-events-none bg-gradient-to-t from-[#0c0710] via-[#0c0710]/80 to-transparent" />

          {/* HUD Superior Esquerdo: Raridade & Cena Especial */}
          <div className="absolute top-3 left-3 right-12 flex flex-wrap items-center gap-1.5 z-10">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider shadow-lg backdrop-blur-sm ${rarityBadge.cls}`}
            >
              <Sparkles className="w-3 h-3" />
              {rarityBadge.label}
            </span>
            {showSpecialBadge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-gothic-gold/60 bg-black/65 backdrop-blur-sm text-[10px] font-bold text-gothic-gold uppercase tracking-wider shadow">
                <Film className="w-2.5 h-2.5" />
                Cena Especial
              </span>
            )}
          </div>

          {/* Botão Fechar em vidro escuro */}
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(submittingKey)}
            aria-label="Fechar"
            className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-zinc-200 flex items-center justify-center transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Nameplate RPG no rodapé do palco */}
          <div className="absolute inset-x-0 bottom-0 z-10 px-4 sm:px-5 pb-3 pt-6 flex items-end justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold leading-snug drop-shadow">
                <span className="text-gothic-gold">{activeEncounter.entity_name}</span>
                <span className="text-zinc-400"> · {activeEncounter.entity_title}</span>
              </p>
              <h3 className="font-serif text-lg sm:text-xl font-black text-white leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                {activeEncounter.title}
              </h3>
            </div>

            {result && (
              <span
                className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider backdrop-blur-md ${
                  result.isSafeDecline
                    ? 'bg-zinc-950/85 border-zinc-600/80 text-zinc-200'
                    : result.isPositive
                    ? 'bg-emerald-950/85 border-emerald-400/70 text-emerald-200'
                    : 'bg-rose-950/85 border-rose-400/70 text-rose-200'
                }`}
              >
                {result.isSafeDecline ? (
                  <ShieldCheck className="w-3 h-3" />
                ) : result.isPositive ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <AlertTriangle className="w-3 h-3" />
                )}
                <span className="hidden sm:inline">
                  {result.isSafeDecline
                    ? 'Caminho Seguro'
                    : result.isPositive
                    ? 'Destino Favorável'
                    : 'Provação'}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Corpo: Caixa de Diálogo + Comandos RPG ou Resultado */}
        <div className="p-4 sm:p-5 space-y-3.5">
          {!result ? (
            <>
              <div
                style={{ borderLeftColor: activeEncounter.accent_color }}
                className="rounded-2xl bg-[#120b18]/90 border border-zinc-800/90 border-l-[3px] px-4 py-3.5 text-xs sm:text-sm leading-relaxed space-y-2 lycoris-rpg-dialogue-in shadow-inner"
              >
                {narrativeSegments.map((seg, idx) =>
                  seg.kind === 'speech' ? (
                    <p key={idx} className="text-amber-50 font-medium tracking-[0.005em]">
                      “{seg.text}”
                    </p>
                  ) : (
                    <p key={idx} className="text-zinc-300/90 italic">
                      {seg.text}
                    </p>
                  )
                )}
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
                      className={`group w-full text-left rounded-2xl border px-3.5 sm:px-4 py-3 transition-all ${
                        opt.isSafeDecline
                          ? 'bg-zinc-950/80 hover:bg-zinc-900 border-zinc-800 hover:border-zinc-600 text-zinc-300'
                          : opt.canAfford
                          ? 'bg-gradient-to-r from-[#230c18]/95 via-[#140d19]/95 to-[#0f0c14]/95 hover:brightness-115 border-lycoris-500/50 hover:border-gothic-gold/75 text-white shadow-md'
                          : 'bg-zinc-950/50 border-zinc-800/70 text-zinc-500 cursor-not-allowed opacity-65'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-bold flex items-center gap-2 min-w-0">
                          {opt.isSafeDecline ? (
                            <ShieldCheck className="w-4 h-4 text-zinc-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-gothic-gold shrink-0 transition-transform group-hover:translate-x-0.5" />
                          )}
                          <span className="leading-snug">
                            {isBusy ? 'Selando escolha...' : opt.label}
                          </span>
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
                      <p className="text-[11px] text-zinc-400 mt-1 pl-6">{opt.hint}</p>
                    </button>
                  );
                })}
              </div>

              <p className="text-[10px] text-zinc-500 text-center">
                Se fechar agora, este chamado permanecerá pendente no topo do Grimório até expirar.
              </p>
            </>
          ) : (
            <div className="space-y-3.5 lycoris-rpg-dialogue-in">
              <div
                className={`rounded-2xl border p-4 sm:p-5 space-y-3 text-center ${
                  result.isSafeDecline
                    ? 'bg-zinc-900/80 border-zinc-700 text-zinc-200'
                    : result.isPositive
                    ? 'bg-emerald-950/50 border-emerald-500/60 text-emerald-100'
                    : 'bg-rose-950/50 border-rose-500/60 text-rose-100'
                }`}
              >
                <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-black uppercase tracking-wider">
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
                        Saldo atual:{' '}
                        <strong className="text-white">
                          {result.newBalance.toLocaleString('pt-BR')}
                        </strong>
                      </span>
                    </div>
                  ) : (
                    !grantedRelic &&
                    !result.rewardDiscountPercent &&
                    !result.rewardBuff && (
                      <span className="text-[11px] text-zinc-400">
                        Seu saldo permaneceu inalterado (
                        {result.newBalance.toLocaleString('pt-BR')} {currencyName}).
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

                  {(result.jarPointsAdded || 0) > 0 && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-950/75 border border-rose-400/50 text-xs text-rose-100 font-bold">
                      <FlaskConical className="w-3.5 h-3.5 text-lycoris-300 shrink-0" />
                      <span>
                        +{Number(result.jarPointsAdded).toLocaleString('pt-BR')} {currencyName} foram
                        para {result.jarName || 'o Jarro'}
                      </span>
                    </div>
                  )}

                  {result.jarBroke && result.jarBreakResult && (
                    <div className="w-full rounded-xl bg-gradient-to-r from-amber-950/85 via-rose-950/85 to-amber-950/85 border border-gothic-gold/65 px-3.5 py-2.5 text-center space-y-0.5">
                      <p className="text-[11px] font-black uppercase tracking-wider text-gothic-gold inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Esta jogada quebrou {result.jarBreakResult.jar_name || result.jarName || 'o Jarro'}!</span>
                      </p>
                      <p className="text-[11px] font-semibold text-amber-100">
                        +{Number(result.jarBreakResult.points_per_recipient || 0).toLocaleString('pt-BR')}{' '}
                        {currencyName} distribuídos igualmente para{' '}
                        {Number(result.jarBreakResult.recipients_count || 0)} carteiras vinculadas!
                      </p>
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
      </div>
    </div>,
    document.body
  );
}
