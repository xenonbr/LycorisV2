"use client";

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  LogIn,
  Link2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { WalletCheckinState } from '@/lib/types';
import { collectDeviceFingerprint } from '@/lib/deviceFingerprint';
import { SpellFxTrigger } from './GrimoireSpellFxOverlay';
import GrimoireLootboxOverlay, { type LootboxDropPayload } from './GrimoireLootboxOverlay';
import TcgPackOpenOverlay from './TcgPackOpenOverlay';
import { GRIMOIRE_RELIC_MAP, isValidRelicKey, stripEmojis } from '@/lib/grimoire';
import {
  EnigmaLockIcon,
  GrimoireRelicIcon,
  LycorisFlameIcon,
  LycorisGiftIcon,
  LycorisMedalIcon,
  LycorisPetalIcon,
  LycorisTrophyIcon,
  NitroBadgeIcon,
} from './GrimoireIcons';

export interface PublicStreakRankItem {
  rank: number;
  display_nick: string;
  current_streak: number;
  best_streak: number;
  claimed_today: boolean;
  is_nitro_booster?: boolean;
}

interface DailyCheckinCardProps {
  shopKey: string;
  currency: {
    currency_name: string;
    currency_symbol: string;
    currency_icon_url?: string | null;
  };
  publicRules: {
    enabled: boolean;
    daily_points: number;
    streak_days: number;
    streak_bonus: number;
    repeat_bonus: boolean;
    server_today?: string;
  };
  isAuthenticated: boolean;
  isLinked: boolean;
  checkinState: WalletCheckinState | null;
  elixir2xActive?: boolean;
  streakRanking?: PublicStreakRankItem[];
  streakActiveCount?: number;
  currentWalletNick?: string | null;
  onOpenWalletAuth: () => void;
  onClaimed: (message: string) => Promise<void> | void;
  onTriggerSpellFx?: (fx: Omit<SpellFxTrigger, 'id'>) => void;
  onNotify?: (type: 'success' | 'error' | 'info', text: string) => void;
}

function normalizeNick(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const WEEKDAYS_PT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function getTodayBrazilFallback(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '01';
    const d = parts.find((p) => p.type === 'day')?.value || '01';
    return `${y}-${m}-${d}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function DailyCheckinCard({
  shopKey,
  currency,
  publicRules,
  isAuthenticated,
  isLinked,
  checkinState,
  elixir2xActive = false,
  streakRanking = [],
  streakActiveCount = 0,
  currentWalletNick = null,
  onOpenWalletAuth,
  onClaimed,
  onTriggerSpellFx,
  onNotify,
}: DailyCheckinCardProps) {
  // Prioriza SEMPRE a data oficial vinda do servidor (fuso America/Sao_Paulo), ignorando o relógio do dispositivo
  const todayIso = checkinState?.today || publicRules.server_today || getTodayBrazilFallback();
  const [todayYear, todayMonth] = todayIso.split('-').map(Number);

  const [viewYear, setViewYear] = useState<number>(todayYear || 2026);
  const [viewMonth, setViewMonth] = useState<number>((todayMonth || 1) - 1); // 0-indexed
  const [claiming, setClaiming] = useState(false);
  const [secretGuess, setSecretGuess] = useState('');
  const [unlockingSecret, setUnlockingSecret] = useState(false);
  const [secretCooldownSec, setSecretCooldownSec] = useState(0);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [lootboxDrop, setLootboxDrop] = useState<LootboxDropPayload | null>(null);
  type TcgPackDropInfo = {
    id: string;
    cardsCount: number;
    setName?: string | null;
    closedUrl?: string | null;
    openUrl?: string | null;
  };
  const [tcgPackDrop, setTcgPackDrop] = useState<TcgPackDropInfo | null>(null);
  const [queuedTcgPack, setQueuedTcgPack] = useState<TcgPackDropInfo | null>(null);

  useEffect(() => {
    if (secretCooldownSec <= 0) return;
    const t = window.setInterval(() => {
      setSecretCooldownSec((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [secretCooldownSec]);

  // Sincroniza o mês exibido com a data oficial do servidor assim que ela chega
  useEffect(() => {
    if (todayYear && todayMonth) {
      setViewYear(todayYear);
      setViewMonth(todayMonth - 1);
    }
  }, [todayYear, todayMonth]);

  const historySet = useMemo(
    () => new Set(checkinState?.history_dates || []),
    [checkinState?.history_dates]
  );
  const bonusSet = useMemo(
    () => new Set(checkinState?.bonus_dates || []),
    [checkinState?.bonus_dates]
  );
  const dropSet = useMemo(
    () => new Set(checkinState?.drop_dates || []),
    [checkinState?.drop_dates]
  );

  const dailyPoints = checkinState?.daily_points ?? publicRules.daily_points;
  const streakTarget = Math.max(2, checkinState?.streak_days ?? publicRules.streak_days);
  const streakBonus = checkinState?.streak_bonus ?? publicRules.streak_bonus;
  const repeatBonus = checkinState?.repeat_bonus ?? publicRules.repeat_bonus;

  const isNitro = Boolean(isAuthenticated && isLinked && checkinState?.is_nitro_booster);
  const progPct =
    isAuthenticated && isLinked ? Math.max(0, Number(checkinState?.progression_bonus_percent || 0)) : 0;
  const progWeek =
    isAuthenticated && isLinked ? Math.max(1, Number(checkinState?.progression_week || 1)) : 1;
  const scaledDaily = Math.floor((dailyPoints * (100 + progPct)) / 100);
  const scaledBonus = Math.floor((streakBonus * (100 + progPct)) / 100);

  const effectiveDailyBase = isNitro ? scaledDaily * 2 : scaledDaily;
  const effectiveDailyToday = elixir2xActive ? effectiveDailyBase * 2 : effectiveDailyBase;
  const effectiveStreakBonus = isNitro ? scaledBonus * 2 : scaledBonus;

  const claimedToday = Boolean(checkinState?.claimed_today);
  const currentStreak = Number(checkinState?.current_streak || 0);
  const bestStreak = Number(checkinState?.best_streak || 0);
  const hasEarnedOneTimeBonus = !repeatBonus && Boolean(checkinState?.has_earned_bonus);

  // Calcula se o check-in de hoje vai disparar o bônus de ofensiva
  const nextStreakIfClaimedToday = claimedToday ? currentStreak : currentStreak + 1;
  const todayWillHitBonus =
    !claimedToday &&
    !hasEarnedOneTimeBonus &&
    streakBonus > 0 &&
    (repeatBonus
      ? nextStreakIfClaimedToday % streakTarget === 0
      : nextStreakIfClaimedToday === streakTarget);

  const cycleProgress = useMemo(() => {
    if (hasEarnedOneTimeBonus) return streakTarget;
    if (currentStreak <= 0) return 0;
    if (repeatBonus) {
      const mod = currentStreak % streakTarget;
      return mod === 0 ? streakTarget : mod;
    }
    return Math.min(streakTarget, currentStreak);
  }, [currentStreak, streakTarget, repeatBonus, hasEarnedOneTimeBonus]);

  const progressPct = Math.min(100, Math.round((cycleProgress / streakTarget) * 100));

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const cells: ({ day: number; iso: string } | null)[] = [];

    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ day: d, iso: `${viewYear}-${mm}-${dd}` });
    }
    return cells;
  }, [viewYear, viewMonth]);

  if (!publicRules.enabled) return null;

  const renderCurrencyIcon = (cls = 'w-4 h-4') =>
    currency.currency_icon_url?.trim() ? (
      <img
        src={currency.currency_icon_url}
        alt={currency.currency_name}
        className={`${cls} object-contain inline-block shrink-0`}
      />
    ) : (
      <LycorisPetalIcon className={cls} />
    );

  const handleClaim = async () => {
    if (claiming || claimedToday) return;
    setClaiming(true);
    setFeedback(null);
    try {
      const device_fp = await collectDeviceFingerprint();
      const res = await fetch('/api/points/wallet/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_key: shopKey, device_fp }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errText = stripEmojis(json?.error) || 'Não foi possível concluir o check-in diário.';
        if (onNotify) onNotify('error', errText);
        else setFeedback({ type: 'error', text: errText });
        return;
      }
      const extras: string[] = [];
      if (json.freeze_used) extras.push('Pétala Congelada salvou sua ofensiva!');
      if (Number(json.progression_bonus_percent || 0) > 0) {
        extras.push(`Buff Semanal +${Number(json.progression_bonus_percent)}% aplicado!`);
      }
      if (json.nitro_used && json.elixir_used) {
        extras.push('Nitro 2x + Elixir 2x acumulados = 4x nos pontos base!');
      } else if (json.nitro_used) {
        extras.push('Bônus Apoiador Nitro 2x aplicado!');
      } else if (json.elixir_used) {
        extras.push('Elixir 2x dobrou seus pontos base!');
      }
      if (json.fog_applied) extras.push('Névoa reduziu seus pontos base (-50%).');
      if (json.dropped_jester) {
        extras.push('DROP RARO! Você recebeu o Bobo da Corte Carmesim na mochila!');
      } else if (Number(json.dropped_points || 0) > 0) {
        const ptsWon = Number(json.dropped_points);
        extras.push(
          json.dropped_points_jackpot
            ? `JACKPOT NO BAÚ! Você ganhou +${ptsWon.toLocaleString('pt-BR')} ${currency.currency_name}!`
            : `Baú do Grimório: você ganhou +${ptsWon.toLocaleString('pt-BR')} ${currency.currency_name}!`
        );
      } else if (json.dropped_relic === 'merchant_seal') {
        const pct = Number(json.dropped_discount_percent || 25);
        extras.push(`Você ganhou um Selo do Mercador (-${pct}% OFF) na mochila!`);
      } else if (json.dropped_relic) {
        const droppedKey = String(json.dropped_relic);
        const meta = isValidRelicKey(droppedKey) ? GRIMOIRE_RELIC_MAP[droppedKey] : null;
        extras.push(`Você ganhou +1 ${meta ? meta.name : 'Relíquia'} grátis na mochila!`);
      }

      const baseMsg = json.hit_bonus
        ? `Ofensiva Dia ${json.streak_day}! Você ganhou +${Number(json.base_points).toLocaleString('pt-BR')} + ${Number(json.bonus_points).toLocaleString('pt-BR')} de BÔNUS (+${Number(json.total_points).toLocaleString('pt-BR')} ${currency.currency_name})!`
        : `Check-in concluído (Ofensiva Dia ${json.streak_day})! +${Number(json.total_points).toLocaleString('pt-BR')} ${currency.currency_name} adicionados à sua carteira.`;
      const msg = extras.length > 0 ? `${baseMsg} ${extras.join(' ')}` : baseMsg;
      if (!onNotify) {
        setFeedback({ type: 'success', text: msg });
      }

      const comboBonusPoints =
        json.hit_bonus && Number(json.bonus_points || 0) > 0
          ? Number(json.bonus_points)
          : null;

      if (json.dropped_jester) {
        setLootboxDrop({
          relicKey: 'crimson_jester',
          title: 'Bobo da Corte Carmesim!',
          subtitle: 'Drop raro de Check-in! Transforme em qualquer habilidade na mochila!',
          category: 'legendary',
          bonusPoints: comboBonusPoints,
          currencyName: currency.currency_name,
          currencyIconUrl: currency.currency_icon_url || null,
        });
      } else if (Number(json.dropped_points || 0) > 0) {
        const ptsWon = Number(json.dropped_points);
        const isJackpot = Boolean(json.dropped_points_jackpot);
        setLootboxDrop({
          relicKey: 'lootbox_points',
          title: isJackpot
            ? `JACKPOT! +${ptsWon.toLocaleString('pt-BR')} ${currency.currency_name}!`
            : `+${ptsWon.toLocaleString('pt-BR')} ${currency.currency_name}!`,
          subtitle: isJackpot
            ? 'Sorte máxima no Baú do Grimório! Pontos creditados direto na sua carteira.'
            : 'Tesouro do Baú do Grimório creditado diretamente na sua carteira!',
          pointsPrize: ptsWon,
          isJackpot,
          bonusPoints: comboBonusPoints,
          currencyName: currency.currency_name,
          currencyIconUrl: currency.currency_icon_url || null,
        });
      } else if (json.dropped_relic === 'merchant_seal') {
        const pct = Number(json.dropped_discount_percent || 25);
        setLootboxDrop({
          relicKey: 'merchant_seal',
          title: `Selo do Mercador (-${pct}% OFF)!`,
          subtitle: 'Guardado na sua mochila do Grimório para usar na próxima compra!',
          category: 'buff',
          discountPercent: pct,
          bonusPoints: comboBonusPoints,
          currencyName: currency.currency_name,
          currencyIconUrl: currency.currency_icon_url || null,
        });
      } else if (json.dropped_relic) {
        const droppedKey = String(json.dropped_relic);
        const meta = isValidRelicKey(droppedKey) ? GRIMOIRE_RELIC_MAP[droppedKey] : null;
        setLootboxDrop({
          relicKey: droppedKey,
          title: meta ? meta.name : 'Relíquia do Grimório',
          subtitle: meta
            ? `${meta.tagline} — guardada na sua mochila!`
            : 'Guardada diretamente na sua mochila do Grimório!',
          bonusPoints: comboBonusPoints,
          currencyName: currency.currency_name,
          currencyIconUrl: currency.currency_icon_url || null,
        });
      } else if (onTriggerSpellFx) {
        if (json.freeze_used) {
          onTriggerSpellFx({
            relicKey: 'frozen_petal',
            title: 'Ofensiva Protegida!',
            subtitle: 'Sua Pétala Congelada manteve sua sequência viva!',
          });
        } else if (json.elixir_used) {
          onTriggerSpellFx({
            relicKey: 'crimson_elixir',
            title: json.nitro_used ? 'Elixir 2x + Nitro 2x = 4x!' : 'Elixir Carmesim 2x!',
            subtitle: `+${Number(json.total_points).toLocaleString('pt-BR')} ${currency.currency_name} resgatados!`,
          });
        } else if (json.fog_applied) {
          onTriggerSpellFx({
            relicKey: 'fog_curse',
            title: 'Névoa do Esquecimento',
            subtitle: 'Seus pontos base de hoje foram reduzidos em -50%.',
          });
        }
      }

      const hasLootboxDrop = Boolean(
        json.dropped_jester ||
          Number(json.dropped_points || 0) > 0 ||
          json.dropped_relic === 'merchant_seal' ||
          json.dropped_relic
      );

      if (json.dropped_tcg_pack?.id) {
        const packPayload = {
          id: String(json.dropped_tcg_pack.id),
          cardsCount: Number(json.dropped_tcg_pack.cards_count || 3),
          setName: json.dropped_tcg_pack.set_name ? String(json.dropped_tcg_pack.set_name) : null,
          closedUrl: json.dropped_tcg_pack.pack_closed_url || null,
          openUrl: json.dropped_tcg_pack.pack_open_url || null,
        };
        if (hasLootboxDrop) {
          setQueuedTcgPack(packPayload);
        } else {
          setTcgPackDrop(packPayload);
        }
      }

      await onClaimed(msg);
    } catch {
      const netErr = 'Erro de conexão ao registrar check-in.';
      if (onNotify) onNotify('error', netErr);
      else setFeedback({ type: 'error', text: netErr });
    } finally {
      setClaiming(false);
    }
  };

  const handleUnlockSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unlockingSecret || secretCooldownSec > 0 || !secretGuess.trim()) return;
    setUnlockingSecret(true);
    setFeedback(null);
    try {
      const device_fp = await collectDeviceFingerprint();
      const res = await fetch('/api/points/wallet/checkin/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_key: shopKey,
          guess: secretGuess.trim(),
          device_fp,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (Number(json?.retry_after_seconds || 0) > 0) {
          setSecretCooldownSec(Number(json.retry_after_seconds));
        }
        const errText = json?.error || 'Palavra incorreta. Tente novamente!';
        if (onNotify) onNotify('error', errText);
        else setFeedback({ type: 'error', text: errText });
        return;
      }
      setSecretGuess('');
      const msg = stripEmojis(json?.message) || 'Enigma do Jardim decifrado! Check-in liberado!';
      if (!onNotify) setFeedback({ type: 'success', text: msg });
      await onClaimed(msg);
    } catch {
      const netErr = 'Erro de conexão ao validar a palavra secreta.';
      if (onNotify) onNotify('error', netErr);
      else setFeedback({ type: 'error', text: netErr });
    } finally {
      setUnlockingSecret(false);
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const normMyNick = normalizeNick(currentWalletNick);
  const top5Streak = streakRanking.slice(0, 5);
  const myStreakEntry = normMyNick
    ? streakRanking.find((r) => normalizeNick(r.display_nick) === normMyNick) || null
    : null;
  const myOutsideTop5 = Boolean(myStreakEntry && myStreakEntry.rank > 5);

  return (
    <section
      id="daily-checkin-section"
      className="scroll-mt-6 rounded-3xl bg-gradient-to-br from-orange-950/35 via-zinc-950/92 to-lycoris-950/30 border border-orange-500/35 p-5 sm:p-6 backdrop-blur-xl shadow-[0_0_45px_-20px_rgba(249,115,22,0.45)]"
    >
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Coluna Esquerda: Status da Ofensiva, Progresso e Botão de Check-in */}
        <div className="xl:col-span-5 flex flex-col justify-center space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-500/20 to-lycoris-600/25 border border-orange-400/50 flex items-center justify-center shrink-0 p-1">
                <LycorisFlameIcon className="w-10 h-10" />
              </div>
              <div>
                <h2 className="font-serif text-lg sm:text-xl font-bold text-white flex flex-wrap items-center gap-2">
                  Check-in Diário
                  {progPct > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/90 border border-gothic-gold/65 text-gothic-gold text-[10px] font-sans font-extrabold tracking-wide">
                      <LycorisFlameIcon className="w-3.5 h-3.5" />
                      Semana {progWeek} • +{progPct}%
                    </span>
                  )}
                  {isNitro && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-950/90 border border-purple-400/65 text-purple-200 text-[10px] font-sans font-extrabold tracking-wide">
                      <NitroBadgeIcon className="w-3.5 h-3.5" />
                      Nitro 2x
                    </span>
                  )}
                </h2>
                <p className="text-xs text-zinc-400">
                  Resgate{' '}
                  {(isNitro || progPct > 0) && (
                    <span className="line-through text-zinc-500 mr-1">
                      +{dailyPoints.toLocaleString('pt-BR')}
                    </span>
                  )}
                  <strong className={isNitro ? 'text-purple-200' : 'text-gothic-gold'}>
                    +{effectiveDailyBase.toLocaleString('pt-BR')} {currency.currency_name}
                  </strong>{' '}
                  todo dia
                  {streakBonus > 0 && (
                    <>
                      {' '}
                      e{' '}
                      {(isNitro || progPct > 0) && (
                        <span className="line-through text-zinc-500 mr-1">
                          +{streakBonus.toLocaleString('pt-BR')}
                        </span>
                      )}
                      <strong className="text-emerald-300">
                        +{effectiveStreakBonus.toLocaleString('pt-BR')} de bônus
                      </strong>{' '}
                      a cada <strong className="text-orange-300">{streakTarget} dias seguidos</strong>!
                    </>
                  )}
                </p>
              </div>
            </div>

            {isAuthenticated && isLinked && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-950/85 border border-orange-500/55 text-orange-200 text-xs font-extrabold">
                  <LycorisFlameIcon className="w-4 h-4" />
                  {currentStreak} {currentStreak === 1 ? 'dia' : 'dias'}
                </span>
                {bestStreak > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] font-semibold">
                    <LycorisTrophyIcon className="w-4 h-4" />
                    Recorde: {bestStreak}d
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Aviso explícito quando Nitro 2x + Elixir 2x acumulam para 4x */}
          {isNitro && elixir2xActive && !claimedToday && (
            <div className="rounded-2xl bg-gradient-to-r from-purple-950/75 via-emerald-950/60 to-amber-950/55 border border-purple-400/55 px-3.5 py-2.5 text-xs text-purple-100 font-semibold flex items-center gap-2">
              <NitroBadgeIcon className="w-4 h-4 shrink-0" />
              <GrimoireRelicIcon
                relicKey="crimson_elixir"
                className="w-5 h-5 rounded-md object-cover shrink-0 ring-1 ring-emerald-400/50"
              />
              <span>
                <strong>Nitro 2x + Elixir 2x acumulados!</strong> Seu check-in hoje renderá{' '}
                <strong className="text-gothic-gold">
                  4x os pontos base (+{effectiveDailyToday.toLocaleString('pt-BR')}{' '}
                  {currency.currency_name})
                </strong>
                !
              </span>
            </div>
          )}

          {/* Barra de Progresso da Ofensiva */}
          {streakBonus > 0 && (
            <div className="rounded-2xl bg-black/55 border border-zinc-800/90 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-zinc-200 inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-gothic-gold" />
                  Ofensiva para o Bônus:{' '}
                  <strong className="text-orange-300 font-mono">
                    {isAuthenticated && isLinked ? cycleProgress : 0}/{streakTarget} dias
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-950/75 border border-gothic-gold/45 text-gothic-gold text-[11px] font-bold font-mono">
                  <LycorisGiftIcon className="w-3.5 h-3.5" />+{effectiveStreakBonus.toLocaleString('pt-BR')}{' '}
                  {renderCurrencyIcon('w-3.5 h-3.5')}
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-orange-500 via-lycoris-500 to-gothic-gold transition-all duration-500"
                  style={{ width: `${isAuthenticated && isLinked ? progressPct : 0}%` }}
                />
              </div>

              {isAuthenticated && isLinked && (
                <p className="text-[11px] text-zinc-400">
                  {todayWillHitBonus
                    ? `Hoje você completa ${nextStreakIfClaimedToday} dias seguidos e ganha o bônus extra de +${effectiveStreakBonus.toLocaleString('pt-BR')} ${currency.currency_name}${isNitro ? ' (2x Nitro!)' : ''}!`
                    : hasEarnedOneTimeBonus || (!repeatBonus && currentStreak >= streakTarget)
                    ? 'Você já conquistou o bônus desta ofensiva! Continue fazendo check-in todo dia.'
                    : `Faltam ${checkinState?.days_until_bonus ?? streakTarget} ${
                        (checkinState?.days_until_bonus ?? streakTarget) === 1 ? 'dia' : 'dias'
                      } de check-in consecutivo para o próximo bônus.`}
                </p>
              )}
            </div>
          )}

          {/* Enigma do Jardim — Check-in Selado por Palavra Secreta */}
          {isAuthenticated &&
            isLinked &&
            checkinState?.secret_enabled &&
            !checkinState?.secret_unlocked && (
              <form
                onSubmit={handleUnlockSecret}
                className="rounded-2xl bg-gradient-to-br from-purple-950/65 via-[#140a1d]/90 to-lycoris-950/45 border border-purple-400/55 p-4 space-y-3 shadow-[0_0_28px_-10px_rgba(168,85,247,0.6)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-purple-200 flex items-center gap-1.5">
                    <EnigmaLockIcon unlocked={false} className="w-5 h-5" />
                    Enigma do Jardim — Check-in Selado
                  </span>
                  {Number(checkinState.secret_bonus || 0) > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-950/90 border border-gothic-gold/60 text-gothic-gold text-[10px] font-mono font-extrabold">
                      +{Number(checkinState.secret_bonus).toLocaleString('pt-BR')}{' '}
                      {currency.currency_name} ao acertar!
                    </span>
                  )}
                </div>

                {checkinState.secret_riddle ? (
                  <p className="rounded-xl bg-black/55 border border-purple-500/30 px-3.5 py-2.5 text-xs text-purple-100 leading-relaxed italic">
                    “{checkinState.secret_riddle}”
                  </p>
                ) : (
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    Descubra a palavra secreta na live ou no Discord para destravar seu check-in e
                    garantir o bônus!
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={secretGuess}
                    onChange={(e) => setSecretGuess(e.target.value)}
                    placeholder="Digite a palavra secreta..."
                    maxLength={120}
                    className="flex-1 px-3.5 py-2 rounded-xl bg-black/80 border border-purple-500/50 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-purple-300"
                  />
                  <button
                    type="submit"
                    disabled={unlockingSecret || secretCooldownSec > 0 || !secretGuess.trim()}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-lycoris-600 hover:brightness-110 disabled:opacity-45 text-white text-xs font-extrabold shrink-0 shadow inline-flex items-center justify-center gap-1.5"
                  >
                    {unlockingSecret ? (
                      'Validando...'
                    ) : secretCooldownSec > 0 ? (
                      `Aguarde ${secretCooldownSec}s`
                    ) : (
                      <>
                        <EnigmaLockIcon unlocked className="w-4 h-4" />
                        Destravar
                      </>
                    )}
                  </button>
                </div>

                <p className="text-[10px] text-rose-200/90 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0 mt-0.5" />
                  <span>
                    Se não decifrar até virar o dia (Brasília), sua ofensiva é zerada (Pétala
                    Congelada não protege contra o Enigma).
                  </span>
                </p>
              </form>
            )}

          {/* Feedback de Check-in */}
          {feedback && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-950/65 border-emerald-500/50 text-emerald-200'
                  : 'bg-red-950/65 border-red-500/50 text-red-200'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 ${
                  feedback.type === 'success' ? 'text-emerald-400' : 'text-red-400'
                }`}
              />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Botão Principal de Ação */}
          <div className="flex flex-wrap items-center gap-3">
            {!isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenWalletAuth}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-gradient-to-r from-orange-600 to-lycoris-600 hover:brightness-110 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg transition-all"
              >
                <LogIn className="w-4 h-4" />
                Entrar / Criar Conta para Fazer Check-in
              </button>
            ) : !isLinked ? (
              <button
                type="button"
                onClick={onOpenWalletAuth}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-amber-950/80 hover:bg-amber-900/80 border border-gothic-gold/55 text-gothic-gold text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all"
              >
                <Link2 className="w-4 h-4" />
                Vincule sua Carteira para Liberar o Check-in
              </button>
            ) : claimedToday ? (
              <div className="w-full sm:w-auto px-4 py-3 rounded-2xl bg-emerald-950/55 border border-emerald-500/45 text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                Check-in de hoje concluído! Volte amanhã para continuar sua ofensiva.
              </div>
            ) : checkinState?.secret_enabled && !checkinState?.secret_unlocked ? (
              <button
                type="button"
                disabled
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-purple-950/60 border border-purple-500/45 text-purple-200 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-not-allowed opacity-85"
              >
                <EnigmaLockIcon unlocked={false} className="w-5 h-5" />
                <span>Check-in Selado — Responda ao Enigma acima para liberar</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={claiming}
                onClick={handleClaim}
                className={`w-full sm:w-auto px-6 py-3 rounded-2xl disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg transition-all ${
                  todayWillHitBonus
                    ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-lycoris-600 hover:brightness-110 shadow-amber-500/25'
                    : 'bg-gradient-to-r from-orange-600 to-lycoris-600 hover:brightness-110 shadow-lycoris-600/25'
                }`}
              >
                {claiming ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : todayWillHitBonus ? (
                  <LycorisGiftIcon className="w-4 h-4" />
                ) : (
                  <CalendarCheck2 className="w-4 h-4" />
                )}
                <span>
                  {claiming
                    ? 'Resgatando...'
                    : todayWillHitBonus
                    ? `Resgatar +${(effectiveDailyToday + effectiveStreakBonus).toLocaleString('pt-BR')} ${currency.currency_name} (Bônus!)`
                    : `Fazer Check-in (+${effectiveDailyToday.toLocaleString('pt-BR')} ${currency.currency_name})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Coluna Direita: Mini Rank Top 5 Ofensiva + Calendário Mensal */}
        <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch">
          {/* Mini Rank Top 5 Ofensiva */}
          <div className="md:col-span-5 rounded-2xl bg-black/60 border border-orange-500/25 p-3.5 flex flex-col justify-between gap-2.5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-serif text-xs sm:text-[13px] font-bold text-white flex items-center gap-1.5">
                  <LycorisFlameIcon className="w-4 h-4 shrink-0" />
                  Top 5 Ofensiva
                </span>
                {streakActiveCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-orange-950/80 border border-orange-500/40 text-[10px] font-mono font-bold text-orange-200 shrink-0">
                    {streakActiveCount} {streakActiveCount === 1 ? 'ativa' : 'ativas'}
                  </span>
                )}
              </div>

              {top5Streak.length === 0 ? (
                <div className="rounded-xl bg-zinc-950/70 border border-dashed border-zinc-800 px-3 py-6 text-center space-y-1">
                  <LycorisFlameIcon className="w-7 h-7 opacity-75 mx-auto" />
                  <p className="text-[11px] font-semibold text-zinc-400">
                    Nenhuma ofensiva ativa ainda
                  </p>
                  <p className="text-[10px] text-zinc-500">
                    Faça seu check-in e assuma o #1!
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {top5Streak.map((item) => {
                    const isMe = Boolean(
                      normMyNick && normalizeNick(item.display_nick) === normMyNick
                    );

                    return (
                      <div
                        key={`${item.rank}-${item.display_nick}`}
                        className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                          isMe
                            ? 'bg-orange-950/60 border-orange-400/70 shadow-[0_0_16px_-8px_rgba(249,115,22,0.75)]'
                            : item.rank === 1
                            ? 'bg-amber-950/35 border-gothic-gold/40'
                            : 'bg-zinc-950/70 border-zinc-800/80'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`w-6 flex items-center justify-center font-mono text-[11px] font-black shrink-0 ${
                              item.rank === 1
                                ? 'text-gothic-gold'
                                : item.rank <= 3
                                ? 'text-zinc-200'
                                : 'text-zinc-500'
                            }`}
                          >
                            {item.rank <= 3 ? (
                              <LycorisMedalIcon
                                rank={item.rank as 1 | 2 | 3}
                                className="w-5 h-5"
                              />
                            ) : (
                              `#${item.rank}`
                            )}
                          </span>
                          <span
                            className={`truncate font-semibold text-[11px] ${
                              isMe ? 'text-orange-200 font-bold' : 'text-zinc-100'
                            }`}
                            title={item.display_nick}
                          >
                            {item.display_nick}
                          </span>
                          {item.is_nitro_booster && (
                            <span
                              title="Apoiador Nitro 2x"
                              className="inline-flex items-center gap-1 px-1 py-0.2 rounded bg-purple-950/85 border border-purple-500/45 text-[9px] font-bold text-purple-200 shrink-0"
                            >
                              <NitroBadgeIcon className="w-3 h-3" />
                              Nitro
                            </span>
                          )}
                          {isMe && (
                            <span className="px-1.5 py-0.2 rounded bg-orange-500/25 border border-orange-400/50 text-[9px] font-bold text-orange-200 shrink-0">
                              Você
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {item.claimed_today && (
                            <CheckCircle2
                              className="w-3 h-3 text-emerald-400 shrink-0"
                              aria-label="Check-in feito hoje"
                            />
                          )}
                          <span className="px-1.5 py-0.5 rounded-md bg-orange-950/85 border border-orange-500/45 text-orange-200 font-mono text-[10px] font-extrabold inline-flex items-center gap-1">
                            <LycorisFlameIcon className="w-3.5 h-3.5" />
                            {item.current_streak}d
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {myOutsideTop5 && myStreakEntry && (
                    <div className="pt-1.5 mt-1 border-t border-dashed border-zinc-800">
                      <div className="rounded-xl border border-orange-400/65 bg-orange-950/55 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-5 text-center font-mono text-[10px] font-black text-orange-300 shrink-0">
                            #{myStreakEntry.rank}
                          </span>
                          <span className="truncate font-bold text-[11px] text-orange-100">
                            {myStreakEntry.display_nick}
                          </span>
                          {myStreakEntry.is_nitro_booster && (
                            <span
                              title="Apoiador Nitro 2x"
                              className="inline-flex items-center gap-1 px-1 py-0.2 rounded bg-purple-950/85 border border-purple-500/45 text-[9px] font-bold text-purple-200 shrink-0"
                            >
                              <NitroBadgeIcon className="w-3 h-3" />
                              Nitro
                            </span>
                          )}
                          <span className="px-1.5 py-0.2 rounded bg-orange-500/25 border border-orange-400/50 text-[9px] font-bold text-orange-200 shrink-0">
                            Você
                          </span>
                        </div>
                        <span className="px-1.5 py-0.5 rounded-md bg-orange-950/85 border border-orange-500/45 text-orange-200 font-mono text-[10px] font-extrabold inline-flex items-center gap-1 shrink-0">
                          <LycorisFlameIcon className="w-3.5 h-3.5" />
                          {myStreakEntry.current_streak}d
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <p className="text-[10px] text-zinc-500 text-center pt-1.5 border-t border-zinc-800/75">
              Atualizado ao vivo • Dias seguidos
            </p>
          </div>

          {/* Calendário Mensal de Ofensiva */}
          <div className="md:col-span-7 rounded-2xl bg-black/60 border border-zinc-800/90 p-3.5 sm:p-4 space-y-3 flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  aria-label="Mês anterior"
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <span className="font-serif text-xs sm:text-sm font-bold text-white tracking-wide">
                  {MONTHS_PT[viewMonth]} {viewYear}
                </span>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  aria-label="Próximo mês"
                  className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAYS_PT.map((w, idx) => (
                  <div
                    key={`${w}-${idx}`}
                    className="text-[10px] font-bold text-zinc-500 uppercase py-0.5"
                  >
                    {w}
                  </div>
                ))}
                {calendarCells.map((cell, idx) => {
                  if (!cell) {
                    return <div key={`empty-${idx}`} className="h-8" />;
                  }
                  const isChecked = historySet.has(cell.iso);
                  const isBonusDay = bonusSet.has(cell.iso);
                  const isDropDay = dropSet.has(cell.iso);
                  const hasGift = isBonusDay || isDropDay;
                  const isToday = cell.iso === todayIso;
                  const isFuture = cell.iso > todayIso;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={!isToday || !isAuthenticated || !isLinked || claimedToday || claiming}
                      onClick={
                        isToday && isAuthenticated && isLinked && !claimedToday
                          ? handleClaim
                          : undefined
                      }
                      title={
                        isBonusDay && isDropDay
                          ? `${cell.day}/${viewMonth + 1} — Check-in + Bônus de Ofensiva + Presente do Grimório!`
                          : isBonusDay
                          ? `${cell.day}/${viewMonth + 1} — Check-in + Bônus de Ofensiva!`
                          : isDropDay
                          ? `${cell.day}/${viewMonth + 1} — Check-in + Presente do Grimório!`
                          : isChecked
                          ? `${cell.day}/${viewMonth + 1} — Check-in concluído`
                          : isToday
                          ? 'Hoje — clique para fazer seu check-in!'
                          : `${cell.day}/${viewMonth + 1}`
                      }
                      className={`relative h-8 rounded-lg flex items-center justify-center text-[11px] font-mono font-bold transition-all ${
                        isBonusDay
                          ? 'bg-gradient-to-br from-amber-500/35 to-gothic-gold/25 border border-gothic-gold text-gothic-gold shadow-[0_0_12px_rgba(218,175,55,0.35)]'
                          : isDropDay
                          ? 'bg-gradient-to-br from-lycoris-600/40 via-amber-500/20 to-gothic-gold/25 border border-gothic-gold/80 text-amber-100 shadow-[0_0_10px_rgba(218,175,55,0.28)]'
                          : isChecked
                          ? 'bg-gradient-to-br from-orange-600/35 to-lycoris-600/35 border border-orange-400/70 text-orange-100'
                          : isToday
                          ? 'bg-lycoris-950/70 border-2 border-lycoris-500 text-white animate-pulse cursor-pointer hover:bg-lycoris-900/80'
                          : isFuture
                          ? 'bg-zinc-950/40 border border-zinc-900 text-zinc-600'
                          : 'bg-zinc-900/55 border border-zinc-800/70 text-zinc-500'
                      }`}
                    >
                      <span>{cell.day}</span>
                      {hasGift ? (
                        <LycorisGiftIcon className="w-4 h-4 absolute -top-1.5 -right-1.5 drop-shadow-[0_0_4px_rgba(218,175,55,0.55)]" />
                      ) : isChecked ? (
                        <LycorisFlameIcon className="w-3.5 h-3.5 absolute -top-1.5 -right-1.5" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-1.5 border-t border-zinc-800/80">
              <div className="flex flex-wrap items-center justify-center gap-3 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <LycorisFlameIcon className="w-3.5 h-3.5" /> Feito
                </span>
                <span className="inline-flex items-center gap-1">
                  <LycorisGiftIcon className="w-3.5 h-3.5" /> Bônus / Presente
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded border-2 border-lycoris-500 inline-block" />{' '}
                  Hoje
                </span>
              </div>
              <p className="text-[10px] text-zinc-500 flex items-center justify-center gap-1 text-center">
                <ShieldCheck className="w-3 h-3 text-emerald-400/80 shrink-0" />
                Horário oficial de Brasília • validado no servidor
              </p>
            </div>
          </div>
        </div>
      </div>

      <GrimoireLootboxOverlay
        drop={lootboxDrop}
        onClose={() => {
          setLootboxDrop(null);
          if (queuedTcgPack) {
            const next = queuedTcgPack;
            setQueuedTcgPack(null);
            window.setTimeout(() => setTcgPackDrop(next), 180);
          }
        }}
      />

      <TcgPackOpenOverlay
        open={Boolean(tcgPackDrop)}
        packId={tcgPackDrop?.id || null}
        cardsCount={tcgPackDrop?.cardsCount || 3}
        packLabel={tcgPackDrop?.setName ? `Booster: ${tcgPackDrop.setName}` : undefined}
        packClosedUrl={tcgPackDrop?.closedUrl}
        packOpenUrl={tcgPackDrop?.openUrl}
        shopKey={shopKey}
        currencyName={currency.currency_name}
        onClose={() => setTcgPackDrop(null)}
        onQuickDisenchant={async (card) => {
          await fetch('/api/points/wallet/tcg/disenchant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ shop_key: shopKey, card_id: card.id, qty: 1 }),
          });
        }}
      />
    </section>
  );
}
