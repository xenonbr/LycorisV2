"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Gift,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Swords,
} from 'lucide-react';
import { SupporterPointsRecord } from '@/lib/types';
import {
  GRIMOIRE_RELIC_CATALOG,
  GrimoireConfig,
  GrimoireCurseRecord,
  GrimoireEventRecord,
  GrimoireRelicKey,
  normalizeGrimoireConfig,
} from '@/lib/grimoire';
import { api } from './adminApi';

interface GrimoireAdminPanelProps {
  currencyName: string;
  supporters: SupporterPointsRecord[];
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export default function GrimoireAdminPanel({
  currencyName,
  supporters,
  onNotify,
}: GrimoireAdminPanelProps) {
  const onNotifyRef = useRef(onNotify);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<GrimoireConfig>(() =>
    normalizeGrimoireConfig('master', null)
  );
  const [pendingCurses, setPendingCurses] = useState<GrimoireCurseRecord[]>([]);
  const [recentEvents, setRecentEvents] = useState<GrimoireEventRecord[]>([]);

  // Presentear relíquia
  const [giftSupporterId, setGiftSupporterId] = useState('');
  const [giftRelicKey, setGiftRelicKey] = useState<GrimoireRelicKey>('frozen_petal');
  const [giftQty, setGiftQty] = useState('1');
  const [gifting, setGifting] = useState(false);

  const loadGrimoire = useCallback(async (isInitial = false) => {
    if (isInitial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    try {
      const res = await api('/api/points/grimoire');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Erro ao carregar Grimório.');
      }
      if (data?.config) {
        setConfig(normalizeGrimoireConfig(data.config.owner_id, data.config));
      }
      setPendingCurses(Array.isArray(data?.pendingCurses) ? data.pendingCurses : []);
      setRecentEvents(Array.isArray(data?.recentEvents) ? data.recentEvents : []);
    } catch (e) {
      onNotifyRef.current('error', e instanceof Error ? e.message : 'Erro ao carregar Grimório.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadGrimoire(true);
  }, [loadGrimoire]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api('/api/points/grimoire', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_enabled: config.is_enabled,
          defense_window_hours: config.defense_window_hours,
          daily_attack_limit: config.daily_attack_limit,
          target_cooldown_hours: config.target_cooldown_hours,
          checkin_drop_enabled: config.checkin_drop_enabled,
          checkin_drop_mode: config.checkin_drop_mode,
          checkin_drop_every_days: config.checkin_drop_every_days,
          relics_settings: config.relics_settings,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Erro ao salvar Grimório.');
      }
      if (data?.config) {
        setConfig(normalizeGrimoireConfig(data.config.owner_id, data.config));
      }
      onNotify('success', 'Configurações do Grimório da Lycoris salvas!');
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erro ao salvar Grimório.');
    } finally {
      setSaving(false);
    }
  };

  const handleGift = async () => {
    if (!giftSupporterId) {
      onNotify('error', 'Selecione um apoiador para enviar a relíquia.');
      return;
    }
    setGifting(true);
    try {
      const res = await api('/api/points/grimoire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'grant_relic',
          supporter_id: giftSupporterId,
          relic_key: giftRelicKey,
          quantity: Math.max(1, Math.min(20, Number(giftQty) || 1)),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || 'Erro ao entregar relíquia.');
      }
      onNotify('success', 'Relíquia entregue na mochila do apoiador!');
      loadGrimoire();
    } catch (e) {
      onNotify('error', e instanceof Error ? e.message : 'Erro ao entregar relíquia.');
    } finally {
      setGifting(false);
    }
  };

  const updateRelic = (
    key: GrimoireRelicKey,
    patch: Partial<{ enabled: boolean; cost: number; power: number; droppable: boolean }>
  ) => {
    setConfig((prev) => ({
      ...prev,
      relics_settings: {
        ...prev.relics_settings,
        [key]: {
          ...prev.relics_settings[key],
          ...patch,
        },
      },
    }));
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-zinc-950/80 border border-lycoris-500/30 p-8 text-center text-xs text-zinc-400">
        Carregando Grimório da Lycoris...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho + Switch Geral */}
      <div className="rounded-2xl bg-gradient-to-br from-lycoris-950/55 via-zinc-950/90 to-zinc-950/90 border border-lycoris-500/40 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-lycoris-950 border border-lycoris-500/50 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-gothic-gold" />
            </div>
            <div>
              <h3 className="font-serif text-base font-bold text-white flex items-center gap-2">
                Grimório da Lycoris — Relíquias & Maldições
              </h3>
              <p className="text-xs text-zinc-400">
                Power-ups temáticos com maldições pairando, revide imediato com Espelho, defesas e
                drops automáticos na ofensiva.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadGrimoire(false)}
              className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 disabled:opacity-50 text-zinc-300 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-lycoris-600 hover:bg-lycoris-500 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Salvando...' : 'Salvar Grimório'}
            </button>
          </div>
        </div>

        {/* Toggle principal + Regras Globais */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
          <label className="rounded-xl bg-black/50 border border-zinc-800 p-3 flex items-center justify-between gap-2 cursor-pointer">
            <div>
              <span className="block text-xs font-bold text-white">Grimório Ativo na Loja</span>
              <span className="block text-[11px] text-zinc-400">
                Exibe relíquias, maldições e Crônicas
              </span>
            </div>
            <input
              type="checkbox"
              checked={config.is_enabled}
              onChange={(e) => setConfig((p) => ({ ...p, is_enabled: e.target.checked }))}
              className="w-5 h-5 accent-lycoris-600 rounded"
            />
          </label>

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="block text-[11px] font-bold text-zinc-300">
              ⏳ Janela Pairando (horas p/ revide)
            </label>
            <input
              type="number"
              min={1}
              max={48}
              value={config.defense_window_hours}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  defense_window_hours: Math.min(48, Math.max(1, Number(e.target.value) || 12)),
                }))
              }
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white"
            />
          </div>

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="block text-[11px] font-bold text-zinc-300">
              ⚔️ Máx. ataques/dia por pessoa
            </label>
            <input
              type="number"
              min={1}
              max={50}
              value={config.daily_attack_limit}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  daily_attack_limit: Math.min(50, Math.max(1, Number(e.target.value) || 3)),
                }))
              }
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white"
            />
          </div>

          <div className="rounded-xl bg-black/50 border border-zinc-800 p-3 space-y-1">
            <label className="block text-[11px] font-bold text-zinc-300">
              🛡️ Descanso da vítima (horas)
            </label>
            <input
              type="number"
              min={0}
              max={72}
              value={config.target_cooldown_hours}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  target_cooldown_hours: Math.min(72, Math.max(0, Number(e.target.value) || 0)),
                }))
              }
              className="w-full px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm font-mono text-white"
            />
          </div>
        </div>

        {/* Regras de Drop Automático no Check-in */}
        <div className="rounded-xl bg-black/45 border border-gothic-gold/30 p-3.5 flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-gothic-gold">
            <input
              type="checkbox"
              checked={config.checkin_drop_enabled}
              onChange={(e) =>
                setConfig((p) => ({ ...p, checkin_drop_enabled: e.target.checked }))
              }
              className="w-4 h-4 accent-amber-500"
            />
            <Gift className="w-4 h-4" />
            Dar Relíquia Grátis na Ofensiva do Check-in
          </label>

          {config.checkin_drop_enabled && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={config.checkin_drop_mode}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    checkin_drop_mode:
                      e.target.value === 'every_n_days' ? 'every_n_days' : 'streak_bonus',
                  }))
                }
                className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs text-white"
              >
                <option value="streak_bonus">Ao completar o ciclo de bônus (ex: 7 dias)</option>
                <option value="every_n_days">A cada X dias de ofensiva</option>
              </select>

              {config.checkin_drop_mode === 'every_n_days' && (
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-zinc-400">A cada</span>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={config.checkin_drop_every_days}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        checkin_drop_every_days: Math.min(
                          30,
                          Math.max(1, Number(e.target.value) || 3)
                        ),
                      }))
                    }
                    className="w-16 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-mono text-white text-center"
                  />
                  <span className="text-zinc-400">dias</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Catálogo Configurável das 9 Relíquias & Maldições */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {GRIMOIRE_RELIC_CATALOG.map((item) => {
          const rule = config.relics_settings[item.key];
          const catBadge =
            item.category === 'curse'
              ? { label: 'Maldição', cls: 'bg-rose-950/80 border-rose-500/45 text-rose-200', Icon: Swords }
              : item.category === 'defense'
              ? { label: 'Defesa', cls: 'bg-sky-950/80 border-sky-500/45 text-sky-200', Icon: Shield }
              : { label: 'Buff', cls: 'bg-amber-950/80 border-gothic-gold/50 text-gothic-gold', Icon: Sparkles };
          const CatIcon = catBadge.Icon;

          return (
            <div
              key={item.key}
              className={`rounded-2xl border p-4 space-y-3 transition-all ${
                rule.enabled
                  ? 'bg-zinc-950/90 border-zinc-800'
                  : 'bg-zinc-950/40 border-zinc-900 opacity-60'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-black/70 border border-zinc-800 flex items-center justify-center text-xl shrink-0">
                    {item.emoji}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{item.name}</p>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 mt-0.5 rounded-full border text-[10px] font-bold ${catBadge.cls}`}
                    >
                      <CatIcon className="w-2.5 h-2.5" />
                      {catBadge.label}
                    </span>
                  </div>
                </div>

                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-300 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => updateRelic(item.key, { enabled: e.target.checked })}
                    className="w-4 h-4 accent-lycoris-600"
                  />
                  Ativa
                </label>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">{item.description}</p>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-1">
                    Preço ({currencyName})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={rule.cost}
                    onChange={(e) =>
                      updateRelic(item.key, {
                        cost: Math.max(0, Math.min(100000, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 text-xs font-mono text-gothic-gold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-zinc-500 font-bold mb-1">
                    Força ({item.powerUnit})
                  </label>
                  <input
                    type="number"
                    min={item.powerMin}
                    max={item.powerMax}
                    disabled={item.powerMin === item.powerMax}
                    value={rule.power}
                    onChange={(e) =>
                      updateRelic(item.key, {
                        power: Math.min(
                          item.powerMax,
                          Math.max(item.powerMin, Number(e.target.value) || item.defaultPower)
                        ),
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-zinc-700 disabled:opacity-50 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rule.droppable}
                  onChange={(e) => updateRelic(item.key, { droppable: e.target.checked })}
                  className="w-3.5 h-3.5 accent-amber-500"
                />
                Pode cair como recompensa grátis do Check-in
              </label>
            </div>
          );
        })}
      </div>

      {/* Presentear Relíquia + Atividade Recente */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-3">
          <h4 className="font-serif text-sm font-bold text-white flex items-center gap-2">
            <Gift className="w-4 h-4 text-gothic-gold" />
            Presentear Relíquia para um Apoiador
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={giftSupporterId}
              onChange={(e) => setGiftSupporterId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
            >
              <option value="">Selecione o apoiador...</option>
              {supporters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.display_nick} ({s.balance} {currencyName})
                </option>
              ))}
            </select>
            <select
              value={giftRelicKey}
              onChange={(e) => setGiftRelicKey(e.target.value as GrimoireRelicKey)}
              className="px-3 py-2 rounded-xl bg-black border border-zinc-700 text-xs text-white"
            >
              {GRIMOIRE_RELIC_CATALOG.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.emoji} {r.name}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={20}
                value={giftQty}
                onChange={(e) => setGiftQty(e.target.value)}
                className="w-16 px-2 py-2 rounded-xl bg-black border border-zinc-700 text-xs font-mono text-white text-center"
              />
              <button
                type="button"
                disabled={gifting}
                onClick={handleGift}
                className="flex-1 px-3 py-2 rounded-xl bg-gothic-gold hover:brightness-110 text-black text-xs font-extrabold disabled:opacity-50"
              >
                {gifting ? '...' : 'Enviar'}
              </button>
            </div>
          </div>

          {pendingCurses.length > 0 && (
            <div className="pt-2 border-t border-zinc-800/80 space-y-2">
              <p className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Maldições pairando agora ({pendingCurses.length})
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {pendingCurses.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl bg-rose-950/35 border border-rose-500/30 px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                  >
                    <span className="text-zinc-200 truncate">
                      <strong>{c.attacker_nick}</strong> → <strong>{c.target_nick}</strong> (
                      {c.relic_key})
                    </span>
                    <span className="text-rose-300 font-mono shrink-0">
                      cai {new Date(c.expires_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Crônicas Recentes */}
        <div className="rounded-2xl bg-zinc-950/85 border border-zinc-800 p-4 space-y-2.5">
          <h4 className="font-serif text-sm font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-lycoris-400" />
            Crônicas Recentes do Jardim
          </h4>
          {recentEvents.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4 text-center">
              Nenhum feitiço ou relíquia usada ainda nesta loja.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {recentEvents.slice(0, 15).map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl bg-black/50 border border-zinc-800/90 px-3 py-2 text-[11px]"
                >
                  <p className="font-bold text-white">{ev.headline}</p>
                  {ev.detail && <p className="text-zinc-400">{ev.detail}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
