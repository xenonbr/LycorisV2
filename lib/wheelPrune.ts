import { supabaseAdmin } from '@/lib/supabase';

const SUPER_WIN_TIERS = new Set(['bronze', 'gold', 'diamond', 'legendary']);

/**
 * Mantém no máximo `keepLimit` giros mais recentes somando todas as roletas do `ownerId`.
 * Superprêmios ainda não entregues e não arquivados NUNCA são apagados pela poda automática.
 */
export async function pruneOldWheelSpins(ownerId: string, keepLimit = 100): Promise<number> {
  if (!supabaseAdmin) return 0;
  const cleanOwner = String(ownerId || 'master').trim() || 'master';
  const safeLimit = Math.max(20, Math.min(500, Math.round(keepLimit)));

  try {
    const { data: wheels } = await supabaseAdmin
      .from('wheel_configs')
      .select('id')
      .eq('created_by_id', cleanOwner);

    const wheelIds = (wheels || []).map((w) => String(w.id || '')).filter(Boolean);
    if (wheelIds.length === 0) return 0;

    const { data: spins } = await supabaseAdmin
      .from('wheel_spins')
      .select('id, prize_tier, delivery_status, admin_archived, created_at')
      .in('wheel_id', wheelIds)
      .order('created_at', { ascending: false })
      .limit(safeLimit + 250);

    if (!spins || spins.length <= safeLimit) return 0;

    const candidates = spins.slice(safeLimit);
    const idsToDelete: string[] = [];

    for (const sp of candidates) {
      const isSuperWin = Boolean(sp.prize_tier && SUPER_WIN_TIERS.has(String(sp.prize_tier)));
      if (isSuperWin) {
        const isDelivered = String(sp.delivery_status || 'pending') === 'delivered';
        const isArchived = Boolean(sp.admin_archived);
        // Nunca apaga superprêmio ainda ativo/não entregue/não arquivado
        if (!isDelivered && !isArchived) continue;
      }
      idsToDelete.push(String(sp.id));
    }

    if (idsToDelete.length === 0) return 0;

    // Deleta em lotes seguros de 100
    let deleted = 0;
    for (let i = 0; i < idsToDelete.length; i += 100) {
      const chunk = idsToDelete.slice(i, i + 100);
      const { error } = await supabaseAdmin.from('wheel_spins').delete().in('id', chunk);
      if (!error) deleted += chunk.length;
    }
    return deleted;
  } catch {
    return 0;
  }
}
