-- ============================================================================
-- Lycoris Garden VR — Correções de Segurança & Performance (Natal 2026 - Parte A)
-- ============================================================================
-- Aplicação IMEDIATA (pré-deploy, 100% idempotente, zero quebra).
--
-- O que esta migração corrige:
--   1. Revoga EXECUTE de PUBLIC, anon e authenticated nas 4 RPCs SECURITY DEFINER
--      expostas acidentalmente pela API pública PostgREST (/rest/v1/rpc/...),
--      mantendo acesso exclusivo ao backend (service_role).
--   2. Cria índices de cobertura nas 4 Foreign Keys sem índice reportadas pelo
--      Performance Advisor do Supabase.
-- ============================================================================

BEGIN;

-- 1. Restringir RPCs SECURITY DEFINER exclusivamente para service_role
REVOKE ALL ON FUNCTION public._steal_random_bag_item(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._steal_random_bag_item(text, uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.activate_discount_ticket(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_discount_ticket(text, uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.activate_grimoire_self_relic(text, uuid, text, integer, integer, text, boolean, integer, integer, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_grimoire_self_relic(text, uuid, text, integer, integer, text, boolean, integer, integer, numeric) TO service_role;

REVOKE ALL ON FUNCTION public.save_ally_grimoire_curse(text, uuid, uuid, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_ally_grimoire_curse(text, uuid, uuid, integer, boolean) TO service_role;

-- 2. Índices de cobertura nas Foreign Keys sem índice
CREATE INDEX IF NOT EXISTS idx_fk_checkin_secret_unlocks_supporter
  ON public.checkin_secret_unlocks (supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_grimoire_encounters_supporter
  ON public.grimoire_encounters (supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_admin_notifs_supporter
  ON public.supporter_admin_notifications (supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_discount_tickets_supporter
  ON public.supporter_discount_tickets (supporter_id);

COMMIT;
