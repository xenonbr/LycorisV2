-- ============================================================================
-- Lycoris Garden VR — Limpeza da Publicação Realtime (Natal 2026 - Parte B)
-- ============================================================================
-- ATENÇÃO: Execute SOMENTE APÓS o deploy do código atualizado com Broadcast
-- na produção da Vercel.
--
-- Remove da publicação supabase_realtime apenas as 9 tabelas privadas
-- (anon_sel = false) que não podem ser lidas diretamente via postgres_changes
-- pelo browser e estavam gerando decodificação WAL desperdiçada e erros de
-- filtro. As 6 tabelas públicas (wheel_spins, pix_goals, pixathon_timers,
-- pix_alert_events, supporter_widgets, grimoire_events) permanecem ativas.
-- ============================================================================

ALTER PUBLICATION supabase_realtime DROP TABLE
  public.giveaways,
  public.giveaway_entries,
  public.points_config,
  public.supporter_points,
  public.points_ledger,
  public.points_rank_widgets,
  public.tiktok_overlay_events,
  public.streak_rank_widgets,
  public.grimoire_curses;
