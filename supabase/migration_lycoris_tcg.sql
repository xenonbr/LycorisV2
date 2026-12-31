-- =============================================================================
-- Lycoris Garden VR — Sistema Lycoris TCG (Cartas Colecionáveis do Grimório)
-- Multi-tenant estrito por owner_id, RLS habilitado e RPCs atômicas.
-- =============================================================================

-- 1) Configurações do TCG por loja (owner_id)
CREATE TABLE IF NOT EXISTS public.tcg_configs (
  owner_id text PRIMARY KEY,
  is_enabled boolean NOT NULL DEFAULT false,
  cards_per_pack integer NOT NULL DEFAULT 3 CHECK (cards_per_pack BETWEEN 1 AND 10),
  pack_shop_enabled boolean NOT NULL DEFAULT true,
  pack_shop_price integer NOT NULL DEFAULT 150 CHECK (pack_shop_price >= 0),
  pack_daily_buy_limit integer NOT NULL DEFAULT 3 CHECK (pack_daily_buy_limit BETWEEN 0 AND 100),
  drop_enabled boolean NOT NULL DEFAULT true,
  drop_mode text NOT NULL DEFAULT 'every_n_days' CHECK (drop_mode IN ('every_n_days', 'specific_streak_days', 'weekdays')),
  drop_every_days integer NOT NULL DEFAULT 2 CHECK (drop_every_days BETWEEN 1 AND 365),
  drop_streak_days integer[] NOT NULL DEFAULT ARRAY[2, 5, 7, 10, 14],
  drop_weekdays integer[] NOT NULL DEFAULT ARRAY[2, 4, 0],
  rarity_odds jsonb NOT NULL DEFAULT '{"common":55,"uncommon":26,"rare":12,"epic":5.5,"legendary":1.5}'::jsonb,
  disenchant_values jsonb NOT NULL DEFAULT '{"common":10,"uncommon":25,"rare":60,"epic":150,"legendary":400}'::jsonb,
  trades_enabled boolean NOT NULL DEFAULT true,
  daily_trade_limit integer NOT NULL DEFAULT 5 CHECK (daily_trade_limit BETWEEN 1 AND 100),
  trade_expiry_hours integer NOT NULL DEFAULT 48 CHECK (trade_expiry_hours BETWEEN 1 AND 720),
  only_duplicates_tradeable boolean NOT NULL DEFAULT false,
  allow_disenchant_last_copy boolean NOT NULL DEFAULT false,
  last_slot_rare_boost boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2) Coleções / Álbuns temáticos
CREATE TABLE IF NOT EXISTS public.tcg_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  cover_image_url text,
  is_active boolean NOT NULL DEFAULT true,
  allow_shop_buy boolean NOT NULL DEFAULT true,
  allow_checkin_drop boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_tcg_sets_owner_sort
  ON public.tcg_sets (owner_id, sort_order, created_at);

-- 3) Catálogo de Cartas
CREATE TABLE IF NOT EXISTS public.tcg_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  set_id uuid NOT NULL REFERENCES public.tcg_sets(id) ON DELETE CASCADE,
  card_number integer NOT NULL,
  name text NOT NULL,
  rarity text NOT NULL CHECK (rarity IN ('common', 'uncommon', 'rare', 'epic', 'legendary')),
  image_url text NOT NULL,
  flavor_text text NOT NULL DEFAULT '',
  element_tag text NOT NULL DEFAULT '',
  custom_disenchant_value integer CHECK (custom_disenchant_value IS NULL OR custom_disenchant_value >= 0),
  is_active boolean NOT NULL DEFAULT true,
  droppable boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, set_id, card_number)
);

CREATE INDEX IF NOT EXISTS idx_tcg_cards_owner_rarity
  ON public.tcg_cards (owner_id, rarity, is_active, droppable);

CREATE INDEX IF NOT EXISTS idx_tcg_cards_set
  ON public.tcg_cards (set_id, card_number);

-- 4) Pacotinhos do Jogador (sealed = cartas ainda NÃO sorteadas -> zero spoiler)
CREATE TABLE IF NOT EXISTS public.tcg_user_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  supporter_id uuid NOT NULL REFERENCES public.supporter_points(id) ON DELETE CASCADE,
  set_id uuid REFERENCES public.tcg_sets(id) ON DELETE SET NULL,
  cards_count integer NOT NULL DEFAULT 3 CHECK (cards_count BETWEEN 1 AND 10),
  guaranteed_min_rarity text CHECK (
    guaranteed_min_rarity IS NULL OR guaranteed_min_rarity IN ('common', 'uncommon', 'rare', 'epic', 'legendary')
  ),
  status text NOT NULL DEFAULT 'sealed' CHECK (status IN ('sealed', 'opened')),
  source text NOT NULL DEFAULT 'checkin' CHECK (source IN ('checkin', 'shop_buy', 'admin_gift')),
  source_ref text,
  opened_at timestamptz,
  opened_cards jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tcg_user_packs_source_ref
  ON public.tcg_user_packs (owner_id, supporter_id, source_ref)
  WHERE source_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tcg_user_packs_owner_supporter
  ON public.tcg_user_packs (owner_id, supporter_id, status, created_at DESC);

-- 5) Estoque / Coleção do Jogador (com locked_qty anti-duplicação em trocas)
CREATE TABLE IF NOT EXISTS public.tcg_user_cards (
  owner_id text NOT NULL,
  supporter_id uuid NOT NULL REFERENCES public.supporter_points(id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES public.tcg_cards(id) ON DELETE CASCADE,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  locked_qty integer NOT NULL DEFAULT 0 CHECK (locked_qty >= 0 AND locked_qty <= quantity),
  first_obtained_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, supporter_id, card_id)
);

CREATE INDEX IF NOT EXISTS idx_tcg_user_cards_owner_card
  ON public.tcg_user_cards (owner_id, card_id);

-- 6) Propostas de Troca P2P
CREATE TABLE IF NOT EXISTS public.tcg_trades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  proposer_id uuid NOT NULL REFERENCES public.supporter_points(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES public.supporter_points(id) ON DELETE CASCADE,
  offer_card_id uuid NOT NULL REFERENCES public.tcg_cards(id) ON DELETE CASCADE,
  offer_qty integer NOT NULL DEFAULT 1 CHECK (offer_qty BETWEEN 1 AND 20),
  request_card_id uuid NOT NULL REFERENCES public.tcg_cards(id) ON DELETE CASCADE,
  request_qty integer NOT NULL DEFAULT 1 CHECK (request_qty BETWEEN 1 AND 20),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled', 'expired')),
  note text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (proposer_id <> target_id)
);

CREATE INDEX IF NOT EXISTS idx_tcg_trades_owner_status
  ON public.tcg_trades (owner_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_tcg_trades_proposer
  ON public.tcg_trades (owner_id, proposer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tcg_trades_target
  ON public.tcg_trades (owner_id, target_id, created_at DESC);

-- Índices de FK para advisors de performance
CREATE INDEX IF NOT EXISTS idx_tcg_user_packs_supporter_id
  ON public.tcg_user_packs (supporter_id);

CREATE INDEX IF NOT EXISTS idx_tcg_user_packs_set_id
  ON public.tcg_user_packs (set_id)
  WHERE set_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tcg_user_cards_supporter_id
  ON public.tcg_user_cards (supporter_id);

CREATE INDEX IF NOT EXISTS idx_tcg_user_cards_card_id
  ON public.tcg_user_cards (card_id);

CREATE INDEX IF NOT EXISTS idx_tcg_trades_proposer_id
  ON public.tcg_trades (proposer_id);

CREATE INDEX IF NOT EXISTS idx_tcg_trades_target_id
  ON public.tcg_trades (target_id);

CREATE INDEX IF NOT EXISTS idx_tcg_trades_offer_card_id
  ON public.tcg_trades (offer_card_id);

CREATE INDEX IF NOT EXISTS idx_tcg_trades_request_card_id
  ON public.tcg_trades (request_card_id);

-- RLS (acesso exclusivo via service_role nas rotas API)
ALTER TABLE public.tcg_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tcg_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tcg_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tcg_user_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tcg_user_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tcg_trades ENABLE ROW LEVEL SECURITY;

-- =============================================================================
-- RPCs ATÔMICAS
-- =============================================================================

-- A) Drop independente de pacotinho no Check-in diário (idempotente)
CREATE OR REPLACE FUNCTION public.try_award_tcg_checkin_pack(
  p_owner_id text,
  p_supporter_id uuid,
  p_streak_day integer,
  p_checkin_date date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.tcg_configs%ROWTYPE;
  v_should_drop boolean := false;
  v_dow integer;
  v_pool_count integer;
  v_pack_id uuid;
  v_source_ref text;
BEGIN
  SELECT * INTO v_cfg
  FROM public.tcg_configs
  WHERE owner_id = p_owner_id;

  IF NOT FOUND OR NOT COALESCE(v_cfg.is_enabled, false) OR NOT COALESCE(v_cfg.drop_enabled, false) THEN
    RETURN jsonb_build_object('awarded', false, 'reason', 'disabled');
  END IF;

  SELECT COUNT(*) INTO v_pool_count
  FROM public.tcg_cards c
  JOIN public.tcg_sets s ON s.id = c.set_id
  WHERE c.owner_id = p_owner_id
    AND c.is_active = true
    AND c.droppable = true
    AND s.is_active = true
    AND s.allow_checkin_drop = true;

  IF v_pool_count <= 0 THEN
    RETURN jsonb_build_object('awarded', false, 'reason', 'empty_pool');
  END IF;

  IF v_cfg.drop_mode = 'every_n_days' THEN
    v_should_drop := (GREATEST(1, COALESCE(p_streak_day, 1)) % GREATEST(1, COALESCE(v_cfg.drop_every_days, 2)) = 0);
  ELSIF v_cfg.drop_mode = 'specific_streak_days' THEN
    v_should_drop := (COALESCE(p_streak_day, 1) = ANY(COALESCE(v_cfg.drop_streak_days, ARRAY[]::integer[])));
  ELSIF v_cfg.drop_mode = 'weekdays' THEN
    v_dow := EXTRACT(DOW FROM COALESCE(p_checkin_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date))::integer;
    v_should_drop := (v_dow = ANY(COALESCE(v_cfg.drop_weekdays, ARRAY[]::integer[])));
  END IF;

  IF NOT v_should_drop THEN
    RETURN jsonb_build_object('awarded', false, 'reason', 'not_drop_day');
  END IF;

  v_source_ref := 'checkin:' || COALESCE(p_checkin_date, (now() AT TIME ZONE 'America/Sao_Paulo')::date)::text;

  INSERT INTO public.tcg_user_packs (
    owner_id, supporter_id, set_id, cards_count, status, source, source_ref
  )
  VALUES (
    p_owner_id,
    p_supporter_id,
    NULL,
    GREATEST(1, LEAST(10, COALESCE(v_cfg.cards_per_pack, 3))),
    'sealed',
    'checkin',
    v_source_ref
  )
  ON CONFLICT (owner_id, supporter_id, source_ref) WHERE source_ref IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_pack_id;

  IF v_pack_id IS NULL THEN
    RETURN jsonb_build_object('awarded', false, 'reason', 'already_awarded');
  END IF;

  RETURN jsonb_build_object(
    'awarded', true,
    'pack_id', v_pack_id,
    'cards_count', GREATEST(1, LEAST(10, COALESCE(v_cfg.cards_per_pack, 3)))
  );
END;
$$;

-- B) Compra atômica de pacotinho com pontos da loja
CREATE OR REPLACE FUNCTION public.buy_tcg_pack(
  p_owner_id text,
  p_supporter_id uuid,
  p_set_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.tcg_configs%ROWTYPE;
  v_wallet public.supporter_points%ROWTYPE;
  v_price integer;
  v_bought_today integer;
  v_brt_day_start timestamptz;
  v_pool_count integer;
  v_pack_id uuid;
  v_new_balance bigint;
  v_set_name text := NULL;
  v_set_allow_shop boolean := false;
BEGIN
  SELECT * INTO v_cfg
  FROM public.tcg_configs
  WHERE owner_id = p_owner_id;

  IF NOT FOUND OR NOT COALESCE(v_cfg.is_enabled, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'O Lycoris TCG não está ativo nesta loja.');
  END IF;

  IF NOT COALESCE(v_cfg.pack_shop_enabled, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A compra de pacotes está desativada no momento.');
  END IF;

  IF p_set_id IS NOT NULL THEN
    SELECT s.name, COALESCE(s.allow_shop_buy, false)
    INTO v_set_name, v_set_allow_shop
    FROM public.tcg_sets s
    WHERE s.id = p_set_id AND s.owner_id = p_owner_id AND s.is_active = true;
    IF v_set_name IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Coleção selecionada indisponível.');
    END IF;
    IF NOT v_set_allow_shop THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Esta coleção não está disponível para compra na loja.');
    END IF;
    SELECT COUNT(*) INTO v_pool_count
    FROM public.tcg_cards c
    WHERE c.owner_id = p_owner_id AND c.set_id = p_set_id AND c.is_active = true AND c.droppable = true;
  ELSE
    SELECT COUNT(*) INTO v_pool_count
    FROM public.tcg_cards c
    JOIN public.tcg_sets s ON s.id = c.set_id
    WHERE c.owner_id = p_owner_id
      AND c.is_active = true
      AND c.droppable = true
      AND s.is_active = true
      AND s.allow_shop_buy = true;
  END IF;

  IF v_pool_count <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error',
      CASE WHEN p_set_id IS NULL THEN 'Nenhuma coleção está disponível para compra no momento.' ELSE 'Nenhuma carta disponível para sorteio nesta coleção.' END
    );
  END IF;

  -- Trava carteira antes de verificar limite diário/saldo
  SELECT * INTO v_wallet
  FROM public.supporter_points
  WHERE id = p_supporter_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carteira não encontrada.');
  END IF;

  IF COALESCE(v_cfg.pack_daily_buy_limit, 0) > 0 THEN
    v_brt_day_start := ((now() AT TIME ZONE 'America/Sao_Paulo')::date::timestamp AT TIME ZONE 'America/Sao_Paulo');
    SELECT COUNT(*) INTO v_bought_today
    FROM public.tcg_user_packs
    WHERE owner_id = p_owner_id
      AND supporter_id = p_supporter_id
      AND source = 'shop_buy'
      AND created_at >= v_brt_day_start;

    IF v_bought_today >= v_cfg.pack_daily_buy_limit THEN
      RETURN jsonb_build_object('ok', false, 'error', format('Limite diário de %s pacotinho(s) atingido hoje.', v_cfg.pack_daily_buy_limit));
    END IF;
  END IF;

  v_price := GREATEST(0, COALESCE(v_cfg.pack_shop_price, 150));
  IF COALESCE(v_wallet.balance, 0) < v_price THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Saldo insuficiente. Você precisa de %s pontos.', v_price));
  END IF;

  v_new_balance := COALESCE(v_wallet.balance, 0) - v_price;

  IF v_price > 0 THEN
    UPDATE public.supporter_points
    SET
      balance = v_new_balance,
      total_spent = COALESCE(total_spent, 0) + v_price,
      last_activity_at = now()
    WHERE id = p_supporter_id AND owner_id = p_owner_id;

    INSERT INTO public.points_ledger (
      owner_id, supporter_id, display_nick, delta, reason, note, created_at
    ) VALUES (
      p_owner_id,
      p_supporter_id,
      v_wallet.display_nick,
      -v_price,
      'tcg_pack_buy',
      CASE WHEN v_set_name IS NOT NULL THEN format('Compra de pacote Lycoris TCG (%s)', v_set_name) ELSE 'Compra de pacote Lycoris TCG' END,
      now()
    );
  END IF;

  INSERT INTO public.tcg_user_packs (
    owner_id, supporter_id, set_id, cards_count, status, source
  ) VALUES (
    p_owner_id,
    p_supporter_id,
    p_set_id,
    GREATEST(1, LEAST(10, COALESCE(v_cfg.cards_per_pack, 3))),
    'sealed',
    'shop_buy'
  )
  RETURNING id INTO v_pack_id;

  RETURN jsonb_build_object(
    'ok', true,
    'pack_id', v_pack_id,
    'cards_count', GREATEST(1, LEAST(10, COALESCE(v_cfg.cards_per_pack, 3))),
    'set_id', p_set_id,
    'price', v_price,
    'new_balance', v_new_balance
  );
END;
$$;

-- C) Abertura atômica de pacotinho SEM SPOILER (cartas sorteadas só neste momento)
CREATE OR REPLACE FUNCTION public.open_tcg_pack(
  p_owner_id text,
  p_supporter_id uuid,
  p_pack_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.tcg_configs%ROWTYPE;
  v_pack public.tcg_user_packs%ROWTYPE;
  v_wallet_nick text;
  v_rarities text[] := ARRAY['common', 'uncommon', 'rare', 'epic', 'legendary'];
  v_min_rank integer := 1;
  v_slot integer;
  v_total_weight numeric;
  v_roll numeric;
  v_acc numeric;
  v_chosen_rarity text;
  v_r text;
  v_r_rank integer;
  v_w numeric;
  v_r_count integer;
  v_card record;
  v_prev_qty integer;
  v_new_qty integer;
  v_is_new boolean;
  v_disenchant integer;
  v_result_cards jsonb := '[]'::jsonb;
  v_has_legendary boolean := false;
  v_has_epic boolean := false;
BEGIN
  SELECT * INTO v_pack
  FROM public.tcg_user_packs
  WHERE id = p_pack_id AND owner_id = p_owner_id AND supporter_id = p_supporter_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Pacotinho não encontrado.');
  END IF;

  IF v_pack.status <> 'sealed' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Este pacotinho já foi aberto.');
  END IF;

  SELECT * INTO v_cfg
  FROM public.tcg_configs
  WHERE owner_id = p_owner_id;

  SELECT display_nick INTO v_wallet_nick
  FROM public.supporter_points
  WHERE id = p_supporter_id AND owner_id = p_owner_id;

  -- Garante que exista ao menos 1 carta disponível
  IF NOT EXISTS (
    SELECT 1
    FROM public.tcg_cards c
    JOIN public.tcg_sets s ON s.id = c.set_id
    WHERE c.owner_id = p_owner_id
      AND c.is_active = true
      AND c.droppable = true
      AND s.is_active = true
      AND (
          (v_pack.set_id IS NOT NULL AND c.set_id = v_pack.set_id)
          OR (
            v_pack.set_id IS NULL
            AND (
              (v_pack.source = 'shop_buy' AND s.allow_shop_buy = true)
              OR (v_pack.source <> 'shop_buy' AND s.allow_checkin_drop = true)
            )
          )
        )
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Não há cartas disponíveis para sortear neste pacote.');
  END IF;

  IF v_pack.guaranteed_min_rarity IS NOT NULL THEN
    v_min_rank := array_position(v_rarities, v_pack.guaranteed_min_rarity);
    IF v_min_rank IS NULL THEN v_min_rank := 1; END IF;
  END IF;

  FOR v_slot IN 1..GREATEST(1, LEAST(10, COALESCE(v_pack.cards_count, 3))) LOOP
    v_total_weight := 0;
    v_chosen_rarity := NULL;

    -- Soma pesos apenas das raridades que têm cartas elegíveis
    FOR v_r_rank IN 1..5 LOOP
      v_r := v_rarities[v_r_rank];
      IF v_slot = v_pack.cards_count AND v_r_rank < v_min_rank THEN
        CONTINUE;
      END IF;

      SELECT COUNT(*) INTO v_r_count
      FROM public.tcg_cards c
      JOIN public.tcg_sets s ON s.id = c.set_id
      WHERE c.owner_id = p_owner_id
        AND c.rarity = v_r
        AND c.is_active = true
        AND c.droppable = true
        AND s.is_active = true
        AND (
          (v_pack.set_id IS NOT NULL AND c.set_id = v_pack.set_id)
          OR (
            v_pack.set_id IS NULL
            AND (
              (v_pack.source = 'shop_buy' AND s.allow_shop_buy = true)
              OR (v_pack.source <> 'shop_buy' AND s.allow_checkin_drop = true)
            )
          )
        );

      IF v_r_count > 0 THEN
        v_w := GREATEST(0, COALESCE((v_cfg.rarity_odds ->> v_r)::numeric,
          CASE v_r
            WHEN 'common' THEN 55
            WHEN 'uncommon' THEN 26
            WHEN 'rare' THEN 12
            WHEN 'epic' THEN 5.5
            WHEN 'legendary' THEN 1.5
          END
        ));
        IF v_slot = v_pack.cards_count AND v_pack.cards_count >= 3 AND COALESCE(v_cfg.last_slot_rare_boost, true) AND v_r_rank >= 3 THEN
          v_w := v_w * 2.0;
        END IF;
        v_total_weight := v_total_weight + v_w;
      END IF;
    END LOOP;

    -- Fallback se garantia mínima não tiver cartas ou soma der 0
    IF v_total_weight > 0 THEN
      v_roll := random() * v_total_weight;
      v_acc := 0;
      FOR v_r_rank IN 1..5 LOOP
        v_r := v_rarities[v_r_rank];
        IF v_slot = v_pack.cards_count AND v_r_rank < v_min_rank THEN
          CONTINUE;
        END IF;

        SELECT COUNT(*) INTO v_r_count
        FROM public.tcg_cards c
        JOIN public.tcg_sets s ON s.id = c.set_id
        WHERE c.owner_id = p_owner_id
          AND c.rarity = v_r
          AND c.is_active = true
          AND c.droppable = true
          AND s.is_active = true
          AND (
          (v_pack.set_id IS NOT NULL AND c.set_id = v_pack.set_id)
          OR (
            v_pack.set_id IS NULL
            AND (
              (v_pack.source = 'shop_buy' AND s.allow_shop_buy = true)
              OR (v_pack.source <> 'shop_buy' AND s.allow_checkin_drop = true)
            )
          )
        );

        IF v_r_count > 0 THEN
          v_w := GREATEST(0, COALESCE((v_cfg.rarity_odds ->> v_r)::numeric,
            CASE v_r
              WHEN 'common' THEN 55
              WHEN 'uncommon' THEN 26
              WHEN 'rare' THEN 12
              WHEN 'epic' THEN 5.5
              WHEN 'legendary' THEN 1.5
            END
          ));
          IF v_slot = v_pack.cards_count AND v_pack.cards_count >= 3 AND COALESCE(v_cfg.last_slot_rare_boost, true) AND v_r_rank >= 3 THEN
            v_w := v_w * 2.0;
          END IF;
          v_acc := v_acc + v_w;
          IF v_roll <= v_acc THEN
            v_chosen_rarity := v_r;
            EXIT;
          END IF;
        END IF;
      END LOOP;
    END IF;

    IF v_chosen_rarity IS NOT NULL THEN
      SELECT c.*, s.name AS set_name INTO v_card
      FROM public.tcg_cards c
      JOIN public.tcg_sets s ON s.id = c.set_id
      WHERE c.owner_id = p_owner_id
        AND c.rarity = v_chosen_rarity
        AND c.is_active = true
        AND c.droppable = true
        AND s.is_active = true
        AND (
          (v_pack.set_id IS NOT NULL AND c.set_id = v_pack.set_id)
          OR (
            v_pack.set_id IS NULL
            AND (
              (v_pack.source = 'shop_buy' AND s.allow_shop_buy = true)
              OR (v_pack.source <> 'shop_buy' AND s.allow_checkin_drop = true)
            )
          )
        )
      ORDER BY random()
      LIMIT 1;
    ELSE
      SELECT c.*, s.name AS set_name INTO v_card
      FROM public.tcg_cards c
      JOIN public.tcg_sets s ON s.id = c.set_id
      WHERE c.owner_id = p_owner_id
        AND c.is_active = true
        AND c.droppable = true
        AND s.is_active = true
        AND (
          (v_pack.set_id IS NOT NULL AND c.set_id = v_pack.set_id)
          OR (
            v_pack.set_id IS NULL
            AND (
              (v_pack.source = 'shop_buy' AND s.allow_shop_buy = true)
              OR (v_pack.source <> 'shop_buy' AND s.allow_checkin_drop = true)
            )
          )
        )
      ORDER BY random()
      LIMIT 1;
    END IF;

    SELECT quantity INTO v_prev_qty
    FROM public.tcg_user_cards
    WHERE owner_id = p_owner_id AND supporter_id = p_supporter_id AND card_id = v_card.id
    FOR UPDATE;

    v_prev_qty := COALESCE(v_prev_qty, 0);
    v_is_new := (v_prev_qty = 0);
    v_new_qty := v_prev_qty + 1;

    INSERT INTO public.tcg_user_cards (
      owner_id, supporter_id, card_id, quantity, locked_qty, first_obtained_at, updated_at
    ) VALUES (
      p_owner_id, p_supporter_id, v_card.id, 1, 0, now(), now()
    )
    ON CONFLICT (owner_id, supporter_id, card_id)
    DO UPDATE SET
      quantity = public.tcg_user_cards.quantity + 1,
      updated_at = now();

    v_disenchant := GREATEST(0, COALESCE(
      v_card.custom_disenchant_value,
      (v_cfg.disenchant_values ->> v_card.rarity)::integer,
      CASE v_card.rarity
        WHEN 'common' THEN 10
        WHEN 'uncommon' THEN 25
        WHEN 'rare' THEN 60
        WHEN 'epic' THEN 150
        WHEN 'legendary' THEN 400
      END
    ));

    IF v_card.rarity = 'legendary' THEN v_has_legendary := true; END IF;
    IF v_card.rarity = 'epic' THEN v_has_epic := true; END IF;

    v_result_cards := v_result_cards || jsonb_build_array(jsonb_build_object(
      'slot', v_slot,
      'id', v_card.id,
      'set_id', v_card.set_id,
      'set_name', v_card.set_name,
      'card_number', v_card.card_number,
      'name', v_card.name,
      'rarity', v_card.rarity,
      'image_url', v_card.image_url,
      'flavor_text', v_card.flavor_text,
      'element_tag', v_card.element_tag,
      'is_new', v_is_new,
      'quantity_after', v_new_qty,
      'disenchant_value', v_disenchant
    ));

    IF v_card.rarity IN ('epic', 'legendary') AND v_wallet_nick IS NOT NULL THEN
      INSERT INTO public.grimoire_events (
        owner_id, event_type, relic_key, actor_nick, target_nick, headline, detail, accent_color
      ) VALUES (
        p_owner_id,
        'drop',
        'tcg_pack',
        v_wallet_nick,
        NULL,
        format('%s tirou uma carta %s no Lycoris TCG!', v_wallet_nick,
          CASE WHEN v_card.rarity = 'legendary' THEN 'CARMESIM' ELSE 'Épica' END),
        format('Carta #%s — %s (%s).', lpad(v_card.card_number::text, 3, '0'), v_card.name, v_card.set_name),
        CASE WHEN v_card.rarity = 'legendary' THEN '#E11D48' ELSE '#A855F7' END
      );
    END IF;
  END LOOP;

  UPDATE public.tcg_user_packs
  SET
    status = 'opened',
    opened_at = now(),
    opened_cards = v_result_cards
  WHERE id = p_pack_id;

  RETURN jsonb_build_object(
    'ok', true,
    'pack_id', p_pack_id,
    'has_legendary', v_has_legendary,
    'has_epic', v_has_epic,
    'cards', v_result_cards
  );
END;
$$;

-- D) Desencanto atômico de carta(s) por pontos
CREATE OR REPLACE FUNCTION public.disenchant_tcg_card(
  p_owner_id text,
  p_supporter_id uuid,
  p_card_id uuid,
  p_qty integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.tcg_configs%ROWTYPE;
  v_uc public.tcg_user_cards%ROWTYPE;
  v_card public.tcg_cards%ROWTYPE;
  v_wallet public.supporter_points%ROWTYPE;
  v_qty integer := GREATEST(1, COALESCE(p_qty, 1));
  v_available integer;
  v_unit_val integer;
  v_total_points integer;
  v_new_balance bigint;
BEGIN
  SELECT * INTO v_cfg
  FROM public.tcg_configs
  WHERE owner_id = p_owner_id;

  IF NOT FOUND OR NOT COALESCE(v_cfg.is_enabled, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'O Lycoris TCG não está ativo.');
  END IF;

  SELECT * INTO v_card
  FROM public.tcg_cards
  WHERE id = p_card_id AND owner_id = p_owner_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carta não encontrada.');
  END IF;

  SELECT * INTO v_uc
  FROM public.tcg_user_cards
  WHERE owner_id = p_owner_id AND supporter_id = p_supporter_id AND card_id = p_card_id
  FOR UPDATE;

  IF NOT FOUND OR v_uc.quantity <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você não possui esta carta.');
  END IF;

  IF COALESCE(v_cfg.allow_disenchant_last_copy, false) THEN
    v_available := v_uc.quantity - v_uc.locked_qty;
  ELSE
    v_available := GREATEST(0, v_uc.quantity - v_uc.locked_qty - 1);
  END IF;

  IF v_available < v_qty THEN
    IF NOT COALESCE(v_cfg.allow_disenchant_last_copy, false) AND (v_uc.quantity - v_uc.locked_qty) >= v_qty THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Apenas cópias repetidas podem ser desencantadas.');
    END IF;
    RETURN jsonb_build_object('ok', false, 'error', 'Quantidade indisponível (verifique se a carta está em troca pendente).');
  END IF;

  v_unit_val := GREATEST(0, COALESCE(
    v_card.custom_disenchant_value,
    (v_cfg.disenchant_values ->> v_card.rarity)::integer,
    CASE v_card.rarity
      WHEN 'common' THEN 10
      WHEN 'uncommon' THEN 25
      WHEN 'rare' THEN 60
      WHEN 'epic' THEN 150
      WHEN 'legendary' THEN 400
    END
  ));
  v_total_points := v_unit_val * v_qty;

  SELECT * INTO v_wallet
  FROM public.supporter_points
  WHERE id = p_supporter_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Carteira não encontrada.');
  END IF;

  UPDATE public.tcg_user_cards
  SET quantity = quantity - v_qty, updated_at = now()
  WHERE owner_id = p_owner_id AND supporter_id = p_supporter_id AND card_id = p_card_id;

  v_new_balance := COALESCE(v_wallet.balance, 0) + v_total_points;

  IF v_total_points > 0 THEN
    UPDATE public.supporter_points
    SET
      balance = v_new_balance,
      total_earned = COALESCE(total_earned, 0) + v_total_points,
      last_activity_at = now()
    WHERE id = p_supporter_id AND owner_id = p_owner_id;

    INSERT INTO public.points_ledger (
      owner_id, supporter_id, display_nick, delta, reason, note, created_at
    ) VALUES (
      p_owner_id,
      p_supporter_id,
      v_wallet.display_nick,
      v_total_points,
      'tcg_disenchant',
      format('Desencanto TCG: %sx %s (#%s)', v_qty, v_card.name, lpad(v_card.card_number::text, 3, '0')),
      now()
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'points_gained', v_total_points,
    'unit_value', v_unit_val,
    'qty_disenchanted', v_qty,
    'remaining_qty', v_uc.quantity - v_qty,
    'new_balance', v_new_balance
  );
END;
$$;

-- E) Expiração automática de trocas vencidas (libera locked_qty)
CREATE OR REPLACE FUNCTION public.expire_tcg_trades(p_owner_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trade record;
  v_count integer := 0;
BEGIN
  FOR v_trade IN
    SELECT *
    FROM public.tcg_trades
    WHERE owner_id = p_owner_id
      AND status = 'pending'
      AND expires_at <= now()
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.tcg_user_cards
    SET locked_qty = GREATEST(0, locked_qty - v_trade.offer_qty), updated_at = now()
    WHERE owner_id = p_owner_id
      AND supporter_id = v_trade.proposer_id
      AND card_id = v_trade.offer_card_id;

    UPDATE public.tcg_trades
    SET status = 'expired', resolved_at = now()
    WHERE id = v_trade.id;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- F) Criação atômica de proposta de troca P2P (trava locked_qty do proposer)
CREATE OR REPLACE FUNCTION public.create_tcg_trade(
  p_owner_id text,
  p_proposer_id uuid,
  p_target_id uuid,
  p_offer_card_id uuid,
  p_offer_qty integer,
  p_request_card_id uuid,
  p_request_qty integer,
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.tcg_configs%ROWTYPE;
  v_brt_day_start timestamptz;
  v_sent_today integer;
  v_proposer_uc public.tcg_user_cards%ROWTYPE;
  v_offer_qty integer := GREATEST(1, LEAST(20, COALESCE(p_offer_qty, 1)));
  v_req_qty integer := GREATEST(1, LEAST(20, COALESCE(p_request_qty, 1)));
  v_available integer;
  v_trade_id uuid;
  v_expires_at timestamptz;
BEGIN
  IF p_proposer_id = p_target_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você não pode propor troca consigo mesmo.');
  END IF;

  SELECT * INTO v_cfg
  FROM public.tcg_configs
  WHERE owner_id = p_owner_id;

  IF NOT FOUND OR NOT COALESCE(v_cfg.is_enabled, false) OR NOT COALESCE(v_cfg.trades_enabled, false) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'As trocas do Lycoris TCG estão desativadas no momento.');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.supporter_points WHERE id = p_target_id AND owner_id = p_owner_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Jogador alvo não encontrado nesta loja.');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tcg_cards WHERE id = p_offer_card_id AND owner_id = p_owner_id)
     OR NOT EXISTS (SELECT 1 FROM public.tcg_cards WHERE id = p_request_card_id AND owner_id = p_owner_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Uma das cartas informadas não existe.');
  END IF;

  v_brt_day_start := ((now() AT TIME ZONE 'America/Sao_Paulo')::date::timestamp AT TIME ZONE 'America/Sao_Paulo');
  SELECT COUNT(*) INTO v_sent_today
  FROM public.tcg_trades
  WHERE owner_id = p_owner_id
    AND proposer_id = p_proposer_id
    AND created_at >= v_brt_day_start;

  IF v_sent_today >= GREATEST(1, COALESCE(v_cfg.daily_trade_limit, 5)) THEN
    RETURN jsonb_build_object('ok', false, 'error', format('Limite diário de %s proposta(s) de troca atingido.', v_cfg.daily_trade_limit));
  END IF;

  SELECT * INTO v_proposer_uc
  FROM public.tcg_user_cards
  WHERE owner_id = p_owner_id AND supporter_id = p_proposer_id AND card_id = p_offer_card_id
  FOR UPDATE;

  IF NOT FOUND OR v_proposer_uc.quantity <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você não possui a carta que deseja oferecer.');
  END IF;

  IF COALESCE(v_cfg.only_duplicates_tradeable, false) THEN
    v_available := GREATEST(0, v_proposer_uc.quantity - v_proposer_uc.locked_qty - 1);
  ELSE
    v_available := GREATEST(0, v_proposer_uc.quantity - v_proposer_uc.locked_qty);
  END IF;

  IF v_available < v_offer_qty THEN
    RETURN jsonb_build_object('ok', false, 'error',
      CASE
        WHEN COALESCE(v_cfg.only_duplicates_tradeable, false) THEN 'Esta loja permite trocar apenas cartas repetidas disponíveis.'
        ELSE 'Você não tem cópias livres suficientes desta carta (verifique trocas pendentes).'
      END
    );
  END IF;

  UPDATE public.tcg_user_cards
  SET locked_qty = locked_qty + v_offer_qty, updated_at = now()
  WHERE owner_id = p_owner_id AND supporter_id = p_proposer_id AND card_id = p_offer_card_id;

  v_expires_at := now() + make_interval(hours => GREATEST(1, COALESCE(v_cfg.trade_expiry_hours, 48)));

  INSERT INTO public.tcg_trades (
    owner_id, proposer_id, target_id,
    offer_card_id, offer_qty,
    request_card_id, request_qty,
    status, note, expires_at
  ) VALUES (
    p_owner_id, p_proposer_id, p_target_id,
    p_offer_card_id, v_offer_qty,
    p_request_card_id, v_req_qty,
    'pending', left(trim(COALESCE(p_note, '')), 180), v_expires_at
  )
  RETURNING id INTO v_trade_id;

  RETURN jsonb_build_object('ok', true, 'trade_id', v_trade_id, 'expires_at', v_expires_at);
END;
$$;

-- G) Resposta atômica a uma proposta de troca (accept / reject / cancel)
CREATE OR REPLACE FUNCTION public.respond_tcg_trade(
  p_owner_id text,
  p_actor_id uuid,
  p_trade_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.tcg_configs%ROWTYPE;
  v_trade public.tcg_trades%ROWTYPE;
  v_target_uc public.tcg_user_cards%ROWTYPE;
  v_target_available integer;
BEGIN
  IF p_action NOT IN ('accept', 'reject', 'cancel') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Ação de troca inválida.');
  END IF;

  SELECT * INTO v_trade
  FROM public.tcg_trades
  WHERE id = p_trade_id AND owner_id = p_owner_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Troca não encontrada.');
  END IF;

  IF v_trade.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Esta troca já foi encerrada.');
  END IF;

  IF v_trade.expires_at <= now() THEN
    UPDATE public.tcg_user_cards
    SET locked_qty = GREATEST(0, locked_qty - v_trade.offer_qty), updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_trade.proposer_id AND card_id = v_trade.offer_card_id;

    UPDATE public.tcg_trades SET status = 'expired', resolved_at = now() WHERE id = v_trade.id;
    RETURN jsonb_build_object('ok', false, 'error', 'Esta troca expirou.');
  END IF;

  IF p_action = 'cancel' THEN
    IF p_actor_id IS DISTINCT FROM v_trade.proposer_id THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Apenas quem propôs pode cancelar esta troca.');
    END IF;

    UPDATE public.tcg_user_cards
    SET locked_qty = GREATEST(0, locked_qty - v_trade.offer_qty), updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_trade.proposer_id AND card_id = v_trade.offer_card_id;

    UPDATE public.tcg_trades SET status = 'cancelled', resolved_at = now() WHERE id = v_trade.id;
    RETURN jsonb_build_object('ok', true, 'status', 'cancelled');
  END IF;

  IF p_action = 'reject' THEN
    IF p_actor_id IS DISTINCT FROM v_trade.target_id THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Apenas o destinatário pode recusar esta troca.');
    END IF;

    UPDATE public.tcg_user_cards
    SET locked_qty = GREATEST(0, locked_qty - v_trade.offer_qty), updated_at = now()
    WHERE owner_id = p_owner_id AND supporter_id = v_trade.proposer_id AND card_id = v_trade.offer_card_id;

    UPDATE public.tcg_trades SET status = 'rejected', resolved_at = now() WHERE id = v_trade.id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected');
  END IF;

  -- p_action = 'accept'
  IF p_actor_id IS DISTINCT FROM v_trade.target_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Apenas o destinatário pode aceitar esta troca.');
  END IF;

  SELECT * INTO v_cfg FROM public.tcg_configs WHERE owner_id = p_owner_id;

  -- Lock determinístico (evita deadlock entre duas trocas simultâneas)
  PERFORM 1
  FROM public.tcg_user_cards
  WHERE owner_id = p_owner_id
    AND (
      (supporter_id = v_trade.proposer_id AND card_id = v_trade.offer_card_id)
      OR (supporter_id = v_trade.target_id AND card_id = v_trade.request_card_id)
    )
  ORDER BY supporter_id, card_id
  FOR UPDATE;

  SELECT * INTO v_target_uc
  FROM public.tcg_user_cards
  WHERE owner_id = p_owner_id AND supporter_id = v_trade.target_id AND card_id = v_trade.request_card_id;

  IF NOT FOUND OR v_target_uc.quantity <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você não possui a carta solicitada para concluir esta troca.');
  END IF;

  IF COALESCE(v_cfg.only_duplicates_tradeable, false) THEN
    v_target_available := GREATEST(0, v_target_uc.quantity - v_target_uc.locked_qty - 1);
  ELSE
    v_target_available := GREATEST(0, v_target_uc.quantity - v_target_uc.locked_qty);
  END IF;

  IF v_target_available < v_trade.request_qty THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Você não tem cópias disponíveis suficientes da carta solicitada.');
  END IF;

  -- Debita proposer (libera trava) -> credita target
  UPDATE public.tcg_user_cards
  SET
    quantity = GREATEST(0, quantity - v_trade.offer_qty),
    locked_qty = GREATEST(0, locked_qty - v_trade.offer_qty),
    updated_at = now()
  WHERE owner_id = p_owner_id AND supporter_id = v_trade.proposer_id AND card_id = v_trade.offer_card_id;

  INSERT INTO public.tcg_user_cards (
    owner_id, supporter_id, card_id, quantity, locked_qty, first_obtained_at, updated_at
  ) VALUES (
    p_owner_id, v_trade.target_id, v_trade.offer_card_id, v_trade.offer_qty, 0, now(), now()
  )
  ON CONFLICT (owner_id, supporter_id, card_id)
  DO UPDATE SET
    quantity = public.tcg_user_cards.quantity + v_trade.offer_qty,
    updated_at = now();

  -- Debita target -> credita proposer
  UPDATE public.tcg_user_cards
  SET
    quantity = GREATEST(0, quantity - v_trade.request_qty),
    updated_at = now()
  WHERE owner_id = p_owner_id AND supporter_id = v_trade.target_id AND card_id = v_trade.request_card_id;

  INSERT INTO public.tcg_user_cards (
    owner_id, supporter_id, card_id, quantity, locked_qty, first_obtained_at, updated_at
  ) VALUES (
    p_owner_id, v_trade.proposer_id, v_trade.request_card_id, v_trade.request_qty, 0, now(), now()
  )
  ON CONFLICT (owner_id, supporter_id, card_id)
  DO UPDATE SET
    quantity = public.tcg_user_cards.quantity + v_trade.request_qty,
    updated_at = now();

  UPDATE public.tcg_trades
  SET status = 'accepted', resolved_at = now()
  WHERE id = v_trade.id;

  RETURN jsonb_build_object('ok', true, 'status', 'accepted');
END;
$$;

-- Hardening de permissões (somente service_role executa RPCs SECURITY DEFINER)
REVOKE ALL ON FUNCTION public.try_award_tcg_checkin_pack(text, uuid, integer, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_award_tcg_checkin_pack(text, uuid, integer, date) TO service_role;

REVOKE ALL ON FUNCTION public.buy_tcg_pack(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.buy_tcg_pack(text, uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.open_tcg_pack(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.open_tcg_pack(text, uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.disenchant_tcg_card(text, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disenchant_tcg_card(text, uuid, uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION public.expire_tcg_trades(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_tcg_trades(text) TO service_role;

REVOKE ALL ON FUNCTION public.create_tcg_trade(text, uuid, uuid, uuid, integer, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_tcg_trade(text, uuid, uuid, uuid, integer, uuid, integer, text) TO service_role;

REVOKE ALL ON FUNCTION public.respond_tcg_trade(text, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_tcg_trade(text, uuid, uuid, text) TO service_role;
