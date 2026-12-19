-- ============================================================================
-- Lycoris Garden VR — Otimização de Disk I/O, Índices de FK e Fast-Path Grimório
-- ============================================================================
-- 100% idempotente e sem alteração de contratos ou dados.

BEGIN;

-- 1. Índices de cobertura nas Foreign Keys reportadas pelo Performance Advisor
CREATE INDEX IF NOT EXISTS idx_fk_grimoire_curses_attacker ON public.grimoire_curses (attacker_supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_grimoire_curses_target ON public.grimoire_curses (target_supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_pix_alert_events_rule ON public.pix_alert_events (rule_id);
CREATE INDEX IF NOT EXISTS idx_fk_pix_alert_rules_wheel ON public.pix_alert_rules (trigger_wheel_id);
CREATE INDEX IF NOT EXISTS idx_fk_redemptions_account ON public.points_shop_redemptions (account_id);
CREATE INDEX IF NOT EXISTS idx_fk_redemptions_supporter ON public.points_shop_redemptions (supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_transfers_from_account ON public.points_transfers (from_account_id);
CREATE INDEX IF NOT EXISTS idx_fk_transfers_from_supporter ON public.points_transfers (from_supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_supporter_accounts_req_supp ON public.supporter_accounts (requested_supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_grimoire_state_attacker ON public.supporter_grimoire_state (blood_seal_attacker_id);
CREATE INDEX IF NOT EXISTS idx_fk_grimoire_state_supporter ON public.supporter_grimoire_state (supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_link_codes_supporter ON public.supporter_link_codes (supporter_id);
CREATE INDEX IF NOT EXISTS idx_fk_link_codes_used_by ON public.supporter_link_codes (used_by_account_id);
CREATE INDEX IF NOT EXISTS idx_fk_relic_inventory_supporter ON public.supporter_relic_inventory (supporter_id);

-- 3. Fast-path read-only em resolve_expired_grimoire_curses antes de abrir FOR UPDATE
CREATE OR REPLACE FUNCTION public.resolve_expired_grimoire_curses(p_owner_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_curse public.grimoire_curses%ROWTYPE;
  v_summary text;
  v_count integer := 0;
BEGIN
  -- Fast-path somente leitura via idx_grimoire_curses_pending_expires (zero locks/writes quando não há maldição vencida)
  IF NOT EXISTS (
    SELECT 1
    FROM public.grimoire_curses
    WHERE owner_id = p_owner_id
      AND status = 'pending'
      AND expires_at <= now()
  ) THEN
    RETURN 0;
  END IF;

  FOR v_curse IN
    SELECT *
    FROM public.grimoire_curses
    WHERE owner_id = p_owner_id
      AND status = 'pending'
      AND expires_at <= now()
    ORDER BY expires_at ASC
    LIMIT 25
    FOR UPDATE SKIP LOCKED
  LOOP
    v_summary := public._apply_grimoire_curse_effect(
      p_owner_id,
      v_curse.id,
      v_curse.relic_key,
      v_curse.attacker_supporter_id,
      v_curse.attacker_nick,
      v_curse.target_supporter_id,
      v_curse.target_nick,
      v_curse.power_value
    );

    UPDATE public.grimoire_curses
    SET status = 'applied', resolved_at = now(), outcome_summary = v_summary
    WHERE id = v_curse.id;

    INSERT INTO public.grimoire_events (
      owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
    ) VALUES (
      p_owner_id, 'applied', v_curse.relic_key, v_curse.attacker_nick, v_curse.target_nick,
      format('Maldição executada em %s!', v_curse.target_nick),
      v_summary, '#DC2626'
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.resolve_expired_grimoire_curses(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_expired_grimoire_curses(text) TO service_role;

COMMIT;
