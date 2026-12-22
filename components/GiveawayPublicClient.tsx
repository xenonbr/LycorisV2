"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Gift,
  Users,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Lock,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Giveaway } from '@/lib/types';
import {
  computeDeviceFingerprint,
  getOrCreatePersistentClientToken,
} from '@/lib/deviceFingerprint';

interface MyEntryData {
  id: string;
  participant_nick: string;
  status: string;
  created_at: string;
}

function hexToRgb(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '225, 29, 72';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return '225, 29, 72';
  return `${r}, ${g}, ${b}`;
}

export default function GiveawayPublicClient({ giveawayId }: { giveawayId: string }) {
  const [giveaway, setGiveaway] = useState<Giveaway | null>(null);
  const [myEntry, setMyEntry] = useState<MyEntryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [nick, setNick] = useState('');
  const [keyword, setKeyword] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const mountedAtRef = useRef<number>(Date.now());
  const deviceFpRef = useRef<string>('');
  const clientTokenRef = useRef<string>('');

  useEffect(() => {
    mountedAtRef.current = Date.now();
    Promise.all([computeDeviceFingerprint(), getOrCreatePersistentClientToken()])
      .then(([fp, ct]) => {
        deviceFpRef.current = fp;
        clientTokenRef.current = ct;
      })
      .catch(() => {});
  }, []);

  const fetchGiveaway = useCallback(async () => {
    try {
      const res = await fetch(`/api/giveaways?id=${encodeURIComponent(giveawayId)}`, {
        cache: 'no-store',
      });
      if (res.status === 404) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const data = await res.json();
      if (data?.giveaway) {
        setGiveaway(data.giveaway);
        setNotFound(false);
      }
      if (data?.myEntry) {
        setMyEntry(data.myEntry);
      }
    } catch {
      // ignora erro temporário
    } finally {
      setLoading(false);
    }
  }, [giveawayId]);

  useEffect(() => {
    fetchGiveaway();

    const interval = window.setInterval(() => {
      if (!document.hidden) fetchGiveaway();
    }, 15000);
    const onVisible = () => {
      if (!document.hidden) fetchGiveaway();
    };
    document.addEventListener('visibilitychange', onVisible);
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (supabase) {
      try {
        channel = supabase
          .channel(`giveaway-events-${giveawayId}`)
          .on('broadcast', { event: 'giveaway-updated' }, () => fetchGiveaway())
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'giveaways',
              filter: `id=eq.${giveawayId}`,
            },
            () => fetchGiveaway()
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'giveaway_entries',
              filter: `giveaway_id=eq.${giveawayId}`,
            },
            () => fetchGiveaway()
          )
          .subscribe();
      } catch {
        // Fallback automático via polling HTTP de 5s caso WebSocket esteja bloqueado no dispositivo
        channel = null;
      }
    }

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      if (supabase && channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignora erro ao encerrar canal
        }
      }
    };
  }, [giveawayId, fetchGiveaway]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanNick = nick.trim();
    if (cleanNick.length < 2) {
      setErrorMsg('Informe seu nick do Discord (mínimo 2 caracteres).');
      return;
    }

    if (giveaway?.requires_keyword && keyword.trim().length === 0) {
      setErrorMsg('Digite a palavra-chave falada na live para confirmar sua participação.');
      return;
    }

    setSubmitting(true);
    try {
      const [fp, ct] = await Promise.all([
        deviceFpRef.current ? Promise.resolve(deviceFpRef.current) : computeDeviceFingerprint(),
        clientTokenRef.current
          ? Promise.resolve(clientTokenRef.current)
          : getOrCreatePersistentClientToken(),
      ]);
      deviceFpRef.current = fp;
      clientTokenRef.current = ct;

      const res = await fetch('/api/giveaways/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          giveaway_id: giveawayId,
          participant_nick: cleanNick,
          keyword: keyword.trim(),
          device_fingerprint: fp,
          client_token: ct,
          elapsed_ms: Date.now() - mountedAtRef.current,
          website: honeypot,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.entry) {
        setMyEntry(data.entry);
        setSuccessMsg(`Participação confirmada! Boa sorte, ${data.entry.participant_nick}!`);
        setNick('');
        setKeyword('');
        await fetchGiveaway();
      } else {
        if (data?.entry) setMyEntry(data.entry);
        setErrorMsg(data?.error || 'Não foi possível concluir sua inscrição.');
      }
    } catch {
      setErrorMsg('Erro de conexão. Tente novamente em instantes.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="w-full max-w-xl mx-auto px-4 py-12">
        <div className="rounded-3xl bg-zinc-950/80 border border-zinc-800/80 p-8 text-center animate-pulse space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-zinc-900 mx-auto" />
          <div className="h-6 bg-zinc-900 rounded-lg w-2/3 mx-auto" />
          <div className="h-4 bg-zinc-900 rounded-lg w-1/2 mx-auto" />
        </div>
      </div>
    );
  }

  if (notFound || !giveaway) {
    return (
      <div className="w-full max-w-xl mx-auto px-4 py-12">
        <div className="rounded-3xl bg-zinc-950/85 backdrop-blur-xl border border-lycoris-900/60 p-8 text-center space-y-3 shadow-lycoris-glow">
          <Gift className="w-10 h-10 text-lycoris-500 mx-auto" />
          <h1 className="font-serif text-2xl font-bold text-white">Sorteio não encontrado</h1>
          <p className="text-sm text-zinc-400">
            Este sorteio pode estar em rascunho ou já foi removido pela organização.
          </p>
        </div>
      </div>
    );
  }

  const accent = giveaway.accent_color || '#E11D48';
  const accentRgb = hexToRgb(accent);
  const isOpen = giveaway.status === 'open';
  const participantCount = giveaway.eligible_count ?? giveaway.entries_count ?? 0;

  return (
    <div className="w-full max-w-xl mx-auto px-4">
      <div
        style={{
          borderColor: `rgba(${accentRgb}, 0.45)`,
          boxShadow: `0 0 42px -12px rgba(${accentRgb}, 0.42)`,
        }}
        className="relative overflow-hidden rounded-3xl bg-zinc-950/88 backdrop-blur-2xl border p-6 sm:p-8 space-y-6"
      >
        {/* Brilho ambiente */}
        <div
          aria-hidden="true"
          style={{
            background: `radial-gradient(ellipse at top, rgba(${accentRgb}, 0.22), transparent 65%)`,
          }}
          className="pointer-events-none absolute inset-x-0 top-0 h-40"
        />

        {/* Cabeçalho do Sorteio */}
        <div className="relative z-10 space-y-4 text-center">
          <div className="flex flex-wrap items-center justify-center gap-2">
            {isOpen ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/85 border border-emerald-500/50 text-emerald-300 text-xs font-bold uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Inscrições Abertas
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-300 text-xs font-bold uppercase tracking-wider">
                <Lock className="w-3 h-3 text-gothic-gold" />
                {giveaway.status === 'finished' ? 'Sorteio Finalizado' : 'Inscrições Encerradas'}
              </span>
            )}

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-zinc-200 text-xs font-semibold">
              <Users className="w-3.5 h-3.5 text-gothic-gold" />
              {participantCount} {participantCount === 1 ? 'participante' : 'participantes'}
            </span>
          </div>

          <div
            style={{
              backgroundColor: `rgba(${accentRgb}, 0.14)`,
              borderColor: `rgba(${accentRgb}, 0.45)`,
            }}
            className="w-14 h-14 rounded-2xl border mx-auto flex items-center justify-center shadow-lg"
          >
            <Gift className="w-7 h-7" style={{ color: accent }} />
          </div>

          <div className="space-y-2">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-white tracking-tight">
              {giveaway.title}
            </h1>
            {giveaway.prize_description && (
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-950/35 border border-gothic-gold/40 text-amber-200 text-sm">
                <Trophy className="w-4 h-4 text-gothic-gold shrink-0" />
                <span>{giveaway.prize_description}</span>
              </div>
            )}
          </div>
        </div>

        {/* Estado: Já inscrito */}
        {myEntry ? (
          <div className="relative z-10 rounded-2xl bg-emerald-950/40 border border-emerald-500/45 p-5 text-center space-y-2.5">
            <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
            <h2 className="font-serif text-lg font-bold text-white">
              Você já está na roleta!
            </h2>
            <p className="text-sm text-emerald-200">
              Nick registrado:{' '}
              <strong className="text-white font-semibold">{myEntry.participant_nick}</strong>
            </p>
            <p className="text-xs text-zinc-400">
              Acompanhe a transmissão ao vivo — boa sorte no sorteio!
            </p>
          </div>
        ) : isOpen ? (
          <form onSubmit={handleSubmit} className="relative z-10 space-y-4">
            {/* Honeypot invisível contra bots */}
            <div aria-hidden="true" className="sr-only">
              <label htmlFor="lycoris-hp-website">Website</label>
              <input
                id="lycoris-hp-website"
                name="website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-300 mb-1.5">
                Seu nick do Discord *
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  required
                  type="text"
                  maxLength={60}
                  placeholder="Ex: seu_nick ou @usuario"
                  value={nick}
                  onChange={(e) => setNick(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 text-sm rounded-xl bg-zinc-900/90 border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:border-lycoris-500"
                />
              </div>
            </div>

            {giveaway.requires_keyword && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-gothic-gold mb-1.5 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Palavra-chave da Live *
                </label>
                <input
                  required
                  type="text"
                  maxLength={80}
                  placeholder="Digite a palavra secreta dita na live..."
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  className="w-full px-4 py-3 text-sm rounded-xl bg-zinc-900/90 border border-gothic-gold/40 text-white placeholder-zinc-500 focus:outline-none focus:border-gothic-gold"
                />
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-700/70 text-xs text-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-600/70 text-xs text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              style={{
                backgroundColor: accent,
                boxShadow: `0 0 24px -4px rgba(${accentRgb}, 0.65)`,
              }}
              className="w-full py-3.5 rounded-xl text-white font-bold text-sm hover:brightness-110 disabled:opacity-50 transition-all inline-flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {submitting ? 'Confirmando inscrição...' : 'Participar do Sorteio'}
            </button>
          </form>
        ) : (
          <div className="relative z-10 rounded-2xl bg-zinc-900/75 border border-zinc-800 p-5 text-center space-y-2">
            <Lock className="w-7 h-7 text-gothic-gold mx-auto" />
            <p className="font-serif text-base font-bold text-white">
              {giveaway.winner_nick
                ? `Vencedor sorteado: ${giveaway.winner_nick}`
                : 'Inscrições encerradas'}
            </p>
            <p className="text-xs text-zinc-400">
              Novas participações não estão mais sendo aceitas para este sorteio.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
