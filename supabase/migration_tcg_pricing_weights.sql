-- Lycoris TCG: preco individual por colecao + peso de drop por colecao no check-in
-- Aplicado no Supabase (projeto Lylyv2). Idempotente.
BEGIN;

ALTER TABLE public.tcg_sets ADD COLUMN IF NOT EXISTS pack_price integer;
ALTER TABLE public.tcg_sets DROP CONSTRAINT IF EXISTS tcg_sets_pack_price_check;
ALTER TABLE public.tcg_sets ADD CONSTRAINT tcg_sets_pack_price_check CHECK (pack_price IS NULL OR pack_price >= 0);

ALTER TABLE public.tcg_sets ADD COLUMN IF NOT EXISTS checkin_drop_weight integer NOT NULL DEFAULT 100;
ALTER TABLE public.tcg_sets DROP CONSTRAINT IF EXISTS tcg_sets_checkin_drop_weight_check;
ALTER TABLE public.tcg_sets ADD CONSTRAINT tcg_sets_checkin_drop_weight_check CHECK (checkin_drop_weight BETWEEN 1 AND 10000);

-- buy_tcg_pack: cobra COALESCE(tcg_sets.pack_price, tcg_configs.pack_shop_price, 150) 100% no servidor.
--   Ajuste: v_set_price lido junto com allow_shop_buy e v_price := GREATEST(0, COALESCE(v_set_price, v_cfg.pack_shop_price, 150)).
-- try_award_tcg_checkin_pack: sorteia 1 colecao elegivel via pick_tcg_drop_set, grava set_id no pacote e
--   retorna set_id/set_name/pack_closed_url/pack_open_url (fallback tcg_configs.default_pack_*).
-- (Corpos completos das funcoes vivem no banco; definicoes anteriores em migration_lycoris_tcg.sql.)

-- Sorteio ponderado (peso relativo) entre colecoes ativas com allow_checkin_drop e cartas disponiveis.
CREATE OR REPLACE FUNCTION public.pick_tcg_drop_set(p_owner_id text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_total numeric;
  v_roll numeric;
  v_pick uuid;
BEGIN
  SELECT COALESCE(SUM(GREATEST(1, COALESCE(s.checkin_drop_weight, 100))), 0) INTO v_total
  FROM public.tcg_sets s
  WHERE s.owner_id = p_owner_id AND s.is_active = true AND s.allow_checkin_drop = true
    AND EXISTS (SELECT 1 FROM public.tcg_cards c WHERE c.set_id = s.id AND c.is_active = true AND c.droppable = true
      AND (c.max_supply IS NULL OR COALESCE((SELECT SUM(uc.quantity) FROM public.tcg_user_cards uc WHERE uc.card_id = c.id), 0) < c.max_supply));
  IF v_total <= 0 THEN RETURN NULL; END IF;
  v_roll := random() * v_total;
  SELECT t.id INTO v_pick FROM (
    SELECT s.id, SUM(GREATEST(1, COALESCE(s.checkin_drop_weight, 100))) OVER (ORDER BY s.id) AS acc
    FROM public.tcg_sets s
    WHERE s.owner_id = p_owner_id AND s.is_active = true AND s.allow_checkin_drop = true
      AND EXISTS (SELECT 1 FROM public.tcg_cards c WHERE c.set_id = s.id AND c.is_active = true AND c.droppable = true
        AND (c.max_supply IS NULL OR COALESCE((SELECT SUM(uc.quantity) FROM public.tcg_user_cards uc WHERE uc.card_id = c.id), 0) < c.max_supply))
  ) t WHERE t.acc > v_roll ORDER BY t.acc LIMIT 1;
  RETURN v_pick;
END;
$function$;
REVOKE ALL ON FUNCTION public.pick_tcg_drop_set(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pick_tcg_drop_set(text) TO service_role;

COMMIT;
