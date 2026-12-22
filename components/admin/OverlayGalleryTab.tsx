"use client";

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Layers,
  Target,
  Clock,
  BellRing,
  Crown,
  Disc3,
  Gift,
  BarChart3,
  Plus,
  Pencil,
  Trash2,
  Radio,
  Check,
  ExternalLink,
  Zap,
  Play,
  Pause,
  RotateCcw,
  Upload,
  Volume2,
  Palette,
  Sparkles,
  Coins,
  Power,
  Settings2,
  X,
  Flame,
  BookOpen,
} from 'lucide-react';
import {
  LycorisCrownIcon,
  LycorisFlameIcon,
  LycorisWheelIcon,
} from '@/components/GrimoireIcons';
import {
  DEFAULT_OVERLAY_THEME,
  GrimoireOverlayWidget,
  OverlayThemeConfig,
  PixAlertRule,
  PixGoal,
  PixathonTimer,
  PointsRankWidget,
  StreakRankWidget,
  SupporterWidget,
} from '@/lib/types';
import { AdminPollItem } from './PollsTab';
import { AdminGiveawayItem } from './GiveawaysTab';
import { AdminWheelItem } from './WheelTab';
import { AdminTabKey, api, compressAudioFile, compressImageFile } from './adminApi';
import OverlayThemeEditor, {
  cardBgRgba,
  hexToRgbString,
  mergeOverlayTheme,
} from './OverlayThemeEditor';

type SubTab =
  | 'gallery'
  | 'goals'
  | 'timers'
  | 'alerts'
  | 'supporters'
  | 'points_rank'
  | 'streak_rank'
  | 'grimoire_alerts';

interface GalleryCacheEntry {
  goals: PixGoal[];
  timers: PixathonTimer[];
  rules: PixAlertRule[];
  widgets: SupporterWidget[];
  pointsRankWidgets: PointsRankWidget[];
  streakRankWidgets: StreakRankWidget[];
  grimoireWidgets: GrimoireOverlayWidget[];
  alertOwnerId: string;
}

// Cache em memória por conta para troca de aba instantânea (sem piscar 0)
const galleryCacheByOwner = new Map<string, GalleryCacheEntry>();

interface OverlayGalleryTabProps {
  ownerId: string;
  polls: AdminPollItem[];
  giveaways: AdminGiveawayItem[];
  wheels: AdminWheelItem[];
  onNavigateTab: (tab: AdminTabKey) => void;
  showToast: (msg: string) => void;
}

export default function OverlayGalleryTab({
  ownerId,
  polls,
  giveaways,
  wheels,
  onNavigateTab,
  showToast,
}: OverlayGalleryTabProps) {
  const cacheKey = ownerId || 'master';
  const cached = galleryCacheByOwner.get(cacheKey);

  const [subTab, setSubTab] = useState<SubTab>('gallery');
  const [goals, setGoals] = useState<PixGoal[]>(cached?.goals || []);
  const [timers, setTimers] = useState<PixathonTimer[]>(cached?.timers || []);
  const [rules, setRules] = useState<PixAlertRule[]>(cached?.rules || []);
  const [widgets, setWidgets] = useState<SupporterWidget[]>(cached?.widgets || []);
  const [pointsRankWidgets, setPointsRankWidgets] = useState<PointsRankWidget[]>(
    cached?.pointsRankWidgets || []
  );
  const [streakRankWidgets, setStreakRankWidgets] = useState<StreakRankWidget[]>(
    cached?.streakRankWidgets || []
  );
  const [grimoireWidgets, setGrimoireWidgets] = useState<GrimoireOverlayWidget[]>(
    cached?.grimoireWidgets || []
  );
  const [alertOwnerId, setAlertOwnerId] = useState<string>(
    cached?.alertOwnerId || ownerId || 'master'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [ptVoices, setPtVoices] = useState<string[]>([]);

  // Form states — Metas PIX
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('200');
  const [goalAutoSync, setGoalAutoSync] = useState(true);
  const [goalTheme, setGoalTheme] = useState<OverlayThemeConfig>({ ...DEFAULT_OVERLAY_THEME });
  const [uploadingGoalSound, setUploadingGoalSound] = useState(false);

  // Form states — Timer Pixathon
  const [editingTimerId, setEditingTimerId] = useState<string | null>(null);
  const [timerTitle, setTimerTitle] = useState('');
  const [timerInitMin, setTimerInitMin] = useState('60');
  const [timerSecPerBrl, setTimerSecPerBrl] = useState('30');
  const [timerMinPix, setTimerMinPix] = useState('1');
  const [timerCapMin, setTimerCapMin] = useState('');
  const [timerTheme, setTimerTheme] = useState<OverlayThemeConfig>({ ...DEFAULT_OVERLAY_THEME });

  // Form states — Alertas + TTS
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleName, setRuleName] = useState('');
  const [ruleMin, setRuleMin] = useState('5');
  const [ruleMax, setRuleMax] = useState('');
  const [ruleSoundUrl, setRuleSoundUrl] = useState('');
  const [ruleMediaUrl, setRuleMediaUrl] = useState('');
  const [ruleDuration, setRuleDuration] = useState('6');
  const [ruleTts, setRuleTts] = useState(true);
  const [ruleTtsMin, setRuleTtsMin] = useState('5');
  const [ruleTtsVoice, setRuleTtsVoice] = useState('');
  const [ruleTtsRate, setRuleTtsRate] = useState('1');
  const [ruleWheelId, setRuleWheelId] = useState('');
  const [ruleTheme, setRuleTheme] = useState<OverlayThemeConfig>({ ...DEFAULT_OVERLAY_THEME });
  const [uploadingAsset, setUploadingAsset] = useState<'sound' | 'media' | null>(null);

  // Form states — Widgets de Apoiadores
  const [editingWidgetId, setEditingWidgetId] = useState<string | null>(null);
  const [widgetTitle, setWidgetTitle] = useState('');
  const [widgetMode, setWidgetMode] = useState<'last_pix' | 'top_supporters' | 'ticker'>(
    'top_supporters'
  );
  const [widgetPeriod, setWidgetPeriod] = useState<'today' | '7d' | '30d' | 'all'>('30d');
  const [widgetLimit, setWidgetLimit] = useState('5');
  const [widgetSpeed, setWidgetSpeed] = useState('30');
  const [widgetTheme, setWidgetTheme] = useState<OverlayThemeConfig>({
    ...DEFAULT_OVERLAY_THEME,
  });

  // Form states — Overlay Rank de Pontos
  const [editingPrId, setEditingPrId] = useState<string | null>(null);
  const [prTitle, setPrTitle] = useState('Rank de Pontos');
  const [prSortBy, setPrSortBy] = useState<'balance' | 'total_earned'>('balance');
  const [prLimit, setPrLimit] = useState('5');
  const [prTheme, setPrTheme] = useState<OverlayThemeConfig>({
    ...DEFAULT_OVERLAY_THEME,
  });

  // Form states — Overlay Rank de Ofensiva
  const [editingSrId, setEditingSrId] = useState<string | null>(null);
  const [srTitle, setSrTitle] = useState('Rank de Ofensiva');
  const [srLimit, setSrLimit] = useState('5');
  const [srTheme, setSrTheme] = useState<OverlayThemeConfig>({
    ...DEFAULT_OVERLAY_THEME,
    primary_color: '#F97316',
  });

  // Form states — Overlay Grimório (Alertas de Relíquias & Maldições)
  const [editingGrId, setEditingGrId] = useState<string | null>(null);
  const [grTitle, setGrTitle] = useState('Crônicas do Grimório');
  const [grDuration, setGrDuration] = useState('7');
  const [grEnableSound, setGrEnableSound] = useState(true);
  const [grShowCurses, setGrShowCurses] = useState(true);
  const [grShowDefenses, setGrShowDefenses] = useState(true);
  const [grShowBuffs, setGrShowBuffs] = useState(true);
  const [grTheme, setGrTheme] = useState<OverlayThemeConfig>({
    ...DEFAULT_OVERLAY_THEME,
    primary_color: '#E11D48',
  });

  // Modal de Simular PIX (pede nome do doador e valor em R$)
  const [simModal, setSimModal] = useState<{
    type: 'goal' | 'timer' | 'alert';
    id?: string;
    title: string;
  } | null>(null);
  const [simNick, setSimNick] = useState('Apoiador_Teste');
  const [simAmount, setSimAmount] = useState('15');
  const [simMessage, setSimMessage] = useState('Salve na live! Testando overlay!');
  const [simSubmitting, setSimSubmitting] = useState(false);

  const openSimModal = (
    type: 'goal' | 'timer' | 'alert',
    title: string,
    id?: string,
    defaultAmount = '15'
  ) => {
    setSimAmount(defaultAmount);
    setSimModal({ type, id, title });
  };

  useEffect(() => {
    if (!simModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSimModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [simModal]);

  const handleConfirmSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simModal) return;
    const parsedAmt = Number(simAmount.replace(',', '.'));
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      showToast('Informe um valor em R$ maior que zero.');
      return;
    }
    const cleanNick = simNick.trim() || 'Apoiador_Teste';
    setSimSubmitting(true);
    try {
      if (simModal.type === 'goal' && simModal.id) {
        await goalAction(
          simModal.id,
          { action: 'simulate_pix', sender_nick: cleanNick, amount_brl: parsedAmt },
          `PIX de R$ ${parsedAmt.toFixed(2).replace('.', ',')} (${cleanNick}) simulado na meta!`
        );
      } else if (simModal.type === 'timer' && simModal.id) {
        await timerAction(
          simModal.id,
          { action: 'simulate_pix', sender_nick: cleanNick, amount_brl: parsedAmt },
          `PIX de R$ ${parsedAmt.toFixed(2).replace('.', ',')} (${cleanNick}) simulado no timer!`
        );
      } else if (simModal.type === 'alert') {
        const res = await api('/api/overlays/alerts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'test',
            rule_id: simModal.id,
            sender_nick: cleanNick,
            amount_brl: parsedAmt,
            message: simMessage.trim() || 'Testando alerta PIX!',
          }),
        });
        if (res.ok) {
          showToast(
            `Alerta de R$ ${parsedAmt.toFixed(2).replace('.', ',')} (${cleanNick}) enviado para o OBS!`
          );
        } else {
          showToast('Erro ao simular alerta.');
        }
      }
      setSimModal(null);
    } finally {
      setSimSubmitting(false);
    }
  };

  // Atualiza cache em memória sempre que algum estado da galeria mudar
  useEffect(() => {
    galleryCacheByOwner.set(cacheKey, {
      goals,
      timers,
      rules,
      widgets,
      pointsRankWidgets,
      streakRankWidgets,
      grimoireWidgets,
      alertOwnerId,
    });
  }, [
    cacheKey,
    goals,
    timers,
    rules,
    widgets,
    pointsRankWidgets,
    streakRankWidgets,
    grimoireWidgets,
    alertOwnerId,
  ]);

  const loadAll = useCallback(async (withBackgroundSync = false) => {
    const fetchOne = async <T,>(url: string, apply: (data: T) => void) => {
      try {
        const res = await api(url);
        if (res.ok) apply(await res.json());
      } catch {
        // ignora falha temporária individual
      }
    };

    // Carregamento progressivo: cada overlay aparece assim que sua própria rota responder
    await Promise.allSettled([
      fetchOne<{ goals?: PixGoal[] }>('/api/overlays/goals?admin=1&nosync=1', (d) => {
        if (Array.isArray(d?.goals)) setGoals(d.goals);
      }),
      fetchOne<{ timers?: PixathonTimer[] }>('/api/overlays/timers?admin=1', (d) => {
        if (Array.isArray(d?.timers)) setTimers(d.timers);
      }),
      fetchOne<{ rules?: PixAlertRule[]; ownerId?: string }>('/api/overlays/alerts?admin=1', (d) => {
        if (Array.isArray(d?.rules)) setRules(d.rules);
        if (d?.ownerId) setAlertOwnerId(d.ownerId);
      }),
      fetchOne<{ widgets?: SupporterWidget[] }>('/api/overlays/supporters?admin=1', (d) => {
        if (Array.isArray(d?.widgets)) setWidgets(d.widgets);
      }),
      fetchOne<{ widgets?: PointsRankWidget[] }>('/api/overlays/points-rank?admin=1', (d) => {
        if (Array.isArray(d?.widgets)) setPointsRankWidgets(d.widgets);
      }),
      fetchOne<{ widgets?: StreakRankWidget[] }>('/api/overlays/streak-rank?admin=1', (d) => {
        if (Array.isArray(d?.widgets)) setStreakRankWidgets(d.widgets);
      }),
      fetchOne<{ widgets?: GrimoireOverlayWidget[] }>('/api/overlays/grimoire?admin=1', (d) => {
        if (Array.isArray(d?.widgets)) setGrimoireWidgets(d.widgets);
      }),
    ]);

    // Sync LivePix silencioso em background para manter Metas atualizadas sem travar a abertura da aba
    if (withBackgroundSync) {
      fetchOne<{ goals?: PixGoal[] }>('/api/overlays/goals?admin=1', (d) => {
        if (Array.isArray(d?.goals)) setGoals(d.goals);
      });
    }
  }, []);

  useEffect(() => {
    loadAll(true);
  }, [loadAll]);

  // Lista vozes PT-BR disponíveis no navegador para o seletor de TTS
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const syncVoices = () => {
      const voices = window.speechSynthesis
        .getVoices()
        .filter((v) => v.lang.toLowerCase().startsWith('pt'))
        .map((v) => v.name);
      setPtVoices(Array.from(new Set(voices)));
    };
    syncVoices();
    window.speechSynthesis.onvoiceschanged = syncVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const copyLink = async (key: string, url: string, dimHint: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedKey(key);
    showToast(`Link OBS copiado! Resolução recomendada: ${dimHint}`);
    setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 2500);
  };

  // --- Handlers: Metas PIX ---
  const uploadGoalSound = async (file: File) => {
    setUploadingGoalSound(true);
    try {
      const optimized = await compressAudioFile(file, 20);
      const fd = new FormData();
      fd.append('file', optimized);
      fd.append('folder', 'overlays');
      const res = await api('/api/upload', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.url) {
        setGoalTheme((prev) => ({ ...prev, completion_sound_url: data.url }));
        showToast('Áudio otimizado e salvo no Supabase!');
      } else {
        showToast(data?.error || 'Falha ao enviar áudio.');
      }
    } catch {
      showToast('Erro ao enviar áudio.');
    } finally {
      setUploadingGoalSound(false);
    }
  };

  const saveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api('/api/overlays/goals', {
      method: editingGoalId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(editingGoalId ? { id: editingGoalId } : {}),
        title: goalTitle.trim(),
        target_amount: Number(goalTarget) || 100,
        auto_sync_livepix: goalAutoSync,
        theme_config: goalTheme,
      }),
    });
    if (res.ok) {
      showToast(editingGoalId ? 'Meta PIX atualizada ao vivo!' : 'Meta PIX criada!');
      setEditingGoalId(null);
      setGoalTitle('');
      setGoalTarget('200');
      setGoalTheme({ ...DEFAULT_OVERLAY_THEME });
      await loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d?.error || 'Erro ao salvar meta.');
    }
  };

  const goalAction = async (id: string, payload: Record<string, unknown>, msg: string) => {
    const res = await api('/api/overlays/goals', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...payload }),
    });
    if (res.ok) {
      showToast(msg);
      await loadAll();
    }
  };

  const deleteGoal = async (id: string) => {
    if (!confirm('Excluir esta Barra de Meta PIX?')) return;
    const res = await api(`/api/overlays/goals?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('Meta excluída.');
      await loadAll();
    }
  };

  // --- Handlers: Timer Pixathon ---
  const saveTimer = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api('/api/overlays/timers', {
      method: editingTimerId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(editingTimerId ? { id: editingTimerId } : {}),
        title: timerTitle.trim(),
        initial_minutes: Number(timerInitMin) || 60,
        seconds_per_brl: Number(timerSecPerBrl) || 30,
        min_pix_amount: Number(timerMinPix) || 1,
        max_cap_minutes: timerCapMin ? Number(timerCapMin) : null,
        theme_config: timerTheme,
      }),
    });
    if (res.ok) {
      showToast(editingTimerId ? 'Timer atualizado ao vivo!' : 'Timer Pixathon criado!');
      setEditingTimerId(null);
      setTimerTitle('');
      setTimerTheme({ ...DEFAULT_OVERLAY_THEME });
      await loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d?.error || 'Erro ao salvar timer.');
    }
  };

  const timerAction = async (id: string, payload: Record<string, unknown>, msg: string) => {
    const res = await api('/api/overlays/timers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...payload }),
    });
    if (res.ok) {
      showToast(msg);
      await loadAll();
    }
  };

  const deleteTimer = async (id: string) => {
    if (!confirm('Excluir este Timer Pixathon?')) return;
    const res = await api(`/api/overlays/timers?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast('Timer excluído.');
      await loadAll();
    }
  };

  // --- Handlers: Alertas + TTS ---
  const uploadAlertAsset = async (file: File, kind: 'sound' | 'media') => {
    setUploadingAsset(kind);
    try {
      let toUpload = file;
      // Comprime imagens estáticas para WebP e áudios pesados (ex.: WAV) antes de subir
      if (kind === 'media' && file.type.startsWith('image/') && file.type !== 'image/gif') {
        toUpload = await compressImageFile(file, 800, 0.82);
      } else if (kind === 'sound') {
        toUpload = await compressAudioFile(file, 20);
      }
      const fd = new FormData();
      fd.append('file', toUpload);
      fd.append('folder', 'overlays');
      const res = await api('/api/upload', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.url) {
        if (kind === 'sound') setRuleSoundUrl(data.url);
        else setRuleMediaUrl(data.url);
        showToast(kind === 'sound' ? 'Áudio enviado!' : 'Mídia/GIF enviado!');
      } else {
        showToast(data?.error || 'Falha no upload.');
      }
    } catch {
      showToast('Erro ao enviar arquivo.');
    } finally {
      setUploadingAsset(null);
    }
  };

  const saveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api('/api/overlays/alerts', {
      method: editingRuleId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(editingRuleId ? { id: editingRuleId } : {}),
        name: ruleName.trim(),
        min_amount: Number(ruleMin) || 1,
        max_amount: ruleMax ? Number(ruleMax) : null,
        sound_url: ruleSoundUrl.trim() || null,
        media_url: ruleMediaUrl.trim() || null,
        duration_seconds: Number(ruleDuration) || 6,
        enable_tts: ruleTts,
        tts_min_amount: Number(ruleTtsMin) || 5,
        tts_voice: ruleTtsVoice || null,
        tts_rate: Number(ruleTtsRate) || 1,
        trigger_wheel_id: ruleWheelId || null,
        theme_config: ruleTheme,
      }),
    });
    if (res.ok) {
      showToast(editingRuleId ? 'Regra de alerta atualizada!' : 'Regra de alerta criada!');
      setEditingRuleId(null);
      setRuleName('');
      setRuleSoundUrl('');
      setRuleMediaUrl('');
      setRuleWheelId('');
      setRuleTheme({ ...DEFAULT_OVERLAY_THEME });
      await loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d?.error || 'Erro ao salvar regra.');
    }
  };

  const testAlert = async (ruleId?: string, amountBrl = 15) => {
    const res = await api('/api/overlays/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'test',
        rule_id: ruleId || undefined,
        amount_brl: amountBrl,
        sender_nick: 'Apoiador_Teste',
        message: 'Salve na live! Alerta PIX + TTS funcionando ao vivo!',
      }),
    });
    if (res.ok) {
      showToast('Alerta de teste disparado no overlay OBS!');
    }
  };

  const deleteRule = async (id: string) => {
    if (!confirm('Excluir esta regra de alerta?')) return;
    const res = await api(`/api/overlays/alerts?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast('Regra removida.');
      await loadAll();
    }
  };

  // --- Handlers: Widgets de Apoiadores ---
  const saveWidget = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api('/api/overlays/supporters', {
      method: editingWidgetId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(editingWidgetId ? { id: editingWidgetId } : {}),
        title: widgetTitle.trim(),
        mode: widgetMode,
        period: widgetPeriod,
        limit_items: Number(widgetLimit) || 5,
        ticker_speed: Number(widgetSpeed) || 30,
        theme_config: widgetTheme,
      }),
    });
    if (res.ok) {
      showToast(editingWidgetId ? 'Widget atualizado ao vivo!' : 'Widget criado!');
      setEditingWidgetId(null);
      setWidgetTitle('');
      setWidgetTheme({ ...DEFAULT_OVERLAY_THEME });
      await loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d?.error || 'Erro ao salvar widget.');
    }
  };

  const deleteWidget = async (id: string) => {
    if (!confirm('Excluir este widget de apoiadores?')) return;
    const res = await api(`/api/overlays/supporters?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast('Widget removido.');
      await loadAll();
    }
  };

  // ==================== CRUD: RANK DE PONTOS ====================
  const resetPointsRankForm = () => {
    setEditingPrId(null);
    setPrTitle('Rank de Pontos');
    setPrSortBy('balance');
    setPrLimit('5');
    setPrTheme({ ...DEFAULT_OVERLAY_THEME });
  };

  const handleSavePointsRank = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...(editingPrId ? { id: editingPrId } : {}),
      title: prTitle.trim(),
      sort_by: prSortBy,
      limit_items: Number(prLimit) || 5,
      theme_config: prTheme,
    };
    const res = await api('/api/overlays/points-rank', {
      method: editingPrId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      showToast(editingPrId ? 'Overlay de Rank de Pontos atualizado!' : 'Overlay de Rank de Pontos criado!');
      resetPointsRankForm();
      await loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d?.error || 'Erro ao salvar overlay de rank de pontos.');
    }
  };

  const deletePointsRank = async (id: string) => {
    if (!confirm('Excluir este overlay de Rank de Pontos?')) return;
    const res = await api(`/api/overlays/points-rank?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast('Overlay de Rank de Pontos removido.');
      await loadAll();
    }
  };

  // ==================== CRUD: RANK DE OFENSIVA ====================
  const resetStreakRankForm = () => {
    setEditingSrId(null);
    setSrTitle('Rank de Ofensiva');
    setSrLimit('5');
    setSrTheme({ ...DEFAULT_OVERLAY_THEME, primary_color: '#F97316' });
  };

  const handleSaveStreakRank = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...(editingSrId ? { id: editingSrId } : {}),
      title: srTitle.trim(),
      limit_items: Number(srLimit) || 5,
      theme_config: srTheme,
    };
    const res = await api('/api/overlays/streak-rank', {
      method: editingSrId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      showToast(
        editingSrId
          ? 'Overlay de Rank de Ofensiva atualizado!'
          : 'Overlay de Rank de Ofensiva criado!'
      );
      resetStreakRankForm();
      await loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d?.error || 'Erro ao salvar overlay de rank de ofensiva.');
    }
  };

  const deleteStreakRank = async (id: string) => {
    if (!confirm('Excluir este overlay de Rank de Ofensiva?')) return;
    const res = await api(`/api/overlays/streak-rank?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast('Overlay de Rank de Ofensiva removido.');
      await loadAll();
    }
  };

  // ==================== CRUD: GRIMÓRIO (ALERTAS DE RELÍQUIAS & MALDIÇÕES) ====================
  const resetGrimoireForm = () => {
    setEditingGrId(null);
    setGrTitle('Crônicas do Grimório');
    setGrDuration('7');
    setGrEnableSound(true);
    setGrShowCurses(true);
    setGrShowDefenses(true);
    setGrShowBuffs(true);
    setGrTheme({ ...DEFAULT_OVERLAY_THEME, primary_color: '#E11D48' });
  };

  const handleSaveGrimoire = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...(editingGrId ? { id: editingGrId } : {}),
      title: grTitle.trim() || 'Crônicas do Grimório',
      duration_seconds: Number(grDuration) || 7,
      enable_sound: grEnableSound,
      show_curses: grShowCurses,
      show_defenses: grShowDefenses,
      show_buffs: grShowBuffs,
      theme_config: grTheme,
    };
    const res = await api('/api/overlays/grimoire', {
      method: editingGrId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      showToast(
        editingGrId
          ? 'Overlay do Grimório atualizado!'
          : 'Overlay do Grimório criado! Cole o link no OBS.'
      );
      resetGrimoireForm();
      await loadAll();
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d?.error || 'Erro ao salvar overlay do Grimório.');
    }
  };

  const deleteGrimoireWidget = async (id: string) => {
    if (!confirm('Excluir este overlay do Grimório?')) return;
    const res = await api(`/api/overlays/grimoire?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      showToast('Overlay do Grimório removido.');
      await loadAll();
    }
  };

  const triggerGrimoireTest = async () => {
    const res = await api('/api/overlays/grimoire', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'test_alert' }),
    });
    if (res.ok) {
      showToast('Alerta de teste do Grimório disparado no OBS!');
    } else {
      showToast('Erro ao disparar alerta de teste.');
    }
  };

  // ==================== ATIVAR / DESATIVAR RÁPIDO ====================
  const toggleOverlayEnabled = async (
    endpoint: string,
    id: string,
    nextEnabled: boolean,
    label: string
  ) => {
    const res = await api(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, is_enabled: nextEnabled }),
    });
    if (res.ok) {
      showToast(`${label} ${nextEnabled ? 'ativado' : 'desativado'}!`);
      await loadAll();
    } else {
      showToast('Erro ao alterar status do overlay.');
    }
  };

  const toggleAllAlerts = async (nextActive: boolean) => {
    const res = await api('/api/overlays/alerts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_all', is_active: nextActive }),
    });
    if (res.ok) {
      showToast(nextActive ? 'Alertas PIX + TTS ativados!' : 'Alertas PIX + TTS pausados!');
      await loadAll();
    } else {
      showToast('Erro ao alterar status dos alertas.');
    }
  };

  const formatTimerPreview = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return [h, m, r].map((n) => String(n).padStart(2, '0')).join(':');
  };

  const navButtons: { id: SubTab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'gallery', label: 'Galeria Geral', icon: Layers },
    { id: 'goals', label: 'Metas PIX', icon: Target, count: goals.length },
    { id: 'timers', label: 'Timer Pixathon', icon: Clock, count: timers.length },
    { id: 'alerts', label: 'Alertas + TTS', icon: BellRing, count: rules.length },
    { id: 'supporters', label: 'Apoiadores / Letreiro', icon: Crown, count: widgets.length },
    { id: 'points_rank', label: 'Rank de Pontos', icon: Coins, count: pointsRankWidgets.length },
    { id: 'streak_rank', label: 'Rank de Ofensiva', icon: Flame, count: streakRankWidgets.length },
    { id: 'grimoire_alerts', label: 'Grimório (Alertas)', icon: BookOpen, count: grimoireWidgets.length },
  ];

  return (
    <div className="space-y-6">
      {/* Barra de Sub-abas */}
      <div className="flex flex-wrap gap-2">
        {navButtons.map((b) => {
          const Icon = b.icon;
          const active = subTab === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setSubTab(b.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-2 transition-all ${
                active
                  ? 'bg-lycoris-600/25 border-lycoris-500 text-white shadow-lycoris-glow'
                  : 'bg-zinc-950/90 border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-gothic-gold' : 'text-zinc-500'}`} />
              <span>{b.label}</span>
              {b.count !== undefined && (
                <span className="px-1.5 py-0.5 rounded bg-zinc-900 text-[10px] text-zinc-300">
                  {b.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ================= SUB-ABA 0: GALERIA CENTRAL DE OVERLAYS ================= */}
      {subTab === 'gallery' && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg font-bold text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-gothic-gold" />
                Central de Overlays OBS Studio
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Todos os seus overlays ao vivo em um só lugar — com preview de cores, dimensão
                recomendada, teste de PIX instantâneo e cópia rápida para Browser Source.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSubTab('goals')}
                className="px-3 py-1.5 rounded-lg bg-lycoris-950/60 border border-lycoris-600/60 text-lycoris-200 text-xs font-semibold"
              >
                + Nova Meta
              </button>
              <button
                type="button"
                onClick={() => setSubTab('timers')}
                className="px-3 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-xs font-semibold"
              >
                + Novo Timer
              </button>
              <button
                type="button"
                onClick={() => setSubTab('supporters')}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-semibold"
              >
                + Novo Widget
              </button>
              <button
                type="button"
                onClick={() => setSubTab('points_rank')}
                className="px-3 py-1.5 rounded-lg bg-amber-950/60 border border-gothic-gold/60 text-gothic-gold text-xs font-semibold"
              >
                + Novo Rank de Pontos
              </button>
              <button
                type="button"
                onClick={() => setSubTab('streak_rank')}
                className="px-3 py-1.5 rounded-lg bg-orange-950/65 border border-orange-500/60 text-orange-200 text-xs font-semibold"
              >
                + Novo Rank de Ofensiva
              </button>
              <button
                type="button"
                onClick={() => setSubTab('grimoire_alerts')}
                className="px-3 py-1.5 rounded-lg bg-lycoris-950/75 border border-lycoris-500/60 text-lycoris-200 text-xs font-semibold"
              >
                + Novo Alerta Grimório
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {/* Card Unificado: Alertas + TTS */}
            {(() => {
              const alertsActive = rules.length === 0 ? true : rules.some((r) => r.is_active);
              return (
                <div
                  className={`rounded-2xl bg-zinc-950/90 border p-4 flex flex-col justify-between gap-4 transition-opacity ${
                    alertsActive ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gothic-gold">
                        <BellRing className="w-4 h-4" /> Alertas PIX + TTS
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {rules.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleAllAlerts(!alertsActive)}
                            title={alertsActive ? 'Desativar alertas' : 'Ativar alertas'}
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                              alertsActive
                                ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/70'
                                : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <Power className="w-2.5 h-2.5" />
                            {alertsActive ? 'Ativo' : 'Desativado'}
                          </button>
                        )}
                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded">
                          600×420
                        </span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#09090d] border border-lycoris-500/50 p-3 text-center space-y-1">
                      <span className="text-[10px] uppercase tracking-wider text-lycoris-400 font-bold">
                        {rules.length} {rules.length === 1 ? 'regra configurada' : 'regras configuradas'}
                      </span>
                      <p className="font-serif text-sm font-bold text-white">Apoiador • R$ 15,00</p>
                      <p className="text-[11px] text-zinc-400">Som + GIF + Voz PT-BR com filtro</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSubTab('alerts')}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={() => openSimModal('alert', 'Alertas PIX + TTS', undefined, '15')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Zap className="w-3 h-3" /> Simular PIX
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copyLink(
                          'alerts-main',
                          `${origin}/overlay/alertas/${encodeURIComponent(alertOwnerId)}`,
                          '600×420'
                        )
                      }
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === 'alerts-main' ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Radio className="w-3 h-3" />
                      )}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Cards: Barras de Meta PIX */}
            {goals.map((g) => {
              const t = mergeOverlayTheme(g.theme_config);
              const isEnabled = g.theme_config?.is_enabled !== false;
              const cur = Number(g.current_amount || 0) + Number(g.manual_offset || 0);
              const pct = Math.min(100, Math.round((cur / Math.max(1, Number(g.target_amount))) * 100));
              return (
                <div
                  key={g.id}
                  className={`rounded-2xl bg-zinc-950/90 border p-4 flex flex-col justify-between gap-4 transition-opacity ${
                    isEnabled ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-lycoris-400 truncate">
                        <Target className="w-4 h-4 shrink-0" /> Meta: {g.title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            toggleOverlayEnabled('/api/overlays/goals', g.id, !isEnabled, `Meta "${g.title}"`)
                          }
                          title={isEnabled ? 'Desativar overlay no OBS' : 'Ativar overlay no OBS'}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                            isEnabled
                              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/70'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Power className="w-2.5 h-2.5" />
                          {isEnabled ? 'Ativo' : 'Desativado'}
                        </button>
                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded">
                          600×160
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        backgroundColor: cardBgRgba(t),
                        borderColor: `rgba(${hexToRgbString(t.primary_color)}, 0.65)`,
                      }}
                      className="rounded-xl border p-3 space-y-2"
                    >
                      <div className="flex justify-between text-[11px] font-bold">
                        <span style={{ color: t.text_primary }} className="truncate">
                          {g.title}
                        </span>
                        <span style={{ color: t.secondary_color }} className="font-mono shrink-0">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-3 rounded-full bg-black/50 overflow-hidden">
                        <div
                          style={{
                            width: `${pct}%`,
                            background: `linear-gradient(90deg, ${t.primary_color}, ${t.secondary_color})`,
                          }}
                          className="h-full rounded-full"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGoalId(g.id);
                        setGoalTitle(g.title);
                        setGoalTarget(String(g.target_amount));
                        setGoalAutoSync(g.auto_sync_livepix);
                        setGoalTheme(mergeOverlayTheme(g.theme_config));
                        setSubTab('goals');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={() => openSimModal('goal', `Meta: ${g.title}`, g.id, '15')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Zap className="w-3 h-3" /> Simular
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(`goal-${g.id}`, `${origin}/overlay/meta/${g.id}`, '600×160')}
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === `goal-${g.id}` ? <Check className="w-3 h-3" /> : <Radio className="w-3 h-3" />}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Cards: Timers Pixathon */}
            {timers.map((tm) => {
              const t = mergeOverlayTheme(tm.theme_config);
              const isEnabled = tm.theme_config?.is_enabled !== false;
              return (
                <div
                  key={tm.id}
                  className={`rounded-2xl bg-zinc-950/90 border p-4 flex flex-col justify-between gap-4 transition-opacity ${
                    isEnabled ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gothic-gold truncate">
                        <Clock className="w-4 h-4 shrink-0" /> {tm.title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            toggleOverlayEnabled('/api/overlays/timers', tm.id, !isEnabled, `Timer "${tm.title}"`)
                          }
                          title={isEnabled ? 'Desativar overlay no OBS' : 'Ativar overlay no OBS'}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                            isEnabled
                              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/70'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Power className="w-2.5 h-2.5" />
                          {isEnabled ? 'Ativo' : 'Desativado'}
                        </button>
                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded">
                          480×220
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        backgroundColor: cardBgRgba(t),
                        borderColor: `rgba(${hexToRgbString(t.primary_color)}, 0.65)`,
                      }}
                      className="rounded-xl border p-3 text-center"
                    >
                      <span style={{ color: t.text_primary }} className="font-mono text-2xl font-black">
                        {formatTimerPreview(tm.remaining_seconds)}
                      </span>
                      <p style={{ color: t.secondary_color }} className="text-[10px] font-bold mt-0.5">
                        Status: {tm.status.toUpperCase()} • R$1 = +{tm.seconds_per_brl}s
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTimerId(tm.id);
                        setTimerTitle(tm.title);
                        setTimerSecPerBrl(String(tm.seconds_per_brl));
                        setTimerMinPix(String(tm.min_pix_amount));
                        setTimerCapMin(tm.max_cap_seconds ? String(Math.round(tm.max_cap_seconds / 60)) : '');
                        setTimerTheme(mergeOverlayTheme(tm.theme_config));
                        setSubTab('timers');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={() => openSimModal('timer', `Timer: ${tm.title}`, tm.id, '10')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Zap className="w-3 h-3" /> Simular
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(`timer-${tm.id}`, `${origin}/overlay/timer/${tm.id}`, '480×220')}
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === `timer-${tm.id}` ? <Check className="w-3 h-3" /> : <Radio className="w-3 h-3" />}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Cards: Widgets de Apoiadores */}
            {widgets.map((w) => {
              const t = mergeOverlayTheme(w.theme_config);
              const isEnabled = w.theme_config?.is_enabled !== false;
              const dim = w.mode === 'ticker' ? '1200×80' : w.mode === 'last_pix' ? '480×180' : '460×340';
              return (
                <div
                  key={w.id}
                  className={`rounded-2xl bg-zinc-950/90 border p-4 flex flex-col justify-between gap-4 transition-opacity ${
                    isEnabled ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gothic-gold truncate">
                        <LycorisCrownIcon className="w-4 h-4 shrink-0" /> {w.title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            toggleOverlayEnabled('/api/overlays/supporters', w.id, !isEnabled, `Widget "${w.title}"`)
                          }
                          title={isEnabled ? 'Desativar overlay no OBS' : 'Ativar overlay no OBS'}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                            isEnabled
                              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/70'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Power className="w-2.5 h-2.5" />
                          {isEnabled ? 'Ativo' : 'Desativado'}
                        </button>
                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded">
                          {dim}
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        backgroundColor: cardBgRgba(t),
                        borderColor: `rgba(${hexToRgbString(t.primary_color)}, 0.65)`,
                      }}
                      className="rounded-xl border p-3 text-center"
                    >
                      <p style={{ color: t.text_primary }} className="font-serif text-sm font-bold">
                        {w.mode === 'last_pix'
                          ? 'Último Apoiador'
                          : w.mode === 'ticker'
                          ? 'Letreiro Contínuo'
                          : `Top ${w.limit_items} Apoiadores`}
                      </p>
                      <p style={{ color: t.secondary_color }} className="text-[10px] mt-0.5">
                        Período: {w.period}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingWidgetId(w.id);
                        setWidgetTitle(w.title);
                        setWidgetMode(w.mode);
                        setWidgetPeriod(w.period);
                        setWidgetLimit(String(w.limit_items));
                        setWidgetSpeed(String(w.ticker_speed));
                        setWidgetTheme(mergeOverlayTheme(w.theme_config));
                        setSubTab('supporters');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(`wid-${w.id}`, `${origin}/overlay/apoiadores/${w.id}`, dim)}
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === `wid-${w.id}` ? <Check className="w-3 h-3" /> : <Radio className="w-3 h-3" />}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Cards: Overlays de Rank de Pontos */}
            {pointsRankWidgets.map((pr) => {
              const t = mergeOverlayTheme(pr.theme_config);
              const isEnabled = pr.is_enabled !== false && pr.theme_config?.is_enabled !== false;
              return (
                <div
                  key={pr.id}
                  className={`rounded-2xl bg-zinc-950/90 border p-4 flex flex-col justify-between gap-4 transition-opacity ${
                    isEnabled ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gothic-gold truncate">
                        <Coins className="w-4 h-4 shrink-0" /> {pr.title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            toggleOverlayEnabled('/api/overlays/points-rank', pr.id, !isEnabled, `Rank "${pr.title}"`)
                          }
                          title={isEnabled ? 'Desativar overlay no OBS' : 'Ativar overlay no OBS'}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                            isEnabled
                              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/70'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Power className="w-2.5 h-2.5" />
                          {isEnabled ? 'Ativo' : 'Desativado'}
                        </button>
                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded">
                          460×360
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        backgroundColor: cardBgRgba(t),
                        borderColor: `rgba(${hexToRgbString(t.primary_color)}, 0.65)`,
                      }}
                      className="rounded-xl border p-3 text-center"
                    >
                      <p style={{ color: t.text_primary }} className="font-serif text-sm font-bold">
                        Top {pr.limit_items} Rank de Pontos
                      </p>
                      <p style={{ color: t.secondary_color }} className="text-[10px] mt-0.5">
                        {pr.sort_by === 'total_earned' ? 'Por total acumulado' : 'Por saldo atual'} • Auto-sync
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPrId(pr.id);
                        setPrTitle(pr.title);
                        setPrSortBy(pr.sort_by);
                        setPrLimit(String(pr.limit_items));
                        setPrTheme(mergeOverlayTheme(pr.theme_config));
                        setSubTab('points_rank');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(`pr-${pr.id}`, `${origin}/overlay/pontos/${pr.id}`, '460×360')}
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === `pr-${pr.id}` ? <Check className="w-3 h-3" /> : <Radio className="w-3 h-3" />}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Cards: Overlays de Rank de Ofensiva Ativa */}
            {streakRankWidgets.map((sr) => {
              const t = mergeOverlayTheme(sr.theme_config);
              const isEnabled = sr.is_enabled !== false && sr.theme_config?.is_enabled !== false;
              return (
                <div
                  key={sr.id}
                  className={`rounded-2xl bg-zinc-950/90 border p-4 flex flex-col justify-between gap-4 transition-opacity ${
                    isEnabled ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-orange-300 truncate">
                        <LycorisFlameIcon className="w-4 h-4 shrink-0" /> {sr.title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            toggleOverlayEnabled(
                              '/api/overlays/streak-rank',
                              sr.id,
                              !isEnabled,
                              `Rank de Ofensiva "${sr.title}"`
                            )
                          }
                          title={isEnabled ? 'Desativar overlay no OBS' : 'Ativar overlay no OBS'}
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                            isEnabled
                              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/70'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                          }`}
                        >
                          <Power className="w-2.5 h-2.5" />
                          {isEnabled ? 'Ativo' : 'Desativado'}
                        </button>
                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded">
                          460×360
                        </span>
                      </div>
                    </div>
                    <div
                      style={{
                        backgroundColor: cardBgRgba(t),
                        borderColor: `rgba(${hexToRgbString(t.primary_color)}, 0.65)`,
                      }}
                      className="rounded-xl border p-3 text-center"
                    >
                      <p style={{ color: t.text_primary }} className="font-serif text-sm font-bold">
                        Top {sr.limit_items} Ofensiva Ativa
                      </p>
                      <p style={{ color: t.secondary_color }} className="text-[10px] mt-0.5">
                        Dias consecutivos de check-in • Tempo real
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSrId(sr.id);
                        setSrTitle(sr.title);
                        setSrLimit(String(sr.limit_items));
                        setSrTheme(mergeOverlayTheme(sr.theme_config));
                        setSubTab('streak_rank');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-orange-400" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copyLink(`sr-${sr.id}`, `${origin}/overlay/ofensiva/${sr.id}`, '460×360')
                      }
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-orange-950/60 border border-orange-500/50 text-orange-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === `sr-${sr.id}` ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Radio className="w-3 h-3" />
                      )}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Cards dos Overlays de Alertas do Grimório */}
            {grimoireWidgets.map((gw) => {
              const t = mergeOverlayTheme(gw.theme_config);
              const isEnabled = gw.is_enabled !== false && gw.theme_config?.is_enabled !== false;
              return (
                <div
                  key={gw.id}
                  className={`rounded-2xl bg-zinc-950/90 border p-4 flex flex-col justify-between gap-4 transition-opacity ${
                    isEnabled ? 'border-lycoris-500/35' : 'border-zinc-800/60 opacity-65'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-lycoris-300">
                        <BookOpen className="w-4 h-4 text-gothic-gold" />
                        Alertas do Grimório
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          toggleOverlayEnabled(
                            '/api/overlays/grimoire',
                            gw.id,
                            !isEnabled,
                            `Overlay Grimório "${gw.title}"`
                          )
                        }
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-bold inline-flex items-center gap-1 ${
                          isEnabled
                            ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        <Power className="w-2.5 h-2.5" />
                        {isEnabled ? 'Ativo' : 'Off'}
                      </button>
                    </div>
                    <div
                      style={{
                        backgroundColor: cardBgRgba(t),
                        borderColor: `rgba(${hexToRgbString(t.primary_color)}, 0.55)`,
                      }}
                      className="rounded-xl border p-3 text-center"
                    >
                      <p style={{ color: t.text_primary }} className="font-serif text-sm font-bold">
                        🩸 {gw.title}
                      </p>
                      <p style={{ color: t.secondary_color }} className="text-[10px] mt-0.5">
                        Maldições, Espelhos &amp; Relíquias ao vivo • {gw.duration_seconds}s
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGrId(gw.id);
                        setGrTitle(gw.title);
                        setGrDuration(String(gw.duration_seconds || 7));
                        setGrEnableSound(gw.enable_sound !== false);
                        setGrShowCurses(gw.show_curses !== false);
                        setGrShowDefenses(gw.show_defenses !== false);
                        setGrShowBuffs(gw.show_buffs !== false);
                        setGrTheme(mergeOverlayTheme(gw.theme_config));
                        setSubTab('grimoire_alerts');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={triggerGrimoireTest}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-950/60 hover:bg-amber-900/60 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Zap className="w-3 h-3" /> Testar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        copyLink(`gr-${gw.id}`, `${origin}/overlay/grimorio/${gw.id}`, '740×260')
                      }
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-lycoris-950/70 border border-lycoris-500/55 text-lycoris-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === `gr-${gw.id}` ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Radio className="w-3 h-3" />
                      )}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Cards dos Overlays Existentes (Wheel of Fortune, Sorteios, Enquetes) com Prévia Visual */}
            {wheels.map((wh) => {
              const slices = Array.isArray(wh.slices) ? wh.slices : [];
              const accentRgb = hexToRgbString(wh.accent_color || '#E11D48');
              const conicStops =
                slices.length > 0
                  ? slices
                      .map((s, idx) => {
                        const start = (idx / slices.length) * 360;
                        const end = ((idx + 1) / slices.length) * 360;
                        return `${s.bg_color || '#E11D48'} ${start.toFixed(1)}deg ${end.toFixed(1)}deg`;
                      })
                      .join(', ')
                  : '#E11D48 0deg 180deg, #181822 180deg 360deg';

              return (
                <div
                  key={wh.id}
                  className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gothic-gold truncate">
                        <LycorisWheelIcon className="w-4 h-4 shrink-0" /> Wheel: {wh.title}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded shrink-0">
                        700×700
                      </span>
                    </div>

                    {/* Prévia visual da Wheel of Fortune */}
                    <div
                      style={{ borderColor: `rgba(${accentRgb}, 0.55)` }}
                      className="rounded-xl bg-[#09090d] border p-3 flex items-center gap-3.5"
                    >
                      <div className="relative w-14 h-14 shrink-0 flex items-center justify-center">
                        <div className="absolute -top-1 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-l-[4px] border-r-[4px] border-t-[7px] border-l-transparent border-r-transparent border-t-gothic-gold" />
                        <div
                          style={{
                            background: `conic-gradient(${conicStops})`,
                            boxShadow: `0 0 18px -4px rgba(${accentRgb}, 0.8)`,
                          }}
                          className="w-12 h-12 rounded-full border-2 border-gothic-gold/90 flex items-center justify-center"
                        >
                          <div className="w-4 h-4 rounded-full bg-zinc-950 border border-gothic-gold" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-serif text-xs font-bold text-white truncate">
                          {wh.title}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          {slices.length} campos personalizados
                        </p>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold border ${
                            wh.livepix_enabled
                              ? 'bg-emerald-950/75 border-emerald-500/50 text-emerald-300'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                          }`}
                        >
                          <Zap className="w-2.5 h-2.5" />
                          {wh.livepix_enabled
                            ? `LivePix ON (mín. R$ ${Number(wh.livepix_min_amount || 0).toFixed(0)})`
                            : 'Giro Manual'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onNavigateTab('wheels')}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(`wh-${wh.id}`, `${origin}/overlay/roleta/${wh.id}?sound=1`, '700×700')}
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === `wh-${wh.id}` ? <Check className="w-3 h-3" /> : <Radio className="w-3 h-3" />}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })}

            {giveaways.map((gv) => {
              const accentRgb = hexToRgbString(gv.accent_color || '#E11D48');
              const statusLabel =
                gv.status === 'open'
                  ? 'Aberto'
                  : gv.status === 'finished'
                  ? 'Finalizado'
                  : gv.status === 'closed'
                  ? 'Encerrado'
                  : 'Rascunho';
              return (
                <div
                  key={gv.id}
                  className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-lycoris-400 truncate">
                        <Gift className="w-4 h-4 shrink-0" /> Sorteio: {gv.title}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded shrink-0">
                        700×700
                      </span>
                    </div>

                    {/* Prévia visual do Sorteio */}
                    <div
                      style={{ borderColor: `rgba(${accentRgb}, 0.55)` }}
                      className="rounded-xl bg-[#09090d] border p-3 flex items-center gap-3.5"
                    >
                      <div
                        style={{
                          borderColor: `rgba(${accentRgb}, 0.8)`,
                          boxShadow: `0 0 18px -5px rgba(${accentRgb}, 0.75)`,
                        }}
                        className="w-12 h-12 rounded-full bg-gradient-to-br from-lycoris-950 via-zinc-900 to-amber-950/70 border-2 flex items-center justify-center shrink-0"
                      >
                        <Gift className="w-5 h-5 text-gothic-gold" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-serif text-xs font-bold text-white truncate">
                            {gv.title}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                              gv.status === 'open'
                                ? 'bg-emerald-950/80 text-emerald-300'
                                : 'bg-zinc-800 text-zinc-400'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {gv.winner_nick
                            ? `Vencedor: ${gv.winner_nick}`
                            : `${gv.eligible_count ?? 0} participantes elegíveis`}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onNavigateTab('giveaways')}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(`gv-${gv.id}`, `${origin}/overlay/sorteio/${gv.id}`, '700×700')}
                      className="ml-auto px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      {copiedKey === `gv-${gv.id}` ? <Check className="w-3 h-3" /> : <Radio className="w-3 h-3" />}
                      Copiar OBS
                    </button>
                  </div>
                </div>
              );
            })}

            {polls
              .filter((p) => p.status !== 'draft')
              .map((pl) => {
                const totalVotes = Number(pl.totalVotes ?? 0);
                const previewOptions = (pl.options || []).slice(0, 2);
                return (
                  <div
                    key={pl.id}
                    className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 truncate">
                          <BarChart3 className="w-4 h-4 shrink-0" /> Enquete: {pl.title}
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded shrink-0">
                          480×600
                        </span>
                      </div>

                      {/* Prévia visual da Enquete */}
                      <div className="rounded-xl bg-[#09090d] border border-emerald-500/35 p-3 space-y-1.5">
                        {previewOptions.length > 0 ? (
                          previewOptions.map((opt) => {
                            const v = Number(opt.votes ?? 0);
                            const pct = totalVotes > 0 ? Math.round((v / totalVotes) * 100) : 0;
                            return (
                              <div key={opt.id} className="space-y-0.5">
                                <div className="flex justify-between text-[10px] gap-2">
                                  <span className="text-zinc-200 truncate">{opt.label}</span>
                                  <span className="font-mono text-gothic-gold shrink-0">{pct}%</span>
                                </div>
                                <div className="h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                                  <div
                                    style={{ width: `${Math.max(pct, 4)}%` }}
                                    className="h-full rounded-full bg-gradient-to-r from-lycoris-500 to-gothic-gold"
                                  />
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <p className="text-[11px] text-zinc-400 text-center py-1">
                            Enquete pronta para votação
                          </p>
                        )}
                        <p className="text-[10px] text-zinc-500 pt-0.5">
                          {totalVotes} {totalVotes === 1 ? 'voto registrado' : 'votos registrados'}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onNavigateTab('polls')}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Settings2 className="w-3 h-3 text-gothic-gold" /> Configurar
                      </button>
                      <button
                        type="button"
                        onClick={() => copyLink(`pl-${pl.id}`, `${origin}/overlay/enquete/${pl.id}?qr=1`, '480×600')}
                        className="ml-auto px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        {copiedKey === `pl-${pl.id}` ? <Check className="w-3 h-3" /> : <Radio className="w-3 h-3" />}
                        Copiar OBS
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* ================= SUB-ABA 1: BARRAS DE META PIX ================= */}
      {subTab === 'goals' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={saveGoal}
            className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <Target className="w-4 h-4 text-lycoris-400" />
                {editingGoalId ? 'Editando Barra de Meta PIX' : 'Nova Barra de Meta PIX'}
              </h3>
              {editingGoalId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingGoalId(null);
                    setGoalTitle('');
                  }}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-zinc-400 mb-1">Título da Meta *</label>
                <input
                  required
                  placeholder="Ex: Novo Microfone para a Live"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Meta (R$) *</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="0.50"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={goalAutoSync}
                onChange={(e) => setGoalAutoSync(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900 text-emerald-500"
              />
              <span>Somar automaticamente novos PIX recebidos via LivePix</span>
            </label>

            <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={goalTheme.show_donor_name !== false}
                onChange={(e) =>
                  setGoalTheme((prev) => ({
                    ...prev,
                    show_donor_name: e.target.checked,
                  }))
                }
                className="rounded border-zinc-700 bg-zinc-900 text-gothic-gold"
              />
              <span>Exibir nome do doador na animação ao entrar PIX (ex: +R$ 3 (Nick))</span>
            </label>

            {/* Áudio ao bater 100% da meta */}
            <div className="space-y-1">
              <label className="block text-[11px] text-zinc-400">
                Áudio ao bater a meta (.mp3/.wav/.ogg — opcional; vazio toca fanfarra padrão)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  placeholder="URL do áudio ou envie um arquivo..."
                  value={goalTheme.completion_sound_url || ''}
                  onChange={(e) =>
                    setGoalTheme((prev) => ({
                      ...prev,
                      completion_sound_url: e.target.value,
                    }))
                  }
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-zinc-900 border border-zinc-800 text-white placeholder-zinc-600"
                />
                <label className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-gothic-gold text-xs text-zinc-200 cursor-pointer inline-flex items-center gap-1 shrink-0">
                  <Upload className="w-3 h-3 text-gothic-gold" />
                  {uploadingGoalSound ? '...' : 'Áudio'}
                  <input
                    type="file"
                    accept="audio/mpeg,audio/wav,audio/ogg,.mp3,.wav,.ogg"
                    disabled={uploadingGoalSound}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadGoalSound(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                {goalTheme.completion_sound_url && (
                  <button
                    type="button"
                    onClick={() =>
                      new Audio(goalTheme.completion_sound_url).play().catch(() => {})
                    }
                    title="Ouvir áudio da meta"
                    className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-emerald-400 hover:text-emerald-300"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <OverlayThemeEditor value={goalTheme} onChange={setGoalTheme} />

            {/* Prévia ao vivo */}
            <div
              style={{
                backgroundColor: cardBgRgba(goalTheme),
                borderColor: `rgba(${hexToRgbString(goalTheme.primary_color)}, 0.7)`,
              }}
              className="rounded-2xl border p-4 space-y-2"
            >
              <div className="flex justify-between text-xs font-bold">
                <span style={{ color: goalTheme.text_primary }}>
                  {goalTitle || 'Prévia da Barra de Meta'}
                </span>
                <span style={{ color: goalTheme.secondary_color }} className="font-mono">
                  R$ 65,00 / R$ {Number(goalTarget || 100).toFixed(2).replace('.', ',')}
                </span>
              </div>
              <div className="h-5 rounded-full bg-black/50 overflow-hidden">
                <div
                  style={{
                    width: '65%',
                    background: `linear-gradient(90deg, ${goalTheme.primary_color}, ${goalTheme.secondary_color})`,
                  }}
                  className="h-full rounded-full"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold shadow-lycoris-glow"
            >
              {editingGoalId ? 'Salvar Alterações (Atualiza OBS ao Vivo)' : 'Criar Barra de Meta'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-3">
            {goals.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-8 text-center text-xs text-zinc-500">
                Nenhuma Barra de Meta PIX criada ainda.
              </div>
            ) : (
              goals.map((g) => {
                const cur = Math.max(
                  0,
                  Number(g.current_amount || 0) + Number(g.manual_offset || 0)
                );
                const pct = Math.min(100, Math.round((cur / Math.max(1, Number(g.target_amount))) * 100));
                return (
                  <div
                    key={g.id}
                    className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-serif text-base font-bold text-white">{g.title}</h4>
                        <p className="text-xs text-zinc-400 font-mono">
                          R$ {cur.toFixed(2).replace('.', ',')} / R${' '}
                          {Number(g.target_amount).toFixed(2).replace('.', ',')} ({pct}%)
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingGoalId(g.id);
                            setGoalTitle(g.title);
                            setGoalTarget(String(g.target_amount));
                            setGoalAutoSync(g.auto_sync_livepix);
                            setGoalTheme(mergeOverlayTheme(g.theme_config));
                          }}
                          className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteGoal(g.id)}
                          className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => goalAction(g.id, { action: 'adjust', delta: 10 }, '+R$ 10 adicionados!')}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-emerald-300 text-[11px] font-bold"
                      >
                        +R$ 10
                      </button>
                      <button
                        type="button"
                        onClick={() => goalAction(g.id, { action: 'adjust', delta: -10 }, '-R$ 10 removidos!')}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-red-300 text-[11px] font-bold"
                      >
                        -R$ 10
                      </button>
                      <button
                        type="button"
                        onClick={() => goalAction(g.id, { action: 'reset' }, 'Meta zerada!')}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Zerar
                      </button>
                      <button
                        type="button"
                        onClick={() => openSimModal('goal', `Meta: ${g.title}`, g.id, '20')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <Zap className="w-3 h-3" /> Simular PIX
                      </button>
                      <button
                        type="button"
                        onClick={() => copyLink(`g-${g.id}`, `${origin}/overlay/meta/${g.id}`, '600×160')}
                        className="ml-auto px-2.5 py-1 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Radio className="w-3 h-3" /> Copiar OBS
                      </button>
                      <a
                        href={`/overlay/meta/${g.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-ABA 2: TIMER PIXATHON ================= */}
      {subTab === 'timers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={saveTimer}
            className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-gothic-gold" />
                {editingTimerId ? 'Editando Timer Pixathon' : 'Novo Timer Pixathon'}
              </h3>
              {editingTimerId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTimerId(null);
                    setTimerTitle('');
                  }}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Título do Timer *</label>
              <input
                required
                placeholder="Ex: Pixathon Lycoris 12h"
                value={timerTitle}
                onChange={(e) => setTimerTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {!editingTimerId && (
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">Início (min)</label>
                  <input
                    type="number"
                    min="1"
                    value={timerInitMin}
                    onChange={(e) => setTimerInitMin(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Seg. por R$ 1</label>
                <input
                  type="number"
                  min="1"
                  value={timerSecPerBrl}
                  onChange={(e) => setTimerSecPerBrl(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">PIX mín. (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="0.50"
                  value={timerMinPix}
                  onChange={(e) => setTimerMinPix(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Teto (min, opc.)</label>
                <input
                  type="number"
                  min="1"
                  placeholder="Sem teto"
                  value={timerCapMin}
                  onChange={(e) => setTimerCapMin(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
            </div>

            <OverlayThemeEditor value={timerTheme} onChange={setTimerTheme} />

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold shadow-lycoris-glow"
            >
              {editingTimerId ? 'Salvar Alterações' : 'Criar Timer Pixathon'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-3">
            {timers.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-8 text-center text-xs text-zinc-500">
                Nenhum Timer Pixathon criado ainda.
              </div>
            ) : (
              timers.map((tm) => (
                <div
                  key={tm.id}
                  className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-serif text-base font-bold text-white">{tm.title}</h4>
                      <p className="font-mono text-lg font-black text-gothic-gold">
                        {formatTimerPreview(tm.remaining_seconds)}{' '}
                        <span className="text-[11px] font-sans text-zinc-400 uppercase">
                          ({tm.status}) • R$1 = +{tm.seconds_per_brl}s
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTimerId(tm.id);
                          setTimerTitle(tm.title);
                          setTimerSecPerBrl(String(tm.seconds_per_brl));
                          setTimerMinPix(String(tm.min_pix_amount));
                          setTimerCapMin(tm.max_cap_seconds ? String(Math.round(tm.max_cap_seconds / 60)) : '');
                          setTimerTheme(mergeOverlayTheme(tm.theme_config));
                        }}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTimer(tm.id)}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {tm.status !== 'running' ? (
                      <button
                        type="button"
                        onClick={() => timerAction(tm.id, { action: 'start' }, 'Timer iniciado!')}
                        className="px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-current" /> Iniciar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => timerAction(tm.id, { action: 'pause' }, 'Timer pausado!')}
                        className="px-3 py-1 rounded-lg bg-amber-600 text-black text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Pause className="w-3 h-3" /> Pausar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => timerAction(tm.id, { action: 'adjust', delta_seconds: 60 }, '+1 min adicionado!')}
                      className="px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-emerald-300 text-[11px] font-bold"
                    >
                      +1 min
                    </button>
                    <button
                      type="button"
                      onClick={() => timerAction(tm.id, { action: 'adjust', delta_seconds: 300 }, '+5 min adicionados!')}
                      className="px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-emerald-300 text-[11px] font-bold"
                    >
                      +5 min
                    </button>
                    <button
                      type="button"
                      onClick={() => timerAction(tm.id, { action: 'adjust', delta_seconds: -60 }, '-1 min removido!')}
                      className="px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-red-300 text-[11px] font-bold"
                    >
                      -1 min
                    </button>
                    <button
                      type="button"
                      onClick={() => timerAction(tm.id, { action: 'reset', reset_minutes: 60 }, 'Timer resetado para 1h!')}
                      className="px-2 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-300 text-[11px] inline-flex items-center gap-1"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        timerAction(tm.id, { action: 'simulate_pix', amount_brl: 10 }, 'PIX de R$ 10 simulado no timer!')
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Zap className="w-3 h-3" /> Simular PIX
                    </button>
                    <button
                      type="button"
                      onClick={() => copyLink(`t-${tm.id}`, `${origin}/overlay/timer/${tm.id}`, '480×220')}
                      className="ml-auto px-2.5 py-1 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <Radio className="w-3 h-3" /> Copiar OBS
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-ABA 3: ALERTAS POR FAIXA + TTS ================= */}
      {subTab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={saveRule}
            className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <BellRing className="w-4 h-4 text-gothic-gold" />
                {editingRuleId ? 'Editando Regra de Alerta' : 'Nova Regra por Faixa de PIX'}
              </h3>
              {editingRuleId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingRuleId(null);
                    setRuleName('');
                  }}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-3">
                <label className="block text-xs text-zinc-400 mb-1">Nome da Regra *</label>
                <input
                  required
                  placeholder="Ex: PIX Especial R$ 20+"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Mínimo (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="0.50"
                  value={ruleMin}
                  onChange={(e) => setRuleMin(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Máximo (R$, opc.)</label>
                <input
                  type="number"
                  min="0"
                  step="0.50"
                  placeholder="Sem limite"
                  value={ruleMax}
                  onChange={(e) => setRuleMax(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Duração (seg)</label>
                <input
                  type="number"
                  min="2"
                  max="20"
                  value={ruleDuration}
                  onChange={(e) => setRuleDuration(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
            </div>

            {/* Uploads: Som (.mp3/.wav/.ogg) + GIF/Imagem */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] text-zinc-400">Som do Alerta (.mp3/.wav/.ogg)</label>
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    placeholder="URL ou envie áudio..."
                    value={ruleSoundUrl}
                    onChange={(e) => setRuleSoundUrl(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-zinc-900 border border-zinc-800 text-white"
                  />
                  <label className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-200 cursor-pointer inline-flex items-center gap-1 shrink-0">
                    <Upload className="w-3 h-3 text-gothic-gold" />
                    {uploadingAsset === 'sound' ? '...' : 'Áudio'}
                    <input
                      type="file"
                      accept="audio/mpeg,audio/wav,audio/ogg,.mp3,.wav,.ogg"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadAlertAsset(f, 'sound');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {ruleSoundUrl && (
                    <button
                      type="button"
                      onClick={() => new Audio(ruleSoundUrl).play().catch(() => {})}
                      title="Ouvir som"
                      className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-emerald-400"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] text-zinc-400">Imagem ou GIF</label>
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    placeholder="URL ou envie GIF/img..."
                    value={ruleMediaUrl}
                    onChange={(e) => setRuleMediaUrl(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-zinc-900 border border-zinc-800 text-white"
                  />
                  <label className="px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-zinc-200 cursor-pointer inline-flex items-center gap-1 shrink-0">
                    <Upload className="w-3 h-3 text-lycoris-400" />
                    {uploadingAsset === 'media' ? '...' : 'Mídia'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) uploadAlertAsset(f, 'media');
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Configuração TTS + Gatilho Wheel of Fortune */}
            <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5" /> Voz TTS (Texto para Fala PT-BR)
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ruleTts}
                    onChange={(e) => setRuleTts(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-950 text-emerald-500"
                  />
                  <span>Ativo</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Mín. p/ Voz (R$)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.50"
                    value={ruleTtsMin}
                    onChange={(e) => setRuleTtsMin(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">Voz PT-BR</label>
                  <select
                    value={ruleTtsVoice}
                    onChange={(e) => setRuleTtsVoice(e.target.value)}
                    className="w-full px-2 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white"
                  >
                    <option value="">Padrão PT-BR</option>
                    {ptVoices.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">
                    Velocidade ({ruleTtsRate}x)
                  </label>
                  <input
                    type="range"
                    min="0.6"
                    max="1.6"
                    step="0.1"
                    value={ruleTtsRate}
                    onChange={(e) => setRuleTtsRate(e.target.value)}
                    className="w-full accent-emerald-500 mt-1.5"
                  />
                </div>
              </div>

              {wheels.length > 0 && (
                <div className="pt-2 border-t border-zinc-800">
                  <label className="block text-[10px] text-zinc-400 mb-1">
                    Disparar Wheel of Fortune ao cair nesta faixa (opcional)
                  </label>
                  <select
                    value={ruleWheelId}
                    onChange={(e) => setRuleWheelId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-zinc-950 border border-zinc-800 text-white"
                  >
                    <option value="">Não acionar roleta</option>
                    {wheels.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <OverlayThemeEditor value={ruleTheme} onChange={setRuleTheme} hidePeriodic />

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold shadow-lycoris-glow"
            >
              {editingRuleId ? 'Salvar Regra de Alerta' : 'Criar Regra de Alerta'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-2xl bg-zinc-950/90 border border-gothic-gold/45 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-gothic-gold">
                  Link Unificado de Alertas + TTS no OBS (600×420)
                </p>
                <p className="text-[11px] text-zinc-400">
                  Todas as faixas abaixo tocam em fila neste mesmo Browser Source.
                </p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => testAlert(undefined, 15)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Zap className="w-3.5 h-3.5" /> Testar Alerta
                </button>
                <button
                  type="button"
                  onClick={() =>
                    copyLink(
                      'alerts-tab',
                      `${origin}/overlay/alertas/${encodeURIComponent(alertOwnerId)}`,
                      '600×420'
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Radio className="w-3.5 h-3.5" /> Copiar Link OBS
                </button>
              </div>
            </div>

            {rules.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-8 text-center text-xs text-zinc-500">
                Nenhuma regra de alerta cadastrada ainda. Crie a primeira ao lado!
              </div>
            ) : (
              rules.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <h4 className="font-serif text-sm font-bold text-white">{r.name}</h4>
                    <p className="text-xs text-zinc-400">
                      Faixa:{' '}
                      <strong className="text-gothic-gold font-mono">
                        R$ {Number(r.min_amount).toFixed(2).replace('.', ',')}
                        {r.max_amount != null
                          ? ` até R$ ${Number(r.max_amount).toFixed(2).replace('.', ',')}`
                          : '+'}
                      </strong>{' '}
                      • {r.duration_seconds}s • TTS {r.enable_tts ? 'ON' : 'OFF'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => testAlert(r.id, Math.max(5, Number(r.min_amount)))}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-500/50 text-emerald-200 text-[11px] font-semibold"
                    >
                      Testar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRuleId(r.id);
                        setRuleName(r.name);
                        setRuleMin(String(r.min_amount));
                        setRuleMax(r.max_amount != null ? String(r.max_amount) : '');
                        setRuleSoundUrl(r.sound_url || '');
                        setRuleMediaUrl(r.media_url || '');
                        setRuleDuration(String(r.duration_seconds));
                        setRuleTts(r.enable_tts);
                        setRuleTtsMin(String(r.tts_min_amount));
                        setRuleTtsVoice(r.tts_voice || '');
                        setRuleTtsRate(String(r.tts_rate));
                        setRuleWheelId(r.trigger_wheel_id || '');
                        setRuleTheme(mergeOverlayTheme(r.theme_config));
                      }}
                      className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteRule(r.id)}
                      className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-ABA 4: WIDGETS ÚLTIMO / TOP APOIADOR & LETREIRO ================= */}
      {subTab === 'supporters' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={saveWidget}
            className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <Crown className="w-4 h-4 text-gothic-gold" />
                {editingWidgetId ? 'Editando Widget de Apoiadores' : 'Novo Widget de Apoiadores'}
              </h3>
              {editingWidgetId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingWidgetId(null);
                    setWidgetTitle('');
                  }}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs text-zinc-400 mb-1">Título do Widget *</label>
              <input
                required
                placeholder="Ex: Top Apoiadores do Mês"
                value={widgetTitle}
                onChange={(e) => setWidgetTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="col-span-2">
                <label className="block text-[11px] text-zinc-400 mb-1">Modo</label>
                <select
                  value={widgetMode}
                  onChange={(e) =>
                    setWidgetMode(e.target.value as 'last_pix' | 'top_supporters' | 'ticker')
                  }
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                >
                  <option value="last_pix">Último Apoiador</option>
                  <option value="top_supporters">Top Apoiadores (Ranking)</option>
                  <option value="ticker">Letreiro Horizontal (Ticker)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Período</label>
                <select
                  value={widgetPeriod}
                  onChange={(e) =>
                    setWidgetPeriod(e.target.value as 'today' | '7d' | '30d' | 'all')
                  }
                  className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                >
                  <option value="today">Hoje</option>
                  <option value="7d">7 dias</option>
                  <option value="30d">30 dias</option>
                  <option value="all">Geral</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  {widgetMode === 'ticker' ? 'Veloc. (s)' : 'Limite'}
                </label>
                {widgetMode === 'ticker' ? (
                  <input
                    type="number"
                    min="8"
                    max="120"
                    value={widgetSpeed}
                    onChange={(e) => setWidgetSpeed(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                  />
                ) : (
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={widgetLimit}
                    onChange={(e) => setWidgetLimit(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                  />
                )}
              </div>
            </div>

            <OverlayThemeEditor value={widgetTheme} onChange={setWidgetTheme} />

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold shadow-lycoris-glow"
            >
              {editingWidgetId ? 'Salvar Alterações' : 'Criar Widget'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-3">
            {widgets.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800 p-8 text-center text-xs text-zinc-500">
                Nenhum widget de apoiadores criado ainda.
              </div>
            ) : (
              widgets.map((w) => {
                const dim = w.mode === 'ticker' ? '1200×80' : w.mode === 'last_pix' ? '480×180' : '460×340';
                return (
                  <div
                    key={w.id}
                    className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <h4 className="font-serif text-sm font-bold text-white">{w.title}</h4>
                      <p className="text-xs text-zinc-400">
                        Modo: <strong className="text-gothic-gold">{w.mode}</strong> • Período:{' '}
                        {w.period} • OBS: {dim}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyLink(`sw-${w.id}`, `${origin}/overlay/apoiadores/${w.id}`, dim)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Radio className="w-3 h-3" /> Copiar OBS
                      </button>
                      <a
                        href={`/overlay/apoiadores/${w.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWidgetId(w.id);
                          setWidgetTitle(w.title);
                          setWidgetMode(w.mode);
                          setWidgetPeriod(w.period);
                          setWidgetLimit(String(w.limit_items));
                          setWidgetSpeed(String(w.ticker_speed));
                          setWidgetTheme(mergeOverlayTheme(w.theme_config));
                        }}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteWidget(w.id)}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-ABA 5: OVERLAY DE RANK DE PONTOS ================= */}
      {subTab === 'points_rank' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSavePointsRank}
            className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <Coins className="w-4 h-4 text-gothic-gold" />
                {editingPrId ? 'Editar Rank de Pontos' : 'Novo Overlay de Rank de Pontos'}
              </h3>
              {editingPrId && (
                <button
                  type="button"
                  onClick={resetPointsRankForm}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-zinc-400 mb-1">Título do Overlay</label>
                <input
                  required
                  value={prTitle}
                  onChange={(e) => setPrTitle(e.target.value)}
                  placeholder="Ex: Top Pétalas da Live"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Ordenar Ranking por</label>
                <select
                  value={prSortBy}
                  onChange={(e) => setPrSortBy(e.target.value as 'balance' | 'total_earned')}
                  className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                >
                  <option value="balance">Saldo Atual Disponível</option>
                  <option value="total_earned">Total Acumulado (Histórico)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Quantidade no Pódio</label>
                <input
                  type="number"
                  min="1"
                  max="15"
                  value={prLimit}
                  onChange={(e) => setPrLimit(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
            </div>

            {/* Prévia ao vivo */}
            <div
              style={{
                backgroundColor: cardBgRgba(prTheme),
                borderColor: `rgba(${hexToRgbString(prTheme.primary_color)}, 0.65)`,
              }}
              className="rounded-2xl border p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{ color: prTheme.text_primary }}
                  className="font-serif text-sm font-black inline-flex items-center gap-1.5"
                >
                  <LycorisCrownIcon className="w-5 h-5" />
                  {prTitle || 'Rank de Pontos'}
                </span>
                <span style={{ color: prTheme.secondary_color }} className="text-[10px] font-bold">
                  AUTO-SYNC • TEMPO REAL
                </span>
              </div>
              {[
                { nick: 'Apoiador #1', pts: '1.250' },
                { nick: 'Apoiador #2', pts: '840' },
                { nick: 'Apoiador #3', pts: '510' },
              ].map((demo, i) => (
                <div
                  key={demo.nick}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-black/30 border border-white/5 text-xs"
                >
                  <span style={{ color: prTheme.text_primary }} className="font-semibold">
                    #{i + 1} {demo.nick}
                  </span>
                  <span style={{ color: prTheme.secondary_color }} className="font-mono font-bold">
                    {demo.pts}
                  </span>
                </div>
              ))}
            </div>

            <OverlayThemeEditor value={prTheme} onChange={setPrTheme} />

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 text-white text-xs font-bold shadow-lycoris-glow inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {editingPrId ? 'Salvar Alterações' : 'Criar Overlay de Rank de Pontos'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-3">
            {pointsRankWidgets.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
                Nenhum overlay de Rank de Pontos criado ainda. Crie o primeiro ao lado e cole no OBS
                (460×360) — ele sincroniza automaticamente sem precisar recarregar!
              </div>
            ) : (
              pointsRankWidgets.map((pr) => {
                const isEnabled = pr.is_enabled !== false && pr.theme_config?.is_enabled !== false;
                return (
                  <div
                    key={pr.id}
                    className={`rounded-2xl bg-zinc-950/90 border p-4 space-y-3 transition-opacity ${
                      isEnabled ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-serif text-sm font-bold text-white flex items-center gap-1.5">
                          <Coins className="w-4 h-4 text-gothic-gold" />
                          {pr.title}
                        </h4>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Top {pr.limit_items} •{' '}
                          {pr.sort_by === 'total_earned' ? 'Total acumulado' : 'Saldo atual'} •
                          OBS: 460×360
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          toggleOverlayEnabled('/api/overlays/points-rank', pr.id, !isEnabled, `Rank "${pr.title}"`)
                        }
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 ${
                          isEnabled
                            ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        {isEnabled ? 'Ativo' : 'Desativado'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() =>
                          copyLink(`pr-list-${pr.id}`, `${origin}/overlay/pontos/${pr.id}`, '460×360')
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-gothic-gold/50 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        {copiedKey === `pr-list-${pr.id}` ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Radio className="w-3 h-3" />
                        )}
                        Copiar Link OBS
                      </button>
                      <a
                        href={`/overlay/pontos/${pr.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPrId(pr.id);
                          setPrTitle(pr.title);
                          setPrSortBy(pr.sort_by);
                          setPrLimit(String(pr.limit_items));
                          setPrTheme(mergeOverlayTheme(pr.theme_config));
                        }}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePointsRank(pr.id)}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-ABA 6: OVERLAY DE RANK DE OFENSIVA ATIVA ================= */}
      {subTab === 'streak_rank' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveStreakRank}
            className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-zinc-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <LycorisFlameIcon className="w-5 h-5" />
                {editingSrId ? 'Editar Rank de Ofensiva' : 'Novo Overlay de Rank de Ofensiva'}
              </h3>
              {editingSrId && (
                <button
                  type="button"
                  onClick={resetStreakRankForm}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Título do Overlay</label>
                <input
                  required
                  value={srTitle}
                  onChange={(e) => setSrTitle(e.target.value)}
                  placeholder="Ex: Rank de Ofensiva"
                  className="w-full px-3 py-2 text-xs rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">Quantidade no Pódio</label>
                <input
                  type="number"
                  min="1"
                  max="15"
                  value={srLimit}
                  onChange={(e) => setSrLimit(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl bg-zinc-900 border border-zinc-800 text-white"
                />
              </div>
            </div>

            {/* Prévia ao vivo */}
            <div
              style={{
                backgroundColor: cardBgRgba(srTheme),
                borderColor: `rgba(${hexToRgbString(srTheme.primary_color)}, 0.65)`,
              }}
              className="rounded-2xl border p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  style={{ color: srTheme.text_primary }}
                  className="font-serif text-sm font-black inline-flex items-center gap-1.5"
                >
                  <LycorisFlameIcon className="w-5 h-5" />
                  {srTitle || 'Rank de Ofensiva'}
                </span>
                <span style={{ color: srTheme.secondary_color }} className="text-[10px] font-bold">
                  OFENSIVA ATIVA • TEMPO REAL
                </span>
              </div>
              {[
                { nick: 'Apoiador #1', days: '14 dias' },
                { nick: 'Apoiador #2', days: '7 dias' },
                { nick: 'Apoiador #3', days: '3 dias' },
              ].map((demo, i) => (
                <div
                  key={demo.nick}
                  className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-black/30 border border-white/5 text-xs"
                >
                  <span style={{ color: srTheme.text_primary }} className="font-semibold">
                    #{i + 1} {demo.nick}
                  </span>
                  <span
                    style={{ color: srTheme.secondary_color }}
                    className="font-mono font-bold inline-flex items-center gap-1"
                  >
                    <LycorisFlameIcon className="w-3.5 h-3.5" />
                    {demo.days}
                  </span>
                </div>
              ))}
            </div>

            <OverlayThemeEditor value={srTheme} onChange={setSrTheme} />

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-orange-600 to-lycoris-600 hover:brightness-110 text-white text-xs font-bold shadow-lycoris-glow inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {editingSrId ? 'Salvar Alterações' : 'Criar Overlay de Rank de Ofensiva'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-3">
            {streakRankWidgets.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
                Nenhum overlay de Rank de Ofensiva criado ainda. Crie o primeiro ao lado e cole no
                OBS (460×360) — ele exibe em tempo real todas as pessoas com check-in ativo!
              </div>
            ) : (
              streakRankWidgets.map((sr) => {
                const isEnabled = sr.is_enabled !== false && sr.theme_config?.is_enabled !== false;
                return (
                  <div
                    key={sr.id}
                    className={`rounded-2xl bg-zinc-950/90 border p-4 space-y-3 transition-opacity ${
                      isEnabled ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-serif text-sm font-bold text-white flex items-center gap-1.5">
                          <LycorisFlameIcon className="w-4 h-4" />
                          {sr.title}
                        </h4>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Top {sr.limit_items} ofensivas ativas • OBS: 460×360
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          toggleOverlayEnabled(
                            '/api/overlays/streak-rank',
                            sr.id,
                            !isEnabled,
                            `Rank de Ofensiva "${sr.title}"`
                          )
                        }
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 ${
                          isEnabled
                            ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        {isEnabled ? 'Ativo' : 'Desativado'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() =>
                          copyLink(
                            `sr-list-${sr.id}`,
                            `${origin}/overlay/ofensiva/${sr.id}`,
                            '460×360'
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-orange-950/60 border border-orange-500/50 text-orange-200 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        {copiedKey === `sr-list-${sr.id}` ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Radio className="w-3 h-3" />
                        )}
                        Copiar Link OBS
                      </button>
                      <a
                        href={`/overlay/ofensiva/${sr.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSrId(sr.id);
                          setSrTitle(sr.title);
                          setSrLimit(String(sr.limit_items));
                          setSrTheme(mergeOverlayTheme(sr.theme_config));
                        }}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-orange-400"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteStreakRank(sr.id)}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ==================== SUB-ABA: GRIMÓRIO (ALERTAS DE RELÍQUIAS & MALDIÇÕES) ==================== */}
      {subTab === 'grimoire_alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSaveGrimoire}
            className="lg:col-span-6 rounded-2xl bg-zinc-950/90 border border-lycoris-500/35 p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-gothic-gold" />
                {editingGrId ? 'Editar Overlay do Grimório' : 'Novo Overlay do Grimório'}
              </h3>
              {editingGrId && (
                <button
                  type="button"
                  onClick={resetGrimoireForm}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                  Título / Selo do Overlay
                </label>
                <input
                  type="text"
                  required
                  value={grTitle}
                  onChange={(e) => setGrTitle(e.target.value)}
                  placeholder="Ex: Crônicas do Grimório"
                  className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-zinc-400 font-bold mb-1">
                  Duração (seg)
                </label>
                <input
                  type="number"
                  min={3}
                  max={20}
                  value={grDuration}
                  onChange={(e) => setGrDuration(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs font-mono text-white"
                />
              </div>
            </div>

            <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-2 text-xs text-zinc-200">
              <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                Quais eventos disparam alerta na live?
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grShowCurses}
                    onChange={(e) => setGrShowCurses(e.target.checked)}
                    className="w-4 h-4 accent-lycoris-600"
                  />
                  🩸 Maldições lançadas &amp; executadas
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grShowDefenses}
                    onChange={(e) => setGrShowDefenses(e.target.checked)}
                    className="w-4 h-4 accent-sky-500"
                  />
                  🪞 Espelhos, Barreiras &amp; Pétala Congelada
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grShowBuffs}
                    onChange={(e) => setGrShowBuffs(e.target.checked)}
                    className="w-4 h-4 accent-amber-500"
                  />
                  ✨ Elixires, Flor do Eclipse &amp; Drops
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={grEnableSound}
                    onChange={(e) => setGrEnableSound(e.target.checked)}
                    className="w-4 h-4 accent-emerald-500"
                  />
                  🔊 Som gótico ao disparar alerta
                </label>
              </div>
            </div>

            <OverlayThemeEditor value={grTheme} onChange={setGrTheme} />

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-lycoris-600 to-rose-700 hover:brightness-110 text-white text-xs font-bold shadow-lycoris-glow inline-flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {editingGrId ? 'Salvar Alterações' : 'Criar Overlay de Alertas do Grimório'}
            </button>
          </form>

          <div className="lg:col-span-6 space-y-3">
            {grimoireWidgets.length === 0 ? (
              <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800 p-8 text-center text-xs text-zinc-400">
                Nenhum overlay do Grimório criado ainda. Crie o primeiro ao lado e cole no OBS
                (740×260) para mostrar ao vivo quando alguém lançar ou revidar uma maldição!
              </div>
            ) : (
              grimoireWidgets.map((gw) => {
                const isEnabled = gw.is_enabled !== false && gw.theme_config?.is_enabled !== false;
                return (
                  <div
                    key={gw.id}
                    className={`rounded-2xl bg-zinc-950/90 border p-4 space-y-3 transition-opacity ${
                      isEnabled ? 'border-zinc-800' : 'border-zinc-800/60 opacity-65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-serif text-sm font-bold text-white flex items-center gap-1.5">
                          <BookOpen className="w-4 h-4 text-gothic-gold" />
                          {gw.title}
                        </h4>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Duração: {gw.duration_seconds}s • OBS recomendado: 740×260
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          toggleOverlayEnabled(
                            '/api/overlays/grimoire',
                            gw.id,
                            !isEnabled,
                            `Overlay Grimório "${gw.title}"`
                          )
                        }
                        className={`px-2.5 py-1 rounded-full border text-[11px] font-bold inline-flex items-center gap-1 ${
                          isEnabled
                            ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        {isEnabled ? 'Ativo' : 'Desativado'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() =>
                          copyLink(
                            `gr-list-${gw.id}`,
                            `${origin}/overlay/grimorio/${gw.id}`,
                            '740×260'
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-lycoris-950/70 border border-lycoris-500/55 text-lycoris-200 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        {copiedKey === `gr-list-${gw.id}` ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Radio className="w-3 h-3" />
                        )}
                        Copiar Link OBS
                      </button>
                      <button
                        type="button"
                        onClick={triggerGrimoireTest}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-950/65 hover:bg-amber-900/65 border border-gothic-gold/55 text-gothic-gold text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Zap className="w-3 h-3" />
                        Testar Alerta no OBS
                      </button>
                      <a
                        href={`/overlay/grimorio/${gw.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGrId(gw.id);
                          setGrTitle(gw.title);
                          setGrDuration(String(gw.duration_seconds || 7));
                          setGrEnableSound(gw.enable_sound !== false);
                          setGrShowCurses(gw.show_curses !== false);
                          setGrShowDefenses(gw.show_defenses !== false);
                          setGrShowBuffs(gw.show_buffs !== false);
                          setGrTheme(mergeOverlayTheme(gw.theme_config));
                        }}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-gothic-gold"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteGrimoireWidget(gw.id)}
                        className="p-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Modal Portal: Simular PIX (Nome + Valor em R$) */}
      {simModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setSimModal(null)}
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
                    Simular PIX — {simModal.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSimModal(null)}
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
                    {['3', '5', '15', '50', '100'].map((preset) => (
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
                </div>

                {simModal.type === 'alert' && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                      Mensagem do alerta (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={simMessage}
                      onChange={(e) => setSimMessage(e.target.value)}
                      placeholder="Mensagem que será exibida/lida no TTS..."
                      className="w-full px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSimModal(null)}
                    className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-300"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={simSubmitting}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    {simSubmitting ? 'Enviando...' : 'Disparar Simulação'}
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
