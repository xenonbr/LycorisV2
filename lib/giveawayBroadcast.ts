import { supabaseAdmin, isSupabaseConfigured } from '@/lib/supabase';

/**
 * Emite um sinal leve via Supabase Realtime Broadcast quando um sorteio ou sua lista
 * de participantes é alterada, permitindo atualizar overlays e páginas sem expor colunas
 * sensíveis (`secret_keyword`, `ip_hash`, `device_hash`) via `postgres_changes`.
 */
export async function broadcastGiveawayUpdate(giveawayId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabaseAdmin || !giveawayId) return;
  try {
    const channel = supabaseAdmin.channel(`giveaway-events-${giveawayId}`);
    await channel.send({
      type: 'broadcast',
      event: 'giveaway-updated',
      payload: { giveawayId, ts: Date.now() },
    });
    await supabaseAdmin.removeChannel(channel);
  } catch {
    // Fallback automático de polling garante atualização mesmo se Broadcast oscilar
  }
}
