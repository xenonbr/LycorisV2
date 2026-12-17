import { NextResponse } from 'next/server';
import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';
import { resolveAdminSession, forbiddenMaster } from '@/lib/auth';
import { broadcastGiveawayUpdate } from '@/lib/giveawayBroadcast';

export const dynamic = 'force-dynamic';

// Seleção aleatória criptograficamente justa sem viés de módulo usando crypto.getRandomValues
function secureRandomIndex(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - ((maxUint32 + 1) % maxExclusive);
  const buf = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(buf);
    val = buf[0];
  } while (val > limit);
  return val % maxExclusive;
}

export async function POST(request: Request) {
  const session = await resolveAdminSession(request);
  if (!session || (!session.isMaster && !session.modules.giveaways)) {
    return forbiddenMaster();
  }
  if (!isSupabaseConfigured || !supabaseAdmin) {
    return NextResponse.json({ error: 'Supabase não configurado.' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const giveaway_id = String(body.giveaway_id || '').trim();
    const action = String(body.action || 'spin').trim();

    if (!giveaway_id) {
      return NextResponse.json({ error: 'ID do sorteio é obrigatório.' }, { status: 400 });
    }

    const { data: giveaway, error: gErr } = await supabaseAdmin
      .from('giveaways')
      .select('*')
      .eq('id', giveaway_id)
      .maybeSingle();

    if (gErr || !giveaway) {
      return NextResponse.json({ error: 'Sorteio não encontrado.' }, { status: 404 });
    }

    if (
      !session.isMaster &&
      giveaway.created_by_id &&
      giveaway.created_by_id !== session.accountId
    ) {
      return NextResponse.json(
        { error: 'Apenas o criador deste sorteio ou o Administrador Principal pode controlá-lo.' },
        { status: 403 }
      );
    }

    if (action === 'reset') {
      const { data: updated, error: updErr } = await supabaseAdmin
        .from('giveaways')
        .update({
          spin_id: null,
          spin_state: 'idle',
          winner_entry_id: null,
          winner_index: null,
          spin_started_at: null,
        })
        .eq('id', giveaway_id)
        .select('*')
        .single();

      if (updErr) {
        return NextResponse.json({ error: 'Erro ao resetar overlay.' }, { status: 500 });
      }
      void broadcastGiveawayUpdate(giveaway_id);
      return NextResponse.json({ giveaway: updated });
    }

    if (action === 'reveal') {
      const { data: updated, error: updErr } = await supabaseAdmin
        .from('giveaways')
        .update({ spin_state: 'revealed' })
        .eq('id', giveaway_id)
        .select('*')
        .single();

      if (updErr) {
        return NextResponse.json({ error: 'Erro ao atualizar estado.' }, { status: 500 });
      }
      void broadcastGiveawayUpdate(giveaway_id);
      return NextResponse.json({ giveaway: updated });
    }

    if (action === 'reroll' && giveaway.winner_entry_id) {
      await supabaseAdmin
        .from('giveaway_entries')
        .update({ status: 'disqualified' })
        .eq('id', giveaway.winner_entry_id)
        .eq('giveaway_id', giveaway_id);
    }

    if (action === 'spin' || action === 'reroll') {
      const { data: eligibleEntries, error: eErr } = await supabaseAdmin
        .from('giveaway_entries')
        .select('id, participant_nick, created_at')
        .eq('giveaway_id', giveaway_id)
        .eq('status', 'eligible')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true });

      if (eErr) {
        return NextResponse.json({ error: 'Erro ao buscar participantes elegíveis.' }, { status: 500 });
      }

      if (!eligibleEntries || eligibleEntries.length === 0) {
        return NextResponse.json(
          { error: 'Não há participantes elegíveis disponíveis para girar a roleta.' },
          { status: 400 }
        );
      }

      const winnerIndex = secureRandomIndex(eligibleEntries.length);
      const winner = eligibleEntries[winnerIndex];
      const spinId = crypto.randomUUID();
      const startedAt = new Date().toISOString();

      const { data: updated, error: updErr } = await supabaseAdmin
        .from('giveaways')
        .update({
          spin_id: spinId,
          spin_state: 'spinning',
          winner_entry_id: winner.id,
          winner_index: winnerIndex,
          spin_started_at: startedAt,
        })
        .eq('id', giveaway_id)
        .select('*')
        .single();

      if (updErr) {
        return NextResponse.json({ error: 'Erro ao iniciar giro da roleta.' }, { status: 500 });
      }

      void broadcastGiveawayUpdate(giveaway_id);
      return NextResponse.json({
        giveaway: updated,
        winner: {
          id: winner.id,
          participant_nick: winner.participant_nick,
          winner_index: winnerIndex,
        },
        eligibleCount: eligibleEntries.length,
      });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Erro ao controlar a roleta.' }, { status: 500 });
  }
}
