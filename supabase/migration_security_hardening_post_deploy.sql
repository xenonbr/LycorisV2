-- ============================================================================
-- Lycoris Garden VR — Endurecimento de Segurança (Parte B: Pós-Deploy)
-- ============================================================================
-- ATENÇÃO: Execute este script SOMENTE APÓS o deploy do código atualizado
-- contendo Supabase Broadcast (lib/giveawayBroadcast.ts) na produção.
--
-- Por quê?
--   As telas de sorteio (GiveawayPublicClient, GiveawayOverlayClient e
--   GiveawaysTab) passaram a escutar o canal Broadcast `giveaway-events-<id>`
--   disparado pelas rotas /api/giveaways*. Após o deploy desse código, revogar
--   o SELECT direto de anon/authenticated em giveaways e giveaway_entries
--   elimina o vazamento de secret_keyword, ip_hash, device_hash e client_token
--   via PostgREST/Realtime SEM perda de atualização em tempo real no OBS.
-- ============================================================================

BEGIN;

DROP POLICY IF EXISTS "giveaways leitura publica" ON public.giveaways;
DROP POLICY IF EXISTS "giveaway_entries leitura publica" ON public.giveaway_entries;

REVOKE SELECT ON public.giveaways, public.giveaway_entries FROM anon, authenticated;

COMMIT;
