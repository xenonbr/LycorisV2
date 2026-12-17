import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { DEFAULT_BLOCKED_WORDS } from '@/lib/moderation';
import { pickWeightedSliceIndex } from '@/lib/wheelMath';
import { DEFAULT_OVERLAY_THEME, WheelSlice } from '@/lib/types';

async function loadCustomBlockedWords(): Promise<string[]> {
  if (!isSupabaseConfigured || !supabaseAdmin) return [];
  try {
    const { data, error } = await supabaseAdmin.storage
      .from('lycoris-media')
      .download('settings/blocked-words.json');
    if (!error && data) {
      const parsed = JSON.parse(await data.text());
      if (Array.isArray(parsed)) return parsed.map((w) => String(w || '').trim()).filter(Boolean);
    }
  } catch {
    // ignora se o arquivo ainda não existir
  }
  return [];
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Censura palavras bloqueadas da aba Moderação (tanto para exibição na tela quanto para leitura TTS)
export async function censorTextWithModeration(text: string): Promise<string> {
  const input = String(text || '').trim();
  if (!input) return '';
  const extra = await loadCustomBlockedWords();
  const blockedList = Array.from(
    new Set(
      [...DEFAULT_BLOCKED_WORDS, ...extra]
        .map((w) => w.trim().toLowerCase())
        .filter((w) => w.length >= 2)
    )
  );

  let output = input;
  for (const word of blockedList) {
    const pattern =
      word.length <= 3
        ? new RegExp(`\\b${escapeRegExp(word)}\\b`, 'gi')
        : new RegExp(escapeRegExp(word), 'gi');
    output = output.replace(pattern, (match) => '*'.repeat(match.length));
  }
  return output;
}

// Calcula segundos restantes reais considerando o timestamp do servidor quando status = 'running'
export function computeLiveTimerRemaining(
  remainingSeconds: number,
  status: string,
  lastUpdatedAt: string,
  nowMs = Date.now()
): number {
  const base = Math.max(0, Math.floor(Number(remainingSeconds) || 0));
  if (status !== 'running') return base;
  const updatedMs = Date.parse(lastUpdatedAt);
  if (Number.isNaN(updatedMs)) return base;
  const elapsedSec = Math.max(0, Math.floor((nowMs - updatedMs) / 1000));
  return Math.max(0, base - elapsedSec);
}

// Despacha um PIX (real via LivePix ou simulado) para Metas, Timers Pixathon e Alertas + TTS
export async function dispatchLivePixToOverlays(params: {
  ownerId: string;
  senderNick: string;
  amountBrl: number;
  message?: string;
  isTest?: boolean;
  targetGoalId?: string;
  targetTimerId?: string;
  targetRuleId?: string;
  skipGoal?: boolean;
  skipTimer?: boolean;
  skipAlert?: boolean;
}) {
  if (!isSupabaseConfigured || !supabaseAdmin) return;

  const ownerId = params.ownerId || 'master';
  const amount = Math.max(0, Math.round(Number(params.amountBrl || 0) * 100) / 100);
  const senderNick = (params.senderNick || 'Apoio LivePix').trim().slice(0, 80);
  const safeMessage = await censorTextWithModeration(params.message || '');
  const nowIso = new Date().toISOString();

  // 1. Barras de Meta PIX (pix_goals)
  if (!params.skipGoal && amount > 0) {
    let goalQuery = supabaseAdmin
      .from('pix_goals')
      .select('*')
      .eq('owner_id', ownerId)
      .eq('status', 'active');

    if (params.targetGoalId) {
      goalQuery = goalQuery.eq('id', params.targetGoalId);
    } else {
      goalQuery = goalQuery.eq('auto_sync_livepix', true);
    }

    const { data: goals } = await goalQuery;
    for (const g of goals || []) {
      const startedMs = Date.parse(g.started_at || g.created_at);
      if (!params.targetGoalId && !Number.isNaN(startedMs) && Date.now() < startedMs) {
        continue;
      }
      const nextCurrent = Math.round((Number(g.current_amount || 0) + amount) * 100) / 100;
      const target = Number(g.target_amount || 100);
      await supabaseAdmin
        .from('pix_goals')
        .update({
          current_amount: nextCurrent,
          ...(nextCurrent + Number(g.manual_offset || 0) >= target ? {} : {}),
        })
        .eq('id', g.id);
    }
  }

  // 2. Timer Pixathon (pixathon_timers)
  if (!params.skipTimer && amount > 0) {
    let timerQuery = supabaseAdmin
      .from('pixathon_timers')
      .select('*')
      .eq('owner_id', ownerId)
      .in('status', ['idle', 'running', 'paused']);

    if (params.targetTimerId) {
      timerQuery = timerQuery.eq('id', params.targetTimerId);
    }

    const { data: timers } = await timerQuery;
    for (const t of timers || []) {
      const minPix = Number(t.min_pix_amount ?? 0);
      if (!params.targetTimerId && amount < minPix) continue;

      const rate = Number(t.seconds_per_brl ?? 30);
      const added = Math.max(1, Math.floor(amount * rate));
      const currentRemaining = computeLiveTimerRemaining(
        t.remaining_seconds,
        t.status,
        t.last_updated_at
      );
      let nextRemaining = currentRemaining + added;
      if (t.max_cap_seconds && Number(t.max_cap_seconds) > 0) {
        nextRemaining = Math.min(Number(t.max_cap_seconds), nextRemaining);
      }

      await supabaseAdmin
        .from('pixathon_timers')
        .update({
          remaining_seconds: nextRemaining,
          last_added_seconds: added,
          last_donor_name: senderNick,
          last_event_id: crypto.randomUUID(),
          last_updated_at: nowIso,
        })
        .eq('id', t.id);
    }
  }

  // 3. Alertas por Faixa + TTS (pix_alert_rules -> pix_alert_events)
  if (!params.skipAlert && amount > 0) {
    let rulesQuery = supabaseAdmin
      .from('pix_alert_rules')
      .select('*')
      .eq('owner_id', ownerId)
      .eq('is_active', true)
      .order('min_amount', { ascending: false });

    if (params.targetRuleId) {
      rulesQuery = supabaseAdmin
        .from('pix_alert_rules')
        .select('*')
        .eq('id', params.targetRuleId)
        .eq('owner_id', ownerId);
    }

    const { data: rules } = await rulesQuery;
    const matched = params.targetRuleId
      ? (rules || [])[0] || null
      : (rules || []).find((r) => {
          const min = Number(r.min_amount ?? 0);
          const max = r.max_amount != null ? Number(r.max_amount) : null;
          return amount >= min && (max === null || amount <= max);
        }) || null;

    if (matched) {
      const shouldSpeak =
        Boolean(matched.enable_tts) && amount >= Number(matched.tts_min_amount ?? 0);

      await supabaseAdmin.from('pix_alert_events').insert({
        owner_id: ownerId,
        rule_id: matched.id,
        sender_nick: senderNick,
        amount_brl: amount,
        message: safeMessage,
        sound_url: matched.sound_url || null,
        media_url: matched.media_url || null,
        duration_seconds: Math.min(20, Math.max(2, Number(matched.duration_seconds || 6))),
        enable_tts: shouldSpeak,
        tts_voice: matched.tts_voice || null,
        tts_rate: Number(matched.tts_rate || 1),
        theme_config: matched.theme_config || DEFAULT_OVERLAY_THEME,
        is_test: Boolean(params.isTest),
      });

      // Se a regra tiver uma Wheel of Fortune vinculada do MESMO dono, dispara um giro automaticamente
      if (matched.trigger_wheel_id && !params.isTest) {
        const { data: wheel } = await supabaseAdmin
          .from('wheel_configs')
          .select('id, slices, created_by_id')
          .eq('id', matched.trigger_wheel_id)
          .maybeSingle();

        const wheelOwner = String(wheel?.created_by_id || 'master');
        const slices: WheelSlice[] = Array.isArray(wheel?.slices) ? wheel.slices : [];
        if (wheel && wheelOwner === ownerId && slices.length >= 2) {
          const idx = pickWeightedSliceIndex(slices);
          const chosen = slices[idx];
          await supabaseAdmin.from('wheel_spins').insert({
            wheel_id: wheel.id,
            slice_index: idx,
            slice_label: chosen.label,
            slice_color: chosen.bg_color || '#E11D48',
            trigger_source: 'livepix',
            donor_name: senderNick,
            amount_brl: amount,
            status: 'queued',
          });
        }
      }
    } else if (params.isTest) {
      // Mesmo sem regra cadastrada ainda, permite testar o overlay de alertas
      await supabaseAdmin.from('pix_alert_events').insert({
        owner_id: ownerId,
        sender_nick: senderNick,
        amount_brl: amount,
        message: safeMessage,
        duration_seconds: 6,
        enable_tts: true,
        tts_rate: 1,
        theme_config: DEFAULT_OVERLAY_THEME,
        is_test: true,
      });
    }
  }
}
