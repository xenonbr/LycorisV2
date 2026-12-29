import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

/**
 * Emite um sinal leve via Supabase Realtime Broadcast (REST) quando pontos,
 * ranking, check-in, resgates, transferências ou configs de widgets mudam.
 * Substitui assinaturas `postgres_changes` em tabelas privadas sem `SELECT`
 * para `anon`, eliminando erros `invalid column for filter owner_id`.
 */
export async function broadcastPointsUpdate(ownerId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabaseAdmin) return;
  const cleanOwner = String(ownerId || 'master').trim() || 'master';
  try {
    const channel = supabaseAdmin.channel(`points-events-${cleanOwner}`);
    await channel.send({
      type: 'broadcast',
      event: 'points-updated',
      payload: { ownerId: cleanOwner, ts: Date.now() },
    });
    await supabaseAdmin.removeChannel(channel);
  } catch {
    // Fallback de polling garante atualização mesmo se Broadcast oscilar
  }
}

/**
 * Transmite comandos ao vivo do chat do TikTok (!pontos, !rank) diretamente
 * para o overlay OBS sem expor a tabela privada `tiktok_overlay_events`.
 */
export async function broadcastTikTokCommand(
  ownerId: string,
  eventPayload: Record<string, unknown>
): Promise<void> {
  if (!isSupabaseConfigured || !supabaseAdmin || !eventPayload) return;
  const cleanOwner = String(ownerId || 'master').trim() || 'master';
  try {
    const channel = supabaseAdmin.channel(`points-events-${cleanOwner}`);
    await channel.send({
      type: 'broadcast',
      event: 'tiktok-command',
      payload: eventPayload,
    });
    await supabaseAdmin.removeChannel(channel);
  } catch {
    // Ignora falha transitória de broadcast
  }
}

/**
 * Notifica a loja em tempo real quando o Jarro de Lycoris recebe pontos ou quebra.
 */
export async function broadcastJarEvent(
  ownerId: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (!isSupabaseConfigured || !supabaseAdmin || !payload) return;
  const cleanOwner = String(ownerId || 'master').trim() || 'master';
  try {
    const channel = supabaseAdmin.channel(`points-events-${cleanOwner}`);
    await channel.send({
      type: 'broadcast',
      event: 'jar-updated',
      payload: { ownerId: cleanOwner, ts: Date.now(), ...payload },
    });
    await supabaseAdmin.removeChannel(channel);
  } catch {
    // Fallback via polling garante sincronização
  }
}

